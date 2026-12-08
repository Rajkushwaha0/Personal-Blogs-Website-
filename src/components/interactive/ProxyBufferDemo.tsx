import { useEffect, useRef, useState } from 'react'
import { DemoShell } from './DemoShell'
import { QueueViz } from './QueueViz'
import { useSimulation } from './useSimulation'

const WORDS = ['The', 'quick', 'brown', 'fox', 'jumps', 'over', 'the', 'lazy', 'dog', 'while', 'tokens', 'stream', 'live.']
const BUFFER_DUMP_AT = 12
const DRIP_INTERVAL = 0.55

type Sim = { t: number; produced: number; visibleCount: number; heldByProxy: number }

export default function ProxyBufferDemo() {
  const [buffering, setBuffering] = useState(true)
  const [sim, setSim] = useState<Sim>({ t: 0, produced: 0, visibleCount: 0, heldByProxy: 0 })
  const [log, setLog] = useState<string[]>([
    'Press Run. Watch three actors: LLM (writes words), Proxy (middleman), Browser (what you see).',
  ])
  const lastLogKey = useRef('')

  const finished = sim.visibleCount >= WORDS.length
  const llmDone = sim.produced >= WORDS.length

  const pushLog = (key: string, line: string) => {
    if (lastLogKey.current === key) return
    lastLogKey.current = key
    setLog((prev) => [line, ...prev].slice(0, 7))
  }

  const { running, setRunning } = useSimulation(
    (dt) => {
      setSim((prev) => {
        const t = prev.t + dt
        if (buffering) {
          // LLM keeps producing into the proxy; browser sees nothing until dump
          const produced = Math.min(WORDS.length, Math.floor(t / DRIP_INTERVAL) + 1)
          if (t < BUFFER_DUMP_AT) {
            return { t, produced, visibleCount: 0, heldByProxy: produced }
          }
          return { t, produced: WORDS.length, visibleCount: WORDS.length, heldByProxy: 0 }
        }
        const visibleCount = Math.min(WORDS.length, Math.floor(t / DRIP_INTERVAL) + 1)
        return { t, produced: visibleCount, visibleCount, heldByProxy: 0 }
      })
    },
    finished,
    120,
    0.7,
  )

  useEffect(() => {
    if (sim.t === 0 && !running) return

    if (buffering) {
      if (!finished && sim.produced > 0) {
        const nextWord = WORDS[sim.produced - 1]
        pushLog(
          `hold-${sim.produced}`,
          `LLM sent “${nextWord}” → Proxy held it (browser still blank). Held: ${sim.heldByProxy} word${sim.heldByProxy === 1 ? '' : 's'}.`,
        )
      }
      if (!finished && sim.t > 0 && sim.produced === 0) {
        pushLog('start-buf', 'LLM started. Proxy buffering ON — browser is waiting, screen empty.')
      }
      if (finished && sim.t >= BUFFER_DUMP_AT) {
        pushLog('dump', `Proxy dumped all ${WORDS.length} words at once → browser finally paints the full reply.`)
      }
    } else {
      if (sim.visibleCount > 0 && !finished) {
        const word = WORDS[sim.visibleCount - 1]
        pushLog(
          `drip-${sim.visibleCount}`,
          `LLM sent “${word}” → Proxy passed it through → Browser shows it now.`,
        )
      }
      if (finished) {
        pushLog('done-drip', 'Stream finished. Browser saw each word as the LLM wrote it.')
      }
    }
  }, [sim, buffering, finished, running])

  const reset = (nextBuffering = buffering) => {
    setRunning(false)
    setBuffering(nextBuffering)
    setSim({ t: 0, produced: 0, visibleCount: 0, heldByProxy: 0 })
    lastLogKey.current = ''
    setLog([
      nextBuffering
        ? 'Buffering ON. Press Run — LLM will write, but the browser stays empty until the proxy dumps.'
        : 'Buffering OFF. Press Run — each LLM word should appear in the browser immediately.',
    ])
  }

  const shown = WORDS.slice(0, sim.visibleCount).join(' ')
  const pending = WORDS.slice(sim.visibleCount).join(' ')
  const dumped = buffering && finished
  const browserWaiting = buffering && !finished && running

  return (
    <DemoShell
      title="Why the chat freezes, then dumps"
      goal="See three roles: LLM writes words, Proxy may hold them, Browser only shows what the proxy releases."
      steps={[
        'Leave buffering ON. Press Run and read the log — browser stays empty while LLM keeps writing.',
        'When the proxy dumps, the whole reply appears at once.',
        'Turn buffering OFF, Reset, Run again — each word reaches the browser immediately.',
      ]}
      afterSuccess={
        dumped
          ? 'That lump is the freeze. Turn buffering OFF (X-Accel-Buffering: no), Reset, Run again.'
          : finished && !buffering
            ? 'Real-time restored. Every hop (proxy, CDN, load balancer) needs the same “don’t buffer” setting.'
            : undefined
      }
    >
      <div className="demo-toggles">
        <label className="demo-switch">
          <input type="checkbox" checked={buffering} onChange={(e) => reset(e.target.checked)} />
          <span>Proxy buffering ON (middleman holds small chunks)</span>
        </label>
      </div>

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={() => setRunning(!running)} disabled={finished}>
          {running ? 'Pause' : sim.t > 0 ? 'Resume' : 'Run'}
        </button>
        <button type="button" className="demo-btn ghost" onClick={() => reset()}>
          Reset
        </button>
      </div>

      <div className="demo-guts">
        <div className="demo-gut">
          <span className="demo-gut-label">LLM wrote</span>
          <span className="demo-gut-value">
            {sim.produced}/{WORDS.length}
          </span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Held by proxy</span>
          <span className={`demo-gut-value ${sim.heldByProxy > 0 ? 'bad' : 'good'}`}>{sim.heldByProxy}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Browser shows</span>
          <span className={`demo-gut-value ${browserWaiting ? 'bad' : finished ? 'good' : ''}`}>
            {sim.visibleCount}/{WORDS.length}
          </span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Elapsed</span>
          <span className="demo-gut-value">{sim.t.toFixed(1)}s</span>
        </div>
      </div>

      <div className="demo-queue-lanes">
        <div className="demo-queue-box">
          <h4>LLM</h4>
          <p>
            {sim.t === 0 && !running
              ? 'Idle — press Run.'
              : llmDone
                ? 'Finished generating all words.'
                : `Writing word ${Math.min(sim.produced + 1, WORDS.length)}…`}
          </p>
        </div>
        <div className="demo-queue-box">
          <h4>Proxy (middleman)</h4>
          <p>
            {!buffering
              ? 'Passing each word through immediately.'
              : finished
                ? 'Dumped the held buffer to the browser.'
                : sim.heldByProxy > 0
                  ? `Holding ${sim.heldByProxy} word(s). Browser gets nothing yet.`
                  : 'Waiting for LLM chunks to hold…'}
          </p>
        </div>
      </div>

      <div className="demo-queue-row">
        <QueueViz
          title="Held in proxy"
          items={WORDS.slice(0, sim.heldByProxy)}
          maxVisible={5}
          emptyLabel="Proxy buffer empty"
          tone={sim.heldByProxy > 0 ? 'dlq' : 'default'}
        />
        <QueueViz
          title="Shown in browser"
          items={WORDS.slice(0, sim.visibleCount)}
          maxVisible={5}
          emptyLabel="Browser still empty"
          tone="active"
        />
      </div>

      <div className="demo-queue-box" style={{ marginTop: 0 }}>
        <h4>Browser (what you see)</h4>
        <p>
          {browserWaiting
            ? `Waiting… chat looks frozen (${Math.max(0, BUFFER_DUMP_AT - sim.t).toFixed(1)}s until dump).`
            : finished
              ? buffering
                ? 'Got the whole reply in one dump.'
                : 'Saw the reply drip in live.'
              : sim.visibleCount > 0
                ? 'Painting words as they arrive.'
                : 'Empty — waiting for the first released word.'}
        </p>
      </div>

      <div className="demo-stream-words" aria-live="polite">
        {shown}
        {pending && (
          <span className="pending">
            {shown ? ' ' : ''}
            {pending}
          </span>
        )}
        {!shown && !pending && <span className="pending">{browserWaiting ? '(browser still empty…)' : '…'}</span>}
      </div>

      <div className="demo-log" aria-live="polite">
        {log.map((line, index) => (
          <div key={`${index}-${line}`} className={`demo-log-line ${finished && index === 0 ? 'ok' : ''}`}>
            {line}
          </div>
        ))}
      </div>
    </DemoShell>
  )
}
