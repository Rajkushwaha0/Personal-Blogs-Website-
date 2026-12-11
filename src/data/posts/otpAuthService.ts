import type { Post } from '../../types/post'

export const otpAuthServicePost: Post = {
  slug: 'building-a-production-otp-login-system',
  title: 'Building a Production OTP Login System',
  date: '2026-12-11',
  excerpt:
    'From Math.random() + sendEmail() to challenges, attempt limits, LOCKED challenges, Redis cooldown/quotas, HMAC-then-consume, and P0 delivery — with a simple playground that gets the math right.',
  status: 'published',
  tags: ['otp', 'auth', 'system-design', 'redis', 'mongodb', 'security'],
  content: [
    {
      type: 'paragraph',
      text: 'I did not set out to build an “OTP platform.” I set out to let shoppers log into a shopping app with a 6-digit email code. Then signup. Then password reset. Then SMS. Then someone double-clicked Verify and we created two accounts.',
    },
    {
      type: 'paragraph',
      text: 'This post uses the same shopping-app story as the notification series. Auth owns security. The [Notification Service](/posts/building-a-notification-service-that-handles-10-million) owns delivery on the priority lane. We grow the design one failure at a time.',
    },
    {
      type: 'callout',
      title: 'Running example',
      text: 'Raj logs into the shopping app during a flash sale. Three wrong codes lock the challenge (no auto new email). Resend after cooldown creates a new challenge. Double Verify must not create two sessions.',
      tone: 'insight',
    },
    {
      type: 'callout',
      title: 'How to study this post',
      text: 'Part 1: what OTP is and what breaks. Part 2: generation, storage, schema, async delivery. Part 3: verify, attempts, resend, races. Part 4: Redis/Mongo failures, delayed delivery, sessions, trade-offs. Use the playground — the attempt counters should match the story.',
      tone: 'tip',
    },

    // ─── PART 1 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 1 — Understanding OTP',
    },
    {
      type: 'heading',
      text: 'What is OTP?',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'An **OTP (one-time password)** is a short code that proves “I can read this email or SMS right now.” It is not a long-lived password. It is bound to a purpose (login, signup, reset), a short lifetime, and a single successful use.',
    },
    {
      type: 'heading',
      text: 'Random delivered OTP vs TOTP',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Type', 'How it works', 'Delivery each time?'],
      rows: [
        ['Random email/SMS OTP (this post)', 'Server generates a code and sends it', 'Yes'],
        ['TOTP (Authenticator apps)', 'App + server share a secret; both compute a time-based code', 'No per-code SMS/email'],
      ],
      caption: 'We are building server-generated, delivered OTPs — not Google Authenticator-style TOTP.',
    },
    {
      type: 'heading',
      text: 'Junior first implementation',
      level: 3,
    },
    {
      type: 'code',
      language: 'ts',
      code: `const otp = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
await db.otps.insert({ email, otp, expiresAt });
await sendEmail(email, \`Your code is \${otp}\`);

const row = await db.otps.findOne({ otp: submitted }); // global lookup — bad`,
      caption: 'Works on day one. Fails under races, abuse, dual-write loss, and DB leaks.',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Login waits on the email provider.',
        'DB commit + separate send can lose the code.',
        'Global OTP lookup is not challenge-scoped.',
        'Plaintext OTP in Mongo is weak if the DB leaks.',
        'Double Verify can create two users/sessions.',
        'No attempt limits, cooldown, or send quotas.',
        'Bulk receipts on the same queue bury OTPs.',
      ],
    },
    {
      type: 'callout',
      title: 'Senior split',
      text: 'Auth = challenge, HMAC, attempt limits, consume, session. Notification = P0 delivery per channel. Redis = cooldown + send quotas. Mongo = whether a challenge is still valid.',
      tone: 'insight',
    },

    // ─── PART 2 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 2 — Building the basic architecture',
    },
    {
      type: 'heading',
      text: 'Progressive stages',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        '**Stage 1:** Auth → SES sync → slow/failing login.',
        '**Stage 2:** Auth → Mongo → queue → still dual-write; Auth owns email.',
        '**Stage 3:** Challenge + HMAC + Auth outbox → Notification Service.',
        '**Stage 4:** Attempt limits, LOCKED, cooldown, send quota, atomic consume, durable session completion.',
      ],
    },
    {
      type: 'diagram',
      id: 'otp-architecture',
      caption: 'Auth brain · Redis controls · Mongo truth · Notification P0 · HMAC then consume.',
    },
    {
      type: 'heading',
      text: 'Challenge ID — why six digits are not enough',
      level: 3,
    },
    {
      type: 'callout',
      title: 'Concept: Challenge',
      text: 'A challenge is a short verification session with its own challengeId. The OTP proves possession of the inbox for that session only. Never findOne({ otp }). Always load by challengeId, then check email/phone binding, purpose, status, and expiry.',
      tone: 'tip',
    },
    {
      type: 'heading',
      text: 'HMAC, pepper, and delivery encryption',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'A six-digit OTP has only **1,000,000** values. A plain SHA-256 of the OTP does not stop offline guessing if someone steals the database. **HMAC with a pepper** stored outside Mongo/Redis (Secrets Manager / KMS) is stronger against a DB-only leak — as long as the pepper stays secret. This is still not “password hashing”; OTPs are short-lived and rate-limited online.',
    },
    {
      type: 'paragraph',
      text: 'HMAC is one-way. If Notification must **retry the same code**, you cannot reverse the HMAC. So we use two stores:',
    },
    {
      type: 'table',
      headers: ['Store', 'Content', 'Why'],
      rows: [
        ['Challenge (Mongo)', 'otpHash = HMAC(pepper, challengeId:otp)', 'Verify without plaintext'],
        ['Delivery payload', 'OTP encrypted (envelope/KMS), short retention', 'Async send + provider retries'],
      ],
      caption: 'Delete/expire the encrypted delivery copy after send success or challenge expiry. Never log plaintext OTP.',
    },
    {
      type: 'code',
      language: 'ts',
      code: `function generateOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function hashOtp(challengeId: string, otp: string) {
  return crypto
    .createHmac("sha256", process.env.OTP_PEPPER!)
    .update(\`\${challengeId}:\${otp}\`)
    .digest("hex");
}`,
    },
    {
      type: 'heading',
      text: 'Database sketch',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Collection', 'Owns'],
      rows: [
        ['otp_challenges', 'challengeId, subjectHash, purpose, otpHash, status, attemptsUsed, maxAttempts, expiresAt'],
        ['otp_account_attempts', 'Durable failed verifies across challenges; lockedUntil'],
        ['otp_outbox', 'OTP_DELIVERY_REQUESTED + encrypted delivery fields'],
      ],
    },
    {
      type: 'paragraph',
      text: 'Indexes: unique `challengeId`; `{ subjectHash, purpose, status }`; `expiresAt` (TTL for **cleanup only** — verify still checks `expiresAt` in code); outbox `{ status, nextRetryAt }`. Multi-document transactions need a replica set (or equivalent) and retry on transient errors.',
    },
    {
      type: 'heading',
      text: 'Three independent limits (do not mix them up)',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Control', 'What it limits', 'Example'],
      rows: [
        ['Verification attempts', 'Wrong codes on **one** challenge', '3 per challenge → LOCKED'],
        ['Resend cooldown', 'How soon another OTP may be requested', '~30s in prod (playground uses 5s)'],
        ['Send quota', 'How many OTPs generated per window', '5 / hour per email or phone (+ IP caps)'],
      ],
      caption: 'Wrong OTP ≠ Resend. Resend must not reset account-level failed-auth counters.',
    },
    {
      type: 'diagram',
      id: 'otp-redis-keys',
      caption: 'Attempts live on the challenge. Cooldown and send quota are Redis keys. Account fails are durable in Mongo.',
    },
    {
      type: 'heading',
      text: 'Async delivery through Notification Service',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Auth does not call SES/Twilio. After the Mongo transaction commits, the outbox dispatcher asks Notification to send on **P0** so flash-sale receipts cannot bury login. Full delivery machinery (outbox, priority queues, retries, webhooks) is in [Building a Notification Service That Can Handle 10 Million Notifications](/posts/building-a-notification-service-that-handles-10-million).',
    },
    {
      type: 'code',
      language: 'ts',
      code: `await notificationClient.send({
  channel: "EMAIL", // or SMS / WhatsApp
  recipient: email,
  templateId: "auth_otp_login",
  priority: "P0",
  idempotencyKey: \`otp_delivery:\${challengeId}\`,
  correlationId: challengeId,
});`,
    },
    {
      type: 'diagram',
      id: 'otp-request-flow',
      caption: 'Cooldown + quota → generate → Mongo txn → fast ACK → Notification P0. Provider retry = same OTP.',
    },
    {
      type: 'callout',
      title: 'Double-click Send',
      text: 'Two parallel request OTPs need idempotency keys and/or an atomic “replace prior ACTIVE/LOCKED for this subject+purpose” in one transaction. A network retry of the same client request must not mint two challenges by accident. A deliberate Resend creates a new challenge on purpose.',
      tone: 'warning',
    },

    // ─── PART 3 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 3 — Verification and user behaviour',
    },
    {
      type: 'heading',
      text: 'Recommended product rule',
      level: 3,
    },
    {
      type: 'callout',
      title: 'Do not auto-send a new OTP on every wrong digit',
      text: 'Three incorrect verification attempts lock the current challenge. A new OTP must be explicitly requested (Resend), subject to cooldown and send quota. Mixing verify with generate confuses users and helps attackers burn SMS/email.',
      tone: 'warning',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Request OTP → challenge C1, code 123456, **3 attempts**.',
        'Wrong → “2 attempts remaining” — **same code still valid**.',
        'Wrong again → 1 remaining.',
        'Third wrong → C1 **LOCKED**. No more verifies. No automatic email.',
        'User Resend after cooldown → new challenge C2; C1 marked **REPLACED**.',
      ],
    },
    {
      type: 'heading',
      text: 'Challenge state machine',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Status', 'Meaning'],
      rows: [
        ['ACTIVE', 'Valid code; attempts remaining'],
        ['LOCKED', 'Max wrong attempts; cannot verify; Resend for a new challenge'],
        ['CONSUMED', 'Correct OTP used once'],
        ['REPLACED', 'Invalidated because a newer challenge was created'],
        ['EXPIRED', 'Past expiresAt; cannot verify'],
      ],
    },
    {
      type: 'table',
      headers: ['Event', 'OTP', 'Challenge'],
      rows: [
        ['Wrong OTP (under max)', 'Same', 'ACTIVE; attemptsUsed++'],
        ['Wrong OTP (at max)', 'Same (dead)', 'LOCKED'],
        ['User Resend', 'New', 'Old REPLACED; new ACTIVE'],
        ['Provider/queue retry', 'Same', 'Same ACTIVE'],
        ['Correct OTP', '—', 'CONSUMED'],
      ],
    },
    {
      type: 'heading',
      text: 'Verify — HMAC first, then atomic consume',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Never consume a challenge without proving the OTP. The safe order:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Load challenge from Mongo (authority).',
        'Check ACTIVE, binding, purpose, expiry.',
        'HMAC(submitted) and `timingSafeEqual` against `otpHash`.',
        'If wrong → **atomic** `attemptsUsed++`; if at max → `LOCKED`.',
        'If right → **atomic** `ACTIVE → CONSUMED` with conditions (`attemptsUsed < max`, not expired).',
        'Only `modifiedCount === 1` may create the session / user / payment step.',
      ],
    },
    {
      type: 'code',
      language: 'ts',
      code: `const challenge = await findChallenge(challengeId);
if (!challenge || challenge.status !== "ACTIVE") {
  throw new Error("OTP_INVALID_OR_EXPIRED");
}
if (challenge.expiresAt <= new Date()) {
  throw new Error("OTP_INVALID_OR_EXPIRED");
}

const submittedHash = hashOtp(challengeId, submittedOtp);
if (!safeCompareHex(submittedHash, challenge.otpHash)) {
  await recordFailedAttemptAtomically(challenge); // may LOCK
  throw new Error("OTP_INVALID_OR_EXPIRED");
}

const result = await OtpChallenge.updateOne(
  {
    challengeId,
    status: "ACTIVE",
    expiresAt: { $gt: new Date() },
    attemptsUsed: { $lt: challenge.maxAttempts },
  },
  { $set: { status: "CONSUMED", consumedAt: new Date(), verifiedAt: new Date() } }
);

if (result.modifiedCount !== 1) {
  throw new Error("OTP_INVALID_OR_EXPIRED");
}

await completeAuthIdempotent(challengeId); // session / signup`,
      caption: 'Prove HMAC first. Then consume. recordFailedAttemptAtomically must use a conditional update too.',
    },
    {
      type: 'diagram',
      id: 'otp-verify-race',
      caption: 'Wrong path increments attempts / LOCKED. Correct path consumes once. No auto-send on wrong OTP.',
    },
    {
      type: 'heading',
      text: 'Crash after CONSUMED but before session',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'If the process dies after consume and before JWT/user creation, a naive design leaves a dead challenge and no login.',
    },
    {
      type: 'list',
      items: [
        '**Login:** write a session row with unique `challengeId`, then issue JWT from that row (retry-safe).',
        '**Signup:** prefer consume + create user in **one Mongo transaction** where practical.',
        '**External side effects:** Auth outbox + idempotent workers.',
        'Client retry of Verify on an already CONSUMED challenge returns the **same** auth result when possible — not a second account.',
      ],
    },
    {
      type: 'heading',
      text: 'Races',
      level: 3,
    },
    {
      type: 'list',
      items: [
        '**Two correct Verifies:** only one atomic CONSUMED wins; loser rejected; sessions +1 only.',
        '**Wrong + right together:** status machine decides; LOCKED vs CONSUMED cannot both win.',
        '**Resend + Verify on old id:** old challenge REPLACED/LOCKED → reject; client must use new challengeId.',
        '**Account fails:** increment durable counters; **Resend must not reset** them (NIST-aligned abuse guidance).',
      ],
    },

    {
      type: 'heading',
      text: 'Try it — simple playground',
    },
    {
      type: 'paragraph',
      text: 'Follow the on-screen steps. Wrong OTP three times → LOCKED (no new inbox code). Resend after cooldown → new challenge. Double Verify → sessions stay at 1. Watch the three counters: attempts, cooldown, send quota.',
    },
    {
      type: 'interactive',
      id: 'otp-pipeline',
      caption:
        'Math check: 3 wrong → LOCKED; Resend mints C2; account fails survive Resend; HMAC before consume.',
    },

    // ─── PART 4 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 4 — Distributed failures, abuse, trade-offs',
    },
    {
      type: 'heading',
      text: 'Dual-write and outbox',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Writing the challenge then calling Notification separately can lose email. Persist challenge + outbox together; dispatcher publishes after commit. Provider retries keep the **same** OTP (see notification post for P0 / DLQ / webhooks).',
    },
    {
      type: 'heading',
      text: 'Delayed delivery and expiry',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Expiry starts when the challenge is **created**, not when the email arrives. If the queue is slow and the user gets a code after `expiresAt`, verification must reject. Do not extend TTL because the provider retried. Monitor P0 oldest age; avoid sending already REPLACED/EXPIRED challenges when practical.',
    },
    {
      type: 'heading',
      text: 'What if Redis crashes?',
      level: 3,
    },
    {
      type: 'paragraph',
      text: '**Yes, we store keys in Redis** — cooldown and send counters (and similar). We do **not** store OTP validity there.',
    },
    {
      type: 'list',
      items: [
        '**Fail closed (this design):** reject request/verify while Redis is down — do not skip abuse controls.',
        '**Alternative:** durable Mongo rate counters with stricter limits (more load, more complexity).',
        'After Redis restart, counters may reset — keep **otp_account_attempts** in Mongo so guessing protection survives.',
      ],
    },
    {
      type: 'heading',
      text: 'What if MongoDB crashes?',
      level: 3,
    },
    {
      type: 'list',
      items: [
        'Cannot create a durable challenge/outbox → do not send email.',
        'Cannot verify safely → temporary error (not “wrong OTP”).',
        'Never authorize from a Redis cache alone.',
      ],
    },
    {
      type: 'heading',
      text: 'Fewer DB reads and writes',
      level: 3,
    },
    {
      type: 'list',
      items: [
        'Cooldown/quota checks in Redis — not a Mongo round-trip per keystroke.',
        'One transaction for replace-old + new challenge + outbox.',
        'Verify: one read + one conditional update (fail or consume).',
        'Keep detailed delivery attempts in Notification, not duplicated in Auth.',
        'TTL index cleans old rows; authorization still uses `expiresAt` in the query.',
      ],
    },
    {
      type: 'heading',
      text: 'Account enumeration and channel limits',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Keep public messages, status codes, and timing as consistent as practical (“If eligible, a code will be sent”). Log details internally. SMS/email OTPs are **not phishing-resistant** — users can be tricked into reading codes aloud; SMS has SIM-swap risk. For high-risk auth, offer passkeys / WebAuthn.',
    },
    {
      type: 'heading',
      text: 'Trade-offs',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Decision', 'Chose', 'Alternative', 'Trade-off'],
      rows: [
        ['Challenge truth', 'MongoDB', 'Redis-only TTL', 'Durable txn/outbox vs simpler ephemeral'],
        ['Wrong OTP', 'Count to LOCKED', 'Auto new OTP each fail', 'Clear UX + less send abuse vs “fresh code every typo”'],
        ['Rate limits', 'Redis + Mongo account fails', 'DB-only counters', 'Fast hot path vs always-durable'],
        ['Delivery', 'Notification P0', 'Direct SES from Auth', 'Isolation/retries vs extra hop'],
        ['OTP protect', 'HMAC + encrypted delivery copy', 'HMAC only / plaintext', 'Retryable delivery vs exposure'],
        ['Redis down', 'Fail closed', 'Fail open / DB fallback', 'Security vs availability'],
        ['Session', 'Idempotent session row (+ JWT)', 'JWT only in memory', 'Crash-safe completion vs simpler code'],
        ['Session style', 'JWT and/or opaque', 'Opaque only', 'Stateless verify vs easy revoke'],
      ],
    },
    {
      type: 'heading',
      text: 'Failure drills',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Someone asks', 'Answer'],
      rows: [
        ['Wrong OTP once?', 'attemptsUsed++; same code; show remaining'],
        ['Third wrong?', 'LOCKED; user must Resend'],
        ['Resend?', 'Cooldown + quota; new challenge; old REPLACED; account fails stay'],
        ['Provider 429?', 'Notification retries same OTP'],
        ['Double Verify?', 'One CONSUMED; idempotent session'],
        ['Consume then crash?', 'Complete auth from durable session/outbox'],
        ['Redis down?', 'Fail closed'],
        ['Email at 10:06, TTL 5 min from 10:00?', 'Reject expired'],
        ['Stolen Mongo?', 'HMAC+pepper; online rate limits still required'],
      ],
    },
    {
      type: 'heading',
      text: 'End-to-end shopping login',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Raj requests login OTP → Redis OK → Mongo C1 + outbox → ACK with resendAfter.',
        'Notification P0 delivers while Normal queue is full of sale receipts.',
        'Raj typos twice → 1 attempt left; same inbox code.',
        'Third typo → C1 LOCKED.',
        'After cooldown, Resend → C2 ACTIVE, C1 REPLACED; account fail count unchanged.',
        'Raj Verifies C2 correctly (and retries) → one CONSUMED → one session.',
      ],
    },
    {
      type: 'heading',
      text: 'What this system taught me',
    },
    {
      type: 'list',
      items: [
        'An OTP is a **challenge**, not a naked six-digit string.',
        '**Verify** and **generate/send** are different operations with different limits.',
        'Wrong OTP → count / LOCK. Resend → new challenge. Provider retry → same OTP.',
        'HMAC first, then atomic consume, then idempotent session completion.',
        'Redis holds control keys; Mongo holds truth; Notification delivers on P0.',
        'Design for double-clicks, crashes between consume and session, and delayed email.',
      ],
    },
    {
      type: 'paragraph',
      text: 'A production OTP login is not `Math.random()` plus `sendEmail()`. It is challenge state, abuse controls, atomic updates, and a priority delivery platform — taught as backend system design, not a toy code snippet.',
    },
  ],
}
