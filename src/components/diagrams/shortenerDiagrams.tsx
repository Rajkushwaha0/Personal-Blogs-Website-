import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

export function ShortenerHashCollision() {
  return (
    <Diagram
      title="Hash + collision"
      subtitle="Same URL → reuse · other URL → retry"
      label="Hash flow. Long URL hashed to a short code. Same URL returns existing. Other URL retries. Free code saves."
    >
      <Flow>
        <Node title="Long URL" tone="muted" />
        <Arrow label="hash" />
        <Node title="7-char code" tone="accent" />
        <Arrow />
        <Node title="DB check" tone="warn">
          same / other / free
        </Node>
        <Arrow />
        <Badge tone="ok">Return or save</Badge>
      </Flow>
      <Note>After a failed insert, re-read the row. Do not assume every conflict is a different URL.</Note>
    </Diagram>
  )
}

export function ShortenerCreateFlow() {
  return (
    <Diagram
      title="Create: unique ID + Base62"
      subtitle="ID makes it unique · Base62 only rewrites"
      label="Create flow. Client to API to ID to Base62 to database to short URL."
    >
      <Flow>
        <Node title="Client" tone="muted" />
        <Arrow />
        <Node title="API" tone="accent">
          idempotency
        </Node>
        <Arrow />
        <Node title="New ID" tone="warn" />
        <Arrow label="Base62" />
        <Node title="DB" tone="ok" />
        <Arrow />
        <Badge tone="ok">Short URL</Badge>
      </Flow>
      <Note>Reserve the idempotency key first. Two tabs need the same key for the same logical create.</Note>
    </Diagram>
  )
}

export function ShortenerRedirectFlow() {
  return (
    <Diagram
      title="Redirect"
      subtitle="Cache speeds lookup · every click still emits an event"
      label="Redirect flow. Lookup via cache or database. Both paths emit a click event, then return 302. Disable invalidates cache."
    >
      <Panels cols={3}>
        <Panel title="Lookup">
          <Flow vertical>
            <Node title="Click" tone="muted" />
            <Arrow />
            <Node title="Cache?" tone="warn">
              hit or miss
            </Node>
            <Arrow label="miss" />
            <Node title="DB" tone="ok">
              skip if disabled
            </Node>
          </Flow>
        </Panel>
        <Panel title="Count">
          <Flow vertical>
            <Node title="Both paths" tone="accent">
              hit and miss
            </Node>
            <Arrow />
            <Badge tone="danger">Click event</Badge>
            <Note>Best-effort or durable — pick an SLO</Note>
          </Flow>
        </Panel>
        <Panel title="Go">
          <Flow vertical>
            <Badge tone="accent">302</Badge>
            <Arrow />
            <Node title="Disable?" tone="danger">
              delete cache key
            </Node>
          </Flow>
        </Panel>
      </Panels>
      <Note>Cache must not decide whether a click is counted. Invalidate on soft-disable.</Note>
    </Diagram>
  )
}

export function ShortenerArchitecture() {
  return (
    <Diagram
      title="Three paths"
      subtitle="Write · read · analytics — grow each when needed"
      label="Architecture with three clear paths. Write uses ID and database. Read uses cache then database. Analytics uses a click queue and batch counters."
    >
      <Panels cols={3}>
        <Panel title="Write path">
          <Flow vertical>
            <Node title="API" tone="accent" />
            <Arrow />
            <Node title="ID service" tone="warn" />
            <Arrow />
            <Node title="DB" tone="ok">
              unique short_code
            </Node>
          </Flow>
        </Panel>
        <Panel title="Read path">
          <Flow vertical>
            <Node title="API" tone="accent" />
            <Arrow />
            <Node title="Cache" tone="warn" />
            <Arrow label="miss" />
            <Node title="DB" tone="ok" />
            <Arrow />
            <Badge tone="accent">302</Badge>
          </Flow>
        </Panel>
        <Panel title="Analytics path">
          <Flow vertical>
            <Node title="Click event" tone="danger" />
            <Arrow />
            <Node title="Queue" />
            <Arrow />
            <Badge tone="ok">Batch counts</Badge>
          </Flow>
        </Panel>
      </Panels>
      <Note>Day one: write + read via DB only. Add cache, then click queue, as traffic forces them.</Note>
    </Diagram>
  )
}
