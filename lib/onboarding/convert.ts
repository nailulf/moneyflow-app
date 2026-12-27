import { createClient } from '@/lib/supabase/client'
import { advanceOnboarding, finalizeOnboarding } from '@/lib/api/onboarding-funnel'
import type { OnboardingDraft } from '@/lib/onboarding/build-draft'
import { getSiteUrl } from '@/lib/utils/site-url'
import {
  persistPendingDraft,
  readPendingDraft,
  clearPendingDraft,
  OAUTH_FINALIZE_PARAM,
} from '@/lib/onboarding/pending-draft'

/** Where the emailed confirmation link lands. */
const confirmRedirect = () => `${getSiteUrl()}/auth/callback?next=/`

/**
 * Convert an anonymous guest into a permanent email/password account.
 *
 * Promotes the SAME anonymous user via `updateUser`, so the guest's data stays
 * theirs, and Supabase emails a confirmation link. Until it is clicked the user
 * remains a guest and the address is not attached to them: never confirm it
 * server-side instead, or anyone could register someone else's email.
 *
 * The draft is materialized right away (it lives only in memory, and guests are
 * allowed to finalize). If the email already has an account, we sign into that
 * account with the supplied password and materialize the draft there instead.
 *
 * @returns `pendingVerification: true` while the email awaits confirmation;
 *          `merged: true` when the draft went into a pre-existing account.
 */
export async function convertWithEmail(
  email: string,
  password: string,
  draft: OnboardingDraft,
): Promise<{ merged: boolean; pendingVerification?: boolean }> {
  const supabase = createClient()

  const { data, error } = await supabase.auth.updateUser(
    { email, password },
    { emailRedirectTo: confirmRedirect() },
  )

  let merged = false
  if (error) {
    if (error.code !== 'email_exists') throw new Error(error.message)
    // Only succeeds with that account's own password, so it can't be abused.
    const { error: signErr } = await supabase.auth.signInWithPassword({ email, password })
    if (signErr) throw new Error('An account with this email already exists.')
    merged = true
  }

  try { await finalizeOnboarding(draft, { merge: merged }) } catch { /* surfaced by caller retry */ }
  // Mark onboarding complete so the funnel doesn't re-trigger — best-effort.
  try { await advanceOnboarding('completed') } catch {}

  // `email` is only set once confirmed (immediately when the Supabase project
  // has email confirmation turned off).
  return { merged, pendingVerification: !merged && !data.user?.email }
}

/**
 * Re-send the confirmation email after `convertWithEmail`.
 *
 * Requests the same email change again rather than calling `auth.resend()`:
 * that looks the user up by their confirmed email, which a guest doesn't have,
 * so it reports success without sending anything.
 *
 * @returns `true` if the resend request succeeded, `false` otherwise.
 */
export async function resendConfirmation(email: string): Promise<boolean> {
  const supabase = createClient()
  try {
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: confirmRedirect() })
    return !error
  } catch {
    return false
  }
}

/**
 * Begin converting an anonymous guest into a permanent account via an OAuth
 * provider by linking the identity to the current (anon) user.
 *
 * `linkIdentity` redirects the browser to the provider and back — a full-page
 * navigation that wipes the in-memory funnel store. So unlike the email path
 * (which finalizes in-process), the draft must SURVIVE the round-trip: we
 * serialize it to `sessionStorage` here, and point Supabase's post-OAuth
 * `redirectTo` back at the conversion screen with the `OAUTH_FINALIZE_PARAM`
 * marker. On return, `/start/save` rehydrates the draft and calls
 * `finalizeOnboarding` exactly once (see `finalizePendingOAuthDraft` /
 * `app/start/save/page.tsx`). Without this, an OAuth-converted guest lands with
 * no categories/account/goal/plan — anonymous users are no longer seeded by the
 * signup trigger (migration 057).
 *
 * @returns nothing; on success the browser navigates away to the provider.
 */
export async function convertWithOAuth(
  provider: 'google' | 'apple',
  draft: OnboardingDraft,
): Promise<void> {
  // Persist BEFORE initiating the redirect — once linkIdentity navigates away,
  // the in-memory Zustand draft is gone. Best-effort: if storage is blocked the
  // link still proceeds (finalize just won't auto-run, same as the old gap).
  persistPendingDraft(draft)

  const redirectTo = `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(
    `/start/save?${OAUTH_FINALIZE_PARAM}=1`,
  )}`

  const supabase = createClient()
  const { error } = await supabase.auth.linkIdentity({
    provider,
    options: { redirectTo },
  })
  if (error) throw new Error(error.message)
}

/**
 * Finalize a draft persisted across an OAuth redirect. Called by the conversion
 * screen when it lands back authenticated with the `OAUTH_FINALIZE_PARAM`
 * marker. Reads the persisted draft, materializes it via the finalize RPC
 * (idempotent server-side), marks onboarding complete, then clears the draft so
 * a refresh can't re-run it.
 *
 * @returns `true` when a pending draft was found and finalize was attempted,
 *          `false` when there was nothing to do (already finalized / no draft).
 *          Throws only if finalize itself fails, so the caller can surface an
 *          error and leave the draft in place for a retry.
 */
export async function finalizePendingOAuthDraft(): Promise<boolean> {
  const draft = readPendingDraft()
  if (!draft) return false

  // The finalize RPC is idempotent (find-or-create + upserts), so a duplicate
  // call is harmless; we still clear the draft on success to stop re-runs.
  await finalizeOnboarding(draft)
  try { await advanceOnboarding('completed') } catch {}
  clearPendingDraft()
  return true
}

/** Dismiss the conversion prompt and continue using the app as a guest. */
export async function continueAsGuest(): Promise<void> {
  if (typeof window !== 'undefined') window.location.assign('/')
}
