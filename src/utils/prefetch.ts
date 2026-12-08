import { getPostBySlug } from '../api/posts'
import { prefetchDiagram } from '../components/diagrams'
import { prefetchDemo } from '../components/interactive'
import type { DemoId, DiagramId, Post, PostContentBlock } from '../types/post'

/**
 * Session-only post cache (in-memory Map).
 *
 * Freshness rules:
 * - Nothing is written to localStorage / IndexedDB / Cache Storage.
 * - A full page load after deploy pulls new `index.html` + new Vite-hashed chunks,
 *   so blog text and diagrams update. This Map dies with the tab.
 * - Within one tab session, dynamic `import()` returns the already-evaluated module
 *   (normal SPA behavior). Refresh after deploy to see new content.
 */
const postCache = new Map<string, Post>()
const inflight = new Map<string, Promise<Post | null>>()
const warmedAssetKeys = new Set<string>()

function warmPostAssets(post: Post) {
  if (!Array.isArray(post.content)) return

  const diagramIds = new Set<DiagramId>()
  const demoIds = new Set<DemoId>()

  for (const block of post.content as PostContentBlock[]) {
    if (block.type === 'diagram') diagramIds.add(block.id)
    if (block.type === 'interactive') demoIds.add(block.id)
  }

  for (const id of diagramIds) {
    const key = `diagram:${id}`
    if (warmedAssetKeys.has(key)) continue
    warmedAssetKeys.add(key)
    void prefetchDiagram(id).catch(() => {
      warmedAssetKeys.delete(key)
    })
  }

  for (const id of demoIds) {
    const key = `demo:${id}`
    if (warmedAssetKeys.has(key)) continue
    warmedAssetKeys.add(key)
    void prefetchDemo(id).catch(() => {
      warmedAssetKeys.delete(key)
    })
  }
}

/**
 * Prefetch a post's code chunk and data, then warm its diagram/demo chunks.
 * Images are intentionally NOT prefetched: they are large, and the reader may never open the post.
 */
export async function prefetchPost(slug: string): Promise<Post | null> {
  if (postCache.has(slug)) {
    const cached = postCache.get(slug)!
    warmPostAssets(cached)
    return cached
  }

  const existing = inflight.get(slug)
  if (existing) return existing

  const request = getPostBySlug(slug)
    .then((post) => {
      if (post) {
        postCache.set(slug, post)
        warmPostAssets(post)
      }
      return post
    })
    .finally(() => {
      inflight.delete(slug)
    })

  inflight.set(slug, request)
  return request
}

/**
 * Synchronously read from the session prefetch cache if available.
 */
export function getCachedPost(slug: string): Post | null {
  return postCache.get(slug) ?? null
}
