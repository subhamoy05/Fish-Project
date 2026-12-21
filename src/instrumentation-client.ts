// Dashboard emails default to the Site URL. Route before storefront auth starts.
{
  const fragment = new URLSearchParams(location.hash.slice(1))
  const params = new URLSearchParams(location.search)
  const invite =
    fragment.get('type') === 'invite' || params.get('type') === 'invite'
  if (invite && location.pathname !== '/auth/accept-invite') {
    const payload =
      fragment.get('type') === 'invite' || fragment.has('access_token')
        ? fragment
        : params
    if (typeof document !== 'undefined')
      document.documentElement.setAttribute('data-auth-redirect', '')
    history.replaceState(history.state, '', location.pathname)
    location.replace('/auth/accept-invite#' + payload)
  } else if (location.pathname === '/') {
    const hash = new URLSearchParams(location.hash.slice(1))
    const query = new URLSearchParams(location.search)
    if (
      hash.get('type') === 'recovery' ||
      query.get('type') === 'recovery' ||
      query.has('code') ||
      [hash, query].some((p) => p.has('error') || p.has('error_code'))
    ) {
      const fragment = hash.get('type') === 'recovery' ? hash : query
      if (typeof document !== 'undefined')
        document.documentElement.setAttribute('data-auth-redirect', '')
      history.replaceState(history.state, '', '/')
      location.replace('/reset-password#' + fragment)
    }
  }
}
