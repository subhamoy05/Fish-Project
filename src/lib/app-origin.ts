// Resolve the public deployment consistently for authentication redirects.
// The configured canonical site takes precedence in production.
export function resolveAppOrigin(requestUrl: string, env: Record<string, string | undefined> = process.env): string | null {
  const production = env.NODE_ENV !== 'development'
  const raw = production
    ? env.NEXT_PUBLIC_SITE_URL?.trim() || env.APP_ORIGIN?.trim()
    : env.APP_ORIGIN?.trim() || new URL(requestUrl).origin
  if (!raw) return null
  try {
    const url = new URL(raw)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return null
    if (url.protocol !== 'https:' && !( !production && local && url.protocol === 'http:')) return null
    if (production && local) return null
    return url.origin
  } catch { return null }
}
