/**
 * Curated blog tags (keep this list short and stable).
 * Prefer these over one-off tech names (redis, sqs, lambda, otp, …).
 */
export const BLOG_TAGS = [
  'system-design',
  'architecture',
  'distributed-systems',
  'design-patterns',
  'caching',
  'queues',
  'databases',
  'aws',
  'auth',
  'security',
  'observability',
  'ai',
  'pipelines',
  'media',
  'realtime',
  'concurrency',
  'interview',
  'meta',
] as const

export type BlogTag = (typeof BLOG_TAGS)[number]

const TAG_ORDER = new Map(BLOG_TAGS.map((tag, index) => [tag, index]))

/** Sort filter chips: curated order first, unknowns last (A–Z). */
export function sortBlogTags(tags: string[]): string[] {
  return [...tags].sort((a, b) => {
    const ai = TAG_ORDER.get(a as BlogTag)
    const bi = TAG_ORDER.get(b as BlogTag)
    if (ai != null && bi != null) return ai - bi
    if (ai != null) return -1
    if (bi != null) return 1
    return a.localeCompare(b)
  })
}
