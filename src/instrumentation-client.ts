// Dashboard emails default to the Site URL. Route before storefront auth starts.
if (location.pathname === '/') {
  const hash = new URLSearchParams(location.hash.slice(1))
  const query = new URLSearchParams(location.search)
  if (hash.get('type') === 'recovery' || query.has('code') ||
      [hash, query].some(p => p.has('error') || p.has('error_code'))) {
    const fragment = hash.get('type') === 'recovery' ? hash : query
    history.replaceState(history.state, '', '/')
    location.replace('/reset-password#' + fragment)
  }
}
