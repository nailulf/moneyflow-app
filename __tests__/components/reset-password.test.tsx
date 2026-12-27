import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'

const updateUser = jest.fn()
jest.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { updateUser } }) }))
jest.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
jest.mock('@/components/features/onboarding/LocaleToggle', () => ({ LocaleToggle: () => null }))
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))

import { toast } from 'sonner'
import ResetPasswordPage from '@/app/account/reset-password/page'

const submit = (password: string, confirm: string) => {
  render(<ResetPasswordPage />)
  fireEvent.change(screen.getByLabelText('password'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('confirmPassword'), { target: { value: confirm } })
  fireEvent.click(screen.getByTestId('reset-submit'))
}

describe('password reset', () => {
  beforeEach(() => jest.clearAllMocks())

  it('the emailed link points at a page that exists', () => {
    const source = readFileSync(join(process.cwd(), 'app/forgot-password/page.tsx'), 'utf8')
    const target = source.match(/redirectTo: `[^`]*next=([^`&]+)`/)?.[1]
    expect(target).toBeTruthy()
    expect(existsSync(join(process.cwd(), 'app', target!, 'page.tsx'))).toBe(true)
  })

  it('saves the new password', async () => {
    // An error keeps jsdom from attempting the success navigation.
    updateUser.mockResolvedValue({ error: new Error('same password') })
    submit('newpass1', 'newpass1')
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: 'newpass1' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('same password'))
  })

  it.each([
    ['newpass1', 'different', 'errors.passwordsDontMatch'],
    ['abc', 'abc', 'errors.passwordTooShort'],
  ])('rejects %s / %s', async (password, confirm, message) => {
    submit(password, confirm)
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
  })
})
