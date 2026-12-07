import { useState } from 'react'
import { DemoShell } from './DemoShell'

type Status = 'WAITING' | 'READY' | 'RUNNING' | 'COMPLETED'

type Task = {
  id: string
  label: string
  dependsOn: string[]
  remaining: number
  status: Status
  attempt: number
}

const INITIAL: Task[] = [
  { id: 'prompt', label: 'Prompt', dependsOn: [], remaining: 0, status: 'READY', attempt: 0 },
  { id: 'imageA', label: 'Image A', dependsOn: ['prompt'], remaining: 1, status: 'WAITING', attempt: 0 },
  { id: 'imageB', label: 'Image B', dependsOn: ['prompt'], remaining: 1, status: 'WAITING', attempt: 0 },
  { id: 'video', label: 'Video', dependsOn: ['imageA', 'imageB'], remaining: 2, status: 'WAITING', attempt: 0 },
  { id: 'audio', label: 'Audio', dependsOn: ['video'], remaining: 1, status: 'WAITING', attempt: 0 },
]

export default function DagCounterDemo() {
  const [tasks, setTasks] = useState<Task[]>(INITIAL)
  const [log, setLog] = useState<string[]>(['Prompt is ready (nothing left to wait for).'])
  const [completedOnce, setCompletedOnce] = useState(false)

  const addLog = (line: string) => setLog((prev) => [line, ...prev].slice(0, 8))

  const update = (id: string, patch: Partial<Task>) =>
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  const claim = (task: Task) => {
    const attempt = task.attempt + 1
    update(task.id, { status: 'RUNNING', attempt })
    addLog(`Started ${task.label} (claim locked it; attempt #${attempt}, lease started).`)
  }

  const duplicate = (task: Task) => {
    addLog(`Duplicate message for ${task.label}: already running, so the second worker exits. Provider not called again (CAS matched 0 docs).`)
  }

  const crash = (task: Task) => {
    update(task.id, { status: 'READY' })
    addLog(`Worker crashed on ${task.label}. After the lease expires, it becomes Ready again for a new attempt.`)
  }

  const complete = (task: Task) => {
    const lines = [`${task.label} finished (attempt #${task.attempt} still owns the lease).`]
    const next = tasks.map((t): Task => {
      if (t.id === task.id) return { ...t, status: 'COMPLETED' }
      if (!t.dependsOn.includes(task.id)) return t
      const remaining = t.remaining - 1
      lines.push(
        remaining === 0
          ? `${t.label}: waiting counter 1 → 0 → Ready (child woken).`
          : `${t.label}: waiting counter ${t.remaining} → ${remaining}. Still waiting.`,
      )
      return { ...t, remaining, status: remaining === 0 ? 'READY' : t.status }
    })
    setTasks(next)
    setCompletedOnce(true)
    setLog((prev) => [...lines.reverse(), ...prev].slice(0, 8))
  }

  const reset = () => {
    setTasks(INITIAL)
    setLog(['Reset. Prompt is Ready.'])
    setCompletedOnce(false)
  }

  const allDone = tasks.every((t) => t.status === 'COMPLETED')
  const advancedUnlocked = completedOnce

  return (
    <DemoShell
      title="Dependency counter"
      goal="Watch Video unlock only after both images finish — without scanning the whole graph."
      steps={[
        'Press Claim on Prompt, then Complete.',
        'Claim and Complete Image A and Image B.',
        'Watch Video’s waiting counter go 2 → 1 → 0, then Claim it.',
      ]}
      afterSuccess={
        allDone
          ? 'Workflow finished. Optional: Reset, Claim Prompt, then try Crash or Duplicate message.'
          : advancedUnlocked
            ? 'Happy path works. On a RUNNING task, try Crash or Duplicate message.'
            : undefined
      }
      headerAction={
        <button type="button" className="demo-btn ghost" onClick={reset}>
          Reset
        </button>
      }
    >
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
            </div>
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
                  <button
                    type="button"
                    className="demo-btn warn"
                    onClick={() => crash(task)}
                    disabled={!advancedUnlocked}
                    title={!advancedUnlocked ? 'Complete one task first' : undefined}
                  >
                    Crash
                  </button>
                  <button
                    type="button"
                    className="demo-btn ghost"
                    onClick={() => duplicate(task)}
                    disabled={!advancedUnlocked}
                    title={!advancedUnlocked ? 'Complete one task first' : undefined}
                  >
                    Duplicate msg
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {!advancedUnlocked && (
        <p className="demo-disabled-hint">Crash and Duplicate stay locked until you Complete one task on the happy path.</p>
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
