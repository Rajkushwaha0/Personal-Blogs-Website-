import { useEffect, useMemo, useState } from 'react'
import { DemoShell } from './DemoShell'

type Status = 'ACTIVE' | 'LOCKED' | 'CONSUMED' | 'REPLACED' | 'EXPIRED'

type Challenge = {
  id: string
  otp: string
  otpHash: string
  status: Status
  attemptsUsed: number
  maxAttempts: number
}

type RedisView = {
  cooldown: number
  sendHour: number
  accountFails: number
}

type Msg = { tone: 'ok' | 'warn' | 'danger' | 'info'; text: string }

const EMAIL = 'raj@shop.example'
const MAX_ATTEMPTS = 3
const MAX_SENDS = 5
/** Demo uses 5s so you can learn without waiting; production often ~30s. */
const COOLDOWN_SEC = 5

function demoHash(challengeId: string, otp: string) {
  let h = 0
  const s = `${challengeId}:${otp}:pepper`
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return `hmac_${h.toString(16).padStart(8, '0')}`
}

function newOtp() {
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')
}

function newId() {
  return `C${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

type State = {
  challenges: Challenge[]
  currentId: string | null
  redis: RedisView
  redisDown: boolean
  delivery: 'none' | 'sending' | 'sent'
  inbox: string | null
  sessions: number
  message: Msg
  guideStep: number
  tick: number
}

const GUIDE = [
  'Step 1 — Click Send OTP. Note: 3 attempts, send count 1/5, cooldown starts.',
  'Step 2 — Click “Wrong OTP” twice. Attempts become 1/3 then 2/3. Same code stays valid.',
  'Step 3 — Wrong OTP again → challenge LOCKED. No automatic new email.',
  'Step 4 — After cooldown, Resend → new challenge; old one REPLACED. Account fails stay.',
  'Step 5 — Fill correct + Verify once. Then try Double Verify — sessions stay at 1.',
]

function initial(): State {
  return {
    challenges: [],
    currentId: null,
    redis: { cooldown: 0, sendHour: 0, accountFails: 0 },
    redisDown: false,
    delivery: 'none',
    inbox: null,
    sessions: 0,
    message: {
      tone: 'info',
      text: 'Follow the steps below. Wrong OTP does NOT send a new code — only Resend does.',
    },
    guideStep: 0,
    tick: 0,
  }
}

export default function OtpPipelineDemo() {
  const [state, setState] = useState<State>(initial)
  const [input, setInput] = useState('')

  const current = useMemo(
    () => state.challenges.find((c) => c.id === state.currentId) ?? null,
    [state.challenges, state.currentId],
  )

  useEffect(() => {
    const t = window.setInterval(() => {
      setState((prev) => {
        const cooldown = Math.max(0, prev.redis.cooldown - 1)
        let delivery = prev.delivery
        let inbox = prev.inbox
        if (delivery === 'sending') {
          delivery = 'sent'
          const ch = prev.challenges.find((c) => c.id === prev.currentId)
          inbox = ch?.otp ?? inbox
        }
        return {
          ...prev,
          redis: { ...prev.redis, cooldown },
          delivery,
          inbox,
          tick: prev.tick + 1,
        }
      })
    }, 1000)
    return () => window.clearInterval(t)
  }, [])

  const mintChallenge = (
    prev: State,
    opts: { replaceCurrent: boolean },
  ): { next: State; challenge: Challenge } | { error: Msg } => {
    if (prev.redisDown) {
      return {
        error: {
          tone: 'danger',
          text: 'Redis down → fail closed. No send. Abuse controls unavailable.',
        },
      }
    }
    if (prev.redis.cooldown > 0) {
      return {
        error: {
          tone: 'warn',
          text: `Resend cooldown: wait ${prev.redis.cooldown}s. (Demo 5s · prod often ~30s)`,
        },
      }
    }
    if (prev.redis.sendHour >= MAX_SENDS) {
      return {
        error: {
          tone: 'danger',
          text: `Send quota exhausted: ${prev.redis.sendHour}/${MAX_SENDS} this hour. Try later.`,
        },
      }
    }

    const id = newId()
    const otp = newOtp()
    const challenge: Challenge = {
      id,
      otp,
      otpHash: demoHash(id, otp),
      status: 'ACTIVE',
      attemptsUsed: 0,
      maxAttempts: MAX_ATTEMPTS,
    }

    const challenges = prev.challenges.map((c) =>
      opts.replaceCurrent && c.id === prev.currentId && (c.status === 'ACTIVE' || c.status === 'LOCKED')
        ? { ...c, status: 'REPLACED' as const }
        : c,
    )

    const next: State = {
      ...prev,
      challenges: [challenge, ...challenges].slice(0, 5),
      currentId: id,
      redis: {
        ...prev.redis,
        cooldown: COOLDOWN_SEC,
        sendHour: prev.redis.sendHour + 1,
      },
      delivery: 'sending',
      inbox: null,
      message: {
        tone: 'ok',
        text: `Challenge ${id} ACTIVE · OTP sent via Notification P0 · ${MAX_ATTEMPTS} attempts · send ${prev.redis.sendHour + 1}/${MAX_SENDS}`,
      },
    }
    return { next, challenge }
  }

  const sendOtp = () => {
    setState((prev) => {
      const result = mintChallenge(prev, { replaceCurrent: Boolean(prev.currentId) })
      if ('error' in result) {
        return { ...prev, message: result.error }
      }
      return {
        ...result.next,
        guideStep: Math.max(prev.guideStep, 1),
      }
    })
    setInput('')
  }

  const resend = () => {
    setState((prev) => {
      if (!prev.currentId) {
        return { ...prev, message: { tone: 'warn', text: 'Send an OTP first.' } }
      }
      const cur = prev.challenges.find((c) => c.id === prev.currentId)
      if (!cur || (cur.status !== 'ACTIVE' && cur.status !== 'LOCKED')) {
        return {
          ...prev,
          message: { tone: 'warn', text: 'Nothing to replace — send a fresh OTP.' },
        }
      }
      const result = mintChallenge(prev, { replaceCurrent: true })
      if ('error' in result) {
        return { ...prev, message: result.error }
      }
      // Account-level fails must NOT reset on resend
      return {
        ...result.next,
        redis: {
          ...result.next.redis,
          accountFails: prev.redis.accountFails,
        },
        message: {
          tone: 'ok',
          text: `Resend OK → new challenge ${result.challenge.id}. Old ${cur.id} REPLACED. Account fails still ${prev.redis.accountFails} (not reset).`,
        },
        guideStep: Math.max(prev.guideStep, 4),
      }
    })
    setInput('')
  }

  const submitWrong = () => {
    setState((prev) => {
      if (prev.redisDown) {
        return {
          ...prev,
          message: { tone: 'danger', text: 'Redis down → verify fail closed.' },
        }
      }
      const ch = prev.challenges.find((c) => c.id === prev.currentId)
      if (!ch || ch.status !== 'ACTIVE') {
        return {
          ...prev,
          message: {
            tone: 'warn',
            text: ch?.status === 'LOCKED'
              ? `${ch.id} is LOCKED. Request a new code with Resend (after cooldown).`
              : 'No ACTIVE challenge to verify.',
          },
        }
      }

      const attemptsUsed = ch.attemptsUsed + 1
      const accountFails = prev.redis.accountFails + 1
      const locked = attemptsUsed >= ch.maxAttempts

      const challenges = prev.challenges.map((c) =>
        c.id === ch.id
          ? {
              ...c,
              attemptsUsed,
              status: locked ? ('LOCKED' as const) : c.status,
            }
          : c,
      )

      const remaining = Math.max(0, ch.maxAttempts - attemptsUsed)

      return {
        ...prev,
        challenges,
        redis: { ...prev.redis, accountFails },
        // Same inbox OTP — we do NOT mint a new code on wrong attempt
        message: locked
          ? {
              tone: 'danger',
              text: `3rd wrong attempt → ${ch.id} LOCKED. Same OTP is dead. No auto-send. Use Resend after cooldown.`,
            }
          : {
              tone: 'warn',
              text: `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining. Current code still valid — no new email.`,
            },
        guideStep: Math.max(prev.guideStep, locked ? 3 : 2),
      }
    })
  }

  const verifyCorrect = () => {
    const otp = input.length === 6 ? input : current?.otp
    if (!otp) return

    setState((prev) => {
      if (prev.redisDown) {
        return {
          ...prev,
          message: { tone: 'danger', text: 'Redis down → verify fail closed.' },
        }
      }
      const ch = prev.challenges.find((c) => c.id === prev.currentId)
      if (!ch) {
        return { ...prev, message: { tone: 'warn', text: 'No challenge.' } }
      }
      if (ch.status !== 'ACTIVE') {
        return {
          ...prev,
          message: {
            tone: 'danger',
            text: `${ch.id} is ${ch.status} — cannot verify. (REPLACED/LOCKED/CONSUMED/EXPIRED all reject.)`,
          },
        }
      }

      // 1) Cryptographic check FIRST
      const submittedHash = demoHash(ch.id, otp)
      if (submittedHash !== ch.otpHash) {
        // same path as wrong — but via typed input
        const attemptsUsed = ch.attemptsUsed + 1
        const locked = attemptsUsed >= ch.maxAttempts
        return {
          ...prev,
          challenges: prev.challenges.map((c) =>
            c.id === ch.id
              ? { ...c, attemptsUsed, status: locked ? ('LOCKED' as const) : c.status }
              : c,
          ),
          redis: { ...prev.redis, accountFails: prev.redis.accountFails + 1 },
          message: {
            tone: 'warn',
            text: locked
              ? 'HMAC mismatch → LOCKED after max attempts.'
              : `HMAC mismatch. ${ch.maxAttempts - attemptsUsed} left. OTP unchanged.`,
          },
        }
      }

      // 2) Atomic consume only after HMAC match (simulate modifiedCount)
      if (ch.status !== 'ACTIVE' || ch.attemptsUsed >= ch.maxAttempts) {
        return {
          ...prev,
          message: { tone: 'danger', text: 'Consume conditions failed.' },
        }
      }

      const challenges = prev.challenges.map((c) =>
        c.id === ch.id ? { ...c, status: 'CONSUMED' as const } : c,
      )

      return {
        ...prev,
        challenges,
        sessions: prev.sessions + 1,
        message: {
          tone: 'ok',
          text: `HMAC OK → atomic CONSUMED → session #${prev.sessions + 1} created (idempotent key=${ch.id}).`,
        },
        guideStep: Math.max(prev.guideStep, 5),
      }
    })
  }

  const doubleVerify = () => {
    setState((prev) => {
      const ch = prev.challenges.find((c) => c.id === prev.currentId)
      if (!ch || ch.status !== 'ACTIVE') {
        if (ch?.status === 'CONSUMED') {
          return {
            ...prev,
            message: {
              tone: 'ok',
              text: `Both tabs raced: first already CONSUMED. Second gets modifiedCount=0. Sessions stay ${prev.sessions}.`,
            },
          }
        }
        return {
          ...prev,
          message: { tone: 'warn', text: 'Need an ACTIVE challenge with a correct code ready.' },
        }
      }

      const submittedHash = demoHash(ch.id, ch.otp)
      if (submittedHash !== ch.otpHash) {
        return prev
      }

      // Only one consume wins
      return {
        ...prev,
        challenges: prev.challenges.map((c) =>
          c.id === ch.id ? { ...c, status: 'CONSUMED' as const } : c,
        ),
        sessions: prev.sessions + 1,
        message: {
          tone: 'ok',
          text: `Double-submit: Tab A consumes (+1 session). Tab B loses atomic race. Sessions = ${prev.sessions + 1} (not +2).`,
        },
        guideStep: Math.max(prev.guideStep, 5),
      }
    })
  }

  const attemptsLeft = current
    ? Math.max(0, current.maxAttempts - current.attemptsUsed)
    : MAX_ATTEMPTS

  return (
    <DemoShell
      title="OTP playground (simple)"
      goal="Learn the real lifecycle: 3 wrong tries lock the challenge; only Resend creates a new OTP; verify checks HMAC before consume."
      steps={GUIDE}
      afterSuccess={state.message.text}
      footnote="Demo hash is illustrative. Production: HMAC-SHA256 + timingSafeEqual, pepper in Secrets Manager, encrypted delivery payload for Notification retries."
    >
      <div className="otp-actions" role="group" aria-label="Actions">
        <button type="button" className="demo-btn" onClick={sendOtp}>
          Send OTP
        </button>
        <button type="button" className="demo-btn ghost" onClick={resend}>
          Resend {state.redis.cooldown > 0 ? `(${state.redis.cooldown}s)` : ''}
        </button>
        <button type="button" className="demo-btn warn" onClick={submitWrong}>
          Wrong OTP
        </button>
        <button
          type="button"
          className="demo-btn ghost"
          onClick={() => current?.status === 'ACTIVE' && setInput(current.otp)}
          disabled={!current || current.status !== 'ACTIVE'}
        >
          Fill correct
        </button>
        <button type="button" className="demo-btn" onClick={verifyCorrect}>
          Verify
        </button>
        <button type="button" className="demo-btn warn" onClick={doubleVerify}>
          Double Verify
        </button>
        <button
          type="button"
          className={`demo-btn ${state.redisDown ? 'warn' : 'ghost'}`}
          onClick={() =>
            setState((prev) => ({
              ...prev,
              redisDown: !prev.redisDown,
              message: {
                tone: !prev.redisDown ? 'danger' : 'ok',
                text: !prev.redisDown
                  ? 'Redis crashed — request/verify fail closed.'
                  : 'Redis recovered. Note: in-memory counters may look reset after real restarts.',
              },
            }))
          }
        >
          {state.redisDown ? 'Recover Redis' : 'Redis down'}
        </button>
        <button type="button" className="demo-btn ghost" onClick={() => { setState(initial()); setInput('') }}>
          Reset
        </button>
      </div>

      <div className="otp-verify-row">
        <label className="otp-input-label">
          OTP input
          <input
            className="otp-input"
            inputMode="numeric"
            maxLength={6}
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
          />
        </label>
      </div>

      <div className={`otp-banner tone-${state.message.tone}`}>{state.message.text}</div>

      <div className="demo-guts otp-dash">
        <div className="demo-stat">
          <div className="demo-stat-label">Attempts left</div>
          <div className={`demo-stat-value${attemptsLeft === 0 ? ' bad' : ' good'}`}>
            {current ? `${attemptsLeft}/${current.maxAttempts}` : '—'}
          </div>
          <div className="notif-stat-sub">per challenge</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Cooldown</div>
          <div className={`demo-stat-value${state.redis.cooldown ? ' bad' : ' good'}`}>
            {state.redis.cooldown}s
          </div>
          <div className="notif-stat-sub">resend gate</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Send quota</div>
          <div className={`demo-stat-value${state.redis.sendHour >= MAX_SENDS ? ' bad' : ''}`}>
            {state.redis.sendHour}/{MAX_SENDS}
          </div>
          <div className="notif-stat-sub">per hour</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Account fails</div>
          <div className="demo-stat-value">{state.redis.accountFails}</div>
          <div className="notif-stat-sub">survives resend</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Sessions</div>
          <div className="demo-stat-value">{state.sessions}</div>
          <div className="notif-stat-sub">after consume</div>
        </div>
      </div>

      <div className="otp-panels otp-panels-2">
        <section className="otp-panel">
          <h4>Three separate controls</h4>
          <ul className="otp-limits">
            <li>
              <strong>Verification attempts</strong>
              <span>
                {current
                  ? `${current.attemptsUsed}/${current.maxAttempts} used on ${current.id}`
                  : 'none yet'}
              </span>
            </li>
            <li>
              <strong>Resend cooldown</strong>
              <span>{state.redis.cooldown > 0 ? `${state.redis.cooldown}s left` : 'ready'}</span>
            </li>
            <li>
              <strong>Send quota</strong>
              <span>
                {state.redis.sendHour}/{MAX_SENDS} sends this hour
              </span>
            </li>
          </ul>
          <p className="otp-inbox">
            <strong>{EMAIL}</strong>
            <br />
            Inbox: {state.inbox ? <code>{state.inbox}</code> : state.delivery === 'sending' ? 'sending via P0…' : '—'}
            {state.redisDown && ' · Redis DOWN'}
          </p>
        </section>

        <section className="otp-panel">
          <h4>Mongo challenges (source of truth)</h4>
          {state.challenges.length === 0 ? (
            <p className="otp-empty">Empty — click Send OTP.</p>
          ) : (
            <ul className="otp-challenges">
              {state.challenges.map((c) => (
                <li key={c.id} className={`tone-${c.status.toLowerCase()}`}>
                  <code>{c.id}</code>
                  <span>
                    {c.status} · attempts {c.attemptsUsed}/{c.maxAttempts}
                  </span>
                  <span className="otp-hash">{c.otpHash}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="otp-empty" style={{ marginTop: '0.65rem' }}>
            Redis keys (concept): <code>otp:cooldown:…</code>, <code>otp:send:…</code>,{' '}
            <code>otp:verify:fail:…</code> — not the OTP itself.
          </p>
        </section>
      </div>
    </DemoShell>
  )
}
