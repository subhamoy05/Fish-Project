'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { House, ClipboardList, Wallet, UserRound, Bell, Globe, CalendarDays, Package, Bike, CircleCheck, ChevronRight, Power, RefreshCw, Search, LogOut, Repeat2, type LucideIcon } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
import { timedFetch } from '@/lib/timed-fetch'
import { supabaseBrowser } from '@/lib/supabase-browser'
import DeliveryDialog from './DeliveryDialog'
import DeliveryOrderDetails, { type DeliveryAction } from './DeliveryOrderDetails'
import DeliveryStopCard from './DeliveryStopCard'
import DeliveryCash from './DeliveryCash'
import { activeOrder, dayKey, money, statusGroup, eventLabel, translateDelivery, type DeliveryData, type DeliveryRow } from './delivery-model'
import './delivery-workspace.css'

const tabs = ['Home', 'Orders', 'Cash', 'Profile'] as const
type Tab = typeof tabs[number]
const icons: Record<Tab, LucideIcon> = { Home: House, Orders: ClipboardList, Cash: Wallet, Profile: UserRound }
const filters = ['All', 'Assigned', 'In progress', 'Delivered', 'Failed', 'Cancelled']
const api = '/api/delivery/partner/orders'
const zone = 'Asia/Kolkata'
const dateText = (s: string, lang: string, time = false) => {
  const d = new Date(s.length === 10 ? s + 'T12:00:00+05:30' : s)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(lang === 'bn' ? 'bn-IN' : 'en-IN',
    time ? { timeZone: zone, hour: 'numeric', minute: '2-digit' } : { timeZone: zone, day: 'numeric', month: 'short', year: 'numeric' })
}

export default function DeliveryWorkspace() {
  const { language, change } = useLanguage()
  const t = (s: string) => translateDelivery(language, s)
  const [data, setData] = useState<DeliveryData>()
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<Tab>('Home')
  const [filter, setFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [date, setDate] = useState('')
  const [dialog, setDialog] = useState<'duty' | 'activity' | 'notifications' | 'logout' | null>(null)
  const [selected, setSelected] = useState<string>()
  const [read, setRead] = useState<string[]>([])
  const [noticeError, setNoticeError] = useState('')
  const [now, setNow] = useState<Date>()
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const request = useRef(0)
  const pending = useRef(false)
  const invalidate = useCallback(() => { request.current++ }, [])
  const load = useCallback(async () => {
    const id = ++request.current
    try {
      const res = await timedFetch(api, { cache: 'no-store' })
      if (res.status === 401 || res.status === 403) {
        const body = await res.json().catch(() => ({}))
        if (id === request.current) { setData(undefined); setError(body.status === 'suspended' ? 'Account suspended' : 'Access unavailable'); setStale(true) }
        return
      }
      if (!res.ok) throw Error()
      const next = await res.json() as DeliveryData
      if (!Array.isArray(next.rows) || !next.people?.length) throw Error()
      if (id === request.current) { setData(next); setStale(false); setError('') }
    } catch {
      if (id === request.current) { setStale(true); setError('Unable to load dashboard') }
    }
  }, [])
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const resize = () => setKeyboardOpen(window.innerHeight - viewport.height > 150)
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [])
  useEffect(() => {
    const syncUrl = () => {
      const p = new URLSearchParams(location.search)
      setTab(tabs.find(x => x.toLowerCase() === p.get('tab')) ?? 'Home')
      setFilter(filters.find(x => x === p.get('filter')) ?? 'All')
      setSelected(undefined)
    }
    syncUrl()
    void load()
    const tick = () => setNow(new Date())
    tick()
    const timer = setInterval(() => { tick(); void load() }, 30000)
    const refresh = () => void load()
    const offline = () => setStale(true)
    window.addEventListener('popstate', syncUrl)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', offline)
    const sub = supabaseBrowser()?.auth.onAuthStateChange((event: string) => {
      if (event === 'SIGNED_OUT') { request.current++; setData(undefined); location.replace('/login') }
    })
    return () => {
      invalidate(); clearInterval(timer); sub?.data.subscription.unsubscribe()
      window.removeEventListener('popstate', syncUrl); window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh); window.removeEventListener('offline', offline)
    }
  }, [load, invalidate])
  useEffect(() => {
    if (!data?.user) return
    try { setRead(JSON.parse(localStorage.getItem('delivery-read-' + data.user) || '[]')) } catch { setRead([]) }
  }, [data?.user])
  useEffect(() => {
    const db = supabaseBrowser()
    if (!db || !data?.user) return
    const channel = db.channel('delivery-notices-' + data.user)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'customer_id=eq.' + data.user },
        (payload: { new: Record<string, unknown> }) => {
          if (['delivery_partner', 'delivery_partner_message', 'delivery_orders_updated'].includes(String(payload.new.template))) void load()
        })
      .subscribe()
    return () => { void db.removeChannel(channel) }
  }, [data?.user, load])
  function go(next: Tab, f = 'All') {
    setTab(next); setFilter(f); setSelected(undefined); setDialog(null); setQuery(''); setDate('')
    const p = new URLSearchParams(location.search)
    p.delete('tab'); p.delete('filter')
    if (next !== 'Home') p.set('tab', next.toLowerCase())
    if (f !== 'All') p.set('filter', f)
    history.pushState(null, '', location.pathname + (p.size ? '?' + p : ''))
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const act: DeliveryAction = async (op, row, extra = {}, file) => {
    if (pending.current || stale || !navigator.onLine) throw Error(t('Connection lost. Actions are paused.'))
    pending.current = true; setBusy(true); setError('')
    try {
      const body = { op, attempt: row?.attempt, revision: row?.revision, order: row?.id, ...extra }
      const res = await timedFetch(api, { method: 'POST',
        headers: file ? { 'Content-Type': 'image/jpeg', 'x-stop': encodeURIComponent(JSON.stringify(body)) } : { 'Content-Type': 'application/json' },
        body: file ?? JSON.stringify(body) })
      const result = await res.json()
      if (!res.ok || result.error) throw Error(result.error || t('Retry'))
      await load()
      return result
    } catch (e) {
      const message = e instanceof Error ? e.message : t('Retry')
      await load(); setError(message); throw Error(message)
    } finally { pending.current = false; setBusy(false) }
  }
  const me = data?.people[0]
  const rows = data?.rows ?? []
  const active = rows.filter(activeOrder).sort((a, b) => (a.date + (a.slot ?? '')).localeCompare(b.date + (b.slot ?? '')))
  const total = (states: string[]) => rows.reduce((n, r) => n + (r.cash && states.includes(r.cash.state) ? r.cash.amount : 0), 0)
  const outstanding = total(['collected', 'submitted', 'disputed'])
  const stats: { label: string; value: string | number; icon: LucideIcon; color: string; filter?: string }[] = [
    { label: 'Assigned', value: active.filter(r => statusGroup(r) === 'Assigned').length, icon: Package, color: 'blue', filter: 'Assigned' },
    { label: 'In progress', value: active.filter(r => statusGroup(r) === 'In progress').length, icon: Bike, color: 'amber', filter: 'In progress' },
    { label: 'Delivered', value: rows.filter(r => r.status === 'delivered').length, icon: CircleCheck, color: 'green', filter: 'Delivered' },
    { label: 'COD outstanding', value: money(outstanding), icon: Wallet, color: 'purple' },
  ]
  const events = data?.events ?? []
  const eventName = (kind: string) => t(eventLabel(kind))
  const unread = events.filter(e => !e.readAt && !read.includes(e.id))
  async function markRead() {
    setNoticeError('')
    const idsToSave = unread.filter(e => e.kind === 'partner_message').map(e => e.id.slice('notice-'.length))
    try { if (idsToSave.length) await act('notification_read', undefined, { ids: idsToSave }) }
    catch (e) { setNoticeError(e instanceof Error ? e.message : t('Retry')); return }
    const ids = [...new Set([...read, ...events.map(e => e.id)])]
    setRead(ids)
    try { localStorage.setItem('delivery-read-' + data?.user, JSON.stringify(ids)) } catch {}
  }
  const first = me?.name?.trim().split(/\s+/)[0] || ''
  const name = first ? first[0].toUpperCase() + first.slice(1).toLowerCase() : ''
  const hour = now ? Number(now.toLocaleString('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' })) : 12
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const today = now ? dayKey(now) : ''
  const eventList = (list: typeof events, notifications = false) => <div className="dw-timeline">
    {list.length ? list.map(e => <div className="dw-event" key={e.id}>
      <span className="dw-event-icon">{e.kind.includes('duty') ? <Power size={17}/> : <CircleCheck size={17}/>}</span>
      <div><strong>{eventName(e.kind)} {notifications && !e.readAt && !read.includes(e.id) && <i className="dw-unread"/>}</strong>
        <small>{e.message || e.reference || t(e.kind === 'on_duty' ? 'On duty now' : e.kind === 'off_duty' ? 'Off duty now' : '')}</small>
        {notifications && e.reference && rows.some(r => r.reference === e.reference) && <button className="dw-inline-link" onClick={() => {
          const row = rows.find(r => r.reference === e.reference)
          setDialog(null); go('Orders'); setSelected(row?.id)
        }}>{t('Open details')}</button>}</div>
      <time>{dateText(e.at, language, true)}</time>
    </div>) : <p className="dw-muted">{t(data?.activityAvailable === false ? 'No activity available' : 'No recent activity')}</p>}
  </div>
  const orderCard = (r: DeliveryRow) => <button className="dw-order-card" key={r.id} onClick={() => setSelected(r.id)}>
    <span className="dw-order-icon"><Package size={21}/></span>
    <span className="dw-order-info"><strong>{r.reference}</strong>
      <small>{[r.customerName, r.area].filter(Boolean).join(' · ') || '—'} · {dateText(r.date, language)} {r.slot}</small>
      <small>{r.due === 0 ? t('Paid online') : r.due > 0 ? 'COD · ' + money(r.due) : t('Not available')}
        {r.assignedAt && ' · ' + dateText(r.assignedAt, language, true)}</small></span>
    <span className="dw-badge">{t(statusGroup(r))}</span><ChevronRight size={19}/>
  </button>
  const visible = rows.filter(r => (filter === 'All' || statusGroup(r) === filter) &&
    (!date || r.date === date) && [r.reference, r.area, r.customerName].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
  const selectedRow = rows.find(r => r.id === selected)
  const nav = (mobile: boolean) => <nav className={mobile ? 'dw-mobile-nav' : 'dw-desktop-nav'} aria-label="Delivery navigation">
    {tabs.map(item => { const Icon = icons[item]; return <button key={item} className={tab === item ? 'is-active' : ''} aria-current={tab === item ? 'page' : undefined} onClick={() => go(item)}><Icon size={19}/><span>{t(item)}</span></button> })}
  </nav>
  const languageSelect = <label className="dw-language"><Globe size={18}/><span className="dw-sr">{t('Language')}</span>
    <select value={language === 'bn' ? 'bn' : 'en'} onChange={e => change(e.target.value === 'bn' ? 'bn' : 'en')}>
      <option value="en">English</option><option value="bn">বাংলা</option>
    </select></label>
  return <div className={'delivery-workspace' + (keyboardOpen ? ' dw-keyboard-open' : '')}>
    <header className="dw-header"><div className="dw-header-inner">
      <button className="dw-brand" onClick={() => go('Home')} aria-label="RojFresh Home">
        <Image src="/logo-mark.svg" alt="" width={36} height={36}/><strong>Roj<span>Fresh</span></strong>
      </button><span className="dw-brand-divider"/><span className="dw-partner-label">{t('Delivery Partner')}</span>
      {nav(false)}
      <div className="dw-header-tools">{languageSelect}
        <button className="dw-icon dw-bell" aria-label={t('Notifications')} onClick={() => setDialog('notifications')}><Bell size={20}/>{!!unread.length && <i/>}</button>
        <button className="dw-avatar" aria-label={t('Profile')} onClick={() => go('Profile')}>{me?.name?.split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase() || <UserRound size={19}/>}</button>
      </div>
    </div></header>
    <main className="dw-main">
      {stale && data && <div className="dw-alert" role="alert">{t('Connection lost. Actions are paused.')} <button onClick={() => void load()}>{t('Retry')}</button></div>}
      {error && data && !stale && <div className="dw-alert" role="alert">{error}</div>}
      {!data ? <div className="dw-panel dw-empty" role="status"><h2>{error ? t(error === 'Access unavailable' ? 'Not available' : error === 'Account suspended' ? error : 'Unable to load dashboard') : t('Loading dashboard')}</h2>
        {error && <><button className="dw-primary" onClick={() => void load()}>{t('Retry')}</button> <a className="dw-secondary" href="/delivery/status">{t('Account details')}</a></>}</div> : <>
      {tab === 'Home' && <>
        <div className="dw-welcome"><div><h1>{t(greeting)}{name ? ', ' + name : ''}!</h1>
          <p><CalendarDays size={16}/>{now?.toLocaleDateString(language === 'bn' ? 'bn-IN' : 'en-IN', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) ?? '—'}</p></div>
          <button className="dw-duty" role="switch" aria-checked={!!me?.available} disabled={busy || stale} onClick={() => setDialog('duty')}>
            {t(me?.available ? 'On duty' : 'Off duty')}<span className={'dw-switch ' + (me?.available ? 'is-on' : '')}><i/></span>
          </button>
        </div>
        <div className="dw-stats">{stats.map(s => <button className="dw-stat" key={s.label} onClick={() => s.filter ? go('Orders', s.filter) : go('Cash')}>
          <span className={'dw-stat-icon ' + s.color}><s.icon size={23}/></span><span><small>{t(s.label)}</small><strong>{s.value}</strong></span>
        </button>)}</div>
        <div className="dw-home-grid">
          <section className="dw-panel dw-next"><div className="dw-panel-head"><h2>{t('Next stop')}</h2>
            {!active.length && <span className="dw-pill"><i/>{t(me?.available ? 'Waiting for orders' : 'Off duty')}</span>}</div>
            {active[0] ? <DeliveryStopCard row={active[0]} t={t} open={() => setSelected(active[0].id)}/> :
              <div className="dw-next-empty"><Image src="/delivery-ride.svg" alt="" width={330} height={160} loading="eager" className="dw-ride"/>
                <h3>{t(me?.available ? 'You’re all caught up!' : 'You’re off duty')}</h3><p>{t(me?.available ? 'Your next delivery will appear here once assigned.' : 'Go on duty to receive new delivery assignments.')}</p>
                <button className="dw-primary" disabled={busy || stale} onClick={() => me?.available ? go('Orders') : setDialog('duty')}>
                  {me?.available ? <ClipboardList size={16}/> : <Power size={16}/>} {t(me?.available ? 'View orders' : 'Go on duty')}</button></div>}
          </section>
          <section className="dw-panel dw-activity"><div className="dw-panel-head"><h2>{t('Recent activity')}</h2><small>{t('Today')}</small></div>
            {eventList(events.filter(e => dayKey(new Date(e.at)) === today).slice(0, 4))}
            <button className="dw-text-button" onClick={() => setDialog('activity')}>{t('View all activity')} <ChevronRight size={16}/></button>
          </section>
        </div>
      </>}
      {tab === 'Orders' && <><div className="dw-page-head"><h1>{t('Orders')}</h1><button className="dw-secondary" onClick={() => void load()}><RefreshCw size={16}/>{t('Refresh')}</button></div>
        <section className="dw-panel dw-list-panel">
          <div className="dw-filters">{filters.map(f => <button key={f} className={filter === f ? 'is-active' : ''} onClick={() => go('Orders', f)}>{t(f)}</button>)}</div>
          <div className="dw-search"><label><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Search orders')} aria-label={t('Search orders')}/></label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Delivery date"/></div>
          {(query || date || filter !== 'All') && <button className="dw-secondary" onClick={() => go('Orders')}>{t('Clear filters')}</button>}
          <div className="dw-list">{visible.length ? visible.map(orderCard) : <p className="dw-empty">{t('No matching orders')}</p>}</div>
        </section></>}
      {tab === 'Cash' && <><div className="dw-page-head"><h1>{t('Cash')}</h1><button className="dw-secondary" onClick={() => void load()}><RefreshCw size={16}/>{t('Refresh')}</button></div>
        <DeliveryCash rows={rows} t={t} act={act} busy={busy || stale} language={language} now={now}/></>}
      {tab === 'Profile' && <><div className="dw-page-head"><h1>{t('Profile')}</h1></div>
        <section className="dw-panel dw-profile"><h2>{t('Account details')}</h2>
          <div className="dw-profile-identity"><span className="dw-avatar">{name[0] || <UserRound size={20}/>}</span>
            <div><strong>{me?.name}</strong><small>{t('Delivery Partner')} · {t('Active')} · {t(me?.available ? 'On duty' : 'Off duty')}</small></div></div>
          <dl>{[['Name', me?.name], ['Email', data.profile?.email], ['Phone', me?.phone], ['Service areas', data.profile?.zones.map(z => z.name).join(', ')],
            ['Delivery capacity', me?.capacity?.toString()],
            ['Member since', data.profile?.createdAt ? dateText(data.profile.createdAt, language) : undefined]].map(([label, value]) =>
            <div key={label}><dt>{t(label || '')}</dt><dd>{value || '—'}</dd></div>)}</dl>
          <div className="dw-actions">{languageSelect}<a className="dw-secondary" href="/workspaces"><Repeat2 size={16}/>{t('Switch workspace')}</a>
            {data.profile?.canCustomer && <><Link className="dw-secondary" href="/account/profile">{t('Edit personal information')}</Link>
              <Link className="dw-secondary" href="/account/support">{t('Help and support')}</Link>
              <Link className="dw-secondary" href="/account">{t('Customer workspace')}</Link></>}
            <button className="dw-secondary" onClick={() => setDialog('logout')}><LogOut size={16}/>{t('Log out')}</button></div>
        </section></>}
      </>}
    </main>
    {nav(true)}
    {selectedRow && <DeliveryOrderDetails row={selectedRow} t={t} act={act} busy={busy || stale} close={() => setSelected(undefined)} events={data?.events}/>}
    {dialog && <DeliveryDialog variant={dialog === 'notifications' ? 'notifications' : undefined} title={t(dialog === 'duty' ? 'Change duty status' : dialog === 'notifications' ? 'Notifications' : dialog === 'activity' ? 'Recent activity' : 'Log out')}
      closeLabel={t('Close')} onClose={() => setDialog(null)}>
      {dialog === 'duty' && <div className="dw-form"><p>{t('Confirm duty change?')} {t(me?.available ? 'Off duty' : 'On duty')}</p>
        <div className="dw-actions"><button className="dw-secondary" onClick={() => setDialog(null)}>{t('Cancel')}</button>
          <button className="dw-primary" disabled={busy || stale} onClick={async () => { try { await act('duty', undefined, { available: !me?.available }); setDialog(null) } catch { setDialog(null) } }}>{t('Confirm')}</button></div></div>}
      {(dialog === 'activity' || dialog === 'notifications') && <div className="dw-form">
        {dialog === 'notifications' && <button className="dw-secondary" onClick={() => void markRead()} disabled={!unread.length || busy || stale}>{t('Mark all read')}</button>}
        {noticeError && <p role="alert">{noticeError}</p>}
        {eventList(events, dialog === 'notifications')}
      </div>}
      {dialog === 'logout' && <div className="dw-form"><p>{t('Log out')}?</p><div className="dw-actions">
        <button className="dw-secondary" onClick={() => setDialog(null)}>{t('Cancel')}</button>
        <button className="dw-primary" onClick={async () => { const result = await supabaseBrowser()?.auth.signOut(); if (!result?.error) location.replace('/login'); else setError(result.error.message) }}>{t('Log out')}</button>
      </div></div>}
    </DeliveryDialog>}
  </div>
}
