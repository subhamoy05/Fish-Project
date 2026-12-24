import { requireAuthUser, writeAuditLog } from '@/lib/supabase-server'
import { createHmac, hkdfSync } from 'node:crypto'
import sharp from 'sharp'

// Keep the explicit key stable for existing codes. Never use a client key.
function deliveryCodeKey() {
  const configured = process.env.DELIVERY_CODE_SECRET
  if (configured?.trim()) return configured
  const serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!serverKey || serverKey.length < 32 || serverKey.startsWith('sb_publishable_') ||
      serverKey === process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      serverKey === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) return null
  return hkdfSync('sha256', serverKey, 'RojFresh', 'delivery-handover-v1', 32)
}

const headers = { 'Cache-Control': 'private, no-store' }
const json = (data: unknown, status = 200) =>
  Response.json(data, { headers, status })
const fail = (
  error = 'Order changed or unavailable. Refresh and retry.',
  status = 409,
) => json({ error }, status)
const bucket = 'delivery-proofs'
export async function GET(req: Request) {
  const auth = await requireAuthUser(req)
  if (!auth.ok) return auth.response
  const { admin: db, user, roles } = auth
  const q = new URL(req.url).searchParams
  const staff = q.has('admin')
  if (!staff && auth.deliveryStatus === 'suspended')
    return json({ error: 'Your delivery account is suspended. Contact your administrator.', status: 'suspended' }, 403)
  if (
    staff
      ? !roles.some((r) => r === 'admin' || r === 'super_admin')
      : !roles.includes('delivery_staff')
  )
    return fail('Access denied', 403)
  const review = q.get('review')
  if (staff && review) {
    const { data, error } = await db
      .from('stop_attempts')
      .select(
        'id,started,stage,rider,issue,delivery_proofs(id,state,kind,condition,created_at)',
      )
      .eq('order_id', review)
      .order('started', { ascending: false })
    if (error) return fail()
    const photo = q.get('photo')
    if (photo) {
      if (!data.some((a) => a.delivery_proofs.some((p) => p.id === photo)))
        return fail()
      const result = await db
        .from('delivery_proofs')
        .select('photo_path')
        .eq('id', photo)
        .eq('order_id', review)
        .single()
      if (!result.data?.photo_path) return fail()
      const file = await db.storage
        .from(bucket)
        .download(result.data.photo_path)
      if (!file.data) return fail()
      await writeAuditLog(
        db,
        user.id,
        'delivery.review',
        'delivery_proofs',
        photo,
        { order: review },
      )
      return new Response(file.data, {
        headers: { ...headers, 'Content-Type': 'image/jpeg' },
      })
    }
    return json({ attempts: data })
  }
  const partners = db
    .from('delivery_partners')
    .select(
      'id,user_id,name,phone,assigned_zone_ids,is_active,available,capacity,invited_at,invite_email,created_at',
    )
  if (!staff) partners.eq('user_id', user.id).eq('is_active', true)
  const orders = db
    .from('orders')
    .select(
      'id,reference,delivery_date,delivery_window,service_area_id,status,payment_status,total_paise,delivery_address_snapshot,delivery_latitude,delivery_longitude,delivery_partner_id,order_items(quantity,preparation,gross_grams,products(name)),stop_attempts(id,rider,stage,started,closed,revision,pending_until,verified,issued,issue,delivery_proofs(state),stop_cash(amount,state,received))',
    )
    .order('delivery_date', { ascending: false })
  const { data: people, error } = await partners
  if (error || (!staff && !people.length)) return fail()
  if (!staff) orders.eq('delivery_partner_id', people[0].id)
  else
    orders.in('status', [
      'packed',
      'assigned',
      'out_for_delivery',
      'delivery_failed',
      'delivered',
      'cancelled',
    ])
  const { data, error: err } = await orders
  if (err) return fail()
  const rows = data.flatMap((o) => {
    const a = o.stop_attempts.find((x) => !x.closed && (staff || x.rider === user.id)) ??
      o.stop_attempts.filter((x) => staff || x.rider === user.id)
        .sort((x, y) => Date.parse(y.started ?? '') - Date.parse(x.started ?? ''))[0]
    if (!staff && (!a || a.rider !== user.id)) return []
    const address = o.delivery_address_snapshot
    const active =
      ['assigned', 'out_for_delivery'].includes(o.status) &&
      a?.stage !== 'failed'
    const due =
      o.payment_status === 'paid'
        ? 0
        : o.payment_status === 'pending' && address?.paymentMethod === 'cod'
          ? o.total_paise
          : -1
    const slot = o.delivery_window
      .match(/\d{4}-\d\d-\d\d[ T][^",\]]+/g)
      ?.map((d: string) =>
        new Date(d).toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
        }),
      )
      .join(' – ')
    return [
      {
        id: o.id,
        reference: o.reference,
        date: o.delivery_date,
        slot,
        area: address?.area,
        partner: o.delivery_partner_id,
        status: o.status,
        due,
        total: o.total_paise,
        paymentMethod: address?.paymentMethod ?? null,
        assignedAt: a?.started ?? null,
        attempt: a?.id,
        revision: a?.revision,
        stage: o.status === 'cancelled' ? 'cancelled' : a?.stage,
        issue: a?.issue,
        cash: Array.isArray(a?.stop_cash) ? a?.stop_cash[0] : a?.stop_cash,
        proof:
          !!a &&
          !a.pending_until &&
          a.delivery_proofs.some((p) => p.state === 'valid'),
        verified:
          !!a &&
          a.verified === a.revision &&
          Date.parse(a.issued) + 600000 > Date.now(),
        items: o.order_items.map((i) => ({
          qty: i.quantity,
          grams: i.gross_grams,
          cut: Object.values(i.preparation ?? {}).join(' '),
          name: (i.products as unknown as { name: { en: string } })?.name?.en,
        })),
        ...(!staff && active
          ? {
              customerName: address?.customerName,
              landmark: address?.landmark,
              address: [
                address?.house,
                address?.building,
                address?.street,
                address?.area,
                address?.landmark,
                address?.city,
                address?.state,
                address?.pin,
              ]
                .filter(Boolean)
                .join(', '),
              phone: address?.phone,
              instructions: address?.instructions,
              latitude: o.delivery_latitude,
              longitude: o.delivery_longitude,
            }
          : {}),
      },
    ]
  })
  const partnersWithStatus = await Promise.all(
    people.map(async (p) => {
      if (!staff || !p.invited_at) return p
      const result = await db.auth.admin.getUserById(p.user_id)
      const expiry = 1000 * (Number(process.env.INVITE_TTL_SECONDS) || 3600)
      return {
        ...p,
        invite: result.error
          ? 'Unknown'
          : result.data.user.email_confirmed_at
            ? 'Accepted'
            : Date.parse(p.invited_at) + expiry < Date.now()
              ? 'Expired'
              : 'Pending',
      }
    }),
  )
  if (staff) return json({ rows, people: partnersWithStatus, user: user.id })
  const references = new Map(rows.map(r => [r.id, r.reference]))
  const ids = [...references.keys()]
  const history = ids.length ? await db.from('order_status_history')
    .select('id,order_id,to_status,created_at')
    .in('order_id', ids).order('created_at', { ascending: false }).limit(50) : { data: [], error: null }
  const duty = await db.from('audit_logs').select('id,action,created_at,metadata')
    .eq('actor_id', user.id).eq('entity', 'delivery_partners').eq('action', 'partner.duty')
    .order('created_at', { ascending: false }).limit(20)
  const cashHistory = ids.length ? await db.from('audit_logs').select('id,action,entity_id,created_at')
    .eq('entity', 'orders').in('entity_id', ids)
    .in('action', ['delivery.submit', 'delivery.confirm', 'delivery.dispute', 'delivery.returned'])
    .order('created_at', { ascending: false }).limit(50) : { data: [], error: null }
  const notices = await db.from('notifications').select('id,payload,created_at,read_at')
    .eq('customer_id', user.id).eq('channel', 'web')
    .in('template', ['delivery_partner', 'delivery_partner_message'])
    .order('created_at', { ascending: false }).limit(30)
  const sinceAssignment = (id: string, at: string) => {
    const row = rows.find(r => r.id === id)
    return !!row?.assignedAt && Date.parse(at) >= Date.parse(row.assignedAt)
  }
  const events = [
    ...rows.filter(r => r.assignedAt && !(history.data ?? []).some(h =>
      h.order_id === r.id && h.to_status === 'assigned' &&
      Math.abs(Date.parse(h.created_at) - Date.parse(r.assignedAt!)) < 1000)).map(r => ({
      id: 'assignment-' + r.attempt, kind: 'assigned', reference: r.reference, at: r.assignedAt!,
    })),
    ...(history.data ?? []).filter(h => sinceAssignment(h.order_id, h.created_at)).map(h => ({
      id: h.id, kind: h.to_status, reference: references.get(h.order_id) ?? '', at: h.created_at,
    })),
    ...(cashHistory.data ?? []).filter(h => sinceAssignment(h.entity_id, h.created_at)).map(h => ({
      id: h.id, kind: h.action, reference: references.get(h.entity_id) ?? '', at: h.created_at,
    })),
    ...(notices.data ?? []).map(n => ({
      id: 'notice-' + n.id, kind: 'partner_message', reference: '', at: n.created_at,
      message: String(n.payload?.message ?? n.payload?.title ?? '').slice(0, 500), readAt: n.read_at,
    })),
    ...(duty.data ?? []).map(d => ({
      id: d.id, kind: d.metadata?.available ? 'on_duty' : 'off_duty', reference: '', at: d.created_at,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 100)
  const zoneIds: string[] = people[0]?.assigned_zone_ids ?? []
  const zones = zoneIds.length ? await db.from('service_areas').select('id,name').in('id', zoneIds) : { data: [] }
  return json({
    rows, people: partnersWithStatus, user: user.id, events,
    activityAvailable: !history.error && !duty.error && !cashHistory.error && !notices.error,
    profile: { email: user.email, createdAt: people[0]?.created_at, zones: zones.data ?? [], canCustomer: roles.includes('customer') },
  })
}

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site')
    return fail('Access denied', 403)
  const auth = await requireAuthUser(req)
  if (!auth.ok) return auth.response
  const { admin: db, user, roles } = auth
  const upload = req.headers.get('content-type') === 'image/jpeg'
  if (
    !upload &&
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return fail()
  const b = upload
    ? await Promise.resolve()
        .then(() =>
          JSON.parse(decodeURIComponent(req.headers.get('x-stop') || '{}')),
        )
        .catch(() => null)
    : await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return fail('Invalid input', 400)
  const op = upload ? 'save' : b.op
  if (typeof op !== 'string') return fail()
  if (['assign', 'confirm', 'dispute', 'returned'].includes(op)) {
    if (!roles.some((r) => r === 'super_admin' || r === 'admin'))
      return fail('Forbidden', 403)
  } else if (op !== 'code' && !roles.includes('delivery_staff'))
    return fail('Forbidden', 403)
  if(op==='code' && !roles.includes('customer')) return fail('Customer access required.',403)
  if (op === 'notification_read') {
    if (!Array.isArray(b.ids) || b.ids.length > 30 || b.ids.some((id: unknown) =>
      typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) return fail('Invalid input', 400)
    if (!b.ids.length) return json({ ok: true })
    const result = await db.from('notifications').update({ read_at: new Date().toISOString() })
      .eq('customer_id', user.id).eq('channel', 'web')
      .in('template', ['delivery_partner', 'delivery_partner_message']).in('id', b.ids).is('read_at', null)
    return result.error ? fail() : json({ ok: true })
  }
  if (op === 'duty') {
    const result = await db
      .from('delivery_partners')
      .update({ available: b.available === true })
      .eq('user_id', user.id)
      .eq('is_active', true)
      .select('id')
      .single()
    if (!result.error) await writeAuditLog(db, user.id, 'partner.duty', 'delivery_partners', result.data.id, { available: b.available === true })
    return result.error ? fail() : json({ ok: true })
  }
  const args = {
    attempt: b.attempt,
    revision: b.revision,
    order: b.order,
    partner: b.partner,
    amount: b.amount,
    reference: b.reference,
    note: String(b.note || '').slice(0, 500),
    kind: b.kind,
    condition: b.condition,
  }
  const action = (extra: object = {}) =>
    db.rpc('stop_action', { actor: user.id, op, args: { ...args, ...extra } })
  if (upload) {
    const limit = Number(process.env.PROOF_MAX_BYTES) || 5000000
    const size = Number(req.headers.get('content-length'))
    if (!size || size > limit) return fail('Image too large or empty')
    const partner = await db
      .from('delivery_partners')
      .select('id')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .single()
    if (!partner.data) return fail()
    const check = await db
      .from('stop_attempts')
      .select('id,revision,orders!inner(status,delivery_partner_id)')
      .eq('id', b.attempt)
      .eq('rider', user.id)
      .eq('revision', b.revision)
      .eq('stage', 'arrived')
      .eq('orders.status', 'out_for_delivery')
      .eq('orders.delivery_partner_id', partner.data.id)
      .is('closed', null)
      .gt('pending_until', new Date().toISOString())
      .single()
    if (!check.data) return fail()
    const path = check.data.id + '/' + check.data.revision + '.jpg'
    const storage = db.storage.from(bucket)
    try {
      const reader = req.body?.getReader()
      if (!reader) return fail()
      const chunks: Uint8Array[] = []
      let read = 0
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        read += chunk.value.length
        if (read > limit) {
          await reader.cancel()
          return fail('Image too large')
        }
        chunks.push(chunk.value)
      }
      const bytes = Buffer.concat(chunks)
      const image = sharp(bytes, {
        limitInputPixels: 24000000,
        failOn: 'warning',
      })
      const meta = await image.metadata()
      if (
        bytes.length !== size ||
        meta.format !== 'jpeg' ||
        Math.min(meta.width, meta.height) < 360
      )
        return fail('Retake a clear JPEG')
      const clean = await image
        .rotate()
        .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 87 })
        .toBuffer()
      // A previous response may have been lost after upload. Never overwrite
      // a proof. Resume only when the stored bytes match this validated JPEG.
      const uploadResult = await storage.upload(path, clean, {
        contentType: 'image/jpeg',
        upsert: false,
      })
      const stored = await storage.download(path)
      if (uploadResult.error && !stored.data) return fail('Upload failed. Retry.')
      if (
        stored.data &&
        Buffer.from(await stored.data.arrayBuffer()).equals(clean)
      ) {
        const result = await action({ path })
        if (!result.error) return json(result.data)
      }
      // An ambiguous RPC response may have committed. Retention checks metadata before deleting.
    } catch {
      return fail('Photo could not be saved. Retry or contact dispatch.')
    }
    return fail()
  }
  if (op === 'save') return fail()
  if (op === 'verify' || op === 'code') {
    const secret = deliveryCodeKey()
    if (!secret) return fail('Delivery codes are unavailable. Contact support.')
    const digest = (value: string) => createHmac('sha256', secret).update(value).digest('hex')
    if (op === 'verify') {
      const input = String(b.code).trim()
      if (!/^\d{6}$/.test(input)) return fail('Enter the six-digit delivery code.')
      const { data, error } = await action({ digest: digest(input) })
      return error
        ? fail('Check photo, code expiry and retry limits. Contact support if needed.')
        : json(data)
    }
    if (typeof b.reference !== 'string') return fail('Access denied', 403)
    const order = await db
      .from('orders')
      .select('id,status')
      .eq('customer_id', user.id)
      .eq('reference', b.reference)
      .maybeSingle()
    if (order.error || !order.data) return fail('Order unavailable.', 404)
    if (order.data.status !== 'out_for_delivery') return json({ state: 'closed' })
    const { data: stop, error } = await db
      .from('stop_attempts')
      .select(
        'id,revision,stage,pending_until,verified,verifier,issued,sends,tries,delivery_proofs(state,condition)',
      )
      .eq('order_id', order.data.id)
      .is('closed', null)
      .maybeSingle()
    if (error) return fail()
    if (
      !stop ||
      stop.stage !== 'arrived' ||
      stop.pending_until ||
      !stop.delivery_proofs.some((p) => p.state === 'valid' && p.condition === 'Looks OK')
    )
      return json({ state: 'waiting' })
    // Recover the same code across tabs without storing plaintext or rotating it on refresh.
    const codeFor = (sequence: number) => {
      const seed = JSON.stringify(['handover', user.id, stop.id, stop.revision, sequence])
      const value = parseInt(digest(seed).slice(0, 12), 16)
      return String(100000 + (value % 900000))
    }
    const remaining = Date.parse(stop.issued) + 600000 - Date.now()
    if (remaining > 0 && stop.verified === stop.revision) return json({ state: 'verified' })
    const current = codeFor(stop.sends)
    if (remaining > 0 && stop.tries < 5 && stop.verifier === digest(current))
      return json({ code: current, remaining })
    if (stop.sends >= 6) return fail('Code limit reached. Contact support.')
    // A replacement photo invalidates the verifier while retaining the send budget.
    if(stop.sends && !stop.verifier && Date.now()-Date.parse(stop.issued)<60000) return json({state:'waiting'})
    if (stop.sends && stop.verifier && b.retry !== true) return json({ state: 'expired' })
    const code = codeFor(stop.sends + 1)
    const issued = await action({ digest: digest(code) })
    if (issued.error) return fail('Wait a minute before requesting another code.')
    return json({ code, remaining: 600000 })
  }
  const { data, error } = await action()
  return error ? fail() : json(data)
}
