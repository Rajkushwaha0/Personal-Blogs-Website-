export type PostMeta = {
  slug: string
  title: string
  date: string
  excerpt: string
  status: string
  tags: string[]
}

export function readPostSummaries(): PostMeta[]
