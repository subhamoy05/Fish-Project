import sharp from 'sharp'

export async function compressReviewImage(file: File) {
  const formats = new Map([
    ['image/jpeg', 'jpeg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
  ])
  if (!formats.has(file.type) || !file.size || file.size > 5 * 1024 * 1024) throw Error('Invalid file')
  const input = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000, failOn: 'warning' })
  const info = await input.metadata()
  if (info.format !== formats.get(file.type) || (info.pages ?? 1) > 1) throw Error('Invalid format')
  return input.rotate().resize(1440, 1440, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
}
