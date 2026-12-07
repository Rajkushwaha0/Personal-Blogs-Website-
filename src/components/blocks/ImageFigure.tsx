import { useEffect, useState } from 'react'
import { imageMeta } from '../../data/imageMeta'

type ImageFigureProps = {
  src: string
  alt: string
  caption?: string
  width?: number
  height?: number
  eager?: boolean
}

export function ImageFigure({ src, alt, caption, width: widthProp, height: heightProp, eager }: ImageFigureProps) {
  const [open, setOpen] = useState(false)
  // Intrinsic size comes from the generated image manifest, so the browser reserves space before the file loads.
  const intrinsic = imageMeta[src]
  const width = widthProp ?? intrinsic?.width
  const height = heightProp ?? intrinsic?.height
  const url = `${import.meta.env.BASE_URL}${src}`

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <figure className="post-figure">
      <button
        type="button"
        className="post-figure-zoom"
        onClick={() => setOpen(true)}
        aria-label={`Enlarge image: ${alt}`}
      >
        <img
          src={url}
          alt={alt}
          width={width}
          height={height}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
        />
        <span className="post-figure-zoom-hint" aria-hidden="true">
          Tap to zoom
        </span>
      </button>
      {caption && <figcaption>{caption}</figcaption>}

      {open && (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setOpen(false)}
        >
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setOpen(false)}
            aria-label="Close enlarged image"
            autoFocus
          >
            ×
          </button>
          <div className="lightbox-scroll" onClick={(e) => e.stopPropagation()}>
            <img src={url} alt={alt} width={width} height={height} />
          </div>
          {caption && <p className="lightbox-caption">{caption}</p>}
        </div>
      )}
    </figure>
  )
}
