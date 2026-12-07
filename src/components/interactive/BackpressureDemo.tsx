import { useState } from 'react'
import { useSimulation } from './useSimulation'

const STREAM_SECONDS = 45
const BYTES_PER_QUEUED_CHUNK = 170
const HIGH_WATER_MARK = 16 * 1024

type SimState = {
  t: number
  queuedPerConn: number
  tokensDelivered: number
  wastedTokens: number
  closedFraction: number
}

const START: SimState = { t: 0, queuedPerConn: 0, tokensDelivered: 0, wastedTokens: 0, closedFraction: 0 }

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export default function BackpressureDemo() {
  const [producer, setProducer] = useState(80)
  const [consumer, setConsumer] = useState(10)
  const [users, setUsers] = useState(200)
  const [backpressure, setBackpressure] = useState(false)
  const [abort, setAbort] = useState(false)
  const [sim, setSim] = useState<SimState>(START)

  const { running, setRunning } = useSimulation(
    (dt) => {
      setSim((s) => {
        const t = Math.min(STREAM_SECONDS, s.t + dt)
        const step = t - s.t
        const surplus = Math.max(0, producer - consumer)
        const grown = s.queuedPerConn + surplus * BYTES_PER_QUEUED_CHUNK * step
        const queuedPerConn = backpressure ? Math.min(grown, HIGH_WATER_MARK) : grown
        const wastedTokens = abort ? s.wastedTokens : s.wastedTokens + producer * step * users * s.closedFraction
        return {
          ...s,
          t,
          queuedPerConn,
          tokensDelivered: s.tokensDelivered + Math.min(producer, consumer) * step,
          wastedTokens,
        }
      })
    },
    sim.t >= STREAM_SECONDS,
    100,
    3,
  )

  const reset = () => {
    setRunning(false)
    setSim(START)
  }

  const closeTabs = () => setSim((s) => ({ ...s, closedFraction: Math.min(1, s.closedFraction + 0.3) }))

  const totalQueued = sim.queuedPerConn * users * (1 - sim.closedFraction)
  const gaugeMax = 2 * 1024 ** 3
  const gauge = Math.min(100, (totalQueued / gaugeMax) * 100)

  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">Firehose vs straw</div>
          <p className="demo-hint">
            Set how fast the model produces and how fast phones read. Toggle backpressure and AbortController, then
            press Run.
          </p>
        </div>
      </div>

      <div className="demo-controls">
        <label className="demo-range">
          <span>
            LLM output <strong>{producer} tok/s</strong>
          </span>
          <input type="range" min={10} max={150} value={producer} onChange={(e) => setProducer(+e.target.value)} />
        </label>
        <label className="demo-range">
          <span>
            Phone reads <strong>{consumer} tok/s</strong>
          </span>
          <input type="range" min={1} max={150} value={consumer} onChange={(e) => setConsumer(+e.target.value)} />
        </label>
        <label className="demo-range">
          <span>
            Slow users <strong>{users}</strong>
          </span>
          <input type="range" min={1} max={500} value={users} onChange={(e) => setUsers(+e.target.value)} />
        </label>
        <div className="demo-toggles">
          <label className="demo-switch">
            <input type="checkbox" checked={backpressure} onChange={(e) => setBackpressure(e.target.checked)} />
            <span>Backpressure (await 'drain')</span>
          </label>
          <label className="demo-switch">
            <input type="checkbox" checked={abort} onChange={(e) => setAbort(e.target.checked)} />
            <span>AbortController on close</span>
          </label>
        </div>
      </div>

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={() => setRunning(!running)} disabled={sim.t >= STREAM_SECONDS}>
          {running ? 'Pause' : sim.t > 0 ? 'Resume' : 'Run'}
        </button>
        <button type="button" className="demo-btn warn" onClick={closeTabs} disabled={sim.closedFraction >= 1}>
          30% of users close the tab
        </button>
        <button type="button" className="demo-btn ghost" onClick={reset}>
          Reset
        </button>
      </div>

      <div className="demo-stats">
        <div className="demo-stat">
          <span className="demo-stat-label">Stream time</span>
          <span className="demo-stat-value">
            {sim.t.toFixed(1)}s / {STREAM_SECONDS}s
          </span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">Queued per connection</span>
          <span className={`demo-stat-value ${!backpressure && sim.queuedPerConn > HIGH_WATER_MARK ? 'bad' : 'good'}`}>
            {formatBytes(sim.queuedPerConn)}
          </span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">Queued across open sockets</span>
          <span className={`demo-stat-value ${backpressure ? 'good' : 'bad'}`}>{formatBytes(totalQueued)}</span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">Tokens billed for closed tabs</span>
          <span className={`demo-stat-value ${sim.wastedTokens > 0 ? 'bad' : 'good'}`}>
            {Math.round(sim.wastedTokens).toLocaleString()}
          </span>
        </div>
      </div>

      <div className="demo-gauge" aria-hidden="true">
        <div className={`demo-gauge-fill ${backpressure ? 'good' : 'bad'}`} style={{ width: `${Math.max(gauge, 0.5)}%` }} />
      </div>
      <p className="demo-footnote">
        Illustrative model: each queued SSE chunk costs ~{BYTES_PER_QUEUED_CHUNK} bytes including Node's per-write
        object overhead; with backpressure each socket stays near the 16 KB highWaterMark. Real heap growth also
        includes SDK buffers and sockets that are never released.
      </p>
    </div>
  )
}
