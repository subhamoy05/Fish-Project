import Image, { type ImageProps } from 'next/image'

// Private API images need browser cookies. Keep signed, remote and preview
// URLs out of the shared optimizer cache and optimize public assets only.
export function StoreImage({ src, alt, width = 96, height = 96, unoptimized, ...props }: ImageProps) {
  const local = typeof src === 'string' && /^\/(?!\/)[^?#]+\.(webp|jpe?g|png|avif)$/i.test(src)
  return <Image {...props} alt={alt} src={src} width={width} height={height} unoptimized={unoptimized ?? !local} />
}
