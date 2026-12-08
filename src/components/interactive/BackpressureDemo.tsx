import { useEffect, useMemo, useRef, useState } from 'react'
import { DemoShell } from './DemoShell'
import { InternalLog } from './InternalLog'
import { useSimulation } from './useSimulation'

const STREAM_SECONDS = 45
const BYTES_PER_QUEUED_CHUNK = 170
const HIGH_WATER_MARK = 16 * 1024

type TrafficMode = 'steady' | 'spike'

type Lane = {
  id: string
  label: string
  readSpeed: number
  count: number
  closed: boolean
  queued: number
}

type SimState = {
  t: number
  lanes: Lane[]
  wastedTokens: number
}

function buildLanes(mode: TrafficMode): Lane[] {
  if (mode === 'spike') {
    return [
      { id: 'fast', label: 'Fast Wi‑Fi', readSpeed: 90, count: 40, closed: false, queued: 0 },
      { id: 'slow', label: 'Slow phones', readSpeed: 8, count: 350, closed: false, queued: 0 },
      { id: 'dead', label: 'Almost stalled', readSpeed: 2, count: 110, closed: false, queued: 0 },
    ]
  }
  return [
    { id: 'fast', label: 'Fast Wi‑Fi', readSpeed: 80, count: 30, closed: false, queued: 0 },
    { id: 'slow', label: 'Slow phones', readSpeed: 12, count: 120, closed: false, queued: 0 },
    { id: 'dead', label: 'Almost stalled', readSpeed: 4, count: 50, closed: false, queued: 0 },
  ]
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export default function BackpressureDemo() {
  const [producer, setProducer] = useState(80)
  const [traffic, setTraffic] = useState<TrafficMode>('steady')
  const [backpressure, setBackpressure] = useState(false)
  const [abort, setAbort] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [sim, setSim] = useState<SimState>(() => ({ t: 0, lanes: buildLanes('steady'), wastedTokens: 0 }))
  const [log, setLog] = useState<string[]>(['Press Run — watch LLM write vs phone read vs memory queue internally.'])
  const seen = useRef(new Set<string>())

  const pushLog = (key: string, line: string) => {
    if (seen.current.has(key)) return
    seen.current.add(key)
    setLog((prev) => [line, ...prev].slice(0, 8))
  }

  const openUsers = useMemo(
    () => sim.lanes.reduce((sum, l) => sum + (l.closed ? 0 : l.count), 0),
    [sim.lanes],
  )

  const totalQueued = useMemo(
    () => sim.lanes.reduce((sum, l) => sum + (l.closed ? 0 : l.queued * l.count), 0),
    [sim.lanes],
  )

  const { running, setRunning } = useSimulation(
    (dt) => {
      setSim((s) => {
        const t = Math.min(STREAM_SECONDS, s.t + dt)
        const step = t - s.t
        let wastedTokens = s.wastedTokens
        const lanes = s.lanes.map((lane) => {
          if (lane.closed) {
            if (!abort) wastedTokens += producer * step * lane.count
            return lane
          }
          const surplus = Math.max(0, producer - lane.readSpeed)
          const grown = lane.queued + surplus * BYTES_PER_QUEUED_CHUNK * step
          const queued = backpressure ? Math.min(grown, HIGH_WATER_MARK) : grown
          return { ...lane, queued }
        })
        return { t, lanes, wastedTokens }
      })
    },
    sim.t >= STREAM_SECONDS,
    140,
    1.15,
  )

  useEffect(() => {
    if (sim.t <= 0) return
    pushLog('start', `LLM writing ~${producer} tok/s into ${openUsers} open sockets (${traffic} traffic).`)
    const bucket = Math.floor(sim.t / 8)
    const slow = sim.lanes.find((l) => l.id === 'slow')
    pushLog(
      `tick-${bucket}-${backpressure ? 'bp' : 'raw'}`,
      backpressure
        ? `t≈${sim.t.toFixed(0)}s · backpressure ON — each open lane capped near ${formatBytes(HIGH_WATER_MARK)}; total waiting ${formatBytes(totalQueued)}.`
        : `t≈${sim.t.toFixed(0)}s · no backpressure — slow lane queue ${formatBytes(slow?.queued ?? 0)}/conn · total ${formatBytes(totalQueued)}.`,
    )
    if (sim.lanes.some((l) => l.closed)) {
      pushLog(
        `close-${abort ? 'abort' : 'leak'}`,
        abort
          ? 'Tabs closed — AbortController stopped upstream; billing for closed sockets stays flat.'
          : `Tabs closed but server still generating — wasted tokens now ${Math.round(sim.wastedTokens).toLocaleString()}.`,
      )
    }
    if (sim.t >= STREAM_SECONDS) {
      pushLog('done', `Stream window ended (${STREAM_SECONDS}s). Final waiting memory ${formatBytes(totalQueued)}.`)
    }
  }, [sim, producer, openUsers, traffic, backpressure, totalQueued, abort])

  const reset = (nextTraffic = traffic) => {
    setRunning(false)
    setTraffic(nextTraffic)
    setSim({ t: 0, lanes: buildLanes(nextTraffic), wastedTokens: 0 })
    seen.current = new Set()
    setLog(['Reset. Press Run to see internal producer/consumer decisions.'])
  }

  const closeSlowTabs = () => {
    setSim((s) => ({
      ...s,
      lanes: s.lanes.map((l) => (l.id === 'slow' || l.id === 'dead' ? { ...l, closed: true } : l)),
    }))
    pushLog('user-close', 'User closed slow/stalled tabs — watch whether billing stops.')
  }

  const gaugeMax = 2 * 1024 ** 3
  const gauge = Math.min(100, (totalQueued / gaugeMax) * 100)
  const sawGrowth = sim.t > 4
  const anyClosed = sim.lanes.some((l) => l.closed)

  const afterSuccess = !backpressure && sawGrowth
    ? 'Slow lanes are filling unbounded memory. Turn on “Wait for the phone”, Reset, Run again.'
    : backpressure && sawGrowth && !abort
      ? 'Each open lane stays near the high-water mark. Next: close slow tabs, then enable Stop billing.'
      : abort && anyClosed
        ? 'Closed tabs no longer burn tokens. That is the ghost-tab fix.'
        : undefined

  const laneMax = Math.max(...sim.lanes.map((l) => l.queued), HIGH_WATER_MARK)

  return (
    <DemoShell
      title="Firehose vs straw"
      goal="See per-connection queues under steady vs spike traffic — and stop paying for tabs people already closed."
      steps={[
        'Leave Steady traffic. Press Run and watch each lane’s queue.',
        'Turn on “Wait for the phone”, Reset, Run again.',
        'Try Spike traffic, then close slow tabs with/without Stop billing.',
      ]}
      afterSuccess={afterSuccess}
      footnote={`Each queued chunk costs ~${BYTES_PER_QUEUED_CHUNK} bytes of overhead. With backpressure each open socket stays near the 16 KB high-water mark.`}
    >
      <div className="demo-segmented" role="radiogroup" aria-label="Traffic mode">
        <button
          type="button"
          role="radio"
          aria-checked={traffic === 'steady'}
          className={traffic === 'steady' ? 'active' : ''}
          onClick={() => reset('steady')}
        >
          Steady traffic
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={traffic === 'spike'}
          className={traffic === 'spike' ? 'active' : ''}
          onClick={() => reset('spike')}
        >
          Spike traffic
        </button>
      </div>

      <div className="demo-chips">
        <button type="button" className={`demo-chip ${showAdvanced ? 'active' : ''}`} onClick={() => setShowAdvanced((v) => !v)}>
          {showAdvanced ? 'Hide AI speed' : 'AI write speed'}
        </button>
      </div>

      {showAdvanced && (
        <label className="demo-range">
          <span>
            AI writes ~<strong>{producer}</strong> words/sec (tok/s)
          </span>
          <input type="range" min={10} max={150} value={producer} onChange={(e) => setProducer(+e.target.value)} />
        </label>
      )}

      <div className="demo-toggles">
        <label className="demo-switch">
          <input type="checkbox" checked={backpressure} onChange={(e) => setBackpressure(e.target.checked)} />
          <span>Wait for the phone (backpressure)</span>
        </label>
        <label className="demo-switch">
          <input type="checkbox" checked={abort} onChange={(e) => setAbort(e.target.checked)} />
          <span>Stop billing when tab closes</span>
        </label>
      </div>

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={() => setRunning(!running)} disabled={sim.t >= STREAM_SECONDS}>
          {running ? 'Pause' : sim.t > 0 ? 'Resume' : 'Run'}
        </button>
        <button type="button" className="demo-btn warn" onClick={closeSlowTabs} disabled={anyClosed}>
          Close slow / stalled tabs
        </button>
        <button type="button" className="demo-btn ghost" onClick={() => reset()}>
          Reset
        </button>
      </div>

      <div className="demo-guts">
        <div className="demo-gut">
          <span className="demo-gut-label">Open sockets</span>
          <span className="demo-gut-value">{openUsers}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Memory waiting</span>
          <span className={`demo-gut-value ${backpressure ? 'good' : totalQueued > HIGH_WATER_MARK * 50 ? 'bad' : ''}`}>
            {formatBytes(totalQueued)}
          </span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Stream time</span>
          <span className="demo-gut-value">
            {sim.t.toFixed(0)}s
          </span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Billed after close</span>
          <span className={`demo-gut-value ${sim.wastedTokens > 0 ? 'bad' : 'good'}`}>
            {Math.round(sim.wastedTokens).toLocaleString()}
          </span>
        </div>
      </div>

      <div className="demo-lanes" aria-label="Connection lanes">
        {sim.lanes.map((lane) => (
          <div key={lane.id} className="demo-lane">
            <span className="demo-lane-name">
              {lane.label}
              {lane.closed ? ' · closed' : ` · ×${lane.count}`}
            </span>
            <div className="demo-lane-track">
              <div
                className={`demo-lane-fill ${lane.closed ? '' : !backpressure && lane.queued > HIGH_WATER_MARK ? 'bad' : 'good'}`}
                style={{ width: `${Math.max(2, (lane.queued / laneMax) * 100)}%` }}
              />
            </div>
            <span className="demo-lane-meta">
              {lane.closed ? '—' : formatBytes(lane.queued)}
              {!lane.closed && ` · read ${lane.readSpeed}/s`}
            </span>
          </div>
        ))}
      </div>

      <div className="demo-gauge" aria-hidden="true">
        <div className={`demo-gauge-fill ${backpressure ? 'good' : 'bad'}`} style={{ width: `${Math.max(gauge, 0.5)}%` }} />
      </div>

      <InternalLog lines={log} ok={sim.t >= STREAM_SECONDS} />
    </DemoShell>
  )
}
