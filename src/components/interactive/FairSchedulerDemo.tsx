import { useMemo, useState } from 'react'
import { useSimulation } from './useSimulation'

type Strategy = 'naive' | 'fifo' | 'round-robin'

type Campaign = { id: string; label: string; total: number; arrival: number }

const JOB_SECONDS = 4.5
const PROVIDER_LIMIT = 30
const NAIVE_PER_CAMPAIGN = 6

const CAMPAIGNS: Campaign[] = [
  { id: 'A', label: 'User A · 186 images', total: 186, arrival: 0 },
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `O${i}`,
    label: 'Others',
    total: 30,
    arrival: 1 + i,
  })),
  { id: 'B', label: 'User B · 6 images', total: 6, arrival: 5 },
  { id: 'C', label: 'User C · 6 images', total: 6, arrival: 10 },
]

type Running = { campaign: string; endsAt: number }

type State = {
  t: number
  done: Record<string, number>
  dispatched: Record<string, number>
  running: Running[]
  finishedAt: Record<string, number>
  rejected: number
  cursor: number
}

function initialState(): State {
  const zero = Object.fromEntries(CAMPAIGNS.map((c) => [c.id, 0]))
  return { t: 0, done: { ...zero }, dispatched: { ...zero }, running: [], finishedAt: {}, rejected: 0, cursor: 0 }
}

function step(s: State, dt: number, strategy: Strategy, cap: number): State {
  const t = s.t + dt
  const done = { ...s.done }
  const dispatched = { ...s.dispatched }
  const finishedAt = { ...s.finishedAt }
  let rejected = s.rejected
  let cursor = s.cursor

  const running = s.running.filter((job) => {
    if (job.endsAt <= t) {
      done[job.campaign] += 1
      const campaign = CAMPAIGNS.find((c) => c.id === job.campaign)!
      if (done[job.campaign] === campaign.total) finishedAt[job.campaign] = t
      return false
    }
    return true
  })

  const active = CAMPAIGNS.filter((c) => c.arrival <= t && dispatched[c.id] < c.total)

  if (strategy === 'naive') {
    for (const c of active) {
      const mine = running.filter((r) => r.campaign === c.id).length
      const want = Math.min(NAIVE_PER_CAMPAIGN - mine, c.total - dispatched[c.id])
      for (let i = 0; i < want; i++) {
        if (running.length < PROVIDER_LIMIT) {
          running.push({ campaign: c.id, endsAt: t + JOB_SECONDS })
          dispatched[c.id] += 1
        } else {
          rejected += 1
        }
      }
    }
  } else if (strategy === 'fifo') {
    for (const c of [...active].sort((a, b) => a.arrival - b.arrival)) {
      while (running.length < cap && dispatched[c.id] < c.total) {
        running.push({ campaign: c.id, endsAt: t + JOB_SECONDS })
        dispatched[c.id] += 1
      }
    }
  } else {
    let pending = active.filter((c) => dispatched[c.id] < c.total)
    while (running.length < cap && pending.length > 0) {
      const c = pending[cursor % pending.length]
      running.push({ campaign: c.id, endsAt: t + JOB_SECONDS })
      dispatched[c.id] += 1
      cursor += 1
      pending = pending.filter((p) => dispatched[p.id] < p.total)
    }
  }

  return { t, done, dispatched, running, finishedAt, rejected, cursor }
}

const STRATEGY_LABELS: Record<Strategy, string> = {
  naive: 'V1: 6 parallel per campaign',
  fifo: 'Global queue · FIFO',
  'round-robin': 'Global queue · round-robin',
}

export default function FairSchedulerDemo() {
  const [strategy, setStrategy] = useState<Strategy>('naive')
  const [cap, setCap] = useState(24)
  const [state, setState] = useState<State>(initialState)

  const allDone = CAMPAIGNS.every((c) => state.done[c.id] === c.total)

  const { running, setRunning } = useSimulation(
    (dt) => setState((s) => step(s, dt, strategy, cap)),
    allDone || state.t > 900,
    100,
    10,
  )

  const reset = (nextStrategy = strategy) => {
    setRunning(false)
    setStrategy(nextStrategy)
    setState(initialState())
  }

  const others = useMemo(() => {
    const ids = CAMPAIGNS.filter((c) => c.label === 'Others')
    const total = ids.reduce((sum, c) => sum + c.total, 0)
    const done = ids.reduce((sum, c) => sum + state.done[c.id], 0)
    return { total, done }
  }, [state.done])

  const rows = [
    { key: 'A', label: 'User A · 186 images', done: state.done.A, total: 186, finished: state.finishedAt.A },
    { key: 'B', label: 'User B · 6 images (arrives 5s)', done: state.done.B, total: 6, finished: state.finishedAt.B },
    { key: 'C', label: 'User C · 6 images (arrives 10s)', done: state.done.C, total: 6, finished: state.finishedAt.C },
    { key: 'O', label: '12 other campaigns · 30 each', done: others.done, total: others.total, finished: undefined },
  ]

  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">Who gets served next?</div>
          <p className="demo-hint">
            15 campaigns hit an AI provider that allows {PROVIDER_LIMIT} requests in flight. Each image takes{' '}
            {JOB_SECONDS}s. Compare the three designs.
          </p>
        </div>
      </div>

      <div className="demo-segmented" role="radiogroup" aria-label="Scheduling strategy">
        {(Object.keys(STRATEGY_LABELS) as Strategy[]).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={strategy === s}
            className={strategy === s ? 'active' : ''}
            onClick={() => reset(s)}
          >
            {STRATEGY_LABELS[s]}
          </button>
        ))}
      </div>

      {strategy !== 'naive' && (
        <label className="demo-range">
          <span>
            Global concurrency cap <strong>{cap}</strong> (provider limit {PROVIDER_LIMIT})
          </span>
          <input
            type="range"
            min={4}
            max={PROVIDER_LIMIT}
            value={cap}
            onChange={(e) => {
              setCap(+e.target.value)
              reset()
            }}
          />
        </label>
      )}

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={() => setRunning(!running)} disabled={allDone}>
          {running ? 'Pause' : state.t > 0 ? 'Resume' : 'Run'}
        </button>
        <button type="button" className="demo-btn ghost" onClick={() => reset()}>
          Reset
        </button>
      </div>

      <div className="demo-bars">
        {rows.map((row) => (
          <div key={row.key} className="demo-bar-row">
            <div className="demo-bar-label">
              <span>{row.label}</span>
              <span>
                {row.done}/{row.total}
                {row.finished !== undefined && ` · done at ${row.finished.toFixed(0)}s`}
              </span>
            </div>
            <div className="demo-bar">
              <div className={`demo-bar-fill key-${row.key}`} style={{ width: `${(row.done / row.total) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="demo-stats">
        <div className="demo-stat">
          <span className="demo-stat-label">Simulated time</span>
          <span className="demo-stat-value">{state.t.toFixed(0)}s</span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">In flight now</span>
          <span className="demo-stat-value">
            {state.running.length}/{PROVIDER_LIMIT}
          </span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">HTTP 429 rejections</span>
          <span className={`demo-stat-value ${state.rejected > 0 ? 'bad' : 'good'}`}>
            {state.rejected.toLocaleString()}
          </span>
        </div>
      </div>
      {strategy === 'naive' && (
        <p className="demo-footnote">
          V1 retries a rejected call immediately on the next tick, so the 429 counter keeps climbing while the
          provider is saturated.
        </p>
      )}
    </div>
  )
}
