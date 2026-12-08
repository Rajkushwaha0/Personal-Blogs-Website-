import { useMemo, useState } from 'react'
import { DemoShell } from './DemoShell'
import { useSimulation } from './useSimulation'

type LogEvent = {
  time: string
  correlationId: string
  processId: string
  event: string
  route: string
  detail: string
  level: 'info' | 'error'
}

const SEED: LogEvent[] = [
  { time: '14:29:58.102', correlationId: 'req-101', processId: 'process-456', event: 'request.incoming', route: 'POST /api/auth/login', detail: 'body: { email: "[REDACTED]", password: "[REDACTED]" }', level: 'info' },
  { time: '14:29:58.161', correlationId: 'req-118', processId: 'process-901', event: 'request.incoming', route: 'GET /api/profile', detail: 'query: {}', level: 'info' },
  { time: '14:29:58.240', correlationId: 'req-101', processId: 'process-456', event: 'request.finished', route: 'POST /api/auth/login', detail: 'statusCode: 200 · 138 ms', level: 'info' },
  { time: '14:29:58.250', correlationId: 'req-118', processId: 'process-901', event: 'request.finished', route: 'GET /api/profile', detail: 'statusCode: 200 · 89 ms', level: 'info' },
  { time: '14:30:01.004', correlationId: 'req-119', processId: 'process-902', event: 'request.incoming', route: 'POST /api/onboarding/u-77', detail: 'body: { plan: "free" }', level: 'info' },
  { time: '14:30:01.877', correlationId: 'req-119', processId: 'process-902', event: 'request.finished', route: 'POST /api/onboarding/u-77', detail: 'statusCode: 201 · 873 ms', level: 'info' },
  { time: '14:30:02.148', correlationId: 'req-123', processId: 'process-456', event: 'request.incoming', route: 'POST /api/onboarding/u-42', detail: 'body: { plan: "pro" } · query: { source: "mobile" }', level: 'info' },
  { time: '14:30:02.310', correlationId: 'req-120', processId: 'process-903', event: 'request.incoming', route: 'GET /api/documents', detail: 'query: { page: 2 }', level: 'info' },
  { time: '14:30:02.402', correlationId: 'req-123', processId: 'process-456', event: 'database.query.started', route: 'POST /api/onboarding/u-42', detail: 'INSERT INTO accounts …', level: 'info' },
  { time: '14:30:02.481', correlationId: 'req-123', processId: 'process-456', event: 'database.query.failed', route: 'POST /api/onboarding/u-42', detail: 'DB_CONNECTION_ERROR · ECONNREFUSED 10.0.3.12:5432', level: 'error' },
  { time: '14:30:02.512', correlationId: 'req-120', processId: 'process-903', event: 'request.finished', route: 'GET /api/documents', detail: 'statusCode: 200 · 202 ms', level: 'info' },
]

const LIVE_TAIL: LogEvent[] = [
  { time: '14:30:03.100', correlationId: 'req-124', processId: 'process-901', event: 'request.incoming', route: 'GET /api/health', detail: 'ok', level: 'info' },
  { time: '14:30:03.140', correlationId: 'req-124', processId: 'process-901', event: 'request.finished', route: 'GET /api/health', detail: 'statusCode: 200 · 40 ms', level: 'info' },
  { time: '14:30:03.400', correlationId: 'req-125', processId: 'process-903', event: 'request.incoming', route: 'GET /api/feed', detail: 'query: { page: 1 }', level: 'info' },
  { time: '14:30:03.520', correlationId: 'req-125', processId: 'process-903', event: 'request.finished', route: 'GET /api/feed', detail: 'statusCode: 200 · 120 ms', level: 'info' },
  { time: '14:30:04.010', correlationId: 'req-126', processId: 'process-902', event: 'request.incoming', route: 'POST /api/events', detail: 'body: { type: "view" }', level: 'info' },
  { time: '14:30:04.080', correlationId: 'req-126', processId: 'process-902', event: 'request.finished', route: 'POST /api/events', detail: 'statusCode: 202 · 70 ms', level: 'info' },
]

const TEXT_LINES = [
  '14:29:58 Login started',
  '14:29:58 Profile fetched',
  '14:29:58 Login successful',
  '14:30:01 Onboarding started',
  '14:30:01 Onboarding successful',
  '14:30:02 Onboarding started',
  '14:30:02 Fetching documents',
  '14:30:02 Something went wrong',
]

type Filter =
  | { kind: 'all' }
  | { kind: 'correlationId' | 'processId'; value: string; label: string }

export default function LogExplorerDemo() {
  const [structured, setStructured] = useState(true)
  const [filter, setFilter] = useState<Filter>({ kind: 'all' })
  const [foundCrash, setFoundCrash] = useState(false)
  const [logs, setLogs] = useState<LogEvent[]>(SEED)
  const [liveIndex, setLiveIndex] = useState(0)

  const liveDone = liveIndex >= LIVE_TAIL.length

  const { running, setRunning } = useSimulation(
    () => {
      setLiveIndex((i) => {
        if (i >= LIVE_TAIL.length) return i
        const event = LIVE_TAIL[i]
        queueMicrotask(() => setLogs((prev) => [...prev, event]))
        return i + 1
      })
    },
    liveDone,
    1200,
    1,
  )

  const visible = useMemo(
    () => (filter.kind === 'all' ? logs : logs.filter((l) => l[filter.kind] === filter.value)),
    [filter, logs],
  )

  const missingFinish = useMemo(() => {
    const ids = new Set(visible.filter((l) => l.event === 'request.incoming').map((l) => l.correlationId))
    for (const l of visible) if (l.event === 'request.finished') ids.delete(l.correlationId)
    return ids
  }, [visible])

  const chips: Filter[] = [
    { kind: 'all' },
    { kind: 'correlationId', value: 'req-123', label: 'Follow crashing request' },
    { kind: 'correlationId', value: 'req-119', label: 'Follow one healthy request' },
    { kind: 'processId', value: 'process-456', label: 'Same server process' },
  ]

  const chipLabel = (f: Filter) => (f.kind === 'all' ? 'All logs' : f.label)
  const isActive = (f: Filter) =>
    f.kind === filter.kind && (f.kind === 'all' || (filter.kind !== 'all' && f.value === filter.value))

  const selectFilter = (f: Filter) => {
    setFilter(f)
    if (f.kind === 'correlationId' && f.value === 'req-123') setFoundCrash(true)
  }

  const resetLive = () => {
    setRunning(false)
    setLogs(SEED)
    setLiveIndex(0)
  }

  return (
    <DemoShell
      title="Find the request that crashed the server"
      goal="Follow one request under live traffic — and notice when the ending never arrives."
      steps={[
        'Press “Live traffic” to append healthy requests after the incident.',
        'Click “Follow crashing request”.',
        'Spot the missing request.finished — silence is the clue.',
      ]}
      afterSuccess={
        foundCrash && structured
          ? 'Live traffic keeps flowing, but req-123 never finished. Now compare Plain text logs.'
          : !structured
            ? 'Plain text has no IDs. That is why structured events + correlation IDs matter.'
            : undefined
      }
    >
      <div className="demo-segmented" role="radiogroup" aria-label="Log format">
        <button type="button" role="radio" aria-checked={structured} className={structured ? 'active' : ''} onClick={() => setStructured(true)}>
          Structured events
        </button>
        <button type="button" role="radio" aria-checked={!structured} className={!structured ? 'active' : ''} onClick={() => setStructured(false)}>
          Plain text logs
        </button>
      </div>

      {structured && (
        <div className="demo-actions">
          <button type="button" className="demo-btn" onClick={() => setRunning(!running)} disabled={liveDone}>
            {running ? 'Pause live traffic' : liveIndex > 0 ? 'Resume live traffic' : 'Live traffic'}
          </button>
          <button type="button" className="demo-btn ghost" onClick={resetLive}>
            Reset stream
          </button>
        </div>
      )}

      <div className="demo-guts">
        <div className="demo-gut">
          <span className="demo-gut-label">Events shown</span>
          <span className="demo-gut-value">{visible.length}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Missing finish</span>
          <span className={`demo-gut-value ${missingFinish.size > 0 ? 'bad' : 'good'}`}>{missingFinish.size}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Live appended</span>
          <span className="demo-gut-value">{liveIndex}/{LIVE_TAIL.length}</span>
        </div>
        <div className="demo-gut">
          <span className="demo-gut-label">Filter</span>
          <span className="demo-gut-value" style={{ fontSize: '0.85rem' }}>
            {filter.kind === 'all' ? 'all' : filter.value}
          </span>
        </div>
      </div>

      {structured ? (
        <>
          <div className="demo-chips">
            {chips.map((f) => (
              <button key={chipLabel(f)} type="button" className={`demo-chip ${isActive(f) ? 'active' : ''}`} onClick={() => selectFilter(f)}>
                {chipLabel(f)}
              </button>
            ))}
          </div>
          <div className="log-table" role="table" aria-label="Log events">
            {visible.map((l) => (
              <div key={`${l.time}-${l.event}-${l.correlationId}`} role="row" className={`log-row level-${l.level}`}>
                <span role="cell" className="log-time">{l.time}</span>
                <button
                  type="button"
                  role="cell"
                  className="log-id"
                  onClick={() =>
                    selectFilter({
                      kind: 'correlationId',
                      value: l.correlationId,
                      label: l.correlationId === 'req-123' ? 'Follow crashing request' : `Follow ${l.correlationId}`,
                    })
                  }
                >
                  {l.correlationId}
                </button>
                <span role="cell" className="log-event">{l.event}</span>
                <span role="cell" className="log-detail">
                  {l.route} · {l.detail}
                </span>
              </div>
            ))}
            {[...missingFinish].map((id) => (
              <div key={`missing-${id}`} role="row" className="log-row missing">
                <span role="cell" className="log-time">??:??:??</span>
                <span role="cell" className="log-id">{id}</span>
                <span role="cell" className="log-event">request.finished</span>
                <span role="cell" className="log-detail">
                  Never logged. The story stops here — crash, kill, or unhandled error.
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <pre className="log-text">{TEXT_LINES.join('\n')}</pre>
          <p className="demo-footnote">
            No IDs, no route, no payload. Which &quot;Onboarding started&quot; belongs to the customer who called support?
          </p>
        </>
      )}
    </DemoShell>
  )
}
