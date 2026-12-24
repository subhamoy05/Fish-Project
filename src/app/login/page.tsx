import { redirect } from 'next/navigation'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const incoming = await searchParams
  const params = new URLSearchParams({ auth: 'login' })
  for (const key of ['next', 'error']) {
    const value = incoming[key]
    if (typeof value === 'string') params.set(key, value)
  }
  redirect('/?' + params.toString())
}
