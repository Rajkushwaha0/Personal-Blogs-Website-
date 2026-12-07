import { useState } from 'react'

type StageStatus = 'pending' | 'done' | 'retrying' | 'dlq' | 'rejected'

type Stage = { id: string; label: string; key: string; status: StageStatus; attempts: number }

const MAX_ATTEMPTS = 3

const STAGES: Stage[] = [
  { id: 'upload', label: 'Presigned upload', key: 'quarantine/a42/video.mp4', status: 'pending', attempts: 0 },
  { id: 'validate', label: 'Validate content', key: 'ffprobe + magic bytes', status: 'pending', attempts: 0 },
  { id: 'record', label: 'Media record + promote', key: 'originals/a42/video.mp4', status: 'pending', attempts: 0 },
  { id: 'fanout', label: 'SNS fan-out', key: 'media.uploaded → 2 queues', status: 'pending', attempts: 0 },
  { id: 'hls', label: 'HLS worker', key: 'media/a42/hls/master.m3u8', status: 'pending', attempts: 0 },
  { id: 'enrich', label: 'Enrichment worker', key: 'media/a42/thumbs/*', status: 'pending', attempts: 0 },
  { id: 'sync', label: 'CDN sync', key: 'cloudfront + shopify', status: 'pending', attempts: 0 },
]

type Failure = 'none' | 'transient' | 'permanent'

export default function MediaStageWalkerDemo() {
  const [stages, setStages] = useState<Stage[]>(STAGES)
  const [failure, setFailure] = useState<Failure>('none')
  const [log, setLog] = useState<string[]>(['video.mp4 is about to upload. Press "Process next stage".'])

  const addLog = (line: string) => setLog((prev) => [line, ...prev].slice(0, 7))

  const currentIndex = stages.findIndex((s) => s.status === 'pending' || s.status === 'retrying')
  const current = currentIndex >= 0 ? stages[currentIndex] : null
  const halted = stages.some((s) => s.status === 'dlq' || s.status === 'rejected')
  const lastDone = [...stages].reverse().find((s) => s.status === 'done')

  const patch = (id: string, p: Partial<Stage>) =>
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, ...p } : s)))

  const processNext = () => {
    if (!current || halted) return
    const attempts = current.attempts + 1

    if (failure === 'none') {
      patch(current.id, { status: 'done', attempts })
      addLog(`${current.label} succeeded on attempt ${attempts}. Wrote ${current.key}.`)
      return
    }

    if (failure === 'permanent' && current.id === 'validate') {
      patch(current.id, { status: 'rejected', attempts })
      addLog('Validation rejected the file (MIME mismatch). No retry: bad input never gets better. Quarantine lifecycle rule deletes it.')
      return
    }

    if (failure === 'permanent') {
      patch(current.id, { status: 'dlq', attempts })
      addLog(`${current.label} failed with a permanent error. Retrying cannot help → message moved to the DLQ for a human.`)
      return
    }

    if (attempts >= MAX_ATTEMPTS) {
      patch(current.id, { status: 'dlq', attempts })
      addLog(`${current.label} failed ${attempts} times. Retry budget exhausted → DLQ. Nothing downstream ran on bad state.`)
      return
    }

    const backoff = 2 ** attempts
    patch(current.id, { status: 'retrying', attempts })
    addLog(`${current.label} failed (transient). Attempt ${attempts}/${MAX_ATTEMPTS}. Retry in ~${backoff}s + jitter.`)
  }

  const duplicate = () => {
    if (!lastDone) return
    addLog(`Duplicate delivery for ${lastDone.label}: output ${lastDone.key} already exists → skipped. Idempotent, no extra compute.`)
  }

  const replay = () => {
    setStages((prev) => prev.map((s) => (s.status === 'dlq' ? { ...s, status: 'pending', attempts: 0 } : s)))
    setFailure('none')
    addLog('Operator fixed the cause and replayed the DLQ message. Completed stages are skipped thanks to deterministic keys.')
  }

  const reset = () => {
    setStages(STAGES)
    setFailure('none')
    setLog(['Reset. video.mp4 is about to upload.'])
  }

  const finished = stages.every((s) => s.status === 'done')

  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">Walk video.mp4 through the pipeline</div>
          <p className="demo-hint">
            Step through each stage. Inject a failure to see retries, the DLQ, and why idempotent keys make
            duplicates harmless.
          </p>
        </div>
      </div>

      <ol className="stage-track">
        {stages.map((s, i) => (
          <li key={s.id} className={`stage status-${s.status}${i === currentIndex && !halted ? ' is-current' : ''}`}>
            <span className="stage-dot">{i + 1}</span>
            <span className="stage-label">{s.label}</span>
            <span className="stage-meta">
              {s.status === 'pending' ? 'waiting' : s.status}
              {s.attempts > 0 && ` · ${s.attempts}x`}
            </span>
          </li>
        ))}
      </ol>

      <div className="demo-segmented" role="radiogroup" aria-label="Failure injection">
        {(['none', 'transient', 'permanent'] as Failure[]).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={failure === f} className={failure === f ? 'active' : ''} onClick={() => setFailure(f)}>
            {f === 'none' ? 'No failure' : f === 'transient' ? 'Transient failure' : 'Permanent failure'}
          </button>
        ))}
      </div>

      <div className="demo-actions">
        <button type="button" className="demo-btn" onClick={processNext} disabled={!current || halted}>
          Process next stage
        </button>
        <button type="button" className="demo-btn ghost" onClick={duplicate} disabled={!lastDone}>
          Redeliver last message
        </button>
        {stages.some((s) => s.status === 'dlq') && (
          <button type="button" className="demo-btn warn" onClick={replay}>
            Replay from DLQ
          </button>
        )}
        <button type="button" className="demo-btn ghost" onClick={reset}>
          Reset
        </button>
      </div>

      <div className="demo-log" aria-live="polite">
        {finished && <div className="demo-log-line ok">video.mp4 is processed, synced, and tracked in one media document.</div>}
        {log.map((line, index) => (
          <div key={`${index}-${line}`} className="demo-log-line">
            {line}
          </div>
        ))}
      </div>
    </div>
  )
}
