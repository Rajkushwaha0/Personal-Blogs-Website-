import { useMemo, useState } from 'react'
import { highlight } from '../../utils/highlight'

type CodeBlockProps = {
  code: string
  language?: string
  caption?: string
}

export function CodeBlock({ code, language = 'text', caption }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)
  const tokens = useMemo(() => highlight(code, language), [code, language])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <figure className="post-code-wrap">
      <div className="post-code-toolbar">
        <span className="post-code-caption">{caption ?? language}</span>
        <button type="button" className="post-code-copy" onClick={handleCopy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="post-code-block" data-language={language}>
        <code>
          {tokens.map((token, index) =>
            token.kind === 'plain' ? (
              token.text
            ) : (
              <span key={index} className={`tok-${token.kind}`}>
                {token.text}
              </span>
            ),
          )}
        </code>
      </pre>
    </figure>
  )
}
