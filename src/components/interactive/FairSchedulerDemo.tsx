import { useEffect, useMemo, useRef, useState } from 'react'
import { DemoShell } from './DemoShell'
import { InternalLog } from './InternalLog'
import { QueueViz } from './QueueViz'
import { useSimulation } from './useSimulation'

type Strategy = 'ungoverned' | 'fifo' | 'round-robin'
type CallPattern = 'linear' | 'parallel' | 'concurrent'
type Traffic = 'staggered' | 'burst'

type Campaign = { id: string; label: string; total: number; baseArrival: number }

const JOB_SECONDS = 4.5
const PROVIDER_LIMIT = 30

const BASE_CAMPAIGNS: Campaign[] = [
  { id: 'A', label: 'User A · 186 images', total: 186, baseArrival: 0 },
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `O${i}`,
    label: 'Others',
    total: 30,
    baseArrival: 1 + i,
  })),
  { id: 'B', label: 'User B · 6 images', total: 6, baseArrival: 5 },
  { id: 'C', label: 'User C · 6 images', total: 6, baseArrival: 10 },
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

function arrivalFor(c: Campaign, traffic: Traffic) {
  return traffic === 'burst' ? 0 : c.baseArrival
}

function perCampaignLimit(pattern: CallPattern, campaignTotal: number) {
  if (pattern === 'linear') return 1
  if (pattern === 'parallel') return 6
  // Concurrent rush: each campaign tries to open everything remaining at once
  return campaignTotal
}

function initialState(): State {
  const zero = Object.fromEntries(BASE_CAMPAIGNS.map((c) => [c.id, 0]))
  return { t: 0, done: { ...zero }, dispatched: { ...zero }, running: [], finishedAt: {}, rejected: 0, cursor: 0 }
}

function step(
  s: State,
  dt: number,
  strategy: Strategy,
  cap: number,
  pattern: CallPattern,
  traffic: Traffic,
): State {
  const t = s.t + dt
  const done = { ...s.done }
  const dispatched = { ...s.dispatched }
  const finishedAt = { ...s.finishedAt }
  let rejected = s.rejected
  let cursor = s.cursor
  const running = s.running.filter((job) => {
    if (job.endsAt <= t) {
      done[job.campaign] += 1
      const campaign = BASE_CAMPAIGNS.find((c) => c.id === job.campaign)!
      if (done[job.campaign] === campaign.total) finishedAt[job.campaign] = t
      return false
    }
    return true
  })

  const active = BASE_CAMPAIGNS.filter(
    (c) => arrivalFor(c, traffic) <= t && dispatched[c.id] < c.total,
  )

  if (strategy === 'ungoverned') {
    // Each campaign opens up to its pattern limit; anything over PROVIDER_LIMIT is rejected.
    for (const c of active) {
      const perCamp = perCampaignLimit(pattern, c.total)
      const mine = running.filter((r) => r.campaign === c.id).length
      const want = Math.min(perCamp - mine, c.total - dispatched[c.id])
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
    for (const c of [...active].sort((a, b) => arrivalFor(a, traffic) - arrivalFor(b, traffic))) {
      const perCamp = perCampaignLimit(pattern, c.total)
      while (running.length < cap && dispatched[c.id] < c.total) {
        const mine = running.filter((r) => r.campaign === c.id).length
        if (mine >= perCamp) break
        running.push({ campaign: c.id, endsAt: t + JOB_SECONDS })
        dispatched[c.id] += 1
      }
    }
  } else {
    let pending = active.filter((c) => dispatched[c.id] < c.total)
    while (running.length < cap && pending.length > 0) {
      const c = pending[cursor % pending.length]
      const perCamp = perCampaignLimit(pattern, c.total)
      const mine = running.filter((r) => r.campaign === c.id).length
      if (mine < perCamp && dispatched[c.id] < c.total) {
        running.push({ campaign: c.id, endsAt: t + JOB_SECONDS })
        dispatched[c.id] += 1
      }
      cursor += 1
      pending = pending.filter((p) => {
        const limit = perCampaignLimit(pattern, p.total)
        const m = running.filter((r) => r.campaign === p.id).length
        return dispatched[p.id] < p.total && m < limit
      })
      if (pending.length === 0) break
    }
  }

  return { t, done, dispatched, running, finishedAt, rejected, cursor }
}

const PATTERN_LABELS: Record<CallPattern, string> = {
  linear: 'Linear (1 at a time)',
  parallel: 'Parallel (6 per campaign)',
  concurrent: 'Concurrent rush',
}

const STRATEGY_LABELS: Record<Strategy, string> = {
  ungoverned: 'No global cap',
  fifo: 'Global queue · line order',
  'round-robin': 'Global queue · take turns',
}

const CAP_PRESETS = [
  { label: 'Tight (8)', value: 8 },
  { label: 'Balanced (24)', value: 24 },
  { label: 'Near limit (30)', value: 30 },
]

export default function FairSchedulerDemo() {
  const [pattern, setPattern] = useState<CallPattern>('parallel')
  const [strategy, setStrategy] = useState<Strategy>('ungoverned')
  const [traffic, setTraffic] = useState<Traffic>('staggered')
  const [cap, setCap] = useState(24)
  const [state, setState] = useState<State>(initialState)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [log, setLog] = useState<string[]>(['Press Run — the log will show arrivals, dispatches, rejects, and finishes.'])
  const seen = useRef(new Set<string>())

  const allDone = BASE_CAMPAIGNS.every((c) => state.done[c.id] === c.total)
  const sawResult = state.t > 0 || allDone

  const pushLog = (key: string, line: string) => {
    if (seen.current.has(key)) return
    seen.current.add(key)
    setLog((prev) => [line, ...prev].slice(0, 8))
  }

  const { running, setRunning } = useSimulation(
    (dt) => setState((s) => step(s, dt, strategy, cap, pattern, traffic)),
    allDone || state.t > 900,
    120,
    3.2,
  )

  const reset = (patch?: {
    pattern?: CallPattern
    strategy?: Strategy
    traffic?: Traffic
    cap?: number
  }) => {
    setRunning(false)
    if (patch?.pattern) setPattern(patch.pattern)
    if (patch?.strategy) setStrategy(patch.strategy)
    if (patch?.traffic) setTraffic(patch.traffic)
    if (patch?.cap !== undefined) setCap(patch.cap)
    setState(initialState())
    seen.current = new Set()
    setLog(['Reset. Press Run to watch internal scheduling decisions.'])
  }

  const waiting = useMemo(() => {
    return BASE_CAMPAIGNS.reduce((sum, c) => {
      if (arrivalFor(c, traffic) > state.t) return sum
      return sum + Math.max(0, c.total - state.dispatched[c.id])
    }, 0)
  }, [state.t, state.dispatched, traffic])

  const waitingItems = useMemo(() => {
    const items: string[] = []
    for (const c of BASE_CAMPAIGNS) {
      if (arrivalFor(c, traffic) > state.t) continue
      const left = c.total - state.dispatched[c.id]
      const tag = c.id.startsWith('O') ? 'O' : c.id
      for (let i = 0; i < left && items.length < 48; i++) {
        items.push(`${tag}·${state.dispatched[c.id] + i + 1}`)
      }
    }
    return items
  }, [state.t, state.dispatched, traffic])

  const inFlightItems = useMemo(
    () =>
      state.running.map((job, index) => {
        const tag = job.campaign.startsWith('O') ? 'O' : job.campaign
        return `${tag}·inflight${index + 1}`
      }),
    [state.running],
  )

  const totalDone = useMemo(
    () => BASE_CAMPAIGNS.reduce((sum, c) => sum + state.done[c.id], 0),
    [state.done],
  )

  useEffect(() => {
    if (state.t <= 0) return
    const bucket = Math.floor(state.t / 15)
    pushLog(
      `tick-${bucket}`,
      `t≈${state.t.toFixed(0)}s · in-flight ${state.running.length}/${PROVIDER_LIMIT} · waiting ${waiting} · done ${totalDone} · rejects ${state.rejected}`,
    )
    for (const c of ['A', 'B', 'C'] as const) {
      if (state.finishedAt[c] !== undefined) {
        pushLog(`fin-${c}`, `User ${c} finished at t=${state.finishedAt[c].toFixed(0)}s (scheduler served their jobs).`)
      }
    }
    if (state.rejected >= 50) pushLog('rej-50', `Provider rejecting hard — ${state.rejected} “too many requests” so far.`)
    if (state.rejected >= 200) pushLog('rej-200', `Reject storm at ${state.rejected}. A global queue would hold work instead of failing calls.`)
    if (allDone) pushLog('all-done', `All campaigns complete at t=${state.t.toFixed(0)}s · ~${(totalDone / Math.max(state.t, 1)).toFixed(1)} img/s.`)
  }, [state.t, state.running.length, state.rejected, state.finishedAt, waiting, totalDone, allDone])

  const imagesPerSec = state.t > 0 ? totalDone / state.t : 0

  const others = useMemo(() => {
    const ids = BASE_CAMPAIGNS.filter((c) => c.label === 'Others')
    const total = ids.reduce((sum, c) => sum + c.total, 0)
    const done = ids.reduce((sum, c) => sum + state.done[c.id], 0)
    return { total, done }
  }, [state.done])

  const rows = [
    { key: 'A', label: 'User A · 186 images', done: state.done.A, total: 186, finished: state.finishedAt.A },
    { key: 'B', label: 'User B · 6 images', done: state.done.B, total: 6, finished: state.finishedAt.B },
    { key: 'C', label: 'User C · 6 images', done: state.done.C, total: 6, finished: state.finishedAt.C },
    { key: 'O', label: '12 other campaigns', done: others.done, total: others.total, finished: undefined },
  ]

  const afterSuccess =
    sawResult && strategy === 'ungoverned' && pattern !== 'linear'
      ? 'Rushing without a global cap burns the provider. Switch to “Take turns”, Reset, Run again.'
      : sawResult && strategy === 'fifo'
        ? 'Line order still starves small jobs behind User A. Try “Take turns”.'
        : sawResult && strategy === 'round-robin'
          ? 'Optional: switch traffic to Burst, or try Linear calls to feel the calm extreme.'
          : sawResult && pattern === 'linear'
            ? 'Linear is calm but slow. Try Parallel or Concurrent rush to see rejects climb.'
            : undefined

  return (
    <DemoShell
      title="Who gets served next?"
      goal="Feel linear vs parallel vs concurrent calls against a hard provider limit — then fix fairness with a global queue."
      steps={[
        'Start with Parallel + No global cap. Press Run.',
        'Watch the guts panel: waiting, in-flight, rejects.',
        'Switch to Take turns, Reset, Run again — then try Linear and Burst traffic.',
      ]}
      afterSuccess={afterSuccess}
      footnote={
        strategy === 'ungoverned' && pattern !== 'linear'
          ? 'Ungoverned parallel/concurrent retries rejected calls immediately, so the rejection counter keeps climbing while the provider is full.'
          : 'Provider hard limit is 30 in-flight. Global cap only applies when a queue strategy is selected.'
      }
    >
      <div className="demo-segmented" role="radiogroup" aria-label="Call pattern">
        {(Object.keys(PATTERN_LABELS) as CallPattern[]).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={pattern === p}
            className={pattern === p ? 'active' : ''}
            onClick={() => reset({ pattern: p })}
          >
            {PATTERN_LABELS[p]}
          </button>
        ))}
      </div>

      <div className="demo-segmented" role="radiogroup" aria-label="Queue strategy">
        {(Object.keys(STRATEGY_LABELS) as Strategy[]).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={strategy === s}
            className={strategy === s ? 'active' : ''}
            onClick={() => reset({ strategy: s })}
          >
            {STRATEGY_LABELS[s]}
          </button>
        ))}
      </div>

      <div className="demo-chips" role="group" aria-label="Traffic shape">
        <button
          type="button"
          className={`demo-chip ${traffic === 'staggered' ? 'active' : ''}`}
          onClick={() => reset({ traffic: 'staggered' })}
        >
          Staggered arrivals
        </button>
        <button
          type="button"
          className={`demo-chip ${traffic === 'burst' ? 'active' : ''}`}
          onClick={() => reset({ traffic: 'burst' })}
        >
          Burst (all at once)
        </button>
        {strategy !== 'ungoverned' &&
          CAP_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={`demo-chip ${cap === p.value ? 'active' : ''}`}
              onClick={() => reset({ cap: p.value })}
            >
              {p.label}
            </button>
          ))}
        {strategy !== 'ungoverned' && (
          <button
            type="button"
            className={`demo-chip ${showAdvanced ? 'active' : ''}`}
            onClick={() => setShowAdvanced((v) => !v)}
          >
            {showAdvanced ? 'Hide slider' : 'Advanced slider'}
          </button>
        )}
      </div>

      {strategy !== 'ungoverned' && showAdvanced && (
        <label className="demo-range">
          <span>
            Global concurrency cap <strong>{cap}</strong> (provider allows {PROVIDER_LIMIT})
          </span>
          <input
            type="range"
            min={4}
            max={PROVIDER_LIMIT}
            value={cap}
            onChange={(e) => reset({ cap: +e.target.value })}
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

      <div className="demo-guts" aria-label="System guts">
        <div className="demo-gut">
          <span className="demo-gut-label">Waiting in queue</span>
          <span className="demo-gut-value">{waiting.toLocaleString()}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">In flight</span>
          <span className="demo-gut-value">
            {state.running.length}/{PROVIDER_LIMIT}
          </span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Done</span>
          <span className="demo-gut-value">{totalDone.toLocaleString()}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Too many requests</span>
          <span className={`demo-gut-value ${state.rejected > 0 ? 'bad' : 'good'}`}>
            {state.rejected.toLocaleString()}
          </span>
        </div>
      </div>

      <div className="demo-queue-row">
        <QueueViz title="Waiting queue" items={waitingItems} maxVisible={6} emptyLabel="Queue empty" tone="active" />
        <QueueViz title="In flight" items={inFlightItems} maxVisible={6} emptyLabel="Nothing in flight" />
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
          <span className="demo-stat-label">Throughput</span>
          <span className="demo-stat-value">{imagesPerSec.toFixed(1)} img/s</span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">Call pattern</span>
          <span className="demo-stat-value">
            {pattern === 'linear' ? '1 / campaign' : pattern === 'parallel' ? '6 / campaign' : 'rush overlap'}
          </span>
        </div>
      </div>

      <InternalLog lines={log} ok={allDone} />
    </DemoShell>
  )
}
