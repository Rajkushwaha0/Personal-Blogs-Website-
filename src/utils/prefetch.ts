import { getPostBySlug } from '../api/posts'
import type { Post } from '../types/post'

const postCache = new Map<string, Post>()
const pendingPrefetches = new Set<string>()

/**
 * Prefetch a post's code chunk and data. Images are intentionally NOT prefetched:
 * they are large, and the reader may never open the post.
 */
export async function prefetchPost(slug: string): Promise<Post | null> {
  if (postCache.has(slug)) {
    return postCache.get(slug)!
  }

  if (pendingPrefetches.has(slug)) {
    return null
  }

  pendingPrefetches.add(slug)

  try {
    const post = await getPostBySlug(slug)
    if (post) {
      postCache.set(slug, post)
    }
    return post
  } finally {
    pendingPrefetches.delete(slug)
  }
}

/**
 * Synchronously read from the prefetch cache if available.
 */
export function getCachedPost(slug: string): Post | null {
  return postCache.get(slug) ?? null
}
