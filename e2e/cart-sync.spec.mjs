import { test, expect } from '@playwright/test'
import { localCustomer, signIn } from './local-customer.mjs'

test.skip(process.env.ROJFRESH_LOCAL_E2E !== '1', 'Requires disposable loopback Supabase')
for (const scenario of ['success', 'temporary outage', 'manual retry', 'refresh after commit']) {
  test('authenticated guest merge: ' + scenario, async ({ page, request }) => {
    const customer = await localCustomer()
    const { db, id } = customer
    const bootstrap = await request.get('/api/storefront/bootstrap')
    expect(bootstrap.ok()).toBeTruthy()
    const { products, delivery } = await bootstrap.json()
    const fish = products.find((p) => p.slug === 'pabda')
    const zone = delivery.zones.find((z) => z.coverage === 'full')
    await page.addInitScript((z) => {
      localStorage.setItem(
        'freshcatch:delivery-location',
        JSON.stringify({
          zoneId: z.id,
          pin: z.pin,
          area: z.name,
          confirmed: true,
          validatedAt: new Date().toISOString(),
        }),
      )
    }, zone)
    await page.goto('/shop?q=Pabda')
    await page.getByLabel('Add Pabda', { exact: true }).first().click()
    await page.locator('.product-detail .purchase-action .primary').click()
    const local = () =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem('freshcatch:cart') || '[]').map((l) => ({
          grams: l.grams,
          quantity: l.qty,
          label: l.cut,
        })),
      )
    const expected = [{ grams: 500, quantity: 1, label: 'Whole Fish' }]
    await expect.poll(local).toEqual(expected)
    const server = async () => {
      const { data, error } = await db
        .from('cart_items')
        .select('product_id,grams,quantity,preparation_label')
        .eq('customer_id', id)
      if (error) throw Error(error.code)
      return data.map((r) => ({
        grams: r.grams,
        quantity: r.quantity,
        label: r.preparation_label,
        product: r.product_id,
      }))
    }
    const merged = [{ ...expected[0], product: fish.uuid || fish.id }]
    expect(await server()).toEqual([])
    const ids = []
    const sync = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) || 'null')?.confirmed,
        'rojfresh:cart-sync:' + id,
      )
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/customer/cart', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      ids.push(route.request().postDataJSON().requestId)
      if (scenario === 'temporary outage' && ids.length === 1) return route.fulfill({ status: 503 })
      if (scenario === 'manual retry' && ids.length <= 4) return route.abort('connectionreset')
      if (scenario === 'refresh after commit' && ids.length === 1) {
        const response = await route.fetch()
        expect(response.ok()).toBeTruthy()
        await held
        return route.abort().catch(() => {})
      }
      return route.continue()
    })
    await signIn(page, customer)
    if (scenario === 'manual retry') {
      const retry = page.getByRole('button', { name: 'Retry sync' })
      await expect(retry).toBeVisible()
      expect(ids).toHaveLength(4)
      expect(await server()).toEqual([])
      expect(await local()).toEqual(expected)
      expect(await sync()).toBe(false)
      await retry.click()
    }
    if (scenario === 'refresh after commit') {
      try {
        await expect.poll(server).toEqual(merged)
        expect(await sync()).toBe(false)
        expect(await local()).toEqual(expected)
        await page.reload()
      } finally {
        release()
      }
    }
    await expect.poll(sync).toBe(true)
    await expect(page.getByText('Guest cart synced to your account.', { exact: true })).toBeVisible()
    expect(ids).toHaveLength(
      { success: 1, 'temporary outage': 2, 'manual retry': 5, 'refresh after commit': 2 }[scenario],
    )
    expect(new Set(ids).size).toBe(1)
    expect(ids[0]).toBeTruthy()
    await page.reload()
    await expect(page.locator('.account-trigger')).toBeEnabled()
    await expect.poll(local).toEqual(expected)
    expect(await server()).toEqual(merged)
    const { count, error } = await db
      .from('cart_receipts')
      .select('*', { count: 'exact', head: true })
      .eq('customer_id', id)
    expect(error).toBeNull()
    expect(count).toBe(1)
  })
}
