import { NextResponse } from 'next/server'
import { STAFF_ROLES, getSupabaseEnv, requireStaffRole, writeAuditLog } from '../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const formData = await request.formData().catch(() => null)
  const file = formData?.get('file')
  const folder = String(formData?.get('folder') ?? 'products').replace(/[^a-z0-9_-]/gi, '') || 'products'

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Select an image file to upload.' }, { status: 400 })
  }

  const allowedTypes = new Set(['image/webp', 'image/png', 'image/jpeg', 'image/avif'])
  if (!allowedTypes.has(file.type)) {
    return NextResponse.json({ error: 'Only WebP, PNG, JPEG, or AVIF images are allowed.' }, { status: 400 })
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: 'Image size must be 5 MB or less.' }, { status: 400 })
  }

  const ext = file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1]
  const safeBase = file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'image'
  const objectPath = `${folder}/${Date.now()}-${safeBase}.${ext}`
  const bytes = await file.arrayBuffer()

  const uploadRes = await auth.admin.storage.from('product-images').upload(objectPath, bytes, {
    contentType: file.type,
    upsert: true,
  })

  if (uploadRes.error) {
    return NextResponse.json({ error: uploadRes.error.message }, { status: 500 })
  }

  const { url } = getSupabaseEnv()
  const publicUrl = `${url?.replace(/\/$/, '')}/storage/v1/object/public/product-images/${objectPath}`

  await writeAuditLog(auth.admin, auth.user.id, 'media.uploaded', 'storage', null, {
    bucket: 'product-images',
    objectPath,
    size: file.size,
  })

  return NextResponse.json({ path: objectPath, url: publicUrl }, { status: 201 })
}
