import { useEffect, useRef, useState } from 'react'
import { DemoShell } from './DemoShell'
import { InternalLog } from './InternalLog'
import { useSimulation } from './useSimulation'

type Phase = 'ready' | 'running' | 'crashed' | 'ready-again' | 'completed'

const LEASE_SECONDS = 8

type Sim = {
  phase: Phase
  attempt: number
  leaseLeft: number
  owner: 'W1' | 'W2' | null
  blockedClaims: number
  lastBlockMsg: string
}

const START: Sim = {
  phase: 'ready',
  attempt: 0,
  leaseLeft: LEASE_SECONDS,
  owner: null,
  blockedClaims: 0,
  lastBlockMsg: '',
}

export default function LeaseExpiryDemo() {
  const [sim, setSim] = useState<Sim>(START)
  const [log, setLog] = useState<string[]>(['Claim a worker — internal lease / CAS decisions appear below.'])
  const seen = useRef(new Set<string>())
  const waitingOnLease = sim.phase === 'crashed'

  const pushLog = (key: string, line: string) => {
    if (seen.current.has(key)) return
    seen.current.add(key)
    setLog((prev) => [line, ...prev].slice(0, 8))
  }

  const { running, setRunning } = useSimulation(
    (dt) => {
      setSim((prev) => {
        if (prev.phase !== 'crashed') return prev
        const leaseLeft = Math.max(0, prev.leaseLeft - dt)
        if (leaseLeft <= 0) {
          return { ...prev, leaseLeft: 0, phase: 'ready-again', owner: null }
        }
        return { ...prev, leaseLeft }
      })
    },
    !waitingOnLease || sim.leaseLeft <= 0,
    140,
    0.75,
  )

  useEffect(() => {
    if (sim.phase === 'crashed' && sim.leaseLeft > 0) {
      const bucket = Math.floor(sim.leaseLeft)
      pushLog(
        `lease-tick-${sim.attempt}-${bucket}`,
        `Reconciler watching lease… ${sim.leaseLeft.toFixed(1)}s left before ${sim.owner}'s attempt #${sim.attempt} expires.`,
      )
    }
    if (sim.phase === 'ready-again') {
      pushLog(`expired-${sim.attempt}`, `Lease expired internally — task READY again. Stale attempt #${sim.attempt} can no longer complete.`)
    }
  }, [sim.phase, sim.leaseLeft, sim.attempt, sim.owner])

  const claim = (worker: 'W1' | 'W2') => {
    setSim((prev) => {
      if (prev.phase === 'running' || prev.phase === 'crashed') {
        const msg = `${worker} tried to claim — blocked. Lease held by ${prev.owner} (attempt #${prev.attempt}).`
        queueMicrotask(() => pushLog(`block-${prev.attempt}-${worker}-${prev.blockedClaims}`, `CAS matched 0 docs: ${msg}`))
        return {
          ...prev,
          blockedClaims: prev.blockedClaims + 1,
          lastBlockMsg: msg,
        }
      }
      if (prev.phase !== 'ready' && prev.phase !== 'ready-again') return prev
      const attempt = prev.attempt + 1
      const msg = `${worker} claimed the task (attempt #${attempt}) — lease started for ${LEASE_SECONDS}s.`
      queueMicrotask(() => pushLog(`claim-${attempt}`, msg))
      return {
        ...prev,
        phase: 'running',
        attempt,
        leaseLeft: LEASE_SECONDS,
        owner: worker,
        lastBlockMsg: msg,
      }
    })
    setRunning(false)
  }

  const crash = () => {
    setSim((prev) => {
      const attempt = prev.attempt
      const owner = prev.owner
      const msg = `${owner} crashed. Lease still reserved until timer hits 0.`
      queueMicrotask(() =>
        pushLog(`crash-${attempt}`, `${msg} (visibility timeout ≠ ownership — lease is ownership.)`),
      )
      return {
        ...prev,
        phase: 'crashed',
        leaseLeft: LEASE_SECONDS,
        lastBlockMsg: msg,
      }
    })
    setRunning(true)
  }

  const complete = () => {
    setSim((prev) => {
      const attempt = prev.attempt
      const owner = prev.owner
      const msg = `${owner} finalized attempt #${attempt}.`
      queueMicrotask(() =>
        pushLog(`complete-${attempt}`, `${msg} Completion CAS requires matching attemptId + lease.`),
      )
      return {
        ...prev,
        phase: 'completed',
        lastBlockMsg: msg,
      }
    })
    setRunning(false)
  }

  const reset = () => {
    setRunning(false)
    setSim(START)
    seen.current = new Set()
    setLog(['Reset. Claim a worker to start a lease.'])
  }

  const statusLabel =
    sim.phase === 'ready'
      ? 'Ready — waiting for a worker'
      : sim.phase === 'running'
        ? `Running · ${sim.owner} holds attempt #${sim.attempt}`
        : sim.phase === 'crashed'
          ? `${sim.owner} crashed — lease still reserved`
          : sim.phase === 'ready-again'
            ? 'Lease expired — task Ready again'
            : `Completed by ${sim.owner} · attempt #${sim.attempt}`

  return (
    <DemoShell
      title="Crash ≠ free immediately"
      goal="Two workers race one task. Only the lease owner may finish — a second claim is blocked until expiry."
      steps={[
        'Press Claim as Worker 1.',
        'Press “Worker 2 tries claim” — it should be blocked.',
        'Crash Worker 1, watch the timer, then Claim as Worker 2.',
      ]}
      afterSuccess={
        sim.phase === 'ready-again'
          ? 'Lease free. Claim as Worker 2 — new attempt id. Stale Worker 1 cannot finalize.'
          : sim.blockedClaims > 0 && sim.phase === 'running'
            ? 'Good — second worker was blocked. Now Crash Worker 1 to start the lease countdown.'
            : sim.phase === 'completed'
              ? 'Only the owning attempt finalized. That is lease + attemptId correctness.'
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
          <>
            <button type="button" className="demo-btn" onClick={() => claim('W1')}>
              Worker 1 claims
            </button>
            <button type="button" className="demo-btn" onClick={() => claim('W2')}>
              Worker 2 claims
            </button>
          </>
        )}
        {(sim.phase === 'running' || sim.phase === 'crashed') && (
          <button type="button" className="demo-btn ghost" onClick={() => claim(sim.owner === 'W1' ? 'W2' : 'W1')}>
            Other worker tries claim
          </button>
        )}
        {sim.phase === 'running' && (
          <>
            <button type="button" className="demo-btn" onClick={complete}>
              Owner completes
            </button>
            <button type="button" className="demo-btn warn" onClick={crash}>
              Crash owner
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

      <div className="demo-guts">
        <div className="demo-gut">
          <span className="demo-gut-label">Lease owner</span>
          <span className="demo-gut-value">{sim.owner ?? '—'}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Attempt id</span>
          <span className="demo-gut-value">{sim.attempt > 0 ? `#${sim.attempt}` : 'none'}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Blocked claims</span>
          <span className={`demo-gut-value ${sim.blockedClaims > 0 ? 'bad' : 'good'}`}>{sim.blockedClaims}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Who can finish?</span>
          <span className="demo-gut-value">
            {sim.phase === 'running' || sim.phase === 'crashed' ? sim.owner : sim.phase === 'completed' ? sim.owner : 'nobody'}
          </span>
        </div>
      </div>

      {sim.lastBlockMsg && <p className="demo-coach">{sim.lastBlockMsg}</p>}
      <InternalLog lines={log} ok={sim.phase === 'completed' || sim.phase === 'ready-again'} />
    </DemoShell>
  )
}
