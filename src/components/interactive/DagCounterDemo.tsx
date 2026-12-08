import { useState } from 'react'
import { DemoShell } from './DemoShell'
import { QueueViz } from './QueueViz'
import { useSimulation } from './useSimulation'

type Status = 'WAITING' | 'READY' | 'RUNNING' | 'COMPLETED'
type WorkerId = 'W1' | 'W2'
type WorkerMode = 'manual' | 'linear' | 'parallel'

type Task = {
  id: string
  label: string
  dependsOn: string[]
  remaining: number
  status: Status
  attempt: number
  worker: WorkerId | null
  progress: number
  injectFailOnce?: boolean
}

const WORK_SECONDS = 1.8

const INITIAL: Task[] = [
  { id: 'prompt', label: 'Prompt', dependsOn: [], remaining: 0, status: 'READY', attempt: 0, worker: null, progress: 0 },
  { id: 'imageA', label: 'Image A', dependsOn: ['prompt'], remaining: 1, status: 'WAITING', attempt: 0, worker: null, progress: 0, injectFailOnce: true },
  { id: 'imageB', label: 'Image B', dependsOn: ['prompt'], remaining: 1, status: 'WAITING', attempt: 0, worker: null, progress: 0 },
  { id: 'video', label: 'Video', dependsOn: ['imageA', 'imageB'], remaining: 2, status: 'WAITING', attempt: 0, worker: null, progress: 0 },
  { id: 'audio', label: 'Audio', dependsOn: ['video'], remaining: 1, status: 'WAITING', attempt: 0, worker: null, progress: 0 },
]

function shuffle<T>(arr: T[]) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export default function DagCounterDemo() {
  const [tasks, setTasks] = useState<Task[]>(INITIAL)
  const [log, setLog] = useState<string[]>(['Prompt is Ready. Pick Linear or Parallel, then press Run once.'])
  const [completedOnce, setCompletedOnce] = useState(false)
  const [mode, setMode] = useState<WorkerMode>('linear')
  const [auto, setAuto] = useState(false)

  const addLog = (line: string) => setLog((prev) => [line, ...prev].slice(0, 8))

  const allDone = tasks.every((t) => t.status === 'COMPLETED')
  const readyTasks = tasks.filter((t) => t.status === 'READY')
  const runningTasks = tasks.filter((t) => t.status === 'RUNNING')
  const waitingTasks = tasks.filter((t) => t.status === 'WAITING')

  const applyComplete = (current: Task[], taskId: string, lines: string[]) => {
    const task = current.find((t) => t.id === taskId)
    if (!task || task.status !== 'RUNNING') return current
    const who = task.worker ? `${task.worker} ` : ''
    lines.push(`${who}finished ${task.label} (attempt #${task.attempt}).`)
    return current.map((t): Task => {
      if (t.id === taskId) return { ...t, status: 'COMPLETED', progress: 1 }
      if (!t.dependsOn.includes(taskId)) return t
      const remaining = t.remaining - 1
      lines.push(
        remaining === 0
          ? `${t.label}: waiting 1 → 0 → Ready (child woken).`
          : `${t.label}: waiting ${t.remaining} → ${remaining}. Still waiting.`,
      )
      return { ...t, remaining, status: remaining === 0 ? 'READY' : t.status }
    })
  }

  const tryClaim = (current: Task[], taskId: string, worker: WorkerId, lines: string[]) => {
    const task = current.find((t) => t.id === taskId)
    if (!task) return current
    if (task.status !== 'READY') {
      lines.push(`${worker} tried ${task.label} — already ${task.status.toLowerCase()} (atomic claim lost).`)
      return current
    }
    if (current.some((t) => t.status === 'RUNNING' && t.worker === worker)) {
      lines.push(`${worker} already processing another task — skipped.`)
      return current
    }
    const attempt = task.attempt + 1
    lines.push(`${worker} picked ${task.label} (attempt #${attempt}).`)
    return current.map((t) =>
      t.id === taskId ? { ...t, status: 'RUNNING' as const, attempt, worker, progress: 0 } : t,
    )
  }

  const { running, setRunning } = useSimulation(
    (dt) => {
      if (!auto || mode === 'manual') return
      const lines: string[] = []

      setTasks((prev) => {
        let next = prev.map((t) => ({ ...t }))

        // Progress running work
        for (const t of next) {
          if (t.status !== 'RUNNING') continue
          const progress = Math.min(1, t.progress + dt / WORK_SECONDS)

          // Linear: inject one failure mid-task on Image A first attempt, then retry
          if (
            mode === 'linear' &&
            t.injectFailOnce &&
            t.attempt === 1 &&
            progress >= 0.55 &&
            t.progress < 0.55
          ) {
            lines.push(`${t.worker} hit an error on ${t.label} — releasing back to Ready for retry.`)
            next = next.map((x) =>
              x.id === t.id
                ? { ...x, status: 'READY' as const, worker: null, progress: 0, injectFailOnce: false }
                : x,
            )
            continue
          }

          // Parallel: occasional crash (~12% when crossing midpoint on first attempt of imageB)
          if (
            mode === 'parallel' &&
            t.id === 'imageB' &&
            t.attempt === 1 &&
            progress >= 0.5 &&
            t.progress < 0.5 &&
            Math.random() < 0.45
          ) {
            lines.push(`${t.worker} crashed on ${t.label}. Task returns to Ready — another idle worker can reclaim.`)
            next = next.map((x) =>
              x.id === t.id ? { ...x, status: 'READY' as const, worker: null, progress: 0 } : x,
            )
            continue
          }

          if (progress >= 1) {
            next = applyComplete(next, t.id, lines)
          } else {
            next = next.map((x) => (x.id === t.id ? { ...x, progress } : x))
          }
        }

        // Idle workers pick Ready tasks
        const workers: WorkerId[] = mode === 'linear' ? ['W1'] : ['W1', 'W2']
        const busy = new Set(next.filter((t) => t.status === 'RUNNING').map((t) => t.worker))
        const idle = workers.filter((w) => !busy.has(w))
        let ready = next.filter((t) => t.status === 'READY')

        if (mode === 'parallel' && idle.length > 1 && ready.length === 1) {
          // Both idle workers race the same Ready task — only one wins (atomic)
          const raced = shuffle(idle)
          const target = ready[0]
          lines.push(`${raced[0]} and ${raced[1]} both race to claim ${target.label}…`)
          next = tryClaim(next, target.id, raced[0], lines)
          next = tryClaim(next, target.id, raced[1], lines)
          ready = next.filter((t) => t.status === 'READY')
        } else {
          const picks = shuffle(ready)
          for (const worker of shuffle(idle)) {
            const candidate = picks.find((p) => next.find((t) => t.id === p.id)?.status === 'READY')
            if (!candidate) break
            next = tryClaim(next, candidate.id, worker, lines)
          }
        }

        return next
      })

      if (lines.length) {
        if (lines.some((l) => l.includes('finished'))) setCompletedOnce(true)
        setLog((prev) => [...lines.reverse(), ...prev].slice(0, 8))
      }
    },
    allDone || !auto || mode === 'manual',
    180,
    0.45,
  )

  const startAuto = () => {
    if (mode === 'manual') return
    setAuto(true)
    setRunning(true)
    addLog(mode === 'linear' ? 'Run started — Worker 1 will claim, work, retry on error, and finish the DAG.' : 'Run started — idle workers randomly pick Ready tasks (watch races + crashes).')
  }

  const claim = (task: Task) => {
    const lines: string[] = []
    setTasks((prev) => tryClaim(prev, task.id, 'W1', lines))
    if (lines.length) setLog((prev) => [...lines.reverse(), ...prev].slice(0, 8))
  }

  const duplicate = (task: Task) => {
    addLog(`Duplicate message for ${task.label}: already running → second worker exits (CAS matched 0).`)
  }

  const crash = (task: Task) => {
    const who = task.worker ?? 'Worker'
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: 'READY' as const, worker: null, progress: 0 } : t)))
    addLog(`${who} crashed on ${task.label}. After lease expiry it becomes Ready again.`)
  }

  const complete = (task: Task) => {
    const lines: string[] = []
    setTasks((prev) => applyComplete(prev, task.id, lines))
    setCompletedOnce(true)
    if (lines.length) setLog((prev) => [...lines.reverse(), ...prev].slice(0, 8))
  }

  const reset = (nextMode: WorkerMode = mode) => {
    setRunning(false)
    setAuto(false)
    setMode(nextMode)
    setTasks(INITIAL.map((t) => ({ ...t })))
    setCompletedOnce(false)
    setLog(
      nextMode === 'manual'
        ? ['Reset. Prompt is Ready — Claim by hand.']
        : nextMode === 'linear'
          ? ['Linear: press Run once. Worker 1 works through the DAG, retries one error, then finishes.']
          : ['Parallel: press Run once. Idle workers randomly pick; watch atomic claim races and a possible crash.'],
    )
  }

  const advancedUnlocked = completedOnce
  const w1Task = runningTasks.find((t) => t.worker === 'W1')
  const w2Task = runningTasks.find((t) => t.worker === 'W2')

  return (
    <DemoShell
      title="Dependency counter"
      goal="One Run starts the workers. Linear retries an error and finishes; Parallel shows random picks, races, and crashes."
      steps={[
        'Pick Linear or Parallel.',
        'Press Run once — do not keep clicking.',
        'Watch the Ready queue, who picks what, and Video unlocking only after both images.',
      ]}
      afterSuccess={
        allDone
          ? 'Workflow finished without scanning the graph. Try the other mode, or Manual for Crash/Duplicate.'
          : mode === 'manual' && advancedUnlocked
            ? 'On a RUNNING task, try Crash or Duplicate message.'
            : undefined
      }
    >
      <div className="demo-segmented" role="radiogroup" aria-label="Worker mode">
        <button type="button" role="radio" aria-checked={mode === 'manual'} className={mode === 'manual' ? 'active' : ''} onClick={() => reset('manual')}>
          Manual
        </button>
        <button type="button" role="radio" aria-checked={mode === 'linear'} className={mode === 'linear' ? 'active' : ''} onClick={() => reset('linear')}>
          Linear (1 worker)
        </button>
        <button type="button" role="radio" aria-checked={mode === 'parallel'} className={mode === 'parallel' ? 'active' : ''} onClick={() => reset('parallel')}>
          Parallel (2 workers)
        </button>
      </div>

      <div className="demo-actions">
        {mode !== 'manual' && (
          <>
            <button type="button" className="demo-btn" onClick={startAuto} disabled={auto || allDone}>
              {auto ? (allDone ? 'Finished' : 'Running…') : 'Run'}
            </button>
            {auto && !allDone && (
              <button type="button" className="demo-btn ghost" onClick={() => setRunning(!running)}>
                {running ? 'Pause' : 'Resume'}
              </button>
            )}
          </>
        )}
        <button type="button" className="demo-btn ghost" onClick={() => reset(mode)}>
          Reset
        </button>
      </div>

      {mode !== 'manual' && (
        <div className="demo-parallel-pair">
          <div className="demo-queue-box">
            <h4>Worker 1 {w1Task ? '· busy' : '· idle'}</h4>
            <p>{w1Task ? `Processing ${w1Task.label} (${Math.round(w1Task.progress * 100)}%)` : 'Waiting for Ready work'}</p>
          </div>
          <div className="demo-queue-box">
            <h4>Worker 2 {mode === 'linear' ? '· offline' : w2Task ? '· busy' : '· idle'}</h4>
            <p>
              {mode === 'linear'
                ? 'Offline in Linear mode.'
                : w2Task
                  ? `Processing ${w2Task.label} (${Math.round(w2Task.progress * 100)}%)`
                  : 'Waiting for Ready work'}
            </p>
          </div>
        </div>
      )}

      <div className="demo-queue-row">
        <QueueViz
          title="Ready queue"
          items={readyTasks.map((t) => t.label)}
          emptyLabel="No Ready tasks"
          tone="active"
        />
        <QueueViz
          title="Waiting on deps"
          items={waitingTasks.map((t) => `${t.label} (${t.remaining})`)}
          emptyLabel="Nobody waiting"
        />
      </div>

      <div className="demo-guts">
        <div className="demo-gut">
          <span className="demo-gut-label">Ready</span>
          <span className="demo-gut-value">{readyTasks.length}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Running</span>
          <span className="demo-gut-value">{runningTasks.length}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Workers</span>
          <span className="demo-gut-value">{mode === 'manual' ? 'you' : mode === 'linear' ? '1' : '2'}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Done</span>
          <span className={`demo-gut-value ${allDone ? 'good' : ''}`}>
            {tasks.filter((t) => t.status === 'COMPLETED').length}/5
          </span>
        </div>
      </div>

      <div className="dag-grid">
        {tasks.map((task) => (
          <div key={task.id} className={`dag-task area-${task.id} status-${task.status.toLowerCase()}`}>
            <div className="dag-task-top">
              <span className="dag-task-label">{task.label}</span>
              <span className="dag-task-status">{task.status}</span>
            </div>
            <div className="dag-task-counter">
              waiting = <strong>{task.remaining}</strong>
              {task.attempt > 0 && <span> · attempt #{task.attempt}</span>}
              {task.worker && task.status === 'RUNNING' && <span> · {task.worker}</span>}
              {task.worker && task.status === 'COMPLETED' && <span> · by {task.worker}</span>}
              {task.status === 'RUNNING' && <span> · {Math.round(task.progress * 100)}%</span>}
            </div>
            {mode === 'manual' && (
              <div className="dag-task-actions">
                {task.status === 'READY' && (
                  <button type="button" className="demo-btn" onClick={() => claim(task)}>
                    Claim
                  </button>
                )}
                {task.status === 'RUNNING' && (
                  <>
                    <button type="button" className="demo-btn" onClick={() => complete(task)}>
                      Complete
                    </button>
                    <button type="button" className="demo-btn warn" onClick={() => crash(task)} disabled={!advancedUnlocked}>
                      Crash
                    </button>
                    <button type="button" className="demo-btn ghost" onClick={() => duplicate(task)} disabled={!advancedUnlocked}>
                      Duplicate msg
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {mode === 'manual' && !advancedUnlocked && (
        <p className="demo-disabled-hint">Crash and Duplicate unlock after you Complete one task.</p>
      )}

      <div className="demo-log" aria-live="polite">
        {allDone && <div className="demo-log-line ok">Workflow finished. No task was ever scanned.</div>}
        {log.map((line, index) => (
          <div key={`${index}-${line}`} className="demo-log-line">
            {line}
          </div>
        ))}
      </div>
    </DemoShell>
  )
}
