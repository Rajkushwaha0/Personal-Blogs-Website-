import { useState } from 'react'
import { DemoShell } from './DemoShell'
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
  const target = mode === 'all' ? ALL_SECONDS : BATCH_SECONDS
  const done = t >= target

  const { running, setRunning } = useSimulation(
    (dt) => setT((prev) => Math.min(target, prev + dt)),
    done,
    50,
    12,
  )

  const reset = (next: Mode = mode) => {
    setRunning(false)
    setMode(next)
    setT(0)
  }

  const progress = Math.min(1, t / target)
  const imagesReady = mode === 'all' ? Math.floor(progress * TOTAL) : Math.floor(progress * BATCH)
  const canReview = mode === 'batch' && done

  return (
    <DemoShell
      title="When can the user review?"
      goal="Same 186 images — but value arrives when the first batch is ready, not when everything finishes."
      steps={[
        'Leave “Wait for all 186” and press Run. Watch the clock.',
        'Switch to “Show first 6”, Reset, and Run again.',
        'Notice when the user can start reviewing.',
      ]}
      afterSuccess={
        canReview
          ? 'Batch 1 is ready in about a minute. The other 180 keep generating in the background.'
          : done && mode === 'all'
            ? 'That long wait is total completion time. Users care about time to first value instead — try “Show first 6”.'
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
            : `${imagesReady} / ${BATCH} preview images ready`}
        </div>
        {canReview && <strong>User can review Batch 1 now</strong>}
        {done && mode === 'all' && <strong>User finally sees everything</strong>}
      </div>

      <div className="demo-gauge" aria-hidden="true">
        <div className={`demo-gauge-fill ${canReview ? 'good' : 'bad'}`} style={{ width: `${Math.max(progress * 100, 0.5)}%` }} />
      </div>
    </DemoShell>
  )
}
