import { useEffect, useRef, useState, type ReactNode } from 'react'

type LazyMountProps = {
  children: ReactNode
  /** Mount immediately (above-the-fold / first media). */
  eager?: boolean
  /** Expand the observe window so chunks start loading before the user arrives. */
  rootMargin?: string
  /** Reserve space while waiting so the page does not jump. */
  minHeight?: number | string
  fallback?: ReactNode
}

/**
 * Mounts children once the sentinel enters (or nears) the viewport.
 * Used to defer heavy diagram/demo trees without writing anything to disk.
 */
export function LazyMount({
  children,
  eager = false,
  rootMargin = '280px 0px',
  minHeight = '12rem',
  fallback = null,
}: LazyMountProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(eager)

  useEffect(() => {
    if (mounted) return
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') {
      setMounted(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true)
          observer.disconnect()
        }
      },
      { rootMargin, threshold: 0.01 },
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [mounted, rootMargin])

  return (
    <div ref={ref} style={mounted ? undefined : { minHeight }}>
      {mounted ? children : fallback}
    </div>
  )
}
