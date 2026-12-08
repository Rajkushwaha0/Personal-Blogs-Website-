import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

export function NotifArchitecture() {
  return (
    <Diagram
      title="Multi-channel notification platform"
      subtitle="Persist first · acknowledge fast · deliver asynchronously"
      label="Architecture of a notification platform. Applications call a Node.js API that authenticates, validates, checks idempotency and persists a notification plus outbox row in one PostgreSQL transaction. An outbox dispatcher with event wake-up, continuous polling and reconciliation prepares work and publishes to priority or normal SQS. Priority and normal Lambda workers send through a notification factory to email, SMS, WhatsApp, Slack, Discord and in-app channels. Provider webhooks update delivery state. A retry scheduler, DLQ and reconciler handle failures. A timed scheduler feeds due notifications into the same outbox path."
    >
      <Panels cols={4}>
        <Panel title="1 · Ingest">
          <Flow vertical>
            <Node title="Apps / services">Payment · Auth · Marketing</Node>
            <Arrow />
            <Node title="Notification API" tone="accent">
              auth · validate · idempotency
            </Node>
            <Arrow label="one transaction" />
            <Node title="PostgreSQL" tone="ok">
              notification + outbox
            </Node>
          </Flow>
        </Panel>
        <Panel title="2 · Dispatch">
          <Flow vertical>
            <Node title="Outbox dispatcher" tone="accent">
              wake · poll · reconcile
            </Node>
            <Arrow label="prepare · chunk · route" />
            <div className="dg-stack">
              <Badge tone="danger">Priority SQS</Badge>
              <Badge>Normal SQS</Badge>
            </div>
          </Flow>
        </Panel>
        <Panel title="3 · Deliver">
          <Flow vertical>
            <Node title="Priority Lambda" tone="danger">
              reserved concurrency
            </Node>
            <Node title="Normal Lambda">batch processing</Node>
            <Arrow />
            <Node title="Factory + adapters">Email · SMS · WhatsApp · Slack · Discord · In-app</Node>
          </Flow>
        </Panel>
        <Panel title="4 · Track">
          <Flow vertical>
            <Node title="Provider webhooks" tone="ok">
              SENT → DELIVERED / BOUNCED
            </Node>
            <Arrow />
            <Node title="Retry · DLQ · reconcile" tone="warn">
              transient vs permanent
            </Node>
            <Node title="Timed scheduler">due → outbox</Node>
          </Flow>
        </Panel>
      </Panels>
      <Note>
        The API returns ACCEPTED after the database commits. Rendering, fan-out and provider calls never sit on the
        request thread.
      </Note>
    </Diagram>
  )
}

export function NotifOutboxLifecycle() {
  return (
    <Diagram
      title="Transactional outbox: the dual-write fix"
      label="Dual-write failure versus transactional outbox. Naive path inserts a notification then publishes to SQS separately, so a DB success with SQS failure loses work. Outbox path writes notification and outbox row in one transaction, then a dispatcher claims with SKIP LOCKED, prepares the payload, publishes to SQS, and only then marks PUBLISHED. Lifecycle is PENDING to PROCESSING to PUBLISHED, or RETRY, or DEAD."
    >
      <Panels>
        <Panel title="What breaks" tone="danger">
          <Flow vertical>
            <Node title="db.notifications.create" tone="ok">
              commits
            </Node>
            <Arrow />
            <Node title="sqs.sendMessage" tone="danger">
              AWS unavailable
            </Node>
            <Arrow />
            <Node title="Silent loss" tone="danger">
              row exists · no worker · no email
            </Node>
          </Flow>
        </Panel>
        <Panel title="What I shipped" tone="ok">
          <Flow vertical>
            <Node title="One Postgres transaction" tone="accent">
              notification + outbox
            </Node>
            <Arrow label="wake + poll + reconcile" />
            <Node title="Claim with lease">FOR UPDATE SKIP LOCKED</Node>
            <Arrow label="prepare then publish" />
            <Node title="SQS ack → PUBLISHED" tone="ok">
              never mark before ack
            </Node>
          </Flow>
        </Panel>
      </Panels>
      <div className="dg-badges">
        <Badge>PENDING</Badge>
        <Badge tone="warn">PROCESSING</Badge>
        <Badge tone="ok">PUBLISHED</Badge>
        <Badge tone="warn">RETRY</Badge>
        <Badge tone="danger">DEAD</Badge>
      </div>
      <Note tone="warn">
        If SQS accepts and the dispatcher crashes before PUBLISHED, another instance may republish. That is
        at-least-once — consumers must be idempotent.
      </Note>
    </Diagram>
  )
}

export function NotifPriorityLanes() {
  return (
    <Diagram
      title="Priority is capacity, not a shortcut"
      label="Two processing lanes. Priority SQS carries OTP, password reset and meeting alerts into a Priority Lambda with reserved concurrency and a reserved provider quota. Normal SQS carries bulk, group and marketing into a Normal Lambda with throttled throughput. A shared provider without split quotas can still starve OTPs even with separate queues."
    >
      <Panels>
        <Panel title="Priority lane" tone="danger">
          <Flow vertical>
            <Node title="Priority SQS" tone="danger">
              OTP · reset · meeting alerts
            </Node>
            <Arrow />
            <Node title="Priority Lambda" tone="danger">
              reserved concurrency · small batches
            </Node>
            <Arrow />
            <Node title="Provider quota (txn)" tone="ok">
              reserved sending rate
            </Node>
          </Flow>
        </Panel>
        <Panel title="Normal lane">
          <Flow vertical>
            <Node title="Normal SQS">receipts · bulk · marketing</Node>
            <Arrow />
            <Node title="Normal Lambda">larger batches · lower priority</Node>
            <Arrow />
            <Node title="Provider quota (bulk)" tone="warn">
              throttled · backpressured
            </Node>
          </Flow>
        </Panel>
      </Panels>
      <Note tone="danger">
        A dedicated queue alone does not protect OTPs if both lanes share one exhausted SES quota. Isolate capacity
        end to end.
      </Note>
    </Diagram>
  )
}

export function NotifFailureMatrix() {
  return (
    <Diagram
      title="Failures the architecture is built to survive"
      label="Six failure scenarios and their recoveries. Database committed but SQS failed uses the transactional outbox. Dispatcher crashed after publish uses at-least-once plus idempotent consumers. Lambda crashed after provider accept is an ambiguous outcome reconciled with provider idempotency. Newsletter flood with OTP uses priority isolation. Provider 429 uses Retry-After and rate limiting. Scheduled for next month uses a durable PostgreSQL scheduler not long-delay SQS."
    >
      <Panels cols={3}>
        <Panel title="DB ok · SQS fail">
          <Flow vertical>
            <Node title="Outbox PENDING" tone="warn" />
            <Arrow label="poll / reconcile" />
            <Node title="Republish" tone="ok" />
          </Flow>
        </Panel>
        <Panel title="SQS ok · mark fail">
          <Flow vertical>
            <Node title="Duplicate SQS msg" tone="warn" />
            <Arrow label="delivery_id claim" />
            <Node title="Idempotent send" tone="ok" />
          </Flow>
        </Panel>
        <Panel title="Provider ok · Lambda crash">
          <Flow vertical>
            <Node title="Ambiguous" tone="danger" />
            <Arrow label="idempotency key" />
            <Node title="Reconcile" tone="warn" />
          </Flow>
        </Panel>
        <Panel title="OTP behind newsletter">
          <Flow vertical>
            <Node title="Shared queue" tone="danger">
              OTP waits
            </Node>
            <Arrow label="priority lane" />
            <Node title="Reserved capacity" tone="ok" />
          </Flow>
        </Panel>
        <Panel title="Provider 429">
          <Flow vertical>
            <Node title="Throttle" tone="warn" />
            <Arrow label="Retry-After + budget" />
            <Node title="Retry / DLQ" />
          </Flow>
        </Panel>
        <Panel title="Send next month">
          <Flow vertical>
            <Node title="SCHEDULED in Postgres" tone="accent" />
            <Arrow label="due claim → outbox" />
            <Node title="Same pipeline" tone="ok" />
          </Flow>
        </Panel>
      </Panels>
      <Note>
        Exactly-once delivery is a myth. The goal is effectively-once business effects when the provider cooperates,
        and safe handling of uncertain outcomes when it does not.
      </Note>
    </Diagram>
  )
}
