'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { StoreImage } from '@/components/shared/StoreImage'
import { timedFetch } from '@/lib/timed-fetch'
import { ButtonLoader, DashboardSkeleton } from '@/components/loading'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { startNavigation } from '@/lib/map-config'
import { PartnerMap } from '@/components/map/DeliveryTracking'
import Camera from './Camera'
import dynamic from 'next/dynamic'

const StopsMap = dynamic(() => import('@/components/map/MapPreview'), { ssr: false, loading: () => <p>Loading map...</p> })
import './operations.css'

const api = '/api/delivery/partner/orders'
type Row = {
  id: string
  reference: string
  date: string
  slot: string
  area: string
  status: string
  partner: string
  attempt: string
  stage: string
  revision: string
  proof: boolean
  verified: boolean
  issue: string
  due: number
  cash?: { state: string; amount: number }
  items: { name: string; qty: number; grams: number; cut: string }[]
  phone: string
  address: string
  customerName?: string
  latitude?: number | null
  longitude?: number | null
  instructions: string
}
type Person = {
  id: string
  user_id: string
  name: string
  available: boolean
  capacity?: number
  is_active: boolean
  assigned_zone_ids: string[]
  invite_email: string
  invited_at: string
  invite?: string
}
type Attempt = {
  id: string
  rider: string
  stage: string
  started: string
  issue: string
  delivery_proofs: {
    id: string
    state: string
    condition: string
    kind: string
    created_at: string
  }[]
}
type Data = {
  rows: Row[]
  people: Person[]
  user: string
  attempts: Attempt[]
}
const money = (n: number) => '₹' + (n / 100).toLocaleString('en-IN')
const ist = (s: string) =>
  new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
const day = (offset = 0) =>
  new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  })
async function send(body: object, file?: Blob) {
  const res = await timedFetch(api, {
    method: 'POST',
    headers: file
      ? {
          'Content-Type': 'image/jpeg',
          'x-stop': encodeURIComponent(JSON.stringify(body)),
        }
      : { 'Content-Type': 'application/json' },
    body: file || JSON.stringify(body),
  })
  const result = await res.json()
  if (!res.ok || result.error) throw Error(result.error || 'Retry')
  return result
}
export function DeliveryCode({ reference }: { reference: string }) {
  return <CustomerCode key={reference} reference={reference} />
}

function CustomerCode({ reference }: { reference: string }) {
  const [result, setResult] = useState<{
    code?: string
    state?: string
    error?: string
    expires?: number
  }>({})
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let stopped = false,
      busy = false,
      failures = 0,
      manual = retry > 0
    let timer: ReturnType<typeof setTimeout>, expiry: ReturnType<typeof setTimeout>
    let account: string | undefined
    async function refresh() {
      if (stopped || busy || document.hidden) return
      clearTimeout(timer)
      busy = true
      const started = Date.now()
      try {
        const response = await send({ op: 'code', reference, retry: manual })
        if (stopped) return
        clearTimeout(expiry)
        failures=0
        const expires = started + response.remaining
        if (response.code)
          expiry = setTimeout(
            () => setResult({ state: 'expired' }),
            Math.max(0, expires - Date.now()),
          )
        setResult({ ...response, expires })
        if (!['closed', 'expired'].includes(response.state)) {
          timer = setTimeout(refresh, Math.min(15000, response.remaining || 15000))
        }
      } catch (error) {
        if (!stopped) {
          clearTimeout(expiry)
          setResult({error:error instanceof Error ? error.message : 'Please retry.'})
          if(failures<3) timer=setTimeout(refresh, 5000 * 2 ** failures++)
        }
      } finally {
        busy = false
        manual = false
      }
    }
    const sub = supabaseBrowser()?.auth.onAuthStateChange(
      (event: string, session: { user: { id: string } } | null) => {
        if (event === 'SIGNED_OUT' || (account && session?.user.id !== account)) {
          stopped = true
          clearTimeout(timer)
          clearTimeout(expiry)
          setResult({ state: 'closed' })
        }
        account = session?.user.id
      },
    )
    document.addEventListener('visibilitychange', refresh)
    void refresh()
    return () => {
      stopped = true
      clearTimeout(expiry)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      sub?.data.subscription.unsubscribe()
    }
  }, [reference, retry])
  if (result.state === 'closed') return null
  return (
    <section className="customer-code" aria-live="polite">
      <b>{<LocalizedText>{"Delivery confirmation"}</LocalizedText>}</b>
      {result.code && result.expires ? (
        <>
          <strong>{result.code}</strong>
          <small>Valid until {ist(new Date(result.expires).toISOString())}</small>
          <p>
            Inspect your package first. Share only this delivery code with the rider. Never share a
            banking OTP or UPI PIN.
          </p>
        </>
      ) : result.state === 'verified' ? (
        <p>Code verified. Collect your package from the rider.</p>
      ) : result.error || result.state === 'expired' ? (
        <>
          <p>{result.error || 'Your previous code is no longer valid.'}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setResult({})
              setRetry((n) => n + 1)
            }}
          >
            {<LocalizedText>{"Get delivery code"}</LocalizedText>}
          </button>
        </>
      ) : (
        <p>
          Your six-digit code will appear here automatically once the rider arrives and uploads the
          package photo.
        </p>
      )}
    </section>
  )
}

export default function Operations({
  admin = false,
  review,
  children,
}: {
  children?: React.ReactNode
  admin?: boolean
  review?: string
}) {
  const tabs = admin
    ? ['Dispatch', 'Partners', 'Issues', 'Photo review', 'Cash settlements']
    : ['Home', 'Orders', 'Cash', 'Profile']
  const [tab, setTab] = useState(tabs[0]),
    [data, set] = useState<Data>(),
    [message, msg] = useState(''),
    [filter, search] = useState(''),
    [batch, choose] = useState(admin ? 'Today' : 'All'),
    [partner, pick] = useState(''),
    [selected, select] = useState<string[]>([]),
    [busy, lock] = useState(false),
    [offline, stale] = useState(false)
  const [showStopsMap, setShowStopsMap] = useState(false)
  const epoch = useRef(0)
  const url =
    api + (admin ? '?admin=1' + (review ? '&review=' + review : '') : '')
  const load = useCallback(async () => {
    const id = ++epoch.current
    try {
      const res = await timedFetch(url, { cache: 'no-store' })
      if (!res.ok) {
        set(undefined)
        throw Error('Access unavailable')
      }
      const response = await res.json()
      if (id === epoch.current) {
        set(response)
        stale(false)
      }
    } catch {
      if (id === epoch.current) stale(true)
    }
  }, [url])
  useEffect(() => {
    const refresh = () => void load(),
      lost = () => stale(true)
    refresh()
    const timer = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', lost)
    let uid: string | undefined
    const sub = supabaseBrowser()?.auth.onAuthStateChange(
      (e: string, s: { user: { id: string } } | null) => {
        if (e === 'SIGNED_OUT' || (uid && uid !== s?.user.id)) {
          epoch.current++
          set(undefined)
          location.replace('/login')
        }
        uid = s?.user.id
      },
    )
    return () => {
      clearInterval(timer)
      sub?.data.subscription.unsubscribe()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', lost)
    }
  }, [load])
  async function act(op: string, r?: Row, extra: object = {}, file?: Blob) {
    lock(true)
    msg('')
    try {
      const result = await send(
        {
          op,
          attempt: r?.attempt,
          revision: r?.revision,
          order: r?.id,
          ...extra,
        },
        file,
      )
      await load()
      return result
    } catch (e) {
      msg(e instanceof Error ? e.message : 'Retry')
      await load()
      return null
    } finally {
      lock(false)
    }
  }
  if (!data)
    return (
      offline ? <button onClick={load}>Unavailable · Retry</button> : <DashboardSkeleton orders />
    )
  if (review)
    return (
      <details className="stops">
        <summary>{<LocalizedText>{"Before handover"}</LocalizedText>}</summary>
        <small>{<LocalizedText>{"Order"}</LocalizedText>} {review}</small>
        {data.attempts.map((a, i) => (
          <article key={a.id}>
            <b>
              {i ? 'Earlier' : 'Latest'} · {a.stage}
            </b>
            <p>
              {ist(a.started)} · Rider {a.rider}
            </p>
            {a.issue}
            {a.delivery_proofs.map((p) => (
              <details key={p.id}>
                <summary>
                  {p.kind} · {p.condition} · {p.state} · {ist(p.created_at)}
                </summary>
                <a
                  href={url + '&photo=' + p.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  <StoreImage
                    loading="lazy"
                    alt="Before handover · open to zoom"
                    width={180} height={135}
                    src={url + '&photo=' + p.id}
                  />
                </a>
              </details>
            ))}
          </article>
        ))}
        {!data.attempts.length && 'No recorded attempts'}
      </details>
    )
  const { rows, people } = data,
    me = people[0]
  const active = rows
    .filter((r) => ['assigned', 'out_for_delivery'].includes(r.status))
    .sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot))
  const cash = rows.filter((r) => r.cash)
  const total = (state: string) =>
    cash.reduce((n, r) => n + (r.cash?.state === state ? r.cash.amount : 0), 0)
  const visible =
    tab === 'Home'
      ? active.slice(0, 1)
      : tab.startsWith('Cash')
        ? cash
        : tab === 'Issues'
          ? rows.filter(
              (r) =>
                r.issue ||
                (active.includes(r) &&
                  !people.find((p) => p.id === r.partner)?.is_active),
            )
          : tab === 'Photo review'
            ? rows.filter((r) => r.attempt)
            : rows.filter(
                (r) =>
                  (!admin ||
                    (r.due >= 0 &&
                      [
                        'packed',
                        'assigned',
                        'out_for_delivery',
                        'delivery_failed',
                      ].includes(r.status))) &&
                  (batch === 'All' ||
                    (batch === 'Today' && r.date === day()) ||
                    (batch === 'Tomorrow' && r.date === day(1)) ||
                    (batch === 'Upcoming' && r.date > day()) ||
                    (batch === 'Completed' && r.status === 'delivered') ||
                    (batch === 'Failed' && r.status === 'delivery_failed')) &&
                  [
                    r.reference,
                    r.area,
                    r.slot,
                    r.stage,
                    r.status,
                    people.find((p) => p.id === r.partner)?.name,
                  ]
                    .join(' ')
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
              )
  async function assign() {
    const note = prompt(
      'Record reason and confirm custody transfer or return for picked-up parcels',
      '',
    )
    if (note === null) return
    const failures = []
    for (const r of visible.filter((r) => selected.includes(r.id)))
      if (!(await act('assign', r, { partner, note })))
        failures.push(r.reference)
    msg(
      failures.length
        ? 'Conflict · ' + failures.join(', ')
        : 'Assignments saved',
    )
    select([])
  }
  return (
    <section className={'stops ' + (admin ? '' : 'mobileStops')}>
      <h2>{admin ? 'Delivery Management' : 'RojFresh · ' + me?.name}</h2>
      <nav>
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t)
              select([])
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      {offline && <button onClick={load}>Offline or stale · Retry</button>}
      <output role="status">{busy && <ButtonLoader />}{message}</output>
      <fieldset disabled={busy || offline}>
        {tab === 'Home' && (
          <>
            <button
              onClick={() =>
                act('duty', undefined, { available: !me.available })
              }
            >
              {me.available
                ? 'Available · go off duty'
                : 'Off duty · become available'}
            </button>
            <p>
              {active.filter((r) => r.stage === 'assigned').length} assigned ·{' '}
              {active.filter((r) => r.stage !== 'assigned').length} in progress
              · {rows.filter((r) => r.stage === 'delivered').length} delivered
            </p>
            <b>
              COD outstanding{' '}
              {money(
                total('collected') + total('submitted') + total('disputed'),
              )}
            </b>
            {active.some(r => r.latitude != null && r.longitude != null) && <div>
              <button type="button" onClick={() => setShowStopsMap(v => !v)}>{showStopsMap ? 'Hide assigned stops' : 'Show assigned stops'}</button>
              {showStopsMap && (() => {
                const points = active.flatMap(r => r.latitude != null && r.longitude != null ? [{ lat: r.latitude, lng: r.longitude }] : [])
                return points.length ? <StopsMap latitude={points[0].lat} longitude={points[0].lng} stops={points.slice(1)} /> : null
              })()}
            </div>}
            <h3>{<LocalizedText>{"Next stop"}</LocalizedText>}</h3>
          </>
        )}
        {tab === 'Profile' ? (
          <article>
            {me.name} · {me.assigned_zone_ids.join(', ') || 'All areas'}
            <p>
              Allow camera in site settings and reopen over HTTPS. Use Report
              issue for dispatch help. Install with Add to Home Screen.
            </p>
            <a href="/workspaces">Switch Workspace</a>
            <button
              onClick={async () => {
                await supabaseBrowser()?.auth.signOut()
                location.replace('/login')
              }}
            >
              {<LocalizedText>{"Log out"}</LocalizedText>}
            </button>
          </article>
        ) : tab === 'Partners' ? (
          <>
            {children}
            {people.map((p) => (
              <article key={p.id}>
                {p.name} · {p.invite} ·{' '}
                {['Pending', 'Expired'].includes(p.invite ?? '') && (
                  <button
                    onClick={async () => {
                      lock(true)
                      msg('Resending invitation…')
                      try {
                        const res = await timedFetch(
                          '/api/admin/delivery-partners',
                          {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              action: 'resend',
                              deliveryPartnerId: p.id,
                            }),
                          },
                        )
                        msg(
                          res.ok
                            ? 'Supabase accepted the resend. Check inbox and spam.'
                            : (await res.json()).error,
                        )
                        await load()
                      } catch {
                        msg(
                          'Resend status unknown. Check Partners before retrying.',
                        )
                      } finally {
                        lock(false)
                      }
                    }}
                  >
                    Resend invitation
                  </button>
                )}
                {!p.is_active
                  ? 'Suspended'
                  : p.available
                    ? 'Available'
                    : 'Off duty'}{' '}
                · {active.filter((r) => r.partner === p.id).length} open ·{' '}
                {p.capacity ?? 'Unlimited'} / day
              </article>
            ))}
          </>
        ) : (
          <>
            {['Orders', 'Dispatch'].includes(tab) && (
              <>
                <select value={batch} onChange={(e) => choose(e.target.value)}>
                  {[
                    'All',
                    'Today',
                    'Tomorrow',
                    'Upcoming',
                    'Completed',
                    'Failed',
                  ].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <input
                  value={filter}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Reference, area, slot, status or rider"
                />
              </>
            )}
            {admin && ['Dispatch', 'Issues'].includes(tab) && (
              <>
                <select value={partner} onChange={(e) => pick(e.target.value)}>
                  <option value="">Assign to…</option>
                  {people
                    .filter(
                      (p) =>
                        p.is_active && (!p.invite || p.invite === 'Accepted'),
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ·{' '}
                        {active.filter((r) => r.partner === p.id).length} open ·{' '}
                        {p.capacity ?? 'Unlimited'} / day
                      </option>
                    ))}
                </select>
                <button
                  disabled={!partner || !selected.length}
                  onClick={assign}
                >
                  Assign selected
                </button>
              </>
            )}
            {tab.startsWith('Cash') &&
              ['collected', 'submitted', 'confirmed', 'disputed'].map((s) => (
                <p key={s}>
                  {s} · {money(total(s))}
                </p>
              ))}
            {!visible.length && <p>No stops in this view</p>}
            {visible.map((r) => (
              <article key={r.id}>
                <b>
                  {r.reference} · {r.stage || r.status}
                </b>
                <p>
                  {r.date} · {r.slot} IST · {r.area}
                </p>
                {admin && (
                  <p>
                    {people.find((p) => p.id === r.partner)?.name} {r.issue}
                  </p>
                )}
                {tab.startsWith('Cash') && r.cash ? (
                  <>
                    {money(r.cash.amount)} · {r.cash.state}
                    {!admin && r.cash.state === 'collected' && (
                      <button onClick={() => act('submit', r)}>
                        Submit receipt
                      </button>
                    )}
                    {admin &&
                      ['submitted', 'disputed'].includes(r.cash.state) && (
                        <>
                          <button onClick={() => act('confirm', r)}>
                            Confirm cash received
                          </button>
                          <button onClick={() => act('dispute', r)}>
                            Dispute
                          </button>
                        </>
                      )}
                    {admin && ['failed', 'cancelled'].includes(r.stage) && (
                      <button
                        onClick={() =>
                          act('returned', r, {
                            note: prompt('Cash return record'),
                          })
                        }
                      >
                        Record returned cash
                      </button>
                    )}
                  </>
                ) : admin ? (
                  <>
                    {tab === 'Photo review' || tab === 'Issues' ? (
                      <Operations admin review={r.id} />
                    ) : null}
                    {['Dispatch', 'Issues'].includes(tab) && (
                      <label>
                        <input
                          type="checkbox"
                          checked={selected.includes(r.id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, r.id]
                                : selected.filter((x) => x !== r.id),
                            )
                          }
                        />{' '}
                        Select for dispatch
                      </label>
                    )}
                  </>
                ) : (
                  <>
                    {r.address && (
                      <>
                        {r.customerName && <strong>{r.customerName}</strong>}
                        <p>
                          {r.address} {r.instructions}
                        </p>
                        <a href={'tel:' + r.phone}>{<LocalizedText>{"Call"}</LocalizedText>} {r.phone}</a>
                        <button type="button" onClick={() => startNavigation(r.latitude, r.longitude, r.address)}>
                          Open navigation
                        </button>
                        {typeof r.latitude === 'number' && typeof r.longitude === 'number' &&
                          <PartnerMap key={r.id + r.stage} order={r.id} latitude={r.latitude} longitude={r.longitude} moving={r.stage === 'moving'} />}
                      </>
                    )}
                    {r.items.map((i, k) => (
                      <p key={k}>
                        {i.qty} × {i.name} · {i.grams}g · {i.cut}
                      </p>
                    ))}
                    <strong>
                      {r.items.reduce((n, i) => n + i.qty, 0)} packs
                    </strong>
                    {r.stage === 'arrived' && (
                      <Camera
                        key={r.attempt}
                        proof={r.proof}
                        reserve={async (op) => {
                          const res = await act(op, r)
                          if (!res) throw Error()
                          return res.revision
                        }}
                        upload={async (
                          revision,
                          file,
                          kind,
                          condition,
                          note,
                        ) => {
                          if (
                            !(await act(
                              'save',
                              r,
                              { revision, kind, condition, note },
                              file,
                            ))
                          )
                            throw Error()
                        }}
                      />
                    )}
                    <p>
                      {r.cash
                        ? 'COD received · ' + money(r.cash.amount)
                        : r.due === 0
                          ? 'Paid online · Collect ₹0'
                          : r.due < 0
                            ? 'Payment pending'
                            : 'COD · ' + money(r.due)}
                    </p>
                    {r.stage === 'assigned' && (
                      <button onClick={() => act('accept', r)}>{<LocalizedText>{"Accept"}</LocalizedText>}</button>
                    )}
                    {r.stage === 'accepted' && (
                      <button onClick={() => act('pickup', r)}>
                        Packs checked · Confirm pickup
                      </button>
                    )}
                    {r.stage === 'picked' && (
                      <button onClick={() => act('start', r)}>
                        {<LocalizedText>{"Start delivery"}</LocalizedText>}
                      </button>
                    )}
                    {r.stage === 'moving' && (
                      <button onClick={() => act('arrive', r)}>{<LocalizedText>{"Arrived"}</LocalizedText>}</button>
                    )}
                    {r.stage === 'arrived' &&
                      r.proof &&
                      !offline &&
                      r.due >= 0 &&
                      (!r.cash ||
                        (r.cash.amount === r.due &&
                          ['collected', 'submitted', 'confirmed'].includes(
                            r.cash.state,
                          ))) &&
                      (!r.verified ? (
                        <button
                          onClick={() =>
                            act('verify', r, {
                              code: prompt(
                                'Ask customer to inspect packs and share delivery code only',
                              ),
                            })
                          }
                        >
                          {<LocalizedText>{"Verify delivery code"}</LocalizedText>}
                        </button>
                      ) : r.due > 0 && !r.cash ? (
                        <button
                          onClick={() =>
                            act('cash', r, {
                              amount: Math.round(
                                Number(prompt('Actual ₹ received')) * 100,
                              ),
                            })
                          }
                        >
                          {<LocalizedText>{"Record cash received"}</LocalizedText>}
                        </button>
                      ) : (
                        <>
                          <b>Hand over now</b>
                          <button onClick={() => act('finish', r)}>
                            Confirm handed over
                          </button>
                        </>
                      ))}
                    {active.includes(r) && (
                      <button
                        className="issue"
                        onClick={() => {
                          const note = prompt(
                            'Reason and notes · unavailable, refusal, address, damage, payment, camera or return',
                          )
                          if (note) void act('issue', r, { note })
                        }}
                      >
                        {r.stage === 'assigned' ? 'Decline / ' : ''}{<LocalizedText>{"Report issue"}</LocalizedText>}
                      </button>
                    )}
                  </>
                )}
              </article>
            ))}
          </>
        )}
      </fieldset>
    </section>
  )
}
