export const SITE_URL = 'https://rajkushwaha0.github.io/Personal-Blogs-Website-/'

// GitHub Pages serves prerendered post pages from a folder, so the canonical URL has a trailing slash.
export const postUrl = (slug: string) => `${SITE_URL}posts/${slug}/`
export const ogImageUrl = (slug: string) => `${SITE_URL}blog/og/${slug}.jpg`
export const DEFAULT_OG_IMAGE = `${SITE_URL}blog/og/default.jpg`

export const AUTHOR = {
  name: 'Raj Kushwaha',
  role: 'Backend Engineer',
  blurb:
    'I build backend systems for media, AI and messaging workloads: queues, workers, schedulers and the failure handling around them. I write down what broke and what I changed.',
  email: 'rajkush8090@gmail.com',
  linkedin: 'https://www.linkedin.com/in/raj-kushwaha-92611b20a/',
  github: 'https://github.com/Rajkushwaha0',
  leetcode: 'https://leetcode.com/rajkushwaha809/',
} as const

export type SocialLink = {
  id: 'email' | 'linkedin' | 'github' | 'leetcode'
  label: string
  href: string
  external: boolean
}

export const SOCIAL_LINKS: SocialLink[] = [
  { id: 'linkedin', label: 'LinkedIn', href: AUTHOR.linkedin, external: true },
  { id: 'github', label: 'GitHub', href: AUTHOR.github, external: true },
  { id: 'leetcode', label: 'LeetCode', href: AUTHOR.leetcode, external: true },
  { id: 'email', label: 'Email', href: `mailto:${AUTHOR.email}`, external: false },
]
