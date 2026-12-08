import { useEffect, useState, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AuthorCard } from '../components/AuthorCard'
import { BackToTop } from '../components/BackToTop'
import { ContentBlock } from '../components/blocks/ContentBlock'
import { InlineText } from '../components/blocks/InlineText'
import { PostNav } from '../components/PostNav'
import { ShareBar } from '../components/ShareBar'
import { TableOfContents } from '../components/TableOfContents'
import { AUTHOR, DEFAULT_OG_IMAGE, SITE_URL, ogImageUrl, postUrl } from '../data/site'
import type { Post } from '../types/post'
import { getCachedPost, prefetchPost } from '../utils/prefetch'
import { getReadingMinutes } from '../utils/readingTime'
import { useRafThrottle } from '../utils/timing'
import '../styles/post.css'

function formatDate(iso: string) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

const DEFAULT_TITLE = "Raj's Blogs — Backend Engineering & System Architecture"
const DEFAULT_DESC =
  "Raj's Blogs — deep dives on distributed systems, queues, media and AI pipelines, collaborative editing, and backend engineering."

function usePostSeo(post: Post | null) {
  useEffect(() => {
    if (!post) return

    const url = postUrl(post.slug)
    const image = ogImageUrl(post.slug)
    const title = `${post.title} — Raj's Blogs`

    document.title = title

    const setMeta = (name: string, content: string, attr: 'name' | 'property' = 'name') => {
      let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${name}"]`)
      if (!el) {
        el = document.createElement('meta')
        el.setAttribute(attr, name)
        document.head.appendChild(el)
      }
      el.setAttribute('content', content)
    }

    setMeta('description', post.excerpt)
    setMeta('og:title', title, 'property')
    setMeta('og:description', post.excerpt, 'property')
    setMeta('og:url', url, 'property')
    setMeta('og:type', 'article', 'property')
    setMeta('og:image', image, 'property')
    setMeta('twitter:card', 'summary_large_image')
    setMeta('twitter:title', title)
    setMeta('twitter:description', post.excerpt)
    setMeta('twitter:image', image)

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.setAttribute('rel', 'canonical')
      document.head.appendChild(canonical)
    }
    canonical.setAttribute('href', url)

    const jsonLdId = 'post-jsonld-schema'
    let scriptEl = document.getElementById(jsonLdId) as HTMLScriptElement | null
    if (!scriptEl) {
      scriptEl = document.createElement('script')
      scriptEl.id = jsonLdId
      scriptEl.type = 'application/ld+json'
      document.head.appendChild(scriptEl)
    }
    scriptEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.excerpt,
      image,
      datePublished: post.date,
      dateModified: post.date,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      author: { '@type': 'Person', name: AUTHOR.name, jobTitle: AUTHOR.role, url: AUTHOR.linkedin },
      publisher: { '@type': 'Person', name: AUTHOR.name },
      keywords: (post.tags ?? []).join(', '),
    })

    return () => {
      document.title = DEFAULT_TITLE
      setMeta('description', DEFAULT_DESC)
      setMeta('og:title', DEFAULT_TITLE, 'property')
      setMeta('og:description', DEFAULT_DESC, 'property')
      setMeta('og:url', SITE_URL, 'property')
      setMeta('og:type', 'website', 'property')
      setMeta('og:image', DEFAULT_OG_IMAGE, 'property')
      setMeta('twitter:card', 'summary_large_image')
      setMeta('twitter:title', DEFAULT_TITLE)
      setMeta('twitter:description', DEFAULT_DESC)
      setMeta('twitter:image', DEFAULT_OG_IMAGE)
      canonical?.setAttribute('href', SITE_URL)
      scriptEl?.parentNode?.removeChild(scriptEl)
    }
  }, [post])
}

export function PostPage() {
  const { slug } = useParams<{ slug: string }>()
  // Read from prefetch cache immediately for zero-lag transition
  const cached = slug ? getCachedPost(slug) : null
  const [post, setPost] = useState<Post | null>(cached)
  const [loading, setLoading] = useState(!cached)
  const [notFound, setNotFound] = useState(false)
  const [readingProgress, setReadingProgress] = useState(0)

  usePostSeo(post)

  const updateProgress = useRafThrottle(() => {
    const totalHeight = document.documentElement.scrollHeight - window.innerHeight
    if (totalHeight > 0) {
      setReadingProgress(Math.min(100, Math.max(0, (window.scrollY / totalHeight) * 100)))
    }
  })

  useEffect(() => {
    window.addEventListener('scroll', updateProgress, { passive: true })
    return () => window.removeEventListener('scroll', updateProgress)
  }, [updateProgress])

  useEffect(() => {
    setReadingProgress(0)
  }, [slug])

  useEffect(() => {
    let cancelled = false

    if (!slug) {
      setNotFound(true)
      setLoading(false)
      return
    }

    const currentCached = getCachedPost(slug)
    if (currentCached) {
      setPost(currentCached)
      setLoading(false)
      setNotFound(false)
      // Still warm diagram/demo chunks if hover prefetch raced ahead of asset warm.
      void prefetchPost(slug)
      return
    }

    setLoading(true)
    // prefetchPost loads the post module and warms diagram/demo chunks (session memory only).
    prefetchPost(slug).then((data) => {
      if (cancelled) return
      if (!data) {
        setNotFound(true)
        setPost(null)
      } else {
        setNotFound(false)
        setPost(data)
      }
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [slug])

  const headings = useMemo(() => {
    if (!post || !Array.isArray(post.content)) return []
    const items: { text: string; hasTryIt: boolean; tryItId?: string }[] = []
    let current: { text: string; hasTryIt: boolean; tryItId?: string } | null = null

    for (const block of post.content) {
      if (block.type === 'heading' && block.level !== 3) {
        current = { text: block.text, hasTryIt: false }
        items.push(current)
        continue
      }
      if (block.type === 'interactive' && current && !current.tryItId) {
        current.hasTryIt = true
        current.tryItId = `demo-${block.id}`
      }
    }

    return items
  }, [post])

  const readingMinutes = useMemo(() => (post ? getReadingMinutes(post) : 0), [post])

  const firstMediaIndex = useMemo(() => {
    if (!post || !Array.isArray(post.content)) return -1
    return post.content.findIndex((b) => b.type === 'image' || b.type === 'diagram')
  }, [post])

  if (loading && !post) {
    return (
      <div className="post-loading-state">
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line skeleton-meta" />
        <div className="skeleton-line skeleton-body" />
        <div className="skeleton-line skeleton-body" />
      </div>
    )
  }

  if (notFound || !post) {
    return (
      <section className="post-missing">
        <h1>Post not found</h1>
        <p>That slug does not match any post.</p>
        <Link to="/" className="back-link">
          ← Back to all posts
        </Link>
      </section>
    )
  }

  const hasSidebar = headings.length > 2

  return (
    <>
      <div
        className="reading-progress-bar"
        style={{ transform: `scaleX(${readingProgress / 100})` }}
        role="progressbar"
        aria-label="Reading progress"
        aria-valuenow={Math.round(readingProgress)}
        aria-valuemin={0}
        aria-valuemax={100}
      />

      <div className="post-top-bar">
        <Link to="/" className="back-link">
          ← All posts
        </Link>

        <header className="post-header">
          {post.tags && post.tags.length > 0 && (
            <div className="post-tags-list">
              {post.tags.map((tag) => (
                <Link key={tag} to={`/?tag=${encodeURIComponent(tag)}`} className="post-tag-pill">
                  #{tag}
                </Link>
              ))}
            </div>
          )}
          <h1>{post.title}</h1>
          <p className="post-byline">
            <span>{AUTHOR.name}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={post.date}>{formatDate(post.date)}</time>
            <span aria-hidden="true">·</span>
            <span>{readingMinutes} min read</span>
          </p>
        </header>
      </div>

      <div className={`post-page-layout ${hasSidebar ? 'has-sidebar' : ''}`}>
        {hasSidebar && (
          <aside className="post-sidebar-col">
            <TableOfContents headings={headings} />
          </aside>
        )}

        <article className="post post-content-col">
          <div className="post-body">
            {typeof post.content === 'string'
              ? post.content.split('\n\n').map((paragraph) => (
                  <p key={paragraph}>
                    <InlineText text={paragraph} />
                  </p>
                ))
              : post.content.map((block, index) => (
                  <ContentBlock
                    key={`${block.type}-${index}`}
                    block={block}
                    isFirstMedia={index === firstMediaIndex}
                  />
                ))}
          </div>

          <ShareBar slug={post.slug} title={post.title} />
          <AuthorCard />
          <PostNav current={post} />

          <footer className="post-footer-nav">
            <Link to="/" className="back-link">
              ← All posts
            </Link>
            <button
              type="button"
              className="post-footer-back-to-top"
              onClick={() => window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })}
            >
              ↑ Back to top
            </button>
          </footer>
        </article>
      </div>

      <BackToTop />
    </>
  )
}
