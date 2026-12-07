import { Link, Outlet, useLocation } from 'react-router-dom'
import { AUTHOR, SOCIAL_LINKS } from '../data/site'
import { SocialIcon } from './SocialIcon'
import { ThemeToggle } from './ThemeToggle'

export function Layout() {
  const location = useLocation()
  const isHome = location.pathname === '/' || location.pathname === ''

  return (
    <div className="site">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className={`site-header ${isHome ? '' : 'is-compact'}`}>
        <div className="site-header-container">
          <Link to="/" className="site-brand">
            <span className="site-brand-name">Raj’s Blogs</span>
            <span className="site-role">{AUTHOR.role}</span>
          </Link>

          <nav className="site-header-right" aria-label="Profile links">
            <ul className="connect-links">
              {SOCIAL_LINKS.map((link) => (
                <li key={link.id}>
                  <a
                    href={link.href}
                    className="connect-btn"
                    aria-label={link.label}
                    title={link.id === 'email' ? `Email ${AUTHOR.email}` : link.label}
                    {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    <SocialIcon id={link.id} />
                    <span className="connect-label">{link.label}</span>
                  </a>
                </li>
              ))}
            </ul>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main id="main" className="site-main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <p>Raj’s Blogs · notes on designing systems that hold up</p>
        <ul className="footer-links">
          {SOCIAL_LINKS.map((link) => (
            <li key={link.id}>
              <a
                href={link.href}
                {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </footer>
    </div>
  )
}
