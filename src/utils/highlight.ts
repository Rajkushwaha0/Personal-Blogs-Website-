export type TokenKind = 'comment' | 'string' | 'keyword' | 'number' | 'property' | 'function' | 'plain'

export type Token = { kind: TokenKind; text: string }

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'await', 'async',
  'new', 'try', 'catch', 'finally', 'throw', 'import', 'export', 'from', 'class', 'private',
  'public', 'extends', 'type', 'interface', 'of', 'in', 'true', 'false', 'null', 'undefined',
  'continue', 'break', 'this', 'typeof', 'local', 'then', 'end', 'nil', 'and', 'or', 'not',
])

const HIGHLIGHTABLE = new Set(['typescript', 'ts', 'javascript', 'js', 'json', 'lua', 'http'])

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|--[^\n]*)|(`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g

export function highlight(code: string, language = 'text'): Token[] {
  const lang = language.toLowerCase()
  if (!HIGHLIGHTABLE.has(lang)) return [{ kind: 'plain', text: code }]

  const tokens: Token[] = []
  let last = 0
  for (const match of code.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0
    if (index > last) tokens.push({ kind: 'plain', text: code.slice(last, index) })
    const [text, comment, str, num, word] = match

    if (comment) {
      const isLuaComment = comment.startsWith('--')
      tokens.push({ kind: isLuaComment && lang !== 'lua' ? 'plain' : 'comment', text })
    } else if (str) {
      const isKey = lang === 'json' && /^\s*:/.test(code.slice(index + text.length))
      tokens.push({ kind: isKey ? 'property' : 'string', text })
    } else if (num) {
      tokens.push({ kind: 'number', text })
    } else if (word) {
      if (KEYWORDS.has(word) && lang !== 'json' && lang !== 'http') {
        tokens.push({ kind: 'keyword', text })
      } else if (/^\s*\(/.test(code.slice(index + text.length))) {
        tokens.push({ kind: 'function', text })
      } else {
        tokens.push({ kind: 'plain', text })
      }
    }
    last = index + text.length
  }
  if (last < code.length) tokens.push({ kind: 'plain', text: code.slice(last) })
  return tokens
}
