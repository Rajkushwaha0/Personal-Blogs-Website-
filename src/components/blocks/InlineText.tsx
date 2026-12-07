import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * Tiny inline formatter for post text:
 *   `code`, **bold**, and [label](/posts/slug) or [label](https://…) links.
 * Internal links ("/…") use the router so navigation stays client-side.
 */
const TOKEN = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g
const LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/

export function InlineText({ text }: { text: string }): ReactNode {
  return text.split(TOKEN).map((part, index) => {
    if (part.length > 1 && part.startsWith('`') && part.endsWith('`')) {
      return <code key={index}>{part.slice(1, -1)}</code>
    }
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    const link = LINK.exec(part)
    if (link) {
      const [, label, href] = link
      if (href.startsWith('/')) {
        return (
          <Link key={index} to={href}>
            {label}
          </Link>
        )
      }
      const isMail = href.startsWith('mailto:')
      return (
        <a key={index} href={href} {...(isMail ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
          {label}
        </a>
      )
    }
    return part
  })
}
