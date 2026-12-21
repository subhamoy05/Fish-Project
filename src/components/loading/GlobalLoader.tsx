'use client'
import { useSyncExternalStore } from 'react'
import { BrandLoader } from './index'

const subscribe = () => () => {}
export function GlobalLoader() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  return (
    <div className="rf-start" aria-hidden={ready} inert={ready}>
      <BrandLoader />
    </div>
  )
}
