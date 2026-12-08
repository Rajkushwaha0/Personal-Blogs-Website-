import { useEffect, useMemo, useRef, useState } from 'react'
import { DemoShell } from './DemoShell'
import { InternalLog } from './InternalLog'
import { QueueViz } from './QueueViz'
import { useSimulation } from './useSimulation'

type Mode = 'all' | 'batch'

const TOTAL = 186
const BATCH = 6
const IMAGES_PER_SEC = 5.3
const ALL_SECONDS = TOTAL / IMAGES_PER_SEC
const BATCH_SECONDS = BATCH / IMAGES_PER_SEC

export default function TtfvCompareDemo() {
  const [mode, setMode] = useState<Mode>('all')
  const [t, setT] = useState(0)
  const [log, setLog] = useState<string[]>(['Press Run — internal generation steps will appear here.'])
  const seen = useRef(new Set<string>())

  const hardStop = ALL_SECONDS
  const done = t >= hardStop
  const batchReadyAt = BATCH_SECONDS
  const canReview = mode === 'batch' && t >= batchReadyAt

  const pushLog = (key: string, line: string) => {
    if (seen.current.has(key)) return
    seen.current.add(key)
    setLog((prev) => [line, ...prev].slice(0, 8))
  }

  const { running, setRunning } = useSimulation(
    (dt) => setT((prev) => Math.min(hardStop, prev + dt)),
    done,
    80,
    3.5,
  )

  const reset = (next: Mode = mode) => {
    setRunning(false)
    setMode(next)
    setT(0)
    seen.current = new Set()
    setLog(
      next === 'batch'
        ? ['Batch mode: first value unlocks early while the rest keep generating in the background.']
        : ['All-at-once mode: user waits until every image is ready.'],
    )
  }

  const imagesReady = Math.floor(Math.min(1, t / ALL_SECONDS) * TOTAL)
  const previewReady = Math.min(BATCH, Math.floor(Math.min(1, t / batchReadyAt) * BATCH))
  const queuedBackground = Math.max(0, TOTAL - imagesReady)
  const inFlight = Math.min(24, queuedBackground > 0 ? 24 : 0)
  const queueItems = useMemo(() => {
    const start = imagesReady + 1
    return Array.from({ length: queuedBackground }, (_, i) => `img·${start + i}`)
  }, [imagesReady, queuedBackground])
  const flightItems = useMemo(
    () => Array.from({ length: inFlight }, (_, i) => `slot·${i + 1}`),
    [inFlight],
  )

  useEffect(() => {
    if (t <= 0) return
    pushLog('start', `Generator started at ~${IMAGES_PER_SEC} img/s with global concurrency cap 24.`)
    const milestone = Math.floor(imagesReady / 30) * 30
    if (milestone >= 30) {
      pushLog(`img-${milestone}`, `Internally finished ${milestone} images · ${queuedBackground} still queued · ${inFlight} in flight.`)
    }
    if (mode === 'batch' && canReview) {
      pushLog('ttfv', `Batch 1 ready at t≈${t.toFixed(0)}s — user can review while ${queuedBackground} images keep generating.`)
    }
    if (mode === 'all' && imagesReady >= BATCH && imagesReady < TOTAL) {
      pushLog('all-wait', `Batch 1 could have shipped already, but all-at-once mode still hides results (${imagesReady}/${TOTAL}).`)
    }
    if (done) {
      pushLog('done', `Campaign complete at t≈${t.toFixed(0)}s. First value was ${mode === 'batch' ? `~${BATCH_SECONDS.toFixed(0)}s` : `only at the end (~${ALL_SECONDS.toFixed(0)}s)`}.`)
    }
  }, [t, imagesReady, queuedBackground, inFlight, canReview, done, mode])

  return (
    <DemoShell
      title="When can the user review?"
      goal="Same 186 images and the same queue — value arrives when Batch 1 is ready, while the rest keep generating."
      steps={[
        'Leave “Wait for all 186” and press Run.',
        'Switch to “Show first 6”, Reset, Run again.',
        'When Batch 1 unlocks, watch the background queue keep draining.',
      ]}
      afterSuccess={
        canReview && !done
          ? 'User can edit Batch 1 now. Background queue is still generating Batches 2–31.'
          : done && mode === 'batch'
            ? 'Full campaign finished in the background after first value. That is TTFV vs total completion.'
            : done && mode === 'all'
              ? 'That long wait is total completion. Try “Show first 6”.'
              : undefined
      }
    >
      <div className="demo-segmented" role="radiogroup" aria-label="Delivery mode">
        <button type="button" role="radio" aria-checked={mode === 'all'} className={mode === 'all' ? 'active' : ''} onClick={() => reset('all')}>
          Wait for all 186
        </button>
        <button type="button" role="radio" aria-checked={mode === 'batch'} className={mode === 'batch' ? 'active' : ''} onClick={() => reset('batch')}>
          Show first 6
        </button>
      </div>

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={() => setRunning(!running)} disabled={done}>
          {running ? 'Pause' : t > 0 ? 'Resume' : 'Run'}
        </button>
        <button type="button" className="demo-btn ghost" onClick={() => reset()}>
          Reset
        </button>
      </div>

      <div className="demo-big-clock">
        <div className={`demo-big-clock-value ${canReview ? 'good' : mode === 'all' && done ? 'bad' : ''}`}>
          {t.toFixed(0)}s
        </div>
        <div>
          {mode === 'all'
            ? `${imagesReady} / ${TOTAL} images ready`
            : `Batch 1: ${previewReady} / ${BATCH} · total ready ${imagesReady} / ${TOTAL}`}
        </div>
        {canReview && <strong>User can review Batch 1 now</strong>}
        {done && mode === 'all' && <strong>User finally sees everything</strong>}
      </div>

      <div className="demo-guts">
        <div className="demo-gut">
          <span className="demo-gut-label">Background queue</span>
          <span className="demo-gut-value">{queuedBackground}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">In flight (cap 24)</span>
          <span className="demo-gut-value">{inFlight}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">First value</span>
          <span className={`demo-gut-value ${canReview || (mode === 'all' && done) ? 'good' : ''}`}>
            {mode === 'batch' ? (canReview ? '~58s' : 'waiting') : done ? `${ALL_SECONDS.toFixed(0)}s` : 'waiting'}
          </span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Total done</span>
          <span className="demo-gut-value">{imagesReady}/{TOTAL}</span>
        </div>
      </div>

      <div className="demo-queue-row">
        <QueueViz title="Still queued" items={queueItems} maxVisible={6} emptyLabel="Queue drained" tone="active" />
        <QueueViz title="In flight slots" items={flightItems} maxVisible={6} emptyLabel="No slots busy" />
      </div>

      <div className="demo-gauge" aria-hidden="true">
        <div
          className={`demo-gauge-fill ${canReview ? 'good' : 'bad'}`}
          style={{ width: `${Math.max((imagesReady / TOTAL) * 100, 0.5)}%` }}
        />
      </div>

      <InternalLog lines={log} ok={done} />
    </DemoShell>
  )
}
