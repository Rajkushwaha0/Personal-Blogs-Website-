import { useState, useEffect, useRef, useCallback } from 'react'
import { slugifyHeading } from '../utils/slugify'

export type TocHeading = {
  text: string
  hasTryIt?: boolean
  tryItId?: string
}

type TableOfContentsProps = {
  headings: TocHeading[]
}

export function TableOfContents({ headings }: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>('')
  const [isOpen, setIsOpen] = useState<boolean>(false)
  const scrollLockRef = useRef<string | null>(null)
  const unlockTimerRef = useRef<number | null>(null)

  const clearUnlockTimer = useCallback(() => {
    if (unlockTimerRef.current !== null) {
      window.clearTimeout(unlockTimerRef.current)
      unlockTimerRef.current = null
    }
  }, [])

  const unlockScroll = useCallback(() => {
    clearUnlockTimer()
    scrollLockRef.current = null
  }, [clearUnlockTimer])

  const lockTo = useCallback(
    (id: string, { hold = true }: { hold?: boolean } = {}) => {
      clearUnlockTimer()
      scrollLockRef.current = id
      setActiveId(id)
      if (!hold) {
        scrollLockRef.current = null
        return
      }

      const release = () => {
        window.removeEventListener('scrollend', release)
        unlockScroll()
      }

      // Prefer scrollend when available; always fall back so lock never sticks.
      window.addEventListener('scrollend', release, { once: true })
      unlockTimerRef.current = window.setTimeout(release, 900)
    },
    [clearUnlockTimer, unlockScroll],
  )

  const scrollToId = useCallback(
    (id: string, activeHeadingId: string) => {
      const target = document.getElementById(id)
      if (!target) return false

      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      lockTo(activeHeadingId, { hold: !reduce })
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
      window.history.pushState(null, '', `#${id}`)
      return true
    },
    [lockTo],
  )

  useEffect(() => {
    if (headings.length === 0) return

    const elements = headings
      .map((heading) => document.getElementById(slugifyHeading(heading.text)))
      .filter((el): el is HTMLElement => el !== null)

    if (elements.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (scrollLockRef.current) return

        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id)
            break
          }
        }
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0.1 },
    )

    elements.forEach((el) => observer.observe(el))
    return () => {
      observer.disconnect()
      clearUnlockTimer()
    }
  }, [headings, clearUnlockTimer])

  if (headings.length === 0) return null

  const handleHeadingClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    if (scrollToId(id, id)) {
      setIsOpen(false)
    }
  }

  const handleTryClick = (e: React.MouseEvent<HTMLButtonElement>, tryItId: string, headingId: string) => {
    e.preventDefault()
    e.stopPropagation()
    if (scrollToId(tryItId, headingId)) {
      setIsOpen(false)
    }
  }

  return (
    <div className="toc-sidebar">
      <div className={`toc-card ${isOpen ? 'is-open' : ''}`}>
        <div className="toc-header">
          <span className="toc-title">
            <svg
              className="toc-icon"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="8" y1="6" x2="21" y2="6" />
              <line x1="8" y1="12" x2="21" y2="12" />
              <line x1="8" y1="18" x2="21" y2="18" />
              <line x1="3" y1="6" x2="3.01" y2="6" />
              <line x1="3" y1="12" x2="3.01" y2="12" />
              <line x1="3" y1="18" x2="3.01" y2="18" />
            </svg>
            On this page
          </span>
          <span className="toc-badge">{headings.length}</span>
          <button
            type="button"
            className="toc-mobile-toggle"
            aria-expanded={isOpen}
            aria-controls="toc-nav"
            onClick={() => setIsOpen((prev) => !prev)}
          >
            <span className="toc-toggle-text">{isOpen ? 'Hide' : 'Show'}</span>
            <span className="sr-only"> table of contents</span>
          </button>
        </div>

        <nav id="toc-nav" className="toc-nav-wrap" aria-label="Table of contents">
          <ul className="toc-nav-list">
            {headings.map((heading, index) => {
              const id = slugifyHeading(heading.text)
              const isActive = activeId === id
              const cleanTitle = heading.text.replace(/^\d+\.\s*/, '')

              return (
                <li key={id} className={`toc-nav-item ${isActive ? 'active' : ''}${heading.hasTryIt ? ' has-tryit' : ''}`}>
                  <div className="toc-row">
                    <a
                      href={`#${id}`}
                      className="toc-link"
                      aria-current={isActive ? 'location' : undefined}
                      onClick={(e) => handleHeadingClick(e, id)}
                    >
                      <span className="toc-item-number">{index + 1}</span>
                      <span className="toc-item-text">{cleanTitle}</span>
                    </a>
                    {heading.hasTryIt && heading.tryItId && (
                      <button
                        type="button"
                        className="toc-tryit-chip"
                        title="Jump to Try it demo"
                        aria-label={`Try it: ${cleanTitle}`}
                        onClick={(e) => handleTryClick(e, heading.tryItId!, id)}
                      >
                        Try
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </div>
  )
}
