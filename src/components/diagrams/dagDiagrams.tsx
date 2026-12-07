import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

const timeline = [
  { day: 'Day 1', tone: 'ok' as const, text: '100 users. Everything works.' },
  {
    day: 'Day 10',
    tone: 'warn' as const,
    text: 'Worker crashes before ack. SQS redelivers. Image generated twice — double billing.',
  },
  {
    day: 'Day 20',
    tone: 'warn' as const,
    text: 'Video starts before Image B finishes. Half-built video.',
  },
  {
    day: 'Day 40',
    tone: 'danger' as const,
    text: 'A config edit creates a cycle. Every task waits forever.',
  },
  {
    day: 'Day 60',
    tone: 'danger' as const,
    text: '40,000 nodes. Scheduler scans everything. CPU 100%, database melts.',
  },
]

export function FailureTimeline() {
  return (
    <Diagram
      title="The same system, two months later"
      label="Timeline of escalating failures: day 1, 100 users and everything works; day 10, a worker crash causes redelivery and double billing; day 20, video starts before image B finishes; day 40, a config edit creates a cycle and tasks wait forever; day 60, 40,000 nodes and a full-graph scan melts CPU and the database."
    >
      <ol className="dg-timeline">
        {timeline.map((item) => (
          <li key={item.day} className={`dg-timeline-item tone-${item.tone}`}>
            <span className="dg-timeline-day">{item.day}</span>
            <span className="dg-timeline-text">{item.text}</span>
          </li>
        ))}
      </ol>
    </Diagram>
  )
}

export function FailureRecovery() {
  return (
    <Diagram
      title="Failure is a state transition, not an exception"
      label="Four recovery paths: a worker crash leads to SQS visibility timeout and redelivery to a new attempt; an expired lease is returned to READY by the reconciler with a new attempt; a transient provider failure goes through exponential backoff with jitter to WAITING_RETRY then READY; an exhausted retry budget marks the task FAILED and routes it to a dead-letter queue for operators. Descendants either fail fast and are skipped, or are parked until an operator replays the failed ancestor."
    >
      <Panels>
        <Panel title="1. Worker crashes mid-run">
          <Flow>
            <Node title="Worker" tone="danger">
              crash
            </Node>
            <Arrow label="visibility timeout" />
            <Node title="SQS redelivers">same taskId</Node>
            <Arrow />
            <Node title="New worker">CAS claim decides</Node>
          </Flow>
        </Panel>
        <Panel title="2. Lease expires">
          <Flow>
            <Node title="RUNNING" tone="warn">
              lease ends
            </Node>
            <Arrow label="reconciler" />
            <Node title="READY" tone="ok">
              attempt + 1
            </Node>
          </Flow>
        </Panel>
        <Panel title="3. Transient provider failure">
          <Flow>
            <Node title="429 / timeout" tone="warn">
              provider
            </Node>
            <Arrow label="backoff + jitter" />
            <Node title="WAITING_RETRY" />
            <Arrow />
            <Node title="READY" tone="ok" />
          </Flow>
        </Panel>
        <Panel title="4. Retry budget exhausted">
          <Flow>
            <Node title="Attempt N" tone="danger">
              still failing
            </Node>
            <Arrow />
            <Node title="FAILED" tone="danger" />
            <Arrow />
            <Node title="DLQ">operator inspection</Node>
          </Flow>
        </Panel>
      </Panels>
      <Panels>
        <Panel title="Descendant policy: fail-fast">
          <div className="dg-badges">
            <Badge>children → SKIPPED</Badge>
            <Badge>billing settles</Badge>
          </div>
        </Panel>
        <Panel title="Descendant policy: park-and-replay">
          <div className="dg-badges">
            <Badge>children stay WAITING</Badge>
            <Badge>operator retries ancestor</Badge>
          </div>
        </Panel>
      </Panels>
      <Note tone="warn">
        External side effects need idempotency keys and deterministic output paths — retries must be safe to
        repeat.
      </Note>
    </Diagram>
  )
}
