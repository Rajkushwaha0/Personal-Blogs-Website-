import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readPostSummaries, type PostMeta } from './scripts/posts-meta.mjs'

const BASE = '/Personal-Blogs-Website-/'
const SITE_URL = 'https://rajkushwaha0.github.io/Personal-Blogs-Website-/'

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function postUrl(slug: string) {
  return `${SITE_URL}posts/${slug}/`
}

function publishedPosts(): PostMeta[] {
  return readPostSummaries()
    .filter((post) => post.status === 'published')
    .sort((a, b) => b.date.localeCompare(a.date))
}

function generateSitemapXml(): string {
  const posts = publishedPosts()
  const latestDate = posts[0]?.date ?? new Date().toISOString().split('T')[0]

  const urlsXml = [
    `  <url>\n    <loc>${SITE_URL}</loc>\n    <lastmod>${latestDate}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    ...posts.map(
      (post) =>
        `  <url>\n    <loc>${postUrl(post.slug)}</loc>\n    <lastmod>${post.date}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>`,
    ),
  ].join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`
}

function replaceMeta(html: string, attr: 'name' | 'property', key: string, content: string) {
  const escaped = escapeHtml(content)
  const pattern = new RegExp(`(<meta[^>]*${attr}="${key}"[^>]*content=")[^"]*(")`, 'i')
  if (pattern.test(html)) return html.replace(pattern, `$1${escaped}$2`)
  return html.replace('</head>', `    <meta ${attr}="${key}" content="${escaped}" />\n  </head>`)
}

function renderPostHtml(template: string, post: PostMeta) {
  const title = `${post.title} — Raj's Blogs`
  const url = postUrl(post.slug)
  const image = `${SITE_URL}blog/og/${post.slug}.jpg`

  let html = template
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
  html = replaceMeta(html, 'name', 'description', post.excerpt)
  html = replaceMeta(html, 'property', 'og:title', title)
  html = replaceMeta(html, 'property', 'og:description', post.excerpt)
  html = replaceMeta(html, 'property', 'og:url', url)
  html = replaceMeta(html, 'property', 'og:type', 'article')
  html = replaceMeta(html, 'property', 'og:image', image)
  html = replaceMeta(html, 'name', 'twitter:title', title)
  html = replaceMeta(html, 'name', 'twitter:description', post.excerpt)
  html = replaceMeta(html, 'name', 'twitter:image', image)
  html = html.replace(
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${url}" />`,
  )

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    image,
    datePublished: post.date,
    dateModified: post.date,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    author: {
      '@type': 'Person',
      name: 'Raj Kushwaha',
      jobTitle: 'Backend Engineer',
      url: 'https://www.linkedin.com/in/raj-kushwaha-92611b20a/',
    },
    publisher: { '@type': 'Person', name: 'Raj Kushwaha' },
    keywords: post.tags.join(', '),
  }

  html = html.replace(
    /<script type="application\/ld\+json" id="site-jsonld">[\s\S]*?<\/script>/,
    `<script type="application/ld+json" id="site-jsonld">${JSON.stringify(jsonLd)}</script>`,
  )

  return html
}

function spaFallback(): Plugin {
  return {
    name: 'spa-github-pages-fallback',
    closeBundle() {
      const outDir = resolve(__dirname, 'docs')
      const template = readFileSync(resolve(outDir, 'index.html'), 'utf-8')

      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
      writeFileSync(resolve(outDir, '.nojekyll'), '')

      // Crawlers and link-preview bots read HTML, not a later client-side title update.
      for (const post of publishedPosts()) {
        const dir = resolve(outDir, 'posts', post.slug)
        mkdirSync(dir, { recursive: true })
        writeFileSync(resolve(dir, 'index.html'), renderPostHtml(template, post))
      }

      const sitemapXml = generateSitemapXml()
      writeFileSync(resolve(outDir, 'sitemap.xml'), sitemapXml)
      writeFileSync(resolve(__dirname, 'public/sitemap.xml'), sitemapXml)
    },
  }
}

function autoRedirectRoot(): Plugin {
  return {
    name: 'auto-redirect-root',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/' || req.url === '') {
          res.writeHead(302, { Location: BASE })
          res.end()
          return
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), spaFallback(), autoRedirectRoot()],
  base: BASE,
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
})
