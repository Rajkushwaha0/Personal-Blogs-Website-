import { AUTHOR, SOCIAL_LINKS } from '../data/site'
import { SocialIcon } from './SocialIcon'

export function AuthorCard() {
  return (
    <aside className="author-card" aria-label="About the author">
      <div className="author-avatar" aria-hidden="true">
        R
      </div>
      <div className="author-body">
        <div className="author-name">
          {AUTHOR.name} <span>· {AUTHOR.role}</span>
        </div>
        <p>{AUTHOR.blurb}</p>
        <ul className="author-links">
          {SOCIAL_LINKS.map((link) => (
            <li key={link.id}>
              <a
                href={link.href}
                {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <SocialIcon id={link.id} />
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}
