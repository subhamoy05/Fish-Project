import { createServerClient } from '@supabase/ssr'
import { randomUUID, randomInt } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export function localAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (process.env.ROJFRESH_LOCAL_E2E !== '1' || !/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url))
    throw Error('Disposable loopback Supabase required')
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function localCustomer() {
  const db = localAdmin()
  const email = randomUUID() + '@example.test'
  const password = randomUUID() + 'Aa9!'
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: 'Test Customer', mobile_e164: '+919' + randomInt(100000000, 999999999) },
  })
  if (error) throw Error('Local customer provisioning failed: ' + error.code)
  return { db, id: data.user.id, email, password }
}

export async function signIn(page, customer) {
  await page.locator('.account-trigger').click()
  const login = page.getByRole('dialog', { name: 'Welcome back' })
  await login.locator('input[type=email]').fill(customer.email)
  await login.locator('input[autocomplete=current-password]').fill(customer.password)
  const response = page.waitForResponse(
    (r) => r.url().includes('/auth/v1/token?grant_type=password') && r.request().method() === 'POST',
  )
  await login.locator('button[type=submit]').click()
  if (!(await response).ok()) throw Error('Local sign-in rejected')
}

export async function customerState(customer) {
  const cookies = new Map()
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => [],
        setAll: (entries) => entries.forEach(({ name, value }) => cookies.set(name, value)),
      },
    },
  )
  const { error } = await client.auth.signInWithPassword({ email: customer.email, password: customer.password })
  if (error) throw Error('Could not authenticate local customer')
  return {
    cookies: [...cookies].map(([name, value]) => ({
      name,
      value,
      domain: '127.0.0.1',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    })),
    origins: [],
  }
}

export async function authenticateAccount(page) {
  if (process.env.ROJFRESH_LOCAL_E2E === '1') {
    const state = await customerState(await localCustomer())
    await page.context().addCookies(state.cookies)
  }
}
