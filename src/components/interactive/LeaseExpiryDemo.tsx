import { useState } from 'react'
import { DemoShell } from './DemoShell'
import { useSimulation } from './useSimulation'

type Phase = 'ready' | 'running' | 'crashed' | 'ready-again' | 'completed'

const LEASE_SECONDS = 5

type Sim = { phase: Phase; attempt: number; leaseLeft: number }

export default function LeaseExpiryDemo() {
  const [sim, setSim] = useState<Sim>({ phase: 'ready', attempt: 0, leaseLeft: LEASE_SECONDS })
  const waitingOnLease = sim.phase === 'crashed'

  const { running, setRunning } = useSimulation(
    (dt) => {
      setSim((prev) => {
        if (prev.phase !== 'crashed') return prev
        const leaseLeft = Math.max(0, prev.leaseLeft - dt)
        if (leaseLeft <= 0) {
          return { ...prev, leaseLeft: 0, phase: 'ready-again' }
        }
        return { ...prev, leaseLeft }
      })
    },
    !waitingOnLease || sim.leaseLeft <= 0,
    100,
    1,
  )

  const claim = () => {
    setSim((prev) => ({
      phase: 'running',
      attempt: prev.attempt + 1,
      leaseLeft: LEASE_SECONDS,
    }))
    setRunning(false)
  }

  const crash = () => {
    setSim((prev) => ({ ...prev, phase: 'crashed', leaseLeft: LEASE_SECONDS }))
    setRunning(true)
  }

  const complete = () => {
    setSim((prev) => ({ ...prev, phase: 'completed' }))
    setRunning(false)
  }

  const reset = () => {
    setRunning(false)
    setSim({ phase: 'ready', attempt: 0, leaseLeft: LEASE_SECONDS })
  }

  const statusLabel =
    sim.phase === 'ready'
      ? 'Ready — waiting for a worker'
      : sim.phase === 'running'
        ? `Running · attempt #${sim.attempt} holds the lease`
        : sim.phase === 'crashed'
          ? 'Worker crashed — lease still reserved'
          : sim.phase === 'ready-again'
            ? 'Lease expired — task Ready again'
            : `Completed by attempt #${sim.attempt}`

  return (
    <DemoShell
      title="Crash ≠ free immediately"
      goal="A crashed worker still “owns” the task until its lease timer expires."
      steps={[
        'Press Claim to start the task (lease begins).',
        'Press Crash. Notice it is not Ready yet.',
        'Watch the countdown. When it hits 0, Claim again with a new attempt.',
      ]}
      afterSuccess={
        sim.phase === 'ready-again'
          ? 'Now Claim again — you get a new attempt id. Only the owning attempt may Complete.'
          : sim.phase === 'completed'
            ? 'Completion is also lease-aware: a stale attempt cannot finalize after expiry.'
            : undefined
      }
    >
      <div className="demo-lease-timer">
        <div>
          <div className="demo-stat-label">Task: Generate Image A</div>
          <div>{statusLabel}</div>
        </div>
        <strong
          className={
            waitingOnLease ? 'demo-stat-value bad' : sim.phase === 'ready-again' ? 'demo-stat-value good' : ''
          }
        >
          {waitingOnLease ? `${sim.leaseLeft.toFixed(1)}s` : sim.phase === 'running' ? `${LEASE_SECONDS}.0s` : '—'}
        </strong>
      </div>

      <div className="demo-actions">
        {(sim.phase === 'ready' || sim.phase === 'ready-again') && (
          <button type="button" className="demo-btn" onClick={claim}>
            Claim
          </button>
        )}
        {sim.phase === 'running' && (
          <>
            <button type="button" className="demo-btn" onClick={complete}>
              Complete
            </button>
            <button type="button" className="demo-btn warn" onClick={crash}>
              Crash worker
            </button>
          </>
        )}
        {waitingOnLease && running && (
          <button type="button" className="demo-btn ghost" onClick={() => setRunning(false)}>
            Pause timer
          </button>
        )}
        {waitingOnLease && !running && sim.leaseLeft > 0 && (
          <button type="button" className="demo-btn" onClick={() => setRunning(true)}>
            Resume timer
          </button>
        )}
        <button type="button" className="demo-btn ghost" onClick={reset}>
          Reset
        </button>
      </div>

      <div className="demo-stats">
        <div className="demo-stat">
          <span className="demo-stat-label">Attempt id</span>
          <span className="demo-stat-value">{sim.attempt > 0 ? `#${sim.attempt}` : 'none yet'}</span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">Who can finish it?</span>
          <span className="demo-stat-value">
            {sim.phase === 'running' || sim.phase === 'crashed'
              ? `Only attempt #${sim.attempt}`
              : sim.phase === 'ready-again'
                ? 'Next claim gets a new attempt'
                : sim.phase === 'completed'
                  ? `Attempt #${sim.attempt} finalized`
                  : 'Nobody yet'}
          </span>
        </div>
      </div>
    </DemoShell>
  )
}
