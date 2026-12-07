import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function unescapeTs(value) {
  return value.replace(/\\(['"\\])/g, '$1')
}

/**
 * Reads post summaries from src/data/posts/index.ts without compiling TypeScript.
 * Used by the sitemap, prerender plugin and the og-image script, so there is one source of truth.
 */
export function readPostSummaries() {
  const source = readFileSync(resolve(root, 'src/data/posts/index.ts'), 'utf-8')
  const entry =
    /\{\s*slug:\s*'([^']+)',\s*title:\s*'((?:[^'\\]|\\.)*)',\s*date:\s*'([^']+)',\s*excerpt:\s*'((?:[^'\\]|\\.)*)',\s*status:\s*'([^']+)'([\s\S]*?)\n\s*\}/g

  const posts = []
  let match
  while ((match = entry.exec(source)) !== null) {
    const tagsMatch = /tags:\s*\[([^\]]*)\]/.exec(match[6])
    posts.push({
      slug: match[1],
      title: unescapeTs(match[2]),
      date: match[3],
      excerpt: unescapeTs(match[4]),
      status: match[5],
      tags: tagsMatch ? [...tagsMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [],
    })
  }
  return posts
}
