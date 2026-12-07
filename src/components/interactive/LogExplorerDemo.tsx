import { useMemo, useState } from 'react'

type LogEvent = {
  time: string
  correlationId: string
  processId: string
  event: string
  route: string
  detail: string
  level: 'info' | 'error'
}

const LOGS: LogEvent[] = [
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

type Filter = { kind: 'all' } | { kind: 'correlationId' | 'processId'; value: string }

export default function LogExplorerDemo() {
  const [structured, setStructured] = useState(true)
  const [filter, setFilter] = useState<Filter>({ kind: 'all' })

  const visible = useMemo(
    () => (filter.kind === 'all' ? LOGS : LOGS.filter((l) => l[filter.kind] === filter.value)),
    [filter],
  )

  const missingFinish = useMemo(() => {
    const ids = new Set(visible.filter((l) => l.event === 'request.incoming').map((l) => l.correlationId))
    for (const l of visible) if (l.event === 'request.finished') ids.delete(l.correlationId)
    return ids
  }, [visible])

  const chips: Filter[] = [
    { kind: 'all' },
    { kind: 'correlationId', value: 'req-123' },
    { kind: 'correlationId', value: 'req-119' },
    { kind: 'processId', value: 'process-456' },
  ]

  const chipLabel = (f: Filter) => (f.kind === 'all' ? 'All logs' : `${f.kind}=${f.value}`)
  const isActive = (f: Filter) =>
    f.kind === filter.kind && (f.kind === 'all' || (filter.kind !== 'all' && f.value === filter.value))

  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">Find the request that crashed node-02</div>
          <p className="demo-hint">
            Filter by correlationId to follow one request, or by processId to follow the whole journey. Then try
            the plain-text view.
          </p>
        </div>
      </div>

      <div className="demo-segmented" role="radiogroup" aria-label="Log format">
        <button type="button" role="radio" aria-checked={structured} className={structured ? 'active' : ''} onClick={() => setStructured(true)}>
          Structured events
        </button>
        <button type="button" role="radio" aria-checked={!structured} className={!structured ? 'active' : ''} onClick={() => setStructured(false)}>
          Plain text logs
        </button>
      </div>

      {structured ? (
        <>
          <div className="demo-chips">
            {chips.map((f) => (
              <button key={chipLabel(f)} type="button" className={`demo-chip ${isActive(f) ? 'active' : ''}`} onClick={() => setFilter(f)}>
                {chipLabel(f)}
              </button>
            ))}
          </div>
          <div className="log-table" role="table" aria-label="Log events">
            {visible.map((l) => (
              <div key={`${l.time}-${l.event}`} role="row" className={`log-row level-${l.level}`}>
                <span role="cell" className="log-time">{l.time}</span>
                <button type="button" role="cell" className="log-id" onClick={() => setFilter({ kind: 'correlationId', value: l.correlationId })}>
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
                <span role="cell" className="log-detail">Never logged. The story stops here — crash, kill, or unhandled error.</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <pre className="log-text">{TEXT_LINES.join('\n')}</pre>
          <p className="demo-footnote">
            No IDs, no route, no payload. Which "Onboarding started" belongs to the customer who called support?
          </p>
        </>
      )}
    </div>
  )
}
