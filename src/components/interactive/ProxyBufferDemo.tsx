import { useState } from 'react'
import { DemoShell } from './DemoShell'
import { useSimulation } from './useSimulation'

const WORDS = ['The', 'quick', 'brown', 'fox', 'jumps', 'over', 'the', 'lazy', 'dog', 'while', 'tokens', 'stream', 'live.']
const BUFFER_DUMP_AT = 8
const DRIP_INTERVAL = 0.35

type Sim = { t: number; visibleCount: number }

export default function ProxyBufferDemo() {
  const [buffering, setBuffering] = useState(true)
  const [sim, setSim] = useState<Sim>({ t: 0, visibleCount: 0 })
  const finished = sim.visibleCount >= WORDS.length

  const { running, setRunning } = useSimulation(
    (dt) => {
      setSim((prev) => {
        const t = prev.t + dt
        if (buffering) {
          const visibleCount = t >= BUFFER_DUMP_AT ? WORDS.length : 0
          return { t, visibleCount }
        }
        const visibleCount = Math.min(WORDS.length, Math.floor(t / DRIP_INTERVAL) + 1)
        return { t, visibleCount }
      })
    },
    finished,
    80,
    1,
  )

  const reset = (nextBuffering = buffering) => {
    setRunning(false)
    setBuffering(nextBuffering)
    setSim({ t: 0, visibleCount: 0 })
  }

  const shown = WORDS.slice(0, sim.visibleCount).join(' ')
  const pending = WORDS.slice(sim.visibleCount).join(' ')
  const dumped = buffering && sim.visibleCount === WORDS.length

  let status = 'Press Run.'
  if (running || sim.t > 0) {
    if (buffering && !finished) status = `Proxy is holding chunks… ${Math.max(0, BUFFER_DUMP_AT - sim.t).toFixed(1)}s`
    else if (dumped) status = 'Buffer dumped everything at once.'
    else if (!buffering && !finished) status = 'Words arrive one by one.'
    else status = 'Stream finished.'
  }

  return (
    <DemoShell
      title="Why the chat freezes, then dumps"
      goal="Feel the middleman proxy buffering small words into one delayed dump."
      steps={[
        'Leave buffering ON and press Run. Wait — the screen stays empty.',
        'When text finally appears, it arrives all at once.',
        'Turn buffering OFF, Reset, and Run again. Words drip immediately.',
      ]}
      afterSuccess={
        dumped
          ? 'That lump is the “25-second freeze”. Turn buffering off (X-Accel-Buffering: no), Reset, and Run.'
          : finished && !buffering
            ? 'Real-time stream restored. Every hop (proxy, CDN, load balancer) needs the same “don’t buffer” setting.'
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

      <div className="demo-stream-words" aria-live="polite">
        {shown}
        {pending && (
          <span className="pending">
            {shown ? ' ' : ''}
            {pending}
          </span>
        )}
        {!shown && !pending && <span className="pending">…</span>}
      </div>

      <div className="demo-stats">
        <div className="demo-stat">
          <span className="demo-stat-label">Elapsed</span>
          <span className="demo-stat-value">{sim.t.toFixed(1)}s</span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">What you see</span>
          <span className={`demo-stat-value ${dumped ? 'bad' : finished && !buffering ? 'good' : ''}`}>{status}</span>
        </div>
      </div>
    </DemoShell>
  )
}