import { Arrow, Badge, Diagram, Flow, Mono, Node, Note, Panel, Panels } from './kit'

export function IncidentWhatHappened() {
  return (
    <Diagram
      title="What happened? vs which request caused it?"
      label="Node-02 is offline. Finding the error is easy: the Node.js stack trace shows a database connection error. Finding which of the hundreds of requests that hit node-02 triggered it is hard without request context."
    >
      <Panels>
        <Panel title="1. Error found — easy" tone="ok">
          <Mono>{`Error: connect ECONNREFUSED 10.0.3.12:5432
    at TCPConnectWrap.afterConnect (node:net:1607:16)
    at createAccount (/app/src/onboarding/service.js:42:18)
    at onboardingHandler (/app/src/onboarding/routes.js:87:11)`}</Mono>
          <Note tone="ok">The stack trace tells you what broke inside the process.</Note>
        </Panel>
        <Panel title="2. Which request? — hard" tone="danger">
          <Flow>
            <div className="dg-stack">
              <Badge>request #1201</Badge>
              <Badge>request #1202</Badge>
              <Badge>…</Badge>
              <Badge>request #1300</Badge>
            </div>
            <Arrow />
            <Node title="node-02" tone="danger">
              OFFLINE
            </Node>
          </Flow>
          <Note tone="danger">Hundreds of requests hit the node. Which one triggered the failure?</Note>
        </Panel>
      </Panels>
    </Diagram>
  )
}

export function UnstructuredVsStructured() {
  return (
    <Diagram
      title="Text logs vs a structured event"
      label="On the left, unstructured text logs repeat lines like onboarding started and something went wrong with no request context. On the right, one structured JSON event carries node, correlationId req-123, processId process-456, event request.finished, statusCode 500 and an error object with message and code, so it can be searched by any field."
    >
      <Panels>
        <Panel title="Text logs — noisy, hard to filter" tone="danger">
          <Mono>{`14:30:01 Onboarding started
14:30:01 Onboarding started
14:30:02 Validating user
14:30:02 Something went wrong
14:30:02 Onboarding started
14:30:03 Something went wrong
14:30:03 Onboarding failed
14:30:04 Onboarding started
...`}</Mono>
          <Note>Which line belongs to the customer who called support?</Note>
        </Panel>
        <Panel title="Structured event — searchable" tone="ok">
          <Mono>{`{
  "timestamp": "2026-08-07T14:30:02.481Z",
  "level": "error",
  "node": "node-02",
  "correlationId": "req-123",
  "processId": "process-456",
  "event": "request.finished",
  "statusCode": 500,
  "error": {
    "message": "Database connection failed",
    "code": "DB_CONNECTION_ERROR"
  }
}`}</Mono>
          <Note tone="ok">Query correlationId=req-123 and the whole story comes back.</Note>
        </Panel>
      </Panels>
    </Diagram>
  )
}

export function RequestLifecycle() {
  return (
    <Diagram
      title="Silence is a clue"
      label="Request req-123 logs request.incoming, then database.query.failed 333 milliseconds later, and request.finished never arrives. Below, logs flow from the app through Pino as JSON, to a collector such as Grafana Alloy, into Loki, and are explored and alerted on in Grafana."
    >
      <Flow>
        <Node title="1 · request.incoming" tone="ok" mono>
          correlationId: req-123
          <br />
          POST /api/onboarding/:userId
          <br />t₀
        </Node>
        <Arrow />
        <Node title="2 · database.query.failed" tone="danger" mono>
          correlationId: req-123
          <br />
          DB_CONNECTION_ERROR
          <br />
          t₀ + 333 ms
        </Node>
        <Arrow tone="danger" />
        <Node title="3 · request.finished" tone="muted" mono>
          MISSING
          <br />
          no finish log for req-123
          <br />
          t₀ + ???
        </Node>
      </Flow>
      <Note tone="warn">The missing finish event marks where the story stopped: crash, kill, or unhandled error.</Note>
      <Flow>
        <Node title="App">emits events</Node>
        <Arrow />
        <Node title="Pino">structured JSON</Node>
        <Arrow />
        <Node title="Alloy">collector / shipper</Node>
        <Arrow />
        <Node title="Loki">stores logs</Node>
        <Arrow />
        <Node title="Grafana" tone="accent">
          search · dashboards · alerts
        </Node>
      </Flow>
    </Diagram>
  )
}
