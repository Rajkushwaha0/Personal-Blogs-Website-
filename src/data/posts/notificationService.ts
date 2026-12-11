import type { Post } from '../../types/post'

export const notificationServicePost: Post = {
  slug: 'building-a-notification-service-that-handles-10-million',
  title: 'Building a Notification Service That Can Handle 10 Million Notifications',
  date: '2026-12-05',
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
      text: 'This post keeps the production engineering. What changes is the path: we start from a shopping app everyone understands, grow one running example chapter by chapter, and only then name the advanced patterns.',
    },
    {
      type: 'callout',
      title: 'Running example',
      text: 'An e-commerce app needs to send a payment receipt. Then it must not make checkout wait. Then it must not lose the receipt. Then it must not send duplicates. Then OTP must not wait behind bulk receipts. Then an announcement goes to 10,000 users. Then we schedule, track delivery via webhooks, and explain delays. One product story — not disconnected examples.',
      tone: 'insight',
    },
    {
      type: 'callout',
      title: 'How to study this post',
      text: 'Read it in four layers after you finish the progressive build. Layer 1: name every component cold. Layer 2: narrate any failure. Layer 3: find bottlenecks and how each stage scales. Layer 4: design for recovery, not just happy-path throughput. The playground sits after reliability — break dual-writes and priority isolation yourself.',
      tone: 'tip',
    },

    // ─── PART 1: THE PROBLEM ─────────────────────────────────
    {
      type: 'heading',
      text: 'Part 1 — Understanding the problem',
    },
    {
      type: 'heading',
      text: 'Imagine you are building a shopping application',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'A user places an order. What notifications should the system send?',
    },
    {
      type: 'list',
      items: [
        'Payment successful → email receipt',
        'Order shipped → SMS',
        'Delivery completed → WhatsApp',
        'Login attempt → OTP',
        'Admin creates an announcement → notify 50,000 users',
      ],
    },
    {
      type: 'paragraph',
      text: 'Would you write email-sending logic inside every service?',
    },
    {
      type: 'paragraph',
      text: 'A beginner often starts like this:',
    },
    {
      type: 'code',
      language: 'ts',
      code: `// Payment Service
await sendEmail(user.email, "Payment Successful");

// Auth Service
await sendEmail(user.email, "Your OTP is 123456");

// Order Service
await sendEmail(user.email, "Your order is shipped");`,
      caption: 'It works on day one. Every service owns its own notification logic.',
    },
    {
      type: 'paragraph',
      text: 'That call makes the API wait on a provider. It loses work when the database succeeds and the queue fails. It lets a newsletter bury a login OTP. It pretends a group of 100,000 people is “one notification.”',
    },
    {
      type: 'heading',
      text: 'What starts breaking',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Every service needs provider integration (SES, Twilio, WhatsApp, …).',
        'Changing email providers means updating multiple services.',
        'There is no centralized retry mechanism.',
        'Each service handles failures differently.',
        'There is no centralized notification history.',
      ],
    },
    {
      type: 'callout',
      title: 'Senior engineer’s decision',
      text: 'Build one centralized Notification Service. Other services ask it to send; it owns templates, providers, retries, history, and delivery tracking. The rest of this post is how that service becomes production-ready.',
      tone: 'insight',
    },

    // ─── PART 2: PROGRESSIVE ARCHITECTURE ────────────────────
    {
      type: 'heading',
      text: 'Part 2 — Building the architecture (one problem at a time)',
    },
    {
      type: 'paragraph',
      text: 'Do not memorize the full diagram yet. We introduce each piece when a real problem appears. Running requirement so far: send one payment receipt.',
    },

    {
      type: 'heading',
      text: 'Stage 1 — Basic implementation',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Application API talks directly to the email provider.',
    },
    {
      type: 'list',
      items: [
        '**Application API** → **Email Provider**',
        '**Problem:** the API waits for the provider. Checkout latency becomes SES latency. A slow or down provider fails the user request.',
      ],
    },

    {
      type: 'heading',
      text: 'Stage 2 — Asynchronous processing',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'New requirement: do not make the payment API wait. Persist the request, return quickly, and let a worker talk to the provider.',
    },
    {
      type: 'list',
      items: [
        '**Application API** → **Database** → **SQS Queue** → **Lambda Worker** → **Email Provider**',
        '**What is SQS?** A managed queue. Producers put messages in; consumers pull them later.',
        '**Why here?** Decouple “accept receipt request” from “call SES.” Bursts sit in the queue instead of blocking checkout.',
        '**Problem:** the database can commit while queue publishing fails — the receipt is saved but never sent.',
      ],
    },

    {
      type: 'heading',
      text: 'Stage 3 — Reliability (Transactional Outbox)',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'New requirement: do not lose notifications. We need a way to save business data and the “please dispatch” event in the same database transaction.',
    },
    {
      type: 'callout',
      title: 'Concept: Transactional Outbox',
      text: 'What: save the notification and an outbox row in one Postgres transaction. Why: avoid the dual-write gap between DB and SQS. Solves: silent loss when DB commits and queue publish fails. How: a dispatcher later reads PENDING outbox rows and publishes to SQS, then marks PUBLISHED. If it fails: the row stays PENDING and is retried — the DB is the source of truth.',
      tone: 'tip',
    },
    {
      type: 'list',
      items: [
        '**API** → **PostgreSQL transaction** (notification + outbox) → **Outbox Dispatcher** → **SQS** → **Lambda** → **Provider**',
        '**Problem next:** duplicates, retries, partial failures, and two dispatchers claiming the same row.',
      ],
    },

    {
      type: 'heading',
      text: 'Stage 4 — Production-ready architecture',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Now the full picture makes sense: ingest is durable, prepare/fan-out is separate, priority traffic is isolated, workers call providers, and webhooks close the loop.',
    },
    {
      type: 'diagram',
      id: 'notif-architecture',
      caption: 'Ingest → outbox → prepare/publish → priority/normal SQS → Lambda → providers → webhooks. Scale each stage on its own.',
    },
    {
      type: 'paragraph',
      text: 'The rule I refuse to break: the API never waits on SES, Twilio, or WhatsApp. It persists work, returns `ACCEPTED`, and lets background infrastructure prepare, schedule, dispatch, deliver, retry, and track.',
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
        '**Outbox dispatcher** — event wake-up + continuous poll + reconciliation; claims with leases; prepares (render, fan-out, chunk); publishes to SQS only then marks `PUBLISHED`.',
        '**Priority SQS + Lambda** — OTP, reset, meeting-critical; reserved concurrency.',
        '**Normal SQS + Lambda** — receipts, bulk, marketing; throttled.',
        '**Notification factory** — channel strategy + provider adapters (SES, SendGrid, Twilio, WhatsApp, Slack, Discord, in-app).',
        '**Webhooks** — provider callbacks that move SENT → DELIVERED / BOUNCED / READ; ingested idempotently.',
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
      text: 'API design: how another service requests a notification',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Payment Service does not call SES. It calls the Notification Service:',
    },
    {
      type: 'code',
      language: 'ts',
      code: `await notificationClient.send({
  channel: "EMAIL",
  recipient: "user@example.com",
  templateId: "payment_success",
  priority: "P2",
  idempotencyKey: "order_987_receipt",
  variables: {
    userName: "Raj",
    amount: 1500,
  },
});`,
      caption: 'Simplified client call. Production adds auth, tenant, schedule, and audience fields.',
    },
    {
      type: 'list',
      items: [
        '**channel** — EMAIL / SMS / WhatsApp / …',
        '**recipient** — who receives this delivery (or an audience id for bulk).',
        '**templateId** — which template version to render.',
        '**priority** — which queue lane (OTP vs receipt vs bulk).',
        '**idempotencyKey** — same key twice must not create two logical notifications.',
        '**variables** — template data (name, amount, …).',
      ],
    },
    {
      type: 'paragraph',
      text: 'The API validates, applies the idempotency key, writes notification + outbox in one transaction, and returns `ACCEPTED` with a `notificationId`.',
    },

    {
      type: 'heading',
      text: 'Database sketch',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Relationships in plain language: one notification can create many deliveries (fan-out). Each delivery can have many attempts. Outbox rows journal dispatch work. Webhook events update delivery status without trusting a single Lambda write.',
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
      title: 'Beginner checkpoint — architecture',
      text: '1) Why a central Notification Service? Shared providers, retries, and history. 2) Why return ACCEPTED instead of SENT? The API must not wait on providers. 3) Why separate notification vs delivery? One request can become many recipient outcomes; one failure must not fail the batch. If you can walk API → Postgres → dispatcher → two queues → Lambda → provider → webhook, continue.',
      tone: 'tip',
    },

    // ─── PART 3: RELIABILITY ─────────────────────────────────
    {
      type: 'heading',
      text: 'Part 3 — Making it reliable',
    },
    {
      type: 'paragraph',
      text: 'Goal: explain what happens when any component fails. Distributed systems fail in the gaps between components — not only inside them. Running requirement: do not lose the payment receipt, and do not send duplicate receipts.',
    },

    {
      type: 'heading',
      text: 'The dual-write that loses receipts (and OTPs)',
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
      text: 'A once-a-minute cron can add up to 60s of latency — unacceptable for OTPs. I use event wake-up for speed, continuous polling if wake-up is missed, and reconciliation for stuck leases.',
    },
    {
      type: 'callout',
      title: 'Concept: Lease',
      text: 'What: a temporary ownership period during which one worker may process a job. Why: multiple dispatcher instances must not steal the same outbox row. Solves: duplicate publish races. How: claim a row, set lease_expires_at, process, then release/mark done. If it fails: an expired lease is reclaimable by reconciliation.',
      tone: 'tip',
    },
    {
      type: 'callout',
      title: 'Concept: FOR UPDATE SKIP LOCKED',
      text: 'Problem: two dispatcher instances find the same PENDING notification and both try to publish it — duplicate work. Solution: let one dispatcher temporarily own the row while others skip locked rows. PostgreSQL’s FOR UPDATE SKIP LOCKED implements that claim pattern.',
      tone: 'insight',
    },
    {
      type: 'code',
      language: 'sql',
      code: `SELECT id
FROM notification_outbox
WHERE status = 'PENDING'
ORDER BY created_at
FOR UPDATE SKIP LOCKED
LIMIT 100;`,
      caption: 'Claim a batch without waiting on rows another dispatcher already locked.',
    },
    {
      type: 'callout',
      title: 'Concept: Reconciliation',
      text: 'What: periodically check for unfinished or inconsistent work and recover it. Why: wake-up can be missed; leases can expire mid-crash. Solves: stuck PENDING / CLAIMED rows and “SQS accepted but DB never marked PUBLISHED.” How: a reconciler scans stale leases and republishes safely. Consumers stay idempotent.',
      tone: 'tip',
    },
    {
      type: 'paragraph',
      text: 'After claim: prepare (preferences, template version, render, delivery rows, chunks), publish to the right SQS queue, then mark `PUBLISHED`. Large payloads live in S3; the queue carries references.',
    },
    {
      type: 'heading',
      text: 'Outbox dispatcher (simplified)',
      level: 3,
    },
    {
      type: 'code',
      language: 'ts',
      code: `async function dispatchOutbox() {
  const events = await claimPendingEvents();

  for (const event of events) {
    try {
      const deliveries = await prepareDeliveries(event);
      await publishToSQS(deliveries);
      await markAsPublished(event.id);
    } catch (error) {
      await scheduleRetry(event.id, error);
    }
  }
}`,
      caption:
        'Pseudocode. Production needs durable leases, recovery of expired claims, idempotent preparation, and careful partial SQS publish handling.',
    },

    {
      type: 'heading',
      text: 'SQS consumer: process by delivery id',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'The queue message should carry a `deliveryId` (or S3 reference), not a giant payload. The worker loads the durable row from Postgres, checks status, calls the provider, and records the attempt.',
    },
    {
      type: 'code',
      language: 'ts',
      code: `async function processDelivery(deliveryId: string) {
  const delivery = await getDelivery(deliveryId);

  if (delivery.status === "DELIVERED" || delivery.status === "SENT") {
    return; // already done — safe under at-least-once delivery
  }

  const provider = providerFactory.get(delivery.channel);
  const result = await provider.send(delivery);
  await updateDeliveryStatus(deliveryId, result);
}`,
      caption: 'Idempotent consumer: reprocessing the same delivery must not create unintended duplicate effects.',
    },
    {
      type: 'callout',
      title: 'Concept: Idempotency',
      text: 'What: processing the same request multiple times should not create unintended duplicate effects. Why: at-least-once queues and crash/retry paths will duplicate work. Solves: double receipts, double OTPs from republish. How: idempotency keys on ingest; consumer checks delivery status; provider keys where available. Exactly-once execution is a myth — effectively-once effects are the goal.',
      tone: 'tip',
    },

    {
      type: 'heading',
      text: 'Retries, crashes, duplicates',
      level: 3,
    },
    {
      type: 'code',
      language: 'ts',
      code: `const retryPolicy = {
  maxAttempts: 3,
  initialDelay: 1000,
  maxDelay: 30000,
  exponentialBackoff: true,
  jitter: true,
};`,
      caption: 'Business retry budget. Do not confuse this with SQS receive counts.',
    },
    {
      type: 'list',
      items: [
        '**Why retries?** Transient 429/5xx/timeouts are common; giving up immediately loses good deliveries.',
        '**Permanent errors** (bad address, bad template, suppressed) → `FAILED`, no pointless retries.',
        '**Exponential backoff** spreads load so a hot provider can recover.',
        '**Jitter** prevents many workers from retrying in lockstep.',
        '**SQS ok, crash before PUBLISHED** → republish → duplicate queue message → idempotent consumer on `delivery_id`.',
        '**Provider accepted, Lambda crashed before DB** → ambiguous; provider idempotency keys + reconcile.',
      ],
    },
    {
      type: 'callout',
      title: 'Concept: DLQ (Dead Letter Queue)',
      text: 'What: a separate queue for messages that exhausted their retry policy. Why: stop infinite poison-pill loops; keep failed work inspectable. Solves: one bad message blocking a worker forever. How: after the budget, move to DLQ for alert + manual replay. If it fails: DLQ depth is a paging signal — messages are recoverable, not forgotten.',
      tone: 'tip',
    },
    {
      type: 'callout',
      title: 'Concept: Webhook',
      text: 'What: an HTTP callback from the provider telling you what happened after send. Why: SENT (provider accepted) is not DELIVERED (inbox/device got it). Solves: knowing bounce/read/delivery outcomes. How: ingest provider events idempotently into provider_webhook_events and update deliveries. If a webhook is delayed or duplicated: store by provider event id and apply once.',
      tone: 'tip',
    },
    {
      type: 'diagram',
      id: 'notif-failure-matrix',
      caption: 'If you can narrate each box cold, the reliability layer is done.',
    },
    {
      type: 'callout',
      title: 'Beginner checkpoint — Transactional Outbox',
      text: '1) Why an outbox? To atomically save the notification and the dispatch event — not “to send email faster.” 2) SQS accepts a message but the dispatcher crashes before updating the DB? The event may be published again; consumers must be idempotent. 3) Purpose of a lease? Temporarily assign work to one dispatcher so others skip it.',
      tone: 'tip',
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
      type: 'list',
      ordered: true,
      items: [
        'Guided exercise: inject SQS down → API still accepts; outbox pending grows; recover SQS and watch drain.',
        'Guided exercise: flood Normal with bulk, then send OTP → Priority lane should stay responsive.',
        'Guided exercise: provider 429 → retries with backoff; exhausted budget → DLQ, not silent drop.',
      ],
    },
    {
      type: 'interactive',
      id: 'notification-pipeline',
      caption:
        'States to watch: ACCEPTED → OUTBOX/QUEUED → PROCESSING → SENT → DELIVERED, plus RETRYING, UNKNOWN, DLQ. SENT ≠ DELIVERED.',
    },

    // ─── PART 4 / LAYER 3: SCALE ─────────────────────────────
    {
      type: 'heading',
      text: 'Part 4 — Scaling the system (Layer 3)',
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
      text: 'At 10M/day (~116/s) with a 10× burst (~1,160/s), worker math is not the ceiling. If SES allows 500/s, a 2,000/s Lambda fleet mostly manufactures 429s. Concurrency ≈ arrival_rate × latency. Provider quota is usually the wall. Derive throughput as: needed_concurrency ≈ rate × provider_latency, then cap by provider quota — not by “how many Lambdas can I start.”',
      tone: 'tip',
    },

    {
      type: 'heading',
      text: 'Priority isolation — OTP must not wait behind receipts',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'New requirement on the running example: login OTPs must not sit behind 10,000 payment receipts. P0 OTP and P3 newsletter must not share fate. Two queues + reserved Lambda concurrency + split provider quota. A dedicated queue alone does not help if both lanes share one exhausted SES account.',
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
      type: 'paragraph',
      text: 'New requirements: send an announcement to 10,000 users; schedule it for tomorrow; keep the system stable when the next stage is slow.',
    },
    {
      type: 'callout',
      title: 'Concept: Fan-out',
      text: 'What: turning one notification request into many individual recipient deliveries. Why: “notify 10,000 users” is 10,000 outcomes, not one email. Solves: partial failure truth and per-user tracking. How: resolve audience async, create delivery rows, chunk publish. Never put 100k recipients in one SQS message.',
      tone: 'tip',
    },
    {
      type: 'callout',
      title: 'Concept: Backpressure',
      text: 'What: slowing down incoming work when the next component cannot process fast enough. Why: unbounded send creates 429 storms and growing lag. Solves: protecting provider quota and OTP latency. How: queues absorb bursts; watch oldest age; throttle bulk first; keep priority moving.',
      tone: 'tip',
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
      title: 'Layer 3 / beginner check',
      text: 'Name the bottleneck for OTP latency (shared queue / shared quota) vs the bottleneck for a 10M campaign (fan-out + provider rate + DB write shape). Different problems, different levers.',
      tone: 'tip',
    },

    // ─── PART 5 / LAYER 4 ────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 5 — Production engineering (Layer 4)',
    },
    {
      type: 'paragraph',
      text: 'Goal: design a system that recovers safely instead of merely processing requests. Running requirement: identify why notifications are delayed.',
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
      text: 'Beginner glossary',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Term', 'Plain meaning'],
      rows: [
        ['Transactional Outbox', 'Save business data and the dispatch event in one DB transaction'],
        ['Idempotency', 'Doing the same work twice should not create unwanted duplicates'],
        ['Fan-out', 'One request becomes many per-recipient deliveries'],
        ['Backpressure', 'Slow intake when downstream cannot keep up'],
        ['DLQ', 'Queue for messages that exhausted retries'],
        ['Lease', 'Temporary ownership of a job by one worker'],
        ['Reconciliation', 'Periodic recovery of stuck or inconsistent work'],
        ['Webhook', 'Provider HTTP callback about delivery outcome'],
        ['SKIP LOCKED', 'Claim rows others have not locked yet'],
        ['ACCEPTED', 'Durably stored — not yet sent or delivered'],
      ],
    },

    {
      type: 'heading',
      text: 'End-to-end walkthrough: one payment receipt',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Payment Service calls `notificationClient.send` with template `payment_success`, priority P2, and an idempotency key for the order.',
        'API writes `notifications` + `notification_outbox` (PENDING) in one transaction and returns `ACCEPTED`.',
        'Dispatcher claims the outbox row (`SKIP LOCKED` + lease), prepares one delivery, publishes to Normal SQS, marks `PUBLISHED`.',
        'Lambda loads `deliveryId`, calls SES, records attempt, status → `SENT`.',
        'SES webhook arrives → delivery → `DELIVERED` (or `BOUNCED`). SENT ≠ DELIVERED.',
        'If SQS was down after the DB commit: outbox stays PENDING until reconciliation publishes. If publish succeeded but mark failed: duplicate message; consumer no-ops when already SENT/DELIVERED.',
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
