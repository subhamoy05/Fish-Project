import { randomInt, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { localAdmin, localCustomer, customerState } from './local-customer.mjs'
import { businessDate } from '../src/business.ts'

// Playwright global setup. Provision only on explicit opt-in, after verifying
// the disposable project URL. Credentials stay in the worker environment.
export default async function provisionLocal() {
  const env = process.env
  if (env.ROJFRESH_PROVISION_E2E !== '1') return
  const admin = localAdmin()
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const get = async (q) => {
    const { data, error } = await q
    if (error) throw Error('fixture ' + error.code)
    return data
  }
  const zone = await get(admin.from('service_areas').select('id,pin').eq('name', 'Sodepur').single())
  const product = await get(admin.from('products').select('id').eq('slug', 'pabda').single())
  for (const [name, role] of Object.entries({
    CUSTOMER: 'customer',
    RIDER: 'delivery_staff',
    ADMIN: 'admin',
    SUPER: 'super_admin',
    INVITE: 'delivery_staff',
  })) {
    let c
    if (name === 'INVITE') {
      const email = randomUUID() + '@example.test'
      const data = await get(admin.auth.admin.generateLink({ type: 'invite', email }))
      env.E2E_INVITE_HASH = data.properties.hashed_token
      c = { id: data.user.id, email }
    } else {
      c = await localCustomer()
      const client = createClient(url, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      env['E2E_' + name] = (
        await get(client.auth.signInWithPassword({ email: c.email, password: c.password }))
      ).session.access_token
    }
    await get(admin.from('user_roles').upsert({ user_id: c.id, role }, { onConflict: 'user_id,role' }))
    if (role === 'delivery_staff') {
      // Signup grants customer by default. These two fixtures exercise
      // single-workspace routing and the delivery-only authorization boundary.
      await get(admin.from('user_roles').delete().eq('user_id', c.id).eq('role', 'customer'))
      const partner = await get(
        admin
          .from('delivery_partners')
          .insert({
            user_id: c.id,
            name: 'QA Rider',
            phone: '+919' + randomInt(100000000, 999999999),
            invite_email: c.email,
            invited_at: new Date().toISOString(),
            is_active: true,
            available: true,
            assigned_zone_ids: [zone.id],
          })
          .select('id')
          .single(),
      )
      if (name === 'RIDER') env.E2E_PARTNER_ID = partner.id
    }
    if (name === 'CUSTOMER') {
      env.E2E_CUSTOMER_STATE = JSON.stringify(await customerState(c))
      env.E2E_CART = JSON.stringify({
        customerName: 'Test Customer',
        phone: '9' + randomInt(100000000, 999999999),
        serviceAreaId: zone.id,
        pin: zone.pin,
        latitude: 22.685,
        longitude: 88.378,
        gpsAccuracy: 10,
        address: {
          house: '1',
          building: 'Test',
          street: 'QA Street',
          locality: 'Sodepur',
          landmark: 'Test',
          instructions: 'QA',
        },
        deliveryDate: businessDate(new Date(Date.now() + 2 * 86400000)),
        items: [
          {
            productId: product.id,
            quantity: 1,
            preparationCode: 'whole',
            preparationLabel: 'Whole Fish',
            grams: 500,
          },
        ],
      })
    }
  }
  env.E2E_PROOF_JPEG = 'public/fish/aar.jpg'
}
