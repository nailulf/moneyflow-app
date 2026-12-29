'use client'

import { useState } from 'react'
import Image from 'next/image'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/atoms/button'
import { Label } from '@/components/ui/atoms/label'
import { PasswordInput } from '@/components/ui/molecules/password-input'
import { LocaleToggle } from '@/components/features/onboarding/LocaleToggle'

/**
 * Set a new password — the landing page of the `/forgot-password` email.
 *
 * `/auth/callback` has already exchanged the emailed code for a session, so the
 * user is signed in here and `updateUser({ password })` applies to them. An
 * expired link never gets this far: the callback sends it to `/login`.
 */
export default function ResetPasswordPage() {
  const t = useTranslations('auth.resetPassword')
  const supabase = createClient()
  const [isLoading, setIsLoading] = useState(false)

  const schema = z
    .object({
      password: z.string().min(6, { message: t('errors.passwordTooShort') }),
      confirmPassword: z.string(),
    })
    .refine((v) => v.password === v.confirmPassword, {
      message: t('errors.passwordsDontMatch'),
      path: ['confirmPassword'],
    })
  type FormValues = z.infer<typeof schema>

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  const onSubmit = async ({ password }: FormValues) => {
    setIsLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      toast.success(t('success'))
      // Hard navigation so the middleware sees the refreshed session cookie.
      window.location.assign('/')
    } catch (error: unknown) {
      toast.error((error instanceof Error && error.message) || t('errorFailed'))
      setIsLoading(false)
    }
  }

  return (
    <div className="relative flex flex-1 flex-col px-5 pb-5 pt-8">
      <LocaleToggle className="absolute right-5 top-5 z-10" />

      <header className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-[16px] bg-card shadow-card">
          <Image
            src="/icons/icon.png"
            alt="Teman Tumbuh"
            width={40}
            height={40}
            className="object-contain"
            priority
          />
        </span>
        <h1 className="mt-4 text-2xl leading-title-3 font-bold text-foreground">
          {t('title')}
        </h1>
        <p className="mt-1 text-balance text-sm leading-body-sm text-muted-foreground">
          {t('subtitle')}
        </p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 flex flex-col gap-4">
        <div className="grid gap-2">
          <Label htmlFor="reset-password">{t('password')}</Label>
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            className="h-[52px] rounded-[14px]"
            {...register('password')}
          />
          {errors.password && (
            <p className="text-sm leading-body-sm text-destructive">{errors.password.message}</p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="reset-confirm">{t('confirmPassword')}</Label>
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            className="h-[52px] rounded-[14px]"
            {...register('confirmPassword')}
          />
          {errors.confirmPassword && (
            <p className="text-sm leading-body-sm text-destructive">{errors.confirmPassword.message}</p>
          )}
        </div>
        <Button
          type="submit"
          data-testid="reset-submit"
          className="mt-2 h-[52px] w-full rounded-[14px] text-md"
          disabled={isLoading}
        >
          {isLoading && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
          {isLoading ? t('submitting') : t('submit')}
        </Button>
      </form>
    </div>
  )
}
