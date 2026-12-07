import { useState } from 'react'
import { postUrl } from '../data/site'

type ShareBarProps = {
  slug: string
  title: string
}

export function ShareBar({ slug, title }: ShareBarProps) {
  const [copied, setCopied] = useState(false)
  const url = postUrl(slug)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      window.prompt('Copy this link', url)
    }
  }

  const share = async () => {
    try {
      await navigator.share({ title, url })
    } catch {
      // The reader dismissed the share sheet; nothing to do.
    }
  }

  return (
    <div className="share-bar">
      <span className="share-label">Share this post</span>
      <button type="button" className="chip-btn" onClick={copy}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
      {canShare && (
        <button type="button" className="chip-btn" onClick={share}>
          Share…
        </button>
      )}
      <a
        className="chip-btn"
        target="_blank"
        rel="noopener noreferrer"
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
      >
        LinkedIn
      </a>
    </div>
  )
}
