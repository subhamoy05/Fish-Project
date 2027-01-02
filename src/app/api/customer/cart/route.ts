import { PREP_LABEL_MAP } from '@/lib/preparation-labels'
import { NextResponse } from 'next/server'
import { isMissingTableError, requireAuthUser } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

type CartSyncItem = {
  productId: string
  grams: number
  preparationCode?: string
  preparationLabel: string
  quantity: number
}

const PREP_CODE_BY_LABEL = new Map(Object.entries(PREP_LABEL_MAP).map(([code, label]) => [label, code]))

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { data, error } = await auth.admin
    .from('cart_items')
    .select('id,product_id,variant_id,grams,preparation_code,preparation_label,quantity,updated_at')
    .eq('customer_id', auth.user.id)
    .order('created_at', { ascending: true })

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ items: [], migrationPending: true })
    }
    return NextResponse.json({ error: 'Cart unavailable.' }, { status: 500 })
  }

  return NextResponse.json({ items: data ?? [] })
}

export async function POST(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = await request.json().catch(() => null)
  const operation = body?.mode ?? 'merge'
  if (!Array.isArray(body?.items) || !['merge', 'replace', 'upsert_one'].includes(operation) ||
      body.items.some((i: CartSyncItem) => !i || typeof i.productId !== 'string' ||
        !Number.isInteger(i.quantity) || !Number.isInteger(i.grams))) {
    return NextResponse.json({ error: 'Invalid cart.' }, { status: 400 })
  }
  const items = body.items.map((item: CartSyncItem) => {
    const label = String(item.preparationLabel || 'Curry Cut').trim()
    return {
      product_id: item.productId, grams: item.grams, quantity: item.quantity,
      preparation_label: label,
      preparation_code: String(item.preparationCode || PREP_CODE_BY_LABEL.get(label) || 'curry_cut').trim(),
    }
  })
  const { data, error } = await auth.admin.rpc('mutate_cart', {
    owner_id: auth.user.id, operation, items, request_id: body.requestId ?? null,
  })
  if (error || !Array.isArray(data)) {
    const invalid = /^(22|23|P0001)/.test(error?.code ?? '')
    return NextResponse.json({ error: invalid ? 'Check cart quantities and availability.' : 'Cart unavailable.' },
      { status: invalid ? 400 : 503 })
  }
  return NextResponse.json({ items: data, synced: true, requestId: body.requestId ?? null })
}

export async function DELETE(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response
  const { error } = await auth.admin.rpc('mutate_cart', {
    owner_id: auth.user.id, operation: 'remove', items: [],
    remove_product: new URL(request.url).searchParams.get('productId'),
  })
  if (error) return NextResponse.json({ error: 'Could not clear cart.' }, { status: 503 })
  return NextResponse.json({ cleared: true })
}
