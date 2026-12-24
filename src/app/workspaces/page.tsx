import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getRequestUser, createSupabaseAdmin } from '@/lib/supabase-server'
import { workspacesFor } from '@/lib/workspaces'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Choose a workspace', robots: { index: false, follow: false } }

export default async function Workspaces() {
  const { user, roles, deliveryStatus, error } = await getRequestUser()
  if (!user) redirect('/login?next=/workspaces')
  if (error) return <main className="mx-auto max-w-xl p-8"><p role="alert">{error}</p><Link href="/workspaces">Retry</Link></main>
  const profile = await createSupabaseAdmin()!.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const name = profile.data?.full_name?.trim().split(/\s+/)[0] || 'back'
  const spaces = workspacesFor(roles)
  return <main className="min-h-dvh bg-slate-50 px-5 py-16 text-slate-900">
    <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-7 shadow-lg sm:p-12">
      <p className="text-sm font-semibold tracking-widest text-sky-700">ROJFRESH WORKSPACES</p>
      <h1 className="mt-4 text-3xl font-bold">Welcome back{name === 'back' ? '' : ', ' + name}</h1>
      <p className="mt-2 text-slate-600">Choose your workspace</p>
      <div className="mt-7 grid gap-4 sm:grid-cols-2">
        {spaces.map(space => <Link key={space.id} href={space.href}
          className="rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:border-sky-500 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-600">
          <strong className="block text-lg">{space.label}</strong>
          <span className="mt-1 block text-sm text-slate-600">{space.description}</span>
        </Link>)}
      </div>
      {deliveryStatus && ['pending', 'suspended', 'inactive'].includes(deliveryStatus) &&
        <p role="status" className="mt-6 rounded-xl bg-amber-50 p-4 text-amber-900">
          {deliveryStatus === 'pending' ? 'Delivery invitation pending. Open your invitation email to accept it, or ask your administrator for a new invitation.'
            : deliveryStatus === 'suspended' ? 'Your delivery account is suspended. Contact your administrator.'
            : 'Your delivery account is inactive. Contact your administrator.'}
        </p>}
      {!spaces.length && !deliveryStatus?.match(/pending|suspended|inactive/) &&
        <p className="mt-6">No workspaces are currently assigned. Contact support.</p>}
      <Link className="mt-8 inline-block text-sm font-semibold text-sky-700" href="/?view=storefront">Visit storefront</Link>
    </section>
  </main>
}
