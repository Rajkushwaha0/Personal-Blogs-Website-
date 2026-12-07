import type { ReactNode } from 'react'

export type Tone = 'default' | 'accent' | 'danger' | 'ok' | 'warn' | 'muted'

export function Diagram({
  title,
  subtitle,
  label,
  children,
}: {
  title?: string
  subtitle?: string
  label: string
  children: ReactNode
}) {
  return (
    <div className="dg" role="img" aria-label={label}>
      {title && <div className="dg-title">{title}</div>}
      {subtitle && <div className="dg-subtitle">{subtitle}</div>}
      {children}
    </div>
  )
}

export function Node({
  title,
  children,
  tone = 'default',
  mono,
}: {
  title: ReactNode
  children?: ReactNode
  tone?: Tone
  mono?: boolean
}) {
  return (
    <div className={`dg-node tone-${tone}${mono ? ' is-mono' : ''}`}>
      <div className="dg-node-title">{title}</div>
      {children && <div className="dg-node-body">{children}</div>}
    </div>
  )
}

export function Arrow({ label, tone = 'default' }: { label?: string; tone?: Tone }) {
  return (
    <div className={`dg-arrow tone-${tone}`} aria-hidden="true">
      {label && <span className="dg-arrow-label">{label}</span>}
      <span className="dg-arrow-line" />
    </div>
  )
}

export function Flow({ children, vertical }: { children: ReactNode; vertical?: boolean }) {
  return <div className={`dg-flow${vertical ? ' is-vertical' : ''}`}>{children}</div>
}

export function Panels({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 }) {
  return <div className={`dg-panels cols-${cols}`}>{children}</div>
}

export function Panel({
  title,
  tone = 'default',
  children,
}: {
  title?: ReactNode
  tone?: Tone
  children: ReactNode
}) {
  return (
    <div className={`dg-panel tone-${tone}`}>
      {title && <div className="dg-panel-title">{title}</div>}
      {children}
    </div>
  )
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`dg-badge tone-${tone}`}>{children}</span>
}

export function Note({ children, tone = 'muted' }: { children: ReactNode; tone?: Tone }) {
  return <div className={`dg-note tone-${tone}`}>{children}</div>
}

export function Mono({ children }: { children: ReactNode }) {
  return <pre className="dg-mono">{children}</pre>
}
