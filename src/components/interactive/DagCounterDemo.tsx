import { useState } from 'react'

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
  const [log, setLog] = useState<string[]>(['Prompt has remainingDependencies = 0, so it starts READY.'])

  const addLog = (line: string) => setLog((prev) => [line, ...prev].slice(0, 8))

  const update = (id: string, patch: Partial<Task>) =>
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  const claim = (task: Task) => {
    const attempt = task.attempt + 1
    update(task.id, { status: 'RUNNING', attempt })
    addLog(`CAS claim on ${task.label}: READY → RUNNING, attemptId #${attempt}, lease started.`)
  }

  const duplicate = (task: Task) => {
    addLog(`Duplicate SQS delivery for ${task.label}: CAS matched 0 documents (status is RUNNING). Worker exits, provider not called.`)
  }

  const crash = (task: Task) => {
    update(task.id, { status: 'READY' })
    addLog(`Worker crashed on ${task.label}. Lease expired → reconciler returns it to READY. Next claim gets a new attempt.`)
  }

  const complete = (task: Task) => {
    const lines = [`${task.label} COMPLETED (attempt #${task.attempt} still owns the lease).`]
    const next = tasks.map((t): Task => {
      if (t.id === task.id) return { ...t, status: 'COMPLETED' }
      if (!t.dependsOn.includes(task.id)) return t
      const remaining = t.remaining - 1
      lines.push(
        remaining === 0
          ? `${t.label}: remainingDependencies 1 → 0 → READY (outbox event written).`
          : `${t.label}: remainingDependencies ${t.remaining} → ${remaining}. Still waiting.`,
      )
      return { ...t, remaining, status: remaining === 0 ? 'READY' : t.status }
    })
    setTasks(next)
    setLog((prev) => [...lines.reverse(), ...prev].slice(0, 8))
  }

  const reset = () => {
    setTasks(INITIAL)
    setLog(['Reset. Prompt is READY.'])
  }

  const allDone = tasks.every((t) => t.status === 'COMPLETED')

  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">Dependency counter simulator</div>
          <p className="demo-hint">
            Claim and complete tasks. Watch Video's counter flip only when both images finish. Try a crash or a
            duplicate delivery.
          </p>
        </div>
        <button type="button" className="demo-btn ghost" onClick={reset}>
          Reset
        </button>
      </div>

      <div className="dag-grid">
        {tasks.map((task) => (
          <div key={task.id} className={`dag-task area-${task.id} status-${task.status.toLowerCase()}`}>
            <div className="dag-task-top">
              <span className="dag-task-label">{task.label}</span>
              <span className="dag-task-status">{task.status}</span>
            </div>
            <div className="dag-task-counter">
              remaining = <strong>{task.remaining}</strong>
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
                  <button type="button" className="demo-btn warn" onClick={() => crash(task)}>
                    Crash
                  </button>
                  <button type="button" className="demo-btn ghost" onClick={() => duplicate(task)}>
                    Duplicate msg
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="demo-log" aria-live="polite">
        {allDone && <div className="demo-log-line ok">Workflow finished. No task was ever scanned.</div>}
        {log.map((line, index) => (
          <div key={`${index}-${line}`} className="demo-log-line">
            {line}
          </div>
        ))}
      </div>
    </div>
  )
}
