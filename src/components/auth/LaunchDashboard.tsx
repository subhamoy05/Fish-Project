'use client'
import { useEffect } from 'react'

// Let the early link handler inspect fragments before ordinary session routing.
export default function LaunchDashboard({
  destination,
}: {
  destination: string
}) {
  useEffect(() => {
    if (!document.documentElement.hasAttribute('data-auth-redirect'))
      location.replace(destination)
  }, [destination])
  return <main role="status">Opening RojFresh…</main>
}
