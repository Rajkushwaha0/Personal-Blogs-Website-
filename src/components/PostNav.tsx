import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { postSummaries } from '../data/posts'
import type { PostSummary } from '../types/post'
import { prefetchPost } from '../utils/prefetch'

type PostNavProps = {
  current: PostSummary
}

export function PostNav({ current }: PostNavProps) {
  const { newer, older, related } = useMemo(() => {
    const published = postSummaries
      .filter((p) => p.status === 'published')
      .sort((a, b) => b.date.localeCompare(a.date))
    const index = published.findIndex((p) => p.slug === current.slug)
    const newer = index > 0 ? published[index - 1] : null
    const older = index >= 0 && index < published.length - 1 ? published[index + 1] : null

    const tags = new Set(current.tags ?? [])
    const related = published
      .filter((p) => p.slug !== current.slug && p.slug !== newer?.slug && p.slug !== older?.slug)
      .map((p) => ({ post: p, score: (p.tags ?? []).filter((t) => tags.has(t)).length }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((entry) => entry.post)

    return { newer, older, related }
  }, [current])

  const warm = (slug: string) => () => {
    void prefetchPost(slug)
  }

  return (
    <nav className="post-nav" aria-label="More posts">
      {(older || newer) && (
        <div className="post-nav-pair">
          {older ? (
            <Link to={`/posts/${older.slug}`} className="post-nav-link" rel="prev" onMouseEnter={warm(older.slug)} onFocus={warm(older.slug)}>
              <span className="post-nav-dir">← Older</span>
              <span className="post-nav-title">{older.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {newer ? (
            <Link to={`/posts/${newer.slug}`} className="post-nav-link is-next" rel="next" onMouseEnter={warm(newer.slug)} onFocus={warm(newer.slug)}>
              <span className="post-nav-dir">Newer →</span>
              <span className="post-nav-title">{newer.title}</span>
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}

      {related.length > 0 && (
        <div className="post-related">
          <h2>Related reading</h2>
          <ul>
            {related.map((post) => (
              <li key={post.slug}>
                <Link to={`/posts/${post.slug}`} onMouseEnter={warm(post.slug)} onFocus={warm(post.slug)}>
                  {post.title}
                </Link>
                <p>{post.excerpt}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  )
}
