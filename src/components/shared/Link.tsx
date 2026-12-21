'use client'

import { PageLoader } from '@/components/loading'
import { createPortal } from 'react-dom'
import NextLink, {useLinkStatus} from 'next/link'
import { usePathname } from 'next/navigation'
import type { ComponentProps, ReactNode } from 'react'

type LinkProps = Omit<ComponentProps<typeof NextLink>, 'href' | 'className'> & { to: string; children: ReactNode; className?: string }

function NavigationProgress() {
  const {pending} = useLinkStatus()
  return pending ? createPortal(<PageLoader />, document.body) : null
}

export function Link({ to, children, ...props }: LinkProps) {
  return <NextLink href={to} {...props}>{children}<NavigationProgress /></NextLink>
}

export function NavLink({ to, end = false, children, className, ...props }: LinkProps & { end?: boolean }) {
  const pathname = usePathname()
  const active = end ? pathname === to : pathname === to || pathname.startsWith(to + '/')
  return <Link to={to} className={[className, active ? 'active' : ''].filter(Boolean).join(' ') || undefined} aria-current={active ? 'page' : undefined} {...props}>{children}</Link>
}
