import { useMemo, useState } from 'react'
import { DemoShell } from './DemoShell'
import { useSimulation } from './useSimulation'

type Lane = 'priority' | 'normal'
type Kind = 'otp' | 'meeting' | 'mail' | 'bulk'
type Priority = 'P0' | 'P1' | 'P2' | 'P3'
type MsgStatus =
  | 'ACCEPTED'
  | 'OUTBOX'
  | 'QUEUED'
  | 'PROCESSING'
  | 'SENT'
  | 'DELIVERED'
  | 'RETRYING'
  | 'FAILED'
  | 'DLQ'
  | 'UNKNOWN'

type FailureMode = 'healthy' | 'lambda-crash' | 'provider-429' | 'sqs-down'

type Msg = {
  id: string
  kind: Kind
  priority: Priority
  lane: Lane
  label: string
  status: MsgStatus
  attempts: number
  enqueuedAt: number
  retryAt: number
  webhookAt: number
  providerAccepted: boolean
  crashSeen: boolean
}

type OutboxRow = {
  id: string
  msgId: string
  label: string
  status: 'PENDING' | 'PUBLISHED' | 'RETRY'
  attempts: number
  availableAt: number
}

type Slot = {
  msgId: string | null
  state: 'idle' | 'busy' | 'crashed' | 'backoff'
  until: number
}

type Event = { t: number; text: string; tone?: 'ok' | 'warn' | 'danger' }

type World = {
  t: number
  messages: Record<string, Msg>
  outbox: OutboxRow[]
  priorityQ: string[]
  normalQ: string[]
  prioritySlots: Slot[]
  normalSlots: Slot[]
  bulkLeft: number
  bulkDone: number
  bulkTotal: number
  provider: { state: 'ok' | '429'; limitedUntil: number }
  sqsUp: boolean
  failureMode: FailureMode
  otpStream: boolean
  nextOtpAt: number
  events: Event[]
  coach: string
  dlq: string[]
  /** Slow normal drain so congestion stays inspectable. */
  normalPace: number
  normalAcc: number
}

const BULK_TOTAL = 200
const PRIORITY_CONCURRENCY = 2
const NORMAL_CONCURRENCY = 2
const MAX_RETRY = 3
const VISIBILITY = 1.4

let seq = 0
function nid(p: string) {
  seq += 1
  return `${p}${seq}`
}

function fmt(t: number) {
  const ms = Math.floor((t % 1) * 1000)
  const s = Math.floor(t) % 60
  const m = Math.floor(t / 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

function emptyWorld(): World {
  return {
    t: 0,
    messages: {},
    outbox: [],
    priorityQ: [],
    normalQ: [],
    prioritySlots: Array.from({ length: PRIORITY_CONCURRENCY }, () => ({
      msgId: null,
      state: 'idle',
      until: 0,
    })),
    normalSlots: Array.from({ length: NORMAL_CONCURRENCY }, () => ({
      msgId: null,
      state: 'idle',
      until: 0,
    })),
    bulkLeft: 0,
    bulkDone: 0,
    bulkTotal: 0,
    provider: { state: 'ok', limitedUntil: 0 },
    sqsUp: true,
    failureMode: 'healthy',
    otpStream: false,
    nextOtpAt: 0,
    events: [
      {
        t: 0,
        text: 'System idle. Start bulk + OTP stream, then inject a failure and watch recovery.',
        tone: 'ok',
      },
    ],
    coach:
      'Predict before you break things: will OTP be lost? Will bulk stop? Then inject a failure and check the timeline.',
    dlq: [],
    normalPace: 1.6, // msgs/sec — keeps Normal congested for a while
    normalAcc: 0,
  }
}

function log(w: World, text: string, tone?: Event['tone']) {
  w.events = [{ t: w.t, text, tone }, ...w.events].slice(0, 14)
}

function accept(
  w: World,
  kind: Kind,
  priority: Priority,
  label: string,
  opts?: { quiet?: boolean },
): Msg {
  const lane: Lane = priority === 'P0' || priority === 'P1' ? 'priority' : 'normal'
  const id = nid(kind === 'otp' ? 'otp' : kind === 'meeting' ? 'mtg' : kind === 'mail' ? 'mail' : 'blk')
  const msg: Msg = {
    id,
    kind,
    priority,
    lane,
    label,
    status: 'ACCEPTED',
    attempts: 0,
    enqueuedAt: w.t,
    retryAt: 0,
    webhookAt: 0,
    providerAccepted: false,
    crashSeen: false,
  }
  w.messages[id] = msg
  const ob: OutboxRow = {
    id: nid('obx'),
    msgId: id,
    label,
    status: 'PENDING',
    attempts: 0,
    availableAt: w.t,
  }
  w.outbox = [ob, ...w.outbox].slice(0, 24)
  if (!opts?.quiet) {
    log(w, `${label} API received → persisted ACCEPTED + outbox PENDING`, 'ok')
  }
  return msg
}

function tryPublish(w: World, row: OutboxRow) {
  const msg = w.messages[row.msgId]
  if (!msg) {
    row.status = 'PUBLISHED'
    return
  }
  row.attempts += 1

  if (!w.sqsUp || w.failureMode === 'sqs-down') {
    msg.status = 'OUTBOX'
    row.status = 'RETRY'
    row.availableAt = w.t + 1.1
    log(w, `SQS unavailable — ${msg.label} stays in outbox (durable, not lost)`, 'warn')
    w.coach = 'Durable acceptance: API already returned success. Dispatcher will publish when SQS recovers.'
    return
  }

  msg.status = 'QUEUED'
  msg.enqueuedAt = w.t
  row.status = 'PUBLISHED'
  if (msg.lane === 'priority') w.priorityQ = [...w.priorityQ, msg.id]
  else w.normalQ = [...w.normalQ, msg.id]
  log(w, `${msg.label} published → ${msg.lane === 'priority' ? 'Priority' : 'Normal'} SQS (${msg.priority})`, 'ok')
}

function drainOutbox(w: World) {
  // Recover mode: if healthy and sqs up, publish pending/retry
  if (!w.sqsUp && w.failureMode === 'sqs-down') return
  for (const row of w.outbox) {
    if ((row.status === 'PENDING' || row.status === 'RETRY') && row.availableAt <= w.t) {
      row.status = 'PENDING'
      tryPublish(w, row)
    }
  }
}

function oldestAge(w: World, ids: string[]) {
  let oldest = 0
  for (const id of ids) {
    const m = w.messages[id]
    if (!m) continue
    oldest = Math.max(oldest, w.t - m.enqueuedAt)
  }
  return oldest
}

function isClaimable(m: Msg, t: number) {
  if (m.retryAt > t) return false
  // UNKNOWN = crash gap waiting for visibility timeout; once due, SQS redelivers it.
  return (
    m.status === 'QUEUED' ||
    m.status === 'RETRYING' ||
    m.status === 'UNKNOWN'
  )
}

/** When visibility timeout elapses, redelivery becomes a normal claimable queue message. */
function applyVisibilityTimeout(w: World) {
  for (const id of [...w.priorityQ, ...w.normalQ]) {
    const m = w.messages[id]
    if (m && m.status === 'UNKNOWN' && m.retryAt <= w.t) {
      m.status = 'QUEUED'
      log(w, `Visibility timeout — ${m.label} redelivered to queue (was UNKNOWN)`, 'warn')
    }
  }
}

function pullIntoSlots(w: World, lane: Lane) {
  const slots = lane === 'priority' ? w.prioritySlots : w.normalSlots
  const q = lane === 'priority' ? w.priorityQ : w.normalQ

  for (const slot of slots) {
    if (slot.state === 'crashed' && slot.until > w.t) continue
    if (slot.state === 'backoff' && slot.until > w.t) continue
    if (slot.state === 'crashed' && slot.until <= w.t) {
      slot.state = 'idle'
      slot.msgId = null
    }
    if (slot.state === 'backoff' && slot.until <= w.t) {
      slot.state = 'idle'
      slot.msgId = null
    }
    if (slot.state !== 'idle') continue

    const idx = q.findIndex((id) => {
      const m = w.messages[id]
      return m ? isClaimable(m, w.t) : false
    })
    if (idx < 0) continue
    const [id] = q.splice(idx, 1)
    const msg = w.messages[id]
    if (!msg) continue

    slot.msgId = id
    slot.state = 'busy'
    slot.until = w.t + (lane === 'priority' ? 0.55 : 0.7)
    msg.status = 'PROCESSING'
    log(
      w,
      `${lane === 'priority' ? 'Priority' : 'Normal'} Lambda started ${msg.label}${
        msg.crashSeen ? ' (redelivery)' : ''
      }`,
    )
  }

  if (lane === 'priority') w.priorityQ = q
  else w.normalQ = q
}

function finishProvider(w: World, msg: Msg, slot: Slot) {
  // Idempotent path after crash
  if (msg.providerAccepted && msg.crashSeen) {
    msg.status = 'SENT'
    msg.webhookAt = w.t + 0.8
    slot.state = 'idle'
    slot.msgId = null
    log(w, `Idempotent finalize ${msg.label} — provider already accepted (no duplicate send)`, 'ok')
    w.coach = 'At-least-once delivery + idempotency: crash recovery did not double-send.'
    return
  }

  // Provider 429
  if (w.failureMode === 'provider-429' && (msg.kind === 'otp' || msg.kind === 'meeting')) {
    w.provider = { state: '429', limitedUntil: w.t + 2.2 }
    msg.attempts += 1
    if (msg.attempts >= MAX_RETRY) {
      msg.status = 'DLQ'
      w.dlq = [msg.id, ...w.dlq]
      slot.state = 'idle'
      slot.msgId = null
      log(w, `${msg.label} retry budget exhausted → DLQ`, 'danger')
      w.coach = 'Retries are bounded. After the budget, the message is recoverable from DLQ — not silently dropped.'
      return
    }
    msg.status = 'RETRYING'
    msg.retryAt = w.t + 1.2 * msg.attempts
    const lane = msg.lane
    if (lane === 'priority') w.priorityQ.push(msg.id)
    else w.normalQ.push(msg.id)
    slot.state = 'backoff'
    slot.until = w.t + 0.6
    slot.msgId = null
    log(w, `Provider HTTP 429 on ${msg.label} — backoff, retry ${msg.attempts}/${MAX_RETRY}`, 'warn')
    w.coach = 'Rate limit is a system signal. Back off; do not hot-loop. Bulk on Normal still competes for the same provider account.'
    return
  }

  // Lambda crash after provider accept (priority traffic)
  if (
    w.failureMode === 'lambda-crash' &&
    (msg.kind === 'otp' || msg.kind === 'meeting') &&
    !msg.crashSeen
  ) {
    msg.providerAccepted = true
    msg.crashSeen = true
    msg.status = 'UNKNOWN'
    slot.state = 'crashed'
    slot.until = w.t + VISIBILITY
    slot.msgId = null
    // visibility timeout → requeue
    msg.retryAt = w.t + VISIBILITY
    if (msg.lane === 'priority') w.priorityQ.push(msg.id)
    else w.normalQ.push(msg.id)
    log(
      w,
      `Provider accepted ${msg.label}, then Priority Lambda crashed before DB mark → UNKNOWN (SQS will redeliver)`,
      'danger',
    )
    w.coach =
      'Dangerous gap: provider accept ≠ our SENT. Visibility timeout redelivers; idempotency prevents a duplicate SMS.'
    return
  }

  // Success path
  msg.providerAccepted = true
  msg.attempts += 1
  msg.status = 'SENT'
  msg.webhookAt = w.t + 0.9
  slot.state = 'idle'
  slot.msgId = null
  if (msg.kind === 'bulk') w.bulkDone += 1
  log(w, `Provider accepted ${msg.label} → status SENT (waiting for delivery webhook)`, 'ok')
}

function completeBusySlots(w: World, slots: Slot[]) {
  for (const slot of slots) {
    if (slot.state !== 'busy' || !slot.msgId || slot.until > w.t) continue
    const msg = w.messages[slot.msgId]
    if (!msg) {
      slot.state = 'idle'
      slot.msgId = null
      continue
    }
    finishProvider(w, msg, slot)
  }
}

function applyWebhooks(w: World) {
  for (const msg of Object.values(w.messages)) {
    if (msg.status === 'SENT' && msg.webhookAt > 0 && msg.webhookAt <= w.t) {
      msg.status = 'DELIVERED'
      msg.webhookAt = 0
      log(w, `Delivery webhook → ${msg.label} marked DELIVERED`, 'ok')
    }
  }
}

function refillBulkSamples(w: World) {
  // Keep a few bulk chips visible while the campaign still has remaining work.
  let visible =
    w.normalQ.filter((id) => w.messages[id]?.kind === 'bulk').length +
    w.normalSlots.filter((s) => s.msgId && w.messages[s.msgId]?.kind === 'bulk').length

  while (w.bulkLeft > 0 && visible < 6) {
    const n = w.bulkDone + visible + 1
    const msg = accept(w, 'bulk', 'P3', `NL-${n}`, { quiet: true })
    const row = w.outbox.find((o) => o.msgId === msg.id)
    if (row) {
      if (w.sqsUp && w.failureMode !== 'sqs-down') {
        msg.status = 'QUEUED'
        msg.enqueuedAt = w.t
        row.status = 'PUBLISHED'
        w.normalQ.push(msg.id)
      } else {
        msg.status = 'OUTBOX'
        row.status = 'RETRY'
        row.availableAt = w.t + 1
      }
    }
    w.bulkLeft -= 1
    visible += 1
  }
}

function freeExpiredSlots(slots: Slot[], t: number) {
  for (const slot of slots) {
    if ((slot.state === 'crashed' || slot.state === 'backoff') && slot.until <= t) {
      slot.state = 'idle'
      slot.msgId = null
    }
  }
}

/** Reconcile bulk counters and re-attach orphaned queueable messages. */
function reconcileQueues(w: World) {
  const inPriority = new Set(w.priorityQ)
  const inNormal = new Set(w.normalQ)
  for (const slot of w.prioritySlots) if (slot.msgId) inPriority.add(slot.msgId)
  for (const slot of w.normalSlots) if (slot.msgId) inNormal.add(slot.msgId)

  for (const msg of Object.values(w.messages)) {
    const queuedLike =
      msg.status === 'QUEUED' ||
      msg.status === 'RETRYING' ||
      msg.status === 'UNKNOWN'
    if (!queuedLike) continue
    if (msg.lane === 'priority' && !inPriority.has(msg.id)) {
      w.priorityQ.push(msg.id)
      inPriority.add(msg.id)
    }
    if (msg.lane === 'normal' && !inNormal.has(msg.id)) {
      w.normalQ.push(msg.id)
      inNormal.add(msg.id)
    }
  }

  if (w.bulkTotal > 0) {
    const bulk = Object.values(w.messages).filter((m) => m.kind === 'bulk')
    const done = bulk.filter((m) => m.status === 'SENT' || m.status === 'DELIVERED').length
    const active = bulk.filter((m) =>
      ['ACCEPTED', 'OUTBOX', 'QUEUED', 'PROCESSING', 'RETRYING', 'UNKNOWN'].includes(m.status),
    ).length
    w.bulkDone = done
    w.bulkLeft = Math.max(0, w.bulkTotal - done - active)
  }
}

function tick(w: World, dt: number): World {
  const next: World = {
    ...w,
    t: w.t + dt,
    messages: { ...w.messages },
    outbox: w.outbox.map((o) => ({ ...o })),
    priorityQ: [...w.priorityQ],
    normalQ: [...w.normalQ],
    prioritySlots: w.prioritySlots.map((s) => ({ ...s })),
    normalSlots: w.normalSlots.map((s) => ({ ...s })),
    events: [...w.events],
    dlq: [...w.dlq],
    provider: { ...w.provider },
  }
  for (const id of Object.keys(next.messages)) {
    next.messages[id] = { ...next.messages[id] }
  }

  if (next.provider.state === '429' && next.provider.limitedUntil <= next.t) {
    next.provider = { state: 'ok', limitedUntil: 0 }
  }

  next.sqsUp = next.failureMode !== 'sqs-down'

  if (next.otpStream && next.t >= next.nextOtpAt) {
    accept(
      next,
      'otp',
      'P0',
      `OTP-${Object.values(next.messages).filter((m) => m.kind === 'otp').length + 1}`,
    )
    next.nextOtpAt = next.t + 0.85
  }

  drainOutbox(next)
  if (next.bulkTotal > 0) refillBulkSamples(next)

  completeBusySlots(next, next.prioritySlots)
  completeBusySlots(next, next.normalSlots)

  freeExpiredSlots(next.prioritySlots, next.t)
  freeExpiredSlots(next.normalSlots, next.t)
  applyVisibilityTimeout(next)
  reconcileQueues(next)

  next.normalAcc += dt * next.normalPace
  pullIntoSlots(next, 'priority')
  if (next.normalAcc >= 1) {
    next.normalAcc -= 1
    pullIntoSlots(next, 'normal')
  }

  applyWebhooks(next)

  const pBusy = next.prioritySlots.filter((s) => s.state === 'busy' || s.state === 'crashed').length
  if (pBusy >= PRIORITY_CONCURRENCY && next.priorityQ.length > 2) {
    next.coach =
      'Priority concurrency is full. New OTPs wait in Priority SQS — still ahead of Normal, but not infinitely fast.'
  }

  return next
}

function startBulk(w: World): World {
  const next = {
    ...w,
    messages: { ...w.messages },
    outbox: [...w.outbox],
    normalQ: [...w.normalQ],
    events: [...w.events],
  }
  for (const id of Object.keys(next.messages)) next.messages[id] = { ...next.messages[id] }

  next.bulkTotal = BULK_TOTAL
  next.bulkLeft = BULK_TOTAL
  next.bulkDone = 0
  log(next, `Bulk campaign scheduled: ${BULK_TOTAL} newsletters → Normal lane (P3)`, 'warn')
  next.coach =
    'Normal lane is now congested on purpose. Turn on OTP stream — Priority must keep moving without pausing bulk.'
  refillBulkSamples(next)
  return next
}

function countBy(msgs: Msg[], status: MsgStatus) {
  return msgs.filter((m) => m.status === status).length
}

function slotLabel(w: World, slot: Slot) {
  if (!slot.msgId) return slot.state
  const m = w.messages[slot.msgId]
  return `${slot.state}${m ? ` · ${m.label}` : ''}`
}

export default function NotificationPipelineDemo() {
  const [world, setWorld] = useState<World>(() => emptyWorld())
  const [predict, setPredict] = useState(true)

  // Never auto-finish — this is an ongoing ops dashboard
  const { running, setRunning } = useSimulation(
    (dt) => setWorld((prev) => tick(prev, dt)),
    false,
    120,
    1.15,
  )

  const msgs = useMemo(() => Object.values(world.messages), [world.messages])
  const outboxPending = world.outbox.filter((o) => o.status === 'PENDING' || o.status === 'RETRY').length
  const pWaiting = world.priorityQ.length
  const nWaiting = world.normalQ.length + world.bulkLeft
  const pOldest = oldestAge(world, world.priorityQ)
  const nOldest = oldestAge(world, world.normalQ)
  const pBusy = world.prioritySlots.filter((s) => s.state !== 'idle').length
  const nBusy = world.normalSlots.filter((s) => s.state !== 'idle').length
  const pRetrying = countBy(msgs, 'RETRYING')
  const unknown = countBy(msgs, 'UNKNOWN')
  const delivered = countBy(msgs, 'DELIVERED')
  const sent = countBy(msgs, 'SENT')

  const setMode = (failureMode: FailureMode) => {
    setWorld((prev) => {
      const next = {
        ...prev,
        failureMode,
        sqsUp: failureMode !== 'sqs-down',
        events: [...prev.events],
        provider: { ...prev.provider },
      }
      if (failureMode === 'healthy') {
        next.provider = { state: 'ok', limitedUntil: 0 }
        log(next, 'Failure mode cleared — healthy path', 'ok')
        next.coach = 'Healthy. Generate traffic, then pick a failure and predict the outcome before it hits.'
      } else if (failureMode === 'sqs-down') {
        log(next, 'Injected: SQS down — new publishes will stay in outbox', 'danger')
        next.coach = predict
          ? 'Predict: does the API still accept? Is the message lost? Then watch the outbox.'
          : 'SQS down. Accept still works; publish waits in outbox.'
      } else if (failureMode === 'lambda-crash') {
        log(next, 'Injected: next Priority send may crash after provider accept', 'danger')
        next.coach = predict
          ? 'Predict: duplicate SMS? Lost message? What status do we show until redelivery?'
          : 'Lambda crash armed for Priority work.'
      } else {
        log(next, 'Injected: provider returns HTTP 429 on Priority traffic', 'danger')
        next.coach = predict
          ? 'Predict: does Normal stop? Does OTP hot-loop? When does DLQ appear?'
          : 'Provider 429 armed for OTP/meeting.'
      }
      return next
    })
  }

  const onReset = () => {
    setRunning(false)
    setWorld(emptyWorld())
  }

  const onRecoverSqs = () => {
    setWorld((prev) => {
      const next = {
        ...prev,
        failureMode: 'healthy' as FailureMode,
        sqsUp: true,
        events: [...prev.events],
        outbox: prev.outbox.map((o) => ({ ...o })),
        messages: { ...prev.messages },
      }
      for (const id of Object.keys(next.messages)) next.messages[id] = { ...next.messages[id] }
      for (const row of next.outbox) {
        if (row.status === 'RETRY' || row.status === 'PENDING') {
          row.availableAt = next.t
          row.status = 'PENDING'
        }
      }
      log(next, 'SQS recovered — outbox dispatcher publishing pending events', 'ok')
      next.coach = 'Reconciliation/poller drains outbox. That is why the DB is the source of truth.'
      return next
    })
    setRunning(true)
  }

  return (
    <DemoShell
      title="Notification control plane"
      goal="Inspect queues, outbox, concurrency, and provider health — then inject failures and watch recovery, not just the happy path."
      steps={[
        'Start bulk (slow Normal drain) + OTP stream. Watch Priority stay separate while Normal stays congested.',
        'Add a meeting link and +10 client mails. Note outbox → queue → Lambda → SENT → webhook DELIVERED.',
        'Arm a failure (SQS down / Lambda crash / 429). Predict the outcome, then read the timeline.',
      ]}
      footnote="Teaching model: Priority concurrency=2, Normal=2, bulk drains slowly on purpose. Provider quota is shared pressure under 429."
      headerAction={
        <div className="demo-actions">
          <button type="button" className="demo-btn primary" onClick={() => setRunning(!running)}>
            {running ? 'Pause' : 'Run'}
          </button>
          <button type="button" className="demo-btn" onClick={onReset}>
            Reset
          </button>
        </div>
      }
    >
      <div className="notif-actions" role="group" aria-label="Traffic">
        <button
          type="button"
          className="demo-btn primary"
          onClick={() => {
            setWorld((w) => startBulk(w))
            setRunning(true)
          }}
        >
          Start bulk ({BULK_TOTAL})
        </button>
        <button
          type="button"
          className={`demo-btn${world.otpStream ? ' accent' : ''}`}
          onClick={() => {
            setWorld((w) => {
              const on = !w.otpStream
              const next = { ...w, otpStream: on, nextOtpAt: on ? w.t : w.nextOtpAt, events: [...w.events] }
              log(next, on ? 'OTP stream ON — login codes arriving on Priority' : 'OTP stream OFF', on ? 'warn' : 'ok')
              return next
            })
            setRunning(true)
          }}
        >
          {world.otpStream ? 'OTP stream: ON' : 'OTP stream: OFF'}
        </button>
        <button
          type="button"
          className="demo-btn"
          onClick={() => {
            setWorld((w) => {
              const next = {
                ...w,
                messages: { ...w.messages },
                outbox: [...w.outbox],
                events: [...w.events],
              }
              for (const id of Object.keys(next.messages)) next.messages[id] = { ...next.messages[id] }
              accept(next, 'meeting', 'P1', 'Meeting link')
              next.coach = 'P1 meeting alert joins Priority with OTPs — still isolated from bulk.'
              return next
            })
            setRunning(true)
          }}
        >
          Send meeting link
        </button>
        <button
          type="button"
          className="demo-btn"
          onClick={() => {
            setWorld((w) => {
              const next = {
                ...w,
                messages: { ...w.messages },
                outbox: [...w.outbox],
                events: [...w.events],
              }
              for (const id of Object.keys(next.messages)) next.messages[id] = { ...next.messages[id] }
              for (let i = 0; i < 10; i++) {
                accept(next, 'mail', 'P2', `Client-${Object.values(next.messages).filter((m) => m.kind === 'mail').length + 1}`)
              }
              next.coach = 'Ten client mails entered Normal while bulk still runs — same lane, more depth, Priority untouched.'
              return next
            })
            setRunning(true)
          }}
        >
          +10 client mails
        </button>
        {world.failureMode === 'sqs-down' || outboxPending > 0 ? (
          <button type="button" className="demo-btn accent" onClick={onRecoverSqs}>
            Recover SQS / drain outbox
          </button>
        ) : null}
      </div>

      <div className="notif-fail-row">
        <div className="demo-segmented" role="radiogroup" aria-label="Failure mode">
          {(
            [
              ['healthy', 'Healthy'],
              ['lambda-crash', 'Lambda crash'],
              ['provider-429', 'Provider 429'],
              ['sqs-down', 'SQS down'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={world.failureMode === id}
              className={world.failureMode === id ? 'active' : undefined}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="notif-predict">
          <input type="checkbox" checked={predict} onChange={(e) => setPredict(e.target.checked)} />
          Ask me to predict before failure
        </label>
      </div>

      <div className="demo-guts notif-dash">
        <div className="demo-stat">
          <div className="demo-stat-label">Priority queue</div>
          <div className="demo-stat-value">{pWaiting}</div>
          <div className="notif-stat-sub">oldest {pOldest.toFixed(1)}s</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Normal queue</div>
          <div className="demo-stat-value">{nWaiting}</div>
          <div className="notif-stat-sub">oldest {nOldest.toFixed(1)}s</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Priority workers</div>
          <div className={`demo-stat-value${pBusy >= PRIORITY_CONCURRENCY ? ' bad' : ''}`}>
            {pBusy}/{PRIORITY_CONCURRENCY}
          </div>
          <div className="notif-stat-sub">{pRetrying} retrying · {unknown} unknown</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Normal workers</div>
          <div className="demo-stat-value">
            {nBusy}/{NORMAL_CONCURRENCY}
          </div>
          <div className="notif-stat-sub">
            bulk {world.bulkDone}/{world.bulkTotal || 0}
          </div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Outbox</div>
          <div className={`demo-stat-value${outboxPending ? ' bad' : ' good'}`}>{outboxPending}</div>
          <div className="notif-stat-sub">pending / retry</div>
        </div>
        <div className="demo-stat">
          <div className="demo-stat-label">Provider</div>
          <div className={`demo-stat-value${world.provider.state === '429' ? ' bad' : ' good'}`}>
            {world.provider.state === '429' ? '429' : 'OK'}
          </div>
          <div className="notif-stat-sub">
            {world.provider.state === '429'
              ? `retry in ${Math.max(0, world.provider.limitedUntil - world.t).toFixed(1)}s`
              : `${sent} sent · ${delivered} delivered`}
          </div>
        </div>
      </div>

      <div className="notif-lanes">
        <section className="notif-lane is-priority">
          <header>
            <h4>Priority SQS · P0/P1</h4>
            <span>{pWaiting} waiting</span>
          </header>
          <div className="notif-lane-queue">
            {world.priorityQ.slice(0, 8).map((id) => {
              const m = world.messages[id]
              return (
                <span key={id} className={`notif-lane-chip is-otp tone-${(m?.status ?? 'QUEUED').toLowerCase()}`}>
                  {m?.label ?? id}
                  <em>{m?.status}</em>
                </span>
              )
            })}
            {pWaiting === 0 && <p className="notif-lane-empty">Empty</p>}
            {pWaiting > 8 && <span className="notif-lane-chip">+{pWaiting - 8}</span>}
          </div>
          <div className="notif-slots">
            {world.prioritySlots.map((s, i) => (
              <div key={i} className={`notif-slot tone-${s.state}`}>
                L{i + 1}: {slotLabel(world, s)}
              </div>
            ))}
          </div>
        </section>

        <section className="notif-lane is-normal">
          <header>
            <h4>Normal SQS · P2/P3</h4>
            <span>{nWaiting} waiting</span>
          </header>
          <div className="notif-lane-queue">
            {world.normalQ.slice(0, 8).map((id) => {
              const m = world.messages[id]
              return (
                <span key={id} className={`notif-lane-chip tone-${(m?.status ?? 'QUEUED').toLowerCase()}`}>
                  {m?.label ?? id}
                  <em>{m?.status}</em>
                </span>
              )
            })}
            {world.bulkLeft > 0 && <span className="notif-lane-chip">+{world.bulkLeft} bulk</span>}
            {nWaiting === 0 && <p className="notif-lane-empty">Empty</p>}
          </div>
          <div className="notif-slots">
            {world.normalSlots.map((s, i) => (
              <div key={i} className={`notif-slot tone-${s.state}`}>
                L{i + 1}: {slotLabel(world, s)}
              </div>
            ))}
          </div>
          {world.bulkTotal > 0 && (
            <div className="notif-campaign">
              <div className="notif-campaign-head">
                <strong>Bulk campaign</strong>
                <span>
                  {world.bulkDone}/{world.bulkTotal}
                </span>
              </div>
              <div className="notif-campaign-bar">
                <div
                  className="notif-campaign-fill"
                  style={{ width: `${Math.min(100, (100 * world.bulkDone) / world.bulkTotal)}%` }}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="notif-outbox-panel">
        <h4>Outbox (source of truth for dispatch)</h4>
        <div className="notif-outbox-rows">
          {world.outbox.slice(0, 6).map((o) => (
            <div key={o.id} className={`notif-outbox-row tone-${o.status.toLowerCase()}`}>
              <code>{o.label}</code>
              <span>{o.status}</span>
              <span>try {o.attempts}</span>
            </div>
          ))}
          {world.outbox.length === 0 && <p className="notif-lane-empty">No outbox rows yet</p>}
        </div>
        {world.dlq.length > 0 && (
          <p className="notif-dlq-note">DLQ: {world.dlq.length} message(s) — recoverable, not forgotten</p>
        )}
      </div>

      <p className="demo-coach notif-live-coach">{world.coach}</p>

      <div className="notif-timeline" aria-label="Event timeline">
        <h4>Event timeline</h4>
        <ol>
          {world.events.map((e, i) => (
            <li key={`${e.t}-${i}`} className={e.tone ? `tone-${e.tone}` : undefined}>
              <time>{fmt(e.t)}</time>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </DemoShell>
  )
}
