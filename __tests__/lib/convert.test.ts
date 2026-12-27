const updateUser = jest.fn()
const signInWithPassword = jest.fn()
jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { updateUser, signInWithPassword } }),
}))

const advanceOnboarding = jest.fn().mockResolvedValue(undefined)
const finalizeOnboarding = jest.fn().mockResolvedValue(undefined)
jest.mock('@/lib/api/onboarding-funnel', () => ({
  advanceOnboarding: (...a: unknown[]) => advanceOnboarding(...a),
  finalizeOnboarding: (...a: unknown[]) => finalizeOnboarding(...a),
}))

import { convertWithEmail, resendConfirmation } from '@/lib/onboarding/convert'

const DRAFT = { allocations: [], period: 'monthly' as const }

describe('convertWithEmail', () => {
  beforeEach(() => jest.clearAllMocks())

  it('leaves the email pending until its owner confirms it, and keeps the draft', async () => {
    updateUser.mockResolvedValue({
      data: { user: { id: 'same', email: '', new_email: 'new@x.com', is_anonymous: true } },
      error: null,
    })

    const r = await convertWithEmail('new@x.com', 'pw12345', DRAFT)

    expect(updateUser).toHaveBeenCalledWith(
      { email: 'new@x.com', password: 'pw12345' },
      { emailRedirectTo: expect.stringContaining('/auth/callback') },
    )
    expect(r).toEqual({ merged: false, pendingVerification: true })
    expect(finalizeOnboarding).toHaveBeenCalledWith(DRAFT, { merge: false })
    expect(advanceOnboarding).toHaveBeenCalledWith('completed')
  })

  it('skips the verify step when the project does not require confirmation', async () => {
    updateUser.mockResolvedValue({ data: { user: { id: 'same', email: 'new@x.com' } }, error: null })
    expect(await convertWithEmail('new@x.com', 'pw12345', DRAFT)).toEqual({
      merged: false,
      pendingVerification: false,
    })
  })

  it('on conflict (email taken), signs into the existing account and merges the draft', async () => {
    updateUser.mockResolvedValue({ data: { user: null }, error: { code: 'email_exists', message: 'taken' } })
    signInWithPassword.mockResolvedValue({ data: { user: { id: 'existing' } }, error: null })

    const r = await convertWithEmail('taken@x.com', 'pw12345', DRAFT)

    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'taken@x.com', password: 'pw12345' })
    expect(finalizeOnboarding).toHaveBeenCalledTimes(1)
    expect(r).toEqual({ merged: true, pendingVerification: false })
  })

  it('does not touch the existing account when the password is wrong', async () => {
    updateUser.mockResolvedValue({ data: { user: null }, error: { code: 'email_exists', message: 'taken' } })
    signInWithPassword.mockResolvedValue({ data: null, error: { message: 'Invalid login credentials' } })

    await expect(convertWithEmail('taken@x.com', 'wrongpw', DRAFT)).rejects.toThrow(
      'An account with this email already exists.',
    )
    expect(finalizeOnboarding).not.toHaveBeenCalled()
  })

  it('surfaces other failures (e.g. email rate limit) without trying to sign in', async () => {
    updateUser.mockResolvedValue({
      data: { user: null },
      error: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' },
    })
    await expect(convertWithEmail('new@x.com', 'pw12345', DRAFT)).rejects.toThrow('email rate limit exceeded')
    expect(signInWithPassword).not.toHaveBeenCalled()
  })
})

it('resendConfirmation re-requests the email change (auth.resend sends guests nothing)', async () => {
  updateUser.mockResolvedValue({ data: {}, error: null })
  expect(await resendConfirmation('new@x.com')).toBe(true)
  expect(updateUser).toHaveBeenLastCalledWith(
    { email: 'new@x.com' },
    { emailRedirectTo: expect.stringContaining('/auth/callback') },
  )
})
