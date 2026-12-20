import RecoveryForm from '@/components/auth/RecoveryForm'

export const metadata = {
  title: 'Reset password',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default function ResetPasswordPage() {
  return <RecoveryForm />
}
