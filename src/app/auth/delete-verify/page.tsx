'use client'

import Link from 'next/link'

import { useEffect, useRef, useState } from 'react'
import { deletionOAuthClient } from '@/lib/delete-oauth-browser'

export default function DeleteVerify() {
  const started = useRef(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      try {
        const draft = JSON.parse(sessionStorage.getItem('rojfresh:erasure-oauth') || 'null')
        const code = new URLSearchParams(window.location.search).get('code')
        if (!draft?.challenge || !code) throw new Error()
        const client = deletionOAuthClient()
        const result = await client.auth.exchangeCodeForSession(code)
        const session = result.data.session
        if (result.error || !session?.provider_token) throw new Error()
        const response = await fetch('/api/customer/delete-account', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
          body: JSON.stringify({ action: 'google', challenge: draft.challenge, providerToken: session.provider_token }),
        })
        const data = await response.json()
        if (!response.ok || !data.proof) throw new Error()
        sessionStorage.setItem('rojfresh:erasure-pending', JSON.stringify({
          proof: data.proof, reason: draft.reason, feedback: draft.feedback,
        }))
        sessionStorage.removeItem('rojfresh:erasure-oauth')
        await client.auth.signOut({ scope: 'local' }).catch(() => {})
        window.location.replace('/account/privacy')
      } catch {
        sessionStorage.removeItem('rojfresh:erasure-oauth')
        setError('Google verification failed or expired. Return to account privacy and try again.')
      }
    })()
  }, [])
  return <main className="erasure-callback">{error ? <><p role="alert">{error}</p><Link href="/account/privacy">Return to account privacy</Link></> : <p role="status">Verifying your identity…</p>}</main>
}
