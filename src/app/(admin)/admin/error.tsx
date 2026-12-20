'use client'

export default function AdminError({ reset }: { reset: () => void }) {
  return <section className="wrap page" role="alert">
    <h1>Administration unavailable</h1>
    <button className="btn primary" onClick={reset}>Try again</button>
  </section>
}
