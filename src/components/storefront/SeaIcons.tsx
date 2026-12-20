import type { ReactNode } from 'react'

type IconProps = { active: boolean }

function Mark({ active, children }: IconProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true" focusable="false"
      fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.85"
      strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

const teal = '#00B8A9'

export function WaveHome({ active }: IconProps) {
  return <Mark active={active}>
    <path d="M3.6 11.3q0-1.4 1.1-2.3l6.4-5.3q1.9-1.6 3.8 0L21.3 9q1.1.9 1.1 2.3v8.1a3 3 0 0 1-3 3H6.6a3 3 0 0 1-3-3Z" />
    <path data-motion="" d="M6.7 17.2q3.1-2.5 6.3-.4t6.3-.4" stroke={active ? 'white' : teal} fill="none" />
  </Mark>
}

export function FishGrid({ active }: IconProps) {
  return <Mark active={active}>
    <rect x="3" y="3" width="7.5" height="7.5" rx="2.25" />
    <rect x="15" y="3" width="7.5" height="7.5" rx="2.25" />
    <rect x="3" y="15" width="7.5" height="7.5" rx="2.25" />
    <g data-motion="" stroke="none">
      <path fill={teal} d="M13 15.4q0-.7.6-.3l2.7 1.8q4.5-4.6 8.6 1.6-3.8 6.3-8.6 1.7L13.6 22q-.6.4-.6-.3l.7-3.2Z" />
      <circle cx="21.6" cy="18.1" r=".85" fill="#062D50" />
    </g>
  </Mark>
}

export function TideSearch({ active }: IconProps) {
  return <Mark active={active}>
    <circle cx="11.3" cy="11.3" r="8.3" />
    <path d="m17.3 17.3 5.4 5.4" />
    <path d="M6.3 12.6q2.5-2.2 5-.3t5-.3" stroke={teal} fill="none" />
  </Mark>
}

export function CatchBox({ active }: IconProps) {
  return <Mark active={active}>
    <path d="M12 2.8q1-.5 2 0l8 4.1q1 .5 1 1.6v9q0 1.1-1 1.6l-8 4.1q-1 .5-2 0l-8-4.1q-1-.5-1-1.6v-9q0-1.1 1-1.6Z" />
    <path d="m3.6 7.5 9.4 4.9 9.4-4.9M13 12.4v10.3" stroke={active ? 'white' : 'currentColor'} fill="none" />
    <path d="m8.3 5 9.8 5v4" stroke={teal} fill="none" />
  </Mark>
}

export function WaveAccount({ active }: IconProps) {
  return <Mark active={active}>
    <circle cx="13" cy="7.1" r="4.4" />
    <path d="M3.6 20.9c.4-4.2 4.4-7 9.4-7s9 2.8 9.4 7q.1 1.6-1.6 1.6H5.2q-1.7 0-1.6-1.6Z" />
    <path d="M7.3 19.1q2.8-2.1 5.7-.3t5.7-.3" stroke={active ? 'white' : teal} fill="none" />
  </Mark>
}
