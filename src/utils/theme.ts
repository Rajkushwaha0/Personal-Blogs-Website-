export type ThemeChoice = 'light' | 'dark'

const STORAGE_KEY = 'raj-blog-theme'

export function getStoredTheme(): ThemeChoice | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function getSystemTheme(): ThemeChoice {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function getActiveTheme(): ThemeChoice {
  return getStoredTheme() ?? getSystemTheme()
}

export function applyTheme(theme: ThemeChoice, persist: boolean) {
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = theme === 'dark' ? '#101614' : '#f8f6f1'
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Storage can be blocked (private mode); the choice then lasts for this visit only.
    }
  }
}
