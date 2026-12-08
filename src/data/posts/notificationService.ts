import type { Post } from '../../types/post'

export const notificationServicePost: Post = {
  slug: 'building-a-notification-service-that-handles-10-million',
  title: 'Building a Notification Service That Can Handle 10 Million Notifications',
  date: '2026-10-12',
  excerpt:
    'From a sync sendEmail() call to a multi-channel platform: transactional outbox, priority queues, chunked fan-out, retries, and delivery tracking — with a playground you can break.',
  status: 'published',
  tags: ['notifications', 'system-design', 'architecture', 'outbox', 'sqs', 'lambda'],
  content: [
    {
      type: 'paragraph',
      text: 'I did not set out to build a “notification platform.” I set out to send a payment receipt. Then a password-reset link. Then an OTP. Then a Slack ping. Then an announcement to fifty thousand employees.',
    },
    {
      type: 'paragraph',
      text: 'The first version was one line.',
    },
    {
      type: 'code',
      language: 'ts',
      code: 'await sendEmail(user.email, template);',
      caption: 'It works — until production asks questions this line cannot answer.',
    },
    {
      type: 'paragraph',
      text: 'That call makes the API wait on a provider. It loses work when the database succeeds and the queue fails. It lets a newsletter bury a login OTP. It pretends a group of 100,000 people is “one notification.”',
    },
    {
      type: 'callout',
      title: 'How to study this post',
      text: 'Read it in four layers. Layer 1: name every component cold. Layer 2: narrate any failure. Layer 3: find bottlenecks and how each stage scales. Layer 4: design for recovery, not just happy-path throughput. The playground sits after Layer 2 — break dual-writes and priority isolation yourself.',
      tone: 'insight',
    },

    // ─── LAYER 1 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Layer 1 — The architecture',
    },
    {
      type: 'paragraph',
      text: 'Goal: explain the complete system without looking at the diagram. The rule I refuse to break: the API never waits on SES, Twilio, or WhatsApp. It persists work, returns `ACCEPTED`, and lets background infrastructure prepare, schedule, dispatch, deliver, retry, and track.',
    },
    {
      type: 'diagram',
      id: 'notif-architecture',
      caption: 'Ingest → outbox → prepare/publish → priority/normal SQS → Lambda → providers → webhooks. Scale each stage on its own.',
    },
    {
      type: 'heading',
      text: 'The moving parts',
      level: 3,
    },
    {
      type: 'list',
      items: [
        '**API (Node.js)** — authenticate, validate, idempotency key, write notification + outbox in one Postgres transaction, return `ACCEPTED`.',
        '**PostgreSQL** — source of truth for requests, outbox, deliveries, attempts, schedules.',
        '**Outbox dispatcher** — event wake-up + continuous poll + reconciliation; claims with `SKIP LOCKED` + leases; prepares (render, fan-out, chunk); publishes to SQS only then marks `PUBLISHED`.',
        '**Priority SQS + Lambda** — OTP, reset, meeting-critical; reserved concurrency.',
        '**Normal SQS + Lambda** — receipts, bulk, marketing; throttled.',
        '**Notification factory** — channel strategy + provider adapters (SES, SendGrid, Twilio, WhatsApp, Slack, Discord, in-app).',
        '**Webhooks** — provider events move SENT → DELIVERED / BOUNCED / READ; ingested idempotently.',
        '**Retry scheduler + DLQ + reconciler** — transient vs permanent failures; ambiguous outcomes; manual replay.',
        '**Timed scheduler** — due `SCHEDULED` rows become outbox events (SQS is not a calendar).',
      ],
    },
    {
      type: 'paragraph',
      text: 'Separate nouns matter: a **notification** is what the client asked for; a **delivery** is one recipient outcome; an **outbox row** is “please dispatch this work.” One bad email must not fail 9,999 good ones.',
    },
    {
      type: 'code',
      language: 'json',
      code: `{
  "notificationId": "ntf_123",
  "status": "ACCEPTED"
}`,
      caption: 'ACCEPTED means durably accepted — not sent, not delivered.',
    },
    {
      type: 'heading',
      text: 'Database sketch',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Table', 'Owns'],
      rows: [
        ['notifications', 'Logical request, idempotency, priority, schedule, template version'],
        ['notification_outbox', 'Dispatch journal + leases (PENDING → PUBLISHED / RETRY / DEAD)'],
        ['notification_deliveries', 'Per-recipient lifecycle'],
        ['notification_attempts', 'Append-only provider tries'],
        ['provider_webhook_events', 'Idempotent callback ingest'],
      ],
    },
    {
      type: 'callout',
      title: 'Layer 1 check',
      text: 'Can you walk API → Postgres → dispatcher → two queues → two Lambdas → provider → webhook without the diagram? If yes, go to Layer 2.',
      tone: 'tip',
    },

    // ─── LAYER 2 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Layer 2 — Failure handling',
    },
    {
      type: 'paragraph',
      text: 'Goal: explain what happens when any component fails. Distributed systems fail in the gaps between components — not only inside them.',
    },
    {
      type: 'heading',
      text: 'The dual-write that loses OTPs',
      level: 3,
    },
    {
      type: 'code',
      language: 'ts',
      code: `await db.notifications.create(data);
await sqs.sendMessage(data);`,
      caption: 'Naive path. Postgres commits, SQS blips → silent loss.',
    },
    {
      type: 'paragraph',
      text: 'I ship a transactional outbox instead: notification + outbox row in one transaction. Postgres is the durable source of truth. The queue event is an optimization.',
    },
    {
      type: 'code',
      language: 'ts',
      code: `await db.transaction(async (tx) => {
  const notification = await tx.notifications.create({ /* … */ });
  await tx.notificationOutbox.create({
    data: {
      notificationId: notification.id,
      eventType: 'NOTIFICATION_REQUESTED',
      status: 'PENDING',
      attempts: 0,
    },
  });
});`,
    },
    {
      type: 'diagram',
      id: 'notif-outbox-lifecycle',
      caption: 'Never mark PUBLISHED before SQS acknowledges. Duplicate publishes are expected — consumers must be idempotent.',
    },
    {
      type: 'heading',
      text: 'Dispatcher: wake + poll + reconcile',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'A once-a-minute cron can add up to 60s of latency — unacceptable for OTPs. I use event wake-up for speed, continuous polling if wake-up is missed, and reconciliation for stuck leases. Claim with `FOR UPDATE SKIP LOCKED` and a lease so N dispatchers do not steal the same row.',
    },
    {
      type: 'paragraph',
      text: 'After claim: prepare (preferences, template version, render, delivery rows, chunks), publish to the right SQS queue, then mark `PUBLISHED`. Large payloads live in S3; the queue carries references.',
    },
    {
      type: 'heading',
      text: 'Retries, crashes, duplicates',
      level: 3,
    },
    {
      type: 'list',
      items: [
        '**Permanent** (bad address, bad template, suppressed) → `FAILED`, no pointless retries.',
        '**Transient** (429, 5xx, timeout) → backoff + jitter, honor `Retry-After`, one business retry budget (do not double-count SQS receives).',
        '**SQS ok, crash before PUBLISHED** → republish → duplicate queue message → idempotent consumer on `delivery_id`.',
        '**Provider accepted, Lambda crashed before DB** → ambiguous; provider idempotency keys + reconcile. Exactly-once is a myth; effectively-once effects are the goal.',
      ],
    },
    {
      type: 'diagram',
      id: 'notif-failure-matrix',
      caption: 'If you can narrate each box cold, Layer 2 is done.',
    },

    {
      type: 'heading',
      text: 'Try it: control plane, not a toast demo',
    },
    {
      type: 'paragraph',
      text: 'Run mixed traffic: a slow bulk campaign on Normal, an OTP stream on Priority, a meeting link (P1), and +10 client mails into the congested Normal lane. Read the dashboard — queue depth, oldest age, worker concurrency, outbox pending, provider 429. Then predict an outcome and inject SQS down, Lambda crash, or provider 429. The timeline should show a different path: outbox hold, UNKNOWN + redelivery + idempotent finalize, or backoff → DLQ — not the same happy-path spam.',
    },
    {
      type: 'interactive',
      id: 'notification-pipeline',
      caption:
        'States to watch: ACCEPTED → OUTBOX/QUEUED → PROCESSING → SENT → DELIVERED, plus RETRYING, UNKNOWN, DLQ. SENT ≠ DELIVERED.',
    },

    // ─── LAYER 3 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Layer 3 — Scalability',
    },
    {
      type: 'paragraph',
      text: 'Goal: identify bottlenecks and explain how each stage scales. First question when someone says “10 million notifications”:',
    },
    {
      type: 'table',
      headers: ['Workload', 'Average throughput'],
      rows: [
        ['10 million / day', '~116 /sec'],
        ['10 million / hour', '~2,778 /sec'],
        ['10 million / 10 minutes', '~16,667 /sec'],
      ],
      caption: 'Averages lie. Bursts and fan-out set the real shape. One group to 100k users is 100k deliveries.',
    },
    {
      type: 'callout',
      title: 'Back-of-the-envelope',
      text: 'At 10M/day (~116/s) with a 10× burst (~1,160/s), worker math is not the ceiling. If SES allows 500/s, a 2,000/s Lambda fleet mostly manufactures 429s. Concurrency ≈ arrival_rate × latency. Provider quota is usually the wall.',
      tone: 'tip',
    },
    {
      type: 'heading',
      text: 'Priority isolation',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'P0 OTP and P3 newsletter must not share fate. Two queues + reserved Lambda concurrency + split provider quota. A dedicated queue alone does not help if both lanes share one exhausted SES account.',
    },
    {
      type: 'diagram',
      id: 'notif-priority-lanes',
      caption: 'Priority is capacity end to end — not a bypass of rate limits.',
    },
    {
      type: 'table',
      headers: ['Priority', 'Examples', 'Lane'],
      rows: [
        ['P0', 'OTP, security verification', 'Priority'],
        ['P1', 'Password reset, meeting alert', 'Priority'],
        ['P2', 'Receipts, regular updates', 'Normal'],
        ['P3', 'Marketing, newsletters, bulk', 'Normal (throttled)'],
      ],
    },
    {
      type: 'heading',
      text: 'Fan-out, chunks, schedule, backpressure',
      level: 3,
    },
    {
      type: 'list',
      items: [
        '**Fan-out** — resolve audience async; create delivery rows; never put 100k recipients in one SQS message.',
        '**Chunking** — e.g. 500 per chunk; S3 for lists/payloads; track per recipient.',
        '**Schedule** — store `scheduled_at` in Postgres; due claim → outbox. SQS delay max is 15 minutes.',
        '**Backpressure** — queues absorb bursts; watch oldest age; slow bulk first; keep priority moving.',
        '**Rate limits** — shared limiter per provider/tenant/priority; adaptive on 429.',
        '**DB hotspots** — do not bump a batch counter 10M times; aggregate from chunks; partition deliveries/attempts.',
      ],
    },
    {
      type: 'table',
      headers: ['Stage', 'Work', 'Scale lever'],
      rows: [
        ['Ingest', 'Accept + persist', 'Horizontal API instances'],
        ['Prepare', 'Render, expand, chunk', 'Dispatcher workers'],
        ['Buffer', 'Absorb bursts', 'SQS depth / age'],
        ['Deliver', 'Provider calls', 'Lambda concurrency × provider caps'],
      ],
    },
    {
      type: 'callout',
      title: 'Layer 3 check',
      text: 'Name the bottleneck for OTP latency (shared queue / shared quota) vs the bottleneck for a 10M campaign (fan-out + provider rate + DB write shape). Different problems, different levers.',
      tone: 'tip',
    },

    // ─── LAYER 4 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Layer 4 — Think like a production engineer',
    },
    {
      type: 'paragraph',
      text: 'Goal: design a system that recovers safely instead of merely processing requests.',
    },
    {
      type: 'heading',
      text: 'What I watch',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Metric', 'Why'],
      rows: [
        ['API accept latency', 'Is ingest fast?'],
        ['Outbox pending + oldest age', 'Is dispatch falling behind / stuck?'],
        ['SQS depth + oldest age (per lane)', 'Is delivery capacity enough?'],
        ['Lambda errors / throttles', 'Are workers unhealthy?'],
        ['Provider 429 rate', 'Are we over quota?'],
        ['Delivery success / retry / DLQ', 'Are messages finishing or dying?'],
        ['Scheduled lateness', 'Are due jobs delayed past expiry?'],
      ],
    },
    {
      type: 'heading',
      text: 'Tradeoffs I knowingly accepted',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Decision', 'Chose', 'Gave up', 'Why'],
      rows: [
        ['Outbox', 'Durability', 'Extra write; duplicate publishes', 'Loss worse than dups'],
        ['Wake + poll + reconcile', 'Low latency + safety', 'More parts', 'Wake alone is not reliable'],
        ['Async API', 'ms ack', 'No sync “sent”', 'Providers must not own the request thread'],
        ['Dual queues', 'OTP isolation', 'Ops cost', 'Auth latency is product trust'],
        ['DB scheduler', 'Arbitrary future send', 'Another worker', 'SQS is not a calendar'],
        ['Per-delivery rows', 'Partial-failure truth', 'Write load', 'Batch status lies'],
        ['Provider rate limits', 'Protect quota', 'Lower peak send', 'Provider is the real ceiling'],
      ],
    },
    {
      type: 'heading',
      text: 'Failure drills (answer cold)',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Someone asks', 'What I explain'],
      rows: [
        ['DB committed, SQS failed?', 'Outbox + poll/reconcile'],
        ['Published, crashed before PUBLISHED?', 'At-least-once + idempotent consumer'],
        ['Lambda crashed after provider accept?', 'Ambiguous; idempotency keys + reconcile'],
        ['OTP while 500 newsletters queued?', 'Priority lane + reserved capacity'],
        ['10M newsletters?', 'Chunking, S3 refs, backpressure, campaign orchestrator'],
        ['Send next month?', 'Postgres scheduler → outbox when due'],
        ['One recipient fails in a batch?', 'Per-delivery status'],
        ['Provider 429 for an hour?', 'Retry-After, circuit breaker, DLQ after budget'],
        ['Exactly-once?', 'No — effectively-once effects'],
      ],
    },
    {
      type: 'heading',
      text: 'What I would add next',
      level: 3,
    },
    {
      type: 'list',
      items: [
        'Campaign orchestrator (pause / resume / cancel / IP warm-up).',
        'Time-bucket scheduler for millions of future sends.',
        'Redis token buckets per provider, tenant, and priority.',
        'Stronger suppression / quiet hours / complaint feedback loops.',
        'Partition + archive deliveries by default.',
        'Optional CDC outbox publisher — still keep the reconciler.',
      ],
    },
    {
      type: 'heading',
      text: 'What this system taught me',
    },
    {
      type: 'list',
      items: [
        'Persist before publishing. The database is the source of truth; the event is an optimization.',
        'Separate ingest, prepare, and deliver so campaigns cannot eat OTP capacity.',
        'Priority is scheduling and capacity — not a bypass of reliability or rate limits.',
        'At-least-once is easy; exactly-once execution is a myth. Idempotency is the product.',
        'SENT is not DELIVERED. Track them separately.',
        'Chunk large fan-out. Measure outbox lag and oldest message age.',
        'Design every hop assuming crash, duplicate, retry, and partial failure.',
      ],
    },
    {
      type: 'paragraph',
      text: 'A production notification service is not an email utility. It is a distributed messaging platform. The objective is not to pretend failures never happen. The objective is that when something fails, the system recovers without silently losing work or creating unintended duplicate side effects.',
    },
    {
      type: 'paragraph',
      text: 'That is the difference between `sendEmail()` and a platform I am willing to put OTPs on.',
    },
  ],
}
