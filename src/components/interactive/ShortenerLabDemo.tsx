import { useState } from 'react'
import { DemoShell } from './DemoShell'

type Strategy = 'hash' | 'id'

const SAMPLE = 'https://shop.com/sale?c=ig'

const BASE62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

type Base62Step = { before: number; remainder: number; char: string; after: number }

type HashAttempt = {
  label: string
  code: string
  status: 'same-url' | 'collision' | 'saved'
}

function toBase62Detailed(n: number): { code: string; steps: Base62Step[] } {
  if (n <= 0) return { code: '0', steps: [] }
  let x = Math.floor(n)
  const steps: Base62Step[] = []
  let code = ''
  while (x > 0) {
    const remainder = x % 62
    const char = BASE62[remainder] ?? '?'
    const after = Math.floor(x / 62)
    steps.push({ before: x, remainder, char, after })
    code = char + code
    x = after
  }
  return { code, steps }
}

function bytesToCode(bytes: Uint8Array, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    const b = bytes[i % bytes.length] ?? 0
    out += BASE62[b % 62]
  }
  return out
}

async function sha256Bytes(text: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return new Uint8Array(digest)
}

type RunResult = {
  shortUrl: string
  shortCode: string
  summary: string
  hashAttempts?: HashAttempt[]
  base62Steps?: Base62Step[]
  idUsed?: number
}

export default function ShortenerLabDemo() {
  const [url, setUrl] = useState(SAMPLE)
  const [strategy, setStrategy] = useState<Strategy>('id')
  const [numericId, setNumericId] = useState('11157')
  /** Demo DB: one row already stored under first hash of the sample-like flow */
  const [scenario, setScenario] = useState<'free' | 'collision' | 'same-url'>('collision')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RunResult | null>(null)

  const run = async () => {
    const longUrl = url.trim() || SAMPLE
    setBusy(true)
    try {
      if (strategy === 'hash') {
        const attempts: HashAttempt[] = []
        const firstBytes = await sha256Bytes(longUrl)
        const firstCode = bytesToCode(firstBytes, 7)

        if (scenario === 'free') {
          attempts.push({ label: 'Try 1', code: firstCode, status: 'saved' })
          setResult({
            shortCode: firstCode,
            shortUrl: `https://lnk.ly/${firstCode}`,
            summary: 'Code was free. Saved on first try.',
            hashAttempts: attempts,
          })
          return
        }

        if (scenario === 'same-url') {
          // Pretend DB already has this exact mapping.
          attempts.push({ label: 'Try 1', code: firstCode, status: 'same-url' })
          setResult({
            shortCode: firstCode,
            shortUrl: `https://lnk.ly/${firstCode}`,
            summary: 'Code exists and points at the same long URL → return the old short link. Do not salt.',
            hashAttempts: attempts,
          })
          return
        }

        // collision: first code taken by a *different* URL → salt and retry
        attempts.push({ label: 'Try 1', code: firstCode, status: 'collision' })
        const retryBytes = await sha256Bytes(`${longUrl}#1`)
        const retryCode = bytesToCode(retryBytes, 7)
        attempts.push({ label: 'Try 2 (salted)', code: retryCode, status: 'saved' })
        setResult({
          shortCode: retryCode,
          shortUrl: `https://lnk.ly/${retryCode}`,
          summary: 'Code was taken by a different URL → real collision. Salt, hash again, save the free code.',
          hashAttempts: attempts,
        })
        return
      }

      const parsed = Number(String(numericId).replace(/[^\d]/g, ''))
      const id = Number.isFinite(parsed) && parsed > 0 ? parsed : 11157
      const { code, steps } = toBase62Detailed(id)
      setResult({
        shortCode: code,
        shortUrl: `https://lnk.ly/${code}`,
        summary:
          'If the ID is unique, the short code is unique. Base62 only changes how we write the number (length grows with the ID).',
        idUsed: id,
        base62Steps: steps,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <DemoShell
      title="Short code lab"
      goal="Compare Hash + collision vs Unique ID + Base62. For hash, switch the DB scenario."
      steps={[
        'Keep or edit the long URL.',
        'Hash: pick Free / Same URL / Collision, then Generate.',
        'ID: try 11157 → see 2TX, then try a bigger ID.',
      ]}
      afterSuccess={result?.summary}
      footnote="Lab uses a tiny fake DB for hash scenarios. Production: unique index, re-read after insert races, and click events on every redirect (not only cache misses)."
    >
      <label className="demo-field wide">
        Long URL
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={SAMPLE}
          spellCheck={false}
        />
      </label>

      <div className="demo-segmented" role="radiogroup" aria-label="Method">
        <button
          type="button"
          role="radio"
          aria-checked={strategy === 'hash'}
          className={strategy === 'hash' ? 'active' : ''}
          onClick={() => {
            setStrategy('hash')
            setResult(null)
          }}
        >
          Hash + collision
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={strategy === 'id'}
          className={strategy === 'id' ? 'active' : ''}
          onClick={() => {
            setStrategy('id')
            setResult(null)
          }}
        >
          ID + Base62
        </button>
      </div>

      <div className="demo-controls">
        {strategy === 'id' ? (
          <label className="demo-field">
            Unique ID
            <input
              value={numericId}
              onChange={(e) => setNumericId(e.target.value)}
              inputMode="numeric"
              spellCheck={false}
            />
          </label>
        ) : (
          <div className="demo-segmented small" role="radiogroup" aria-label="Hash scenario">
            {(
              [
                ['free', 'Free'],
                ['same-url', 'Same URL'],
                ['collision', 'Collision'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={scenario === key}
                className={scenario === key ? 'active' : ''}
                onClick={() => {
                  setScenario(key)
                  setResult(null)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={() => void run()} disabled={busy}>
          {busy ? 'Working…' : 'Generate'}
        </button>
        <button
          type="button"
          className="demo-btn ghost"
          onClick={() => {
            setUrl(SAMPLE)
            setStrategy('id')
            setNumericId('11157')
            setScenario('collision')
            setResult(null)
          }}
        >
          Reset
        </button>
        {strategy === 'id' && (
          <>
            <button type="button" className="demo-btn ghost" onClick={() => setNumericId('11157')}>
              ID 11157
            </button>
            <button
              type="button"
              className="demo-btn ghost"
              onClick={() => setNumericId('2009215674938')}
            >
              Bigger ID
            </button>
          </>
        )}
      </div>

      {result && (
        <div className="otp-panels otp-panels-2" style={{ marginTop: '0.85rem' }}>
          <section className="otp-panel">
            <h4>Result</h4>
            <p className="otp-inbox">
              <code>{result.shortUrl}</code>
            </p>
            <ul className="otp-limits">
              <li>
                <strong>Code</strong>
                <span>
                  <code>{result.shortCode}</code>
                </span>
              </li>
              {result.idUsed != null && (
                <li>
                  <strong>ID</strong>
                  <span>
                    <code>{result.idUsed}</code>
                  </span>
                </li>
              )}
            </ul>
          </section>

          <section className="otp-panel">
            {result.hashAttempts && (
              <>
                <h4>What the DB saw</h4>
                <ul className="otp-challenges">
                  {result.hashAttempts.map((a) => (
                    <li
                      key={`${a.label}-${a.code}`}
                      className={
                        a.status === 'saved'
                          ? 'tone-consumed'
                          : a.status === 'same-url'
                            ? 'tone-active'
                            : 'tone-locked'
                      }
                    >
                      <code>
                        {a.label}: {a.code}
                      </code>
                      <span>
                        {a.status === 'saved' && 'FREE → save'}
                        {a.status === 'same-url' && 'SAME URL → return existing'}
                        {a.status === 'collision' && 'OTHER URL → collision, retry'}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.base62Steps && (
              <>
                <h4>Base62 steps</h4>
                <ul className="otp-challenges">
                  {result.base62Steps.map((s, i) => (
                    <li key={`${s.before}-${i}`} className="tone-active">
                      <code>
                        {s.before} ÷ 62 → {s.remainder} = {s.char}
                      </code>
                      <span>next {s.after}</span>
                    </li>
                  ))}
                </ul>
                <p className="otp-empty">
                  Read remainders last → first → <code>{result.shortCode}</code>
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </DemoShell>
  )
}
