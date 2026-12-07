import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

export function UsersBurst90() {
  return (
    <Diagram
      title="Locally optimal, globally catastrophic"
      label="On localhost one campaign sends 6 parallel requests to an AI image provider that allows 30 requests in flight, which is well within the quota. In production, 15 simultaneous campaigns each send 6 parallel requests, which is 90 requests in flight. The provider accepts the first 30 and rejects the other 60 with HTTP 429, and naive immediate retries make it worse."
    >
      <Panels>
        <Panel title="1. Localhost: one campaign" tone="ok">
          <Flow>
            <Node title="1 campaign">6 parallel calls</Node>
            <Arrow label="6 in flight" tone="ok" />
            <Node title="AI image API" tone="ok">
              quota: 30 in flight
            </Node>
          </Flow>
          <Note tone="ok">6 of 30 slots used. Instant generation, no errors.</Note>
        </Panel>
        <Panel title="2. Production: 15 campaigns" tone="danger">
          <Flow>
            <Node title="15 campaigns">6 parallel calls each</Node>
            <Arrow label="15 × 6 = 90 in flight" tone="danger" />
            <Node title="AI image API" tone="danger">
              quota: 30 in flight
            </Node>
          </Flow>
          <div className="dg-badges">
            <Badge tone="ok">30 accepted</Badge>
            <Badge tone="danger">60 rejected · HTTP 429</Badge>
            <Badge tone="warn">naive retries pile on</Badge>
          </div>
          <Note tone="danger">Throttling, failed jobs and a frozen UI.</Note>
        </Panel>
      </Panels>
    </Diagram>
  )
}
