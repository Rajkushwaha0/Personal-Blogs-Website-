import { useState } from 'react'
import { DemoShell } from './DemoShell'

type Step = 'connected' | 'demoted' | 'rejected'

export default function PermissionRevokeDemo() {
  const [step, setStep] = useState<Step>('connected')

  const reset = () => setStep('connected')
  const canWrite = step === 'connected'
  const opRejected = step === 'rejected'

  return (
    <DemoShell
      title="Socket open ≠ allowed to edit"
      goal="An admin revokes write access while Alice’s keystroke is still in flight — the coordinator must reject it."
      steps={[
        'Alice is connected with WRITE. Press “Admin revokes Alice”.',
        'Press “Alice’s keystroke arrives”.',
        'See the mutation rejected even though the TCP socket was still open.',
      ]}
      afterSuccess={
        opRejected
          ? 'Auth is checked at the mutation boundary every time — not only when the WebSocket first connected.'
          : step === 'demoted'
            ? 'Socket may still be open. Send the in-flight op next.'
            : undefined
      }
    >
      <div className="demo-auth-panel">
        <div className={`demo-auth-card ${canWrite ? 'ok' : 'rejected'}`}>
          <h4>Alice’s browser</h4>
          <p>
            WebSocket: <strong>{opRejected ? 'closing now' : 'still open'}</strong>
          </p>
          <p>
            Permission: <strong>{canWrite ? 'WRITE' : 'REVOKED'}</strong>
          </p>
          {(step === 'demoted' || opRejected) && <p>In-flight op: insert(&quot;x&quot;) at cursor</p>}
        </div>
        <div className={`demo-auth-card ${opRejected ? 'rejected' : step === 'connected' ? 'ok' : ''}`}>
          <h4>Document coordinator</h4>
          <p>
            {step === 'connected' && 'Accepts ops from Alice (WRITE lease valid).'}
            {step === 'demoted' && 'Permission cache invalidated. Waiting for next op.'}
            {step === 'rejected' && 'OP_REJECTED — never written to the log, never broadcast.'}
          </p>
        </div>
      </div>

      <div className="demo-actions">
        {step === 'connected' && (
          <button type="button" className="demo-btn warn" onClick={() => setStep('demoted')}>
            Admin revokes Alice
          </button>
        )}
        {step === 'demoted' && (
          <button type="button" className="demo-btn" onClick={() => setStep('rejected')}>
            Alice&apos;s keystroke arrives
          </button>
        )}
        {step === 'rejected' && (
          <button type="button" className="demo-btn" disabled>
            Mutation blocked
          </button>
        )}
        <button type="button" className="demo-btn ghost" onClick={reset}>
          Reset
        </button>
      </div>

      <div className="demo-stats">
        <div className="demo-stat">
          <span className="demo-stat-label">Document changed?</span>
          <span className={`demo-stat-value ${opRejected ? 'good' : ''}`}>{opRejected ? 'No' : 'Not yet'}</span>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">What Alice sees next</span>
          <span className="demo-stat-value">{opRejected ? 'Editor locks read-only' : 'Still looks editable'}</span>
        </div>
      </div>
    </DemoShell>
  )
}
