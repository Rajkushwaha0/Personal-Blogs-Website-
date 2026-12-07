import { useState, useEffect } from 'react'
import { slugifyHeading } from '../utils/slugify'

type TableOfContentsProps = {
  headings: string[]
}

export function TableOfContents({ headings }: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>('')
  // Mobile/tablet accordion state (the list is always visible on wide screens)
  const [isOpen, setIsOpen] = useState<boolean>(false)

  useEffect(() => {
    if (headings.length === 0) return

    const elements = headings
      .map((heading) => document.getElementById(slugifyHeading(heading)))
      .filter((el): el is HTMLElement => el !== null)

    if (elements.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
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
    return () => observer.disconnect()
  }, [headings])

  if (headings.length === 0) return null

  const handleHeadingClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    const target = document.getElementById(id)
    if (target) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
      setActiveId(id)
      window.history.pushState(null, '', `#${id}`)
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
              const id = slugifyHeading(heading)
              const isActive = activeId === id
              // Clean any existing numbers (e.g. "1. Why normal...") so the TOC never double-numbers
              const cleanTitle = heading.replace(/^\d+\.\s*/, '')

              return (
                <li key={id} className={`toc-nav-item ${isActive ? 'active' : ''}`}>
                  <a
                    href={`#${id}`}
                    className="toc-link"
                    aria-current={isActive ? 'location' : undefined}
                    onClick={(e) => handleHeadingClick(e, id)}
                  >
                    <span className="toc-item-number">{index + 1}</span>
                    <span className="toc-item-text">{cleanTitle}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </div>
  )
}
