'use client'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="wrap page">
      <p role="alert">
        We couldn&apos;t load this page. Check your connection and try again.
      </p>
      <button className="btn primary" onClick={reset}>
        Try again
      </button>
    </section>
  )
}
