// Bound stalled requests, including response body reads. Never replay a mutation.
export const timedFetch: typeof fetch = (input, init) => {
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  const timeout = AbortSignal.timeout(init?.body instanceof FormData ? 120_000 : 45_000)
  return fetch(input, {
    ...init,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
}
