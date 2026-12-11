# OTP System Architecture — Beginner Learning Guide

Learn this design first. Later you can turn it into a blog (same story style as the notification service post).

**What this system does:**  
A user logs in (or signs up / resets password) with a **6-digit OTP** sent by email or SMS. Auth decides if the code is correct. The Notification Service delivers the code fast on a **priority** lane.

**Stack in this design:**  
Node.js Auth Service · MongoDB · Redis · Outbox · Notification Service (P0 queue) · Email/SMS provider · JWT/Session

---

## Table of contents

1. [Big picture in plain words](#1-big-picture-in-plain-words)
2. [Glossary — words you will see everywhere](#2-glossary--words-you-will-see-everywhere)
3. [Who does what (components)](#3-who-does-what-components)
4. [How Redis works here (and what we store)](#4-how-redis-works-here-and-what-we-store)
5. [What MongoDB stores](#5-what-mongodb-stores)
6. [Case A — Request OTP (happy path)](#6-case-a--request-otp-happy-path)
7. [Case B — Verify OTP (success)](#7-case-b--verify-otp-success)
8. [Case C — Wrong OTP (fail → new OTP)](#8-case-c--wrong-otp-fail--new-otp)
9. [Case D — Resend button (5–10 seconds)](#9-case-d--resend-button-510-seconds)
10. [Case E — Delivery retry (same OTP)](#10-case-e--delivery-retry-same-otp)
11. [Case F — Race: same correct OTP twice](#11-case-f--race-same-correct-otp-twice)
12. [Case G — Race: one wrong + one right at the same time](#12-case-g--race-one-wrong--one-right-at-the-same-time)
13. [Case H — Rate limits (email/phone + IP)](#13-case-h--rate-limits-emailphone--ip)
14. [Case I — MongoDB down / Redis down](#14-case-i--mongodb-down--redis-down)
15. [End-to-end walkthrough (one login)](#15-end-to-end-walkthrough-one-login)
16. [Rules to memorize](#16-rules-to-memorize)
17. [How this connects to the Notification Service blog](#17-how-this-connects-to-the-notification-service-blog)
18. [Self-check questions](#18-self-check-questions)

---

## 1. Big picture in plain words

Imagine a shopping app login.

1. User enters email → App asks Auth: “Send me a login code.”
2. Auth creates a **challenge** (a short verification session) and a secret **OTP**.
3. Auth does **not** talk to SES/Twilio itself. It asks the **Notification Service** to send the code on the **P0 (priority)** lane so a sale email blast cannot delay login.
4. User types the code → Auth checks it against that challenge.
5. If correct **once**, Auth marks the challenge used up (**consumed**), then creates session / activates profile / continues payment — **only one time**.
6. If wrong, this design **kills the old OTP** and **sends a new one**.
7. Resend button turns on after **5–10 seconds**. Resend also means: new OTP, old OTP dead.

```
Client
  → API Gateway
  → Auth Service
       ├─ Redis     → speed limits, cooldown (not the final “is OTP valid?” answer)
       ├─ MongoDB   → challenge truth + outbox
       └─ Outbox Dispatcher
            → Notification Service (priority P0)
                 → Queue → Worker → Email/SMS provider → User inbox
  → Auth /verify
       → MongoDB atomic consume
       → JWT / create user / payment (once)
```

**One-line rule:**  
MongoDB decides if an OTP is valid. Redis protects against abuse and adds speed. Notification delivers the message. Auth never trusts the email provider to decide security.

---

## 2. Glossary — words you will see everywhere

Read this section slowly. Every later case uses these words.

### OTP (One-Time Password)

A short code (here: **6 digits**) that proves “I can read this email/SMS inbox.”

Examples: `019428`, `000071`.

It is **not** a password you keep forever. It dies after use, expiry, or replacement.

### Challenge

A **verification session** on the server.

- Has a `challengeId` (UUID) — public id the client holds.
- Bound to email/phone, purpose (`login`, `signup`, …), expiry, and the OTP hash.
- The OTP lives **inside** a challenge. Same digits can exist in two challenges; that is fine because we always look up by `challengeId`, never “find any user with this OTP.”

**Simple analogy:**  
Challenge = exam ticket. OTP = answer written on that ticket. You cannot submit an answer without the ticket number.

### Purpose

Why this OTP exists: `login`, `signup`, `password_reset`, `email_verify`, etc.

A login OTP must not verify a password-reset challenge.

### HMAC / hash of OTP

We **do not store the OTP as plain text** in MongoDB.

We store something like:

```text
HMAC_SHA256(secret_pepper, challengeId + ":" + otp)
```

- **Pepper / secret:** server key in Secrets Manager — not in the database.
- On verify: hash the submitted OTP the same way and compare.
- **Timing-safe compare:** comparison that does not leak “how close” the guess was by finishing faster/slower.

**Why not a normal hash?**  
A 6-digit OTP has only 1,000,000 possibilities. An attacker who steals the DB could try all of them offline unless a server secret (pepper) is required.

### Cooldown

A **short mandatory wait** before you may request/resend another OTP for the same identity.

Example: **10 seconds**.

- UI: Resend button disabled for 5–10 seconds.
- Server: Redis key with TTL; if you call resend early → rejected.

**Cooldown ≠ OTP lifetime.**  
Cooldown is “wait before next send.” Lifetime is “this code expires in 5 minutes.”

### Rate limit

A **cap on how many times** something may happen in a time window.

Examples:

- Max 5 OTP sends per email per hour
- Max 30 OTP requests per IP per hour

Different from cooldown:

| | Cooldown | Rate limit |
|---|----------|------------|
| Question | “Must I wait a few seconds?” | “Have I done this too many times this hour?” |
| Typical TTL | 5–10 seconds | 10 minutes / 1 hour / 1 day |

### Supersede

Means: **replace / invalidate the previous active challenge.**

When we create a new OTP (resend or after wrong attempt):

1. Old challenge status → `SUPERSEDED` (dead).
2. New challenge status → `ACTIVE`.

Verifying the old `challengeId` or old code must fail.

**Plain English:** “This ticket is cancelled. Use the new ticket.”

### Consume / single-use

When verify succeeds, the challenge moves `ACTIVE` → `CONSUMED`.

That OTP cannot be used again. This is how we stop double signup / double payment.

### Atomic (atomic update)

An update that succeeds **only if** conditions still hold, in one database operation.

Example: “Set status to CONSUMED **only if** status is still ACTIVE.”

If two requests race, **only one** wins (`modifiedCount === 1`).

### Idempotency

Doing the same logical action twice should **not** create two users or two charges.

Example key: `otp_action:challengeId` or `signup:emailHash`.

First success creates the user. Retry returns the same result.

### Outbox (Transactional Outbox)

Save in **one DB transaction**:

1. The challenge row, and  
2. A row saying “please deliver this OTP.”

Then a **dispatcher** publishes that event to the Notification Service / queue.

**Why:** If we write Mongo then call Notification separately, Mongo can succeed and Notification fail → user never gets the email, but we think we sent it (or the opposite mess). Outbox keeps “created challenge” and “must deliver” together.

### Priority P0 (from Notification Service)

OTP emails go to the **priority queue**, not the bulk/receipt queue, so flash-sale mail cannot bury login codes.

### Delivery retry vs Resend

| Name | Who starts it | OTP |
|------|---------------|-----|
| **Delivery retry** | System (SES down, worker crash) | **Same** OTP / same challenge |
| **Resend** | User taps button | **New** OTP; old superseded |
| **Fail-rotate** | Wrong OTP entered | **New** OTP; old superseded |

### Fail closed

If Redis (rate limits) or Mongo (truth) is down for auth decisions → **reject** the request with a temporary error.

Do **not** skip security checks “to keep login working.”

### Challenge scoping

Always verify like:

```text
find challenge by challengeId
check email/phone binding
check purpose
check ACTIVE + not expired
then check OTP hash
```

**Never:**

```text
findOne({ otp: "123456" })   // BAD — global OTP search
```

---

## 3. Who does what (components)

| Piece | Job | Not its job |
|-------|-----|-------------|
| **Client (web/mobile)** | Show OTP UI, store `challengeId`, enable Resend after `resendAfter` | Decide if OTP is valid |
| **API Gateway / WAF** | TLS, basic IP abuse, bot signals | Challenge state |
| **Auth Service** | Generate OTP, create/supersede challenges, rate checks, verify, consume, call session/user/payment **once** | Calling SES directly |
| **MongoDB** | Source of truth for challenges, attempts, Auth outbox | Fast per-second counters (Redis does that) |
| **Redis** | Cooldown, rate-limit counters, optional short cache | Final yes/no on OTP validity |
| **Auth Outbox + Dispatcher** | After commit, ask Notification to send | Provider API details |
| **Notification Service** | Template, P0 queue, provider send, delivery retries, webhooks | Knowing if typed OTP is correct |
| **JWT / Session service** | Issue token after successful consume | Generating OTP |

---

## 4. How Redis works here (and what we store)

### Short answer

**Yes — we store keys in Redis.**  
They are **small control keys**, not the main OTP vault.

Redis answers:

- “Is this email in cooldown?”
- “How many OTPs did this phone request in the last hour?”
- “How many requests from this IP?”

Redis does **not** answer (as authority):

- “Is this OTP correct?”
- “Was this challenge already consumed?”

MongoDB answers those.

### Why Redis at all?

MongoDB can store counters, but under thousands of OTP requests you want:

- Very fast INCR
- Automatic expiry via **TTL** (key dies after N seconds)
- Less load on the primary challenge database

### What keys look like

We store **keys and small values** (often just a number).

| Key pattern | Example | Value | TTL | Meaning |
|-------------|---------|-------|-----|---------|
| `otp:cooldown:email:{emailHash}` | `otp:cooldown:email:ab12` | `1` | 10 seconds | Resend blocked until key expires |
| `otp:send:email:{emailHash}:{purpose}` | … | counter `3` | 1 hour | Sends for this email+purpose |
| `otp:send:phone:{phoneHash}:{purpose}` | … | counter | 1 hour | Same for SMS |
| `otp:send:ip:{ipHash}` | … | counter | 1 hour | Sends from this IP |
| `otp:verify:fail:{emailHash}:{purpose}` | … | counter | 15 minutes | Failed verifies across challenges |
| `otp:challenge:{challengeId}` | optional cache | JSON snapshot | until challenge expires | Speed up reads — **still re-check Mongo on verify** |

**We hash email/phone/IP in key names** so Redis is not a clear-text PII dump.

### Do we store the OTP in Redis?

**Default in this design: No.**

OTP secret material:

- HMAC in **MongoDB**
- Optional encrypted OTP for delivery recovery in **Mongo outbox / Notification payload**
- **Not** required in Redis

Optional cache of challenge metadata in Redis must **never** authorize verify alone (cache can be stale after consume/supersede).

### How a cooldown check works

```text
1. Auth receives resend/request
2. Redis: GET otp:cooldown:email:ab12
3. If key exists → reject "wait a few seconds"
4. If missing → allow (later SET key with TTL 10 after successful send create)
```

Or atomic pattern: SET key with NX + TTL; if set fails, cooldown active.

### How a rate limit works

```text
1. INCR otp:send:email:ab12:login
2. If counter == 1 → EXPIRE key 3600 (1 hour window)
3. If counter > max (e.g. 5) → reject
```

Use a **Lua script** or atomic Redis commands so two parallel requests cannot both slip under the max.

### If Redis restarts

Counters/cooldowns may reset → abuse protection weakens briefly.

**This design: fail closed** while Redis is down for OTP request/verify (return temporary error), or use a strict Mongo fallback. Do not “allow unlimited OTPs because Redis is down.”

---

## 5. What MongoDB stores

### `otpChallenges` (the heart)

One document ≈ one challenge.

Important fields:

| Field | Meaning |
|-------|---------|
| `challengeId` | Public id for the client |
| `emailHash` / phone hash | Who it belongs to |
| `purpose` | login / signup / … |
| `otpHash` | HMAC of the OTP |
| `otpEncrypted` | Optional; only if we must recover OTP for delivery retry |
| `status` | `ACTIVE`, `CONSUMED`, `SUPERSEDED`, `EXPIRED`, … |
| `failedAttempts` / `maxAttempts` | In rotate-on-fail design, often max 1 per challenge |
| `expiresAt` | e.g. now + 5 minutes |
| `deliveryStatus` | Optional coarse status; detailed delivery lives in Notification Service |

**Status ideas in this design:**

```text
ACTIVE ──verify success──► CONSUMED
ACTIVE ──wrong OTP───────► SUPERSEDED  (+ new ACTIVE challenge)
ACTIVE ──user resend─────► SUPERSEDED  (+ new ACTIVE challenge)
ACTIVE ──time passes─────► EXPIRED (logic check; TTL index only cleans up)
```

### `otpOutbox`

“Please ask Notification to send OTP for `challengeId`.”

Written in the **same transaction** as creating the challenge.

### `otpAccountAttempts` (optional but useful)

Durable failed-verify / abuse counts that survive Redis loss and challenge replacement.

### Indexes (conceptually)

- Unique `challengeId`
- `{ emailHash, purpose, createdAt }`
- TTL on `expiresAt` for **cleanup only** — verification still checks `expiresAt` in code

---

## 6. Case A — Request OTP (happy path)

**User story:** “Send a login code to my email.”

### Steps

1. Client: `POST /auth/otp/request` with email + purpose.
2. Gateway: basic IP protections.
3. Auth normalizes email (`User@Email.com` → consistent form) and hashes it for storage/keys.
4. **Redis checks**
   - Hourly (and daily) send limits for email + IP (+ phone if SMS).
   - Cooldown for this email (if they just requested).
5. If limited → generic error + `Retry-After`. Stop.
6. Generate:
   - `challengeId` = UUID  
   - `otp` = secure 6-digit (`crypto.randomInt`, not `Math.random`)
7. **MongoDB transaction**
   - Supersede any previous `ACTIVE` challenge for same email+purpose (if policy = one active).
   - Insert new challenge: status `ACTIVE`, `otpHash`, `expiresAt`.
   - Insert outbox event: `OTP_DELIVERY_REQUESTED`.
   - Commit.
8. Auth responds quickly (does **not** wait for SES):

```json
{
  "success": true,
  "message": "If the address is eligible, a verification code will be sent.",
  "challengeId": "uuid",
  "expiresIn": 300,
  "resendAfter": 10
}
```

9. Set Redis cooldown key TTL = 10 seconds; increment send counters.
10. Outbox dispatcher calls Notification Service:

```text
priority: P0
template: auth_otp_login
idempotencyKey: otp_delivery:{challengeId}
```

11. Notification accepts → Priority SQS → worker → provider → inbox.
12. Client shows OTP input + starts Resend timer from `resendAfter`.

### Beginner takeaway

**Accept ≠ delivered.**  
Auth accepted the challenge. Notification delivers asynchronously on P0.

---

## 7. Case B — Verify OTP (success)

**User story:** User types the correct code once.

### Steps

1. Client: `POST /auth/otp/verify` with `challengeId`, email, purpose, otp.
2. Auth validates format (exactly 6 digits). Bad format → reject without heavy DB work.
3. Load challenge from **MongoDB** (authority). Redis cache optional for read speed only.
4. Check binding: same email hash, same purpose.
5. Check `status === ACTIVE` and `expiresAt > now`.
6. Check account-level verify rate limits (Redis +/or Mongo).
7. Compute HMAC(submitted otp) and **timing-safe compare** to `otpHash`.
8. Match → **atomic consume**:

```text
UPDATE challenge
WHERE challengeId = ?
  AND status = ACTIVE
  AND expiresAt > now
SET status = CONSUMED, consumedAt = now
```

9. If this update modifies **exactly one** document → this request is the winner.
10. Winner runs **idempotent** side effect:
    - issue JWT, or
    - create user, or
    - activate profile, or
    - confirm payment step  
    with idempotency key tied to `challengeId` (or email+purpose).
11. Return success + token / next step.

### Beginner takeaway

**Consume first, then create user / pay.**  
Never create user first and mark consumed later.

---

## 8. Case C — Wrong OTP (fail → new OTP)

**Product rule in this design:**  
A failed attempt **invalidates** the old OTP and **sends a new one** (if rate limits allow).

### Steps

1. Verify starts as in Case B.
2. HMAC does **not** match.
3. **Atomic supersede** of current challenge (only if still `ACTIVE`):

```text
UPDATE SET status = SUPERSEDED
WHERE challengeId = ? AND status = ACTIVE
```

4. If supersede won:
   - Check Redis send limits + cooldown (failed attempt still counts as a send if we email again).
   - If allowed: create **new** challenge + new OTP + outbox (same transaction pattern as request).
   - Set cooldown again (5–10s).
5. Response (example):

```json
{
  "success": false,
  "error": "OTP_INVALID",
  "challengeId": "new-uuid",
  "resendAfter": 10,
  "message": "Code incorrect. We sent a new code. Previous code no longer works."
}
```

6. Client replaces stored `challengeId` with the new one.
7. If rate limited: tell user to wait — **do not** send endless new OTPs.

### Why supersede on wrong attempt?

- Old code is burned; guessing then reusing is harder.
- Clear UX: only the latest email/SMS matters.

### Cost warning

Every wrong try may cost an SMS/email. That is why **email/phone + IP rate limits** matter even more in this design.

---

## 9. Case D — Resend button (5–10 seconds)

**User story:** “I didn’t get the mail. Send again.”

### UI

- Button disabled for `resendAfter` seconds (5–10).
- Enabled → `POST /auth/otp/resend` with current `challengeId` (or email+purpose per your API).

### Server

1. Check Redis cooldown — if too early, reject even if UI was hacked.
2. Check send rate limits (email/phone + IP).
3. Mongo transaction:
   - Load old challenge; confirm it belongs to this user/purpose.
   - Mark old `SUPERSEDED`.
   - Create new `ACTIVE` challenge + new OTP + outbox.
4. Return new `challengeId`, `expiresIn`, `resendAfter`.
5. Notification sends new code on P0.
6. Refresh Redis cooldown.

**Old OTP is dead immediately** after commit — even if the old email arrives late.

---

## 10. Case E — Delivery retry (same OTP)

**User story:** SES returns 429 or the worker crashes after accept.

This is **not** the user tapping Resend.

| Layer | Behavior |
|-------|----------|
| Notification worker | Retry same delivery job with backoff |
| OTP | **Same** code, same `challengeId` |
| Auth | Does **not** mint a new challenge |

**Why?**  
If every provider retry generated a new OTP, the user could receive three emails with three codes and not know which is valid.

**Rule:**  
Infrastructure retry → same OTP.  
Human resend / wrong attempt → new OTP + supersede.

---

## 11. Case F — Race: same correct OTP twice

**User story:** Double-click Verify, or two tabs, or mobile retries after a timeout — **same correct OTP**, almost the same time.

### Danger without protection

Both requests pass HMAC → both create a user / both charge payment.

### Protection in this design

```text
Request A and Request B both compute HMAC OK
Both try atomic consume

A: ACTIVE → CONSUMED   (modifiedCount = 1)  → runs createUser once
B: status already CONSUMED (modifiedCount = 0) → reject
```

If B is a **retry after A succeeded** but A’s response was lost:

- Prefer **idempotent success**: look up existing session/user for this challenge and return the **same** JWT — still only one user.

### Beginner takeaway

Atomic consume = **mutex** for “who gets to activate the account.”

---

## 12. Case G — Race: one wrong + one right at the same time

**User story:** Tab 1 submits wrong code; Tab 2 submits right code together.

### Possible orderings (all safe if status updates are atomic)

| Order | What happens |
|-------|----------------|
| Right first | Consume → success. Wrong tries supersede on already CONSUMED → supersede fails → no extra OTP from that wrong request (or handled as invalid). |
| Wrong first | Supersede old + create new challenge. Right arrives for **old** challenge → not ACTIVE → fail. User must use **new** code. |
| Both hit ACTIVE together | One update wins (consume **or** supersede). Only one side effect path runs. |

### Extra rule

Wrong-path “send new OTP” must only run if **this request** successfully moved the challenge from `ACTIVE` → `SUPERSEDED`.  
If another request already consumed it, do **not** send a confusing extra email.

---

## 13. Case H — Rate limits (email/phone + IP)

### Why both?

| Only email limit | Attacker uses many IPs on one inbox → still blocked by email; good for that inbox, but… |
| Only IP limit | Office/NAT: many users share one IP → one heavy user blocks others; attacker spreads across IPs |
| **Both** | Defense in depth |

### Example starting policy (tune later)

| Scope | Window | Max sends |
|-------|--------|-----------|
| Email or phone + purpose | 10 minutes | 3 |
| Email or phone | 1 hour | 5–10 |
| Email or phone | 24 hours | 15–20 |
| IP | 1 hour | 20–50 |
| Verify failures per email/purpose | 15 minutes | ~10 then slow down |

Plus **cooldown 5–10 seconds** between sends.

### Where enforced

1. **Redis** — fast path on every request/resend/fail-rotate send.  
2. **Mongo account attempts** — durable memory if Redis resets.  
3. **Gateway** — coarse IP floods.  
4. **Notification / provider** — global SES/SMS quota; reserve capacity for P0 OTP.

---

## 14. Case I — MongoDB down / Redis down

### MongoDB down

| Flow | Behavior |
|------|----------|
| Request OTP | Cannot create durable challenge / outbox → **temporary error**. Do not send email. |
| Verify | Cannot trust challenge state → **temporary error**. Do not issue JWT from Redis cache alone. |

When Mongo returns: outbox dispatcher resumes pending sends.

### Redis down

Rate limits/cooldowns unavailable.

**This design recommendation: fail closed** for OTP request and verify (temporary error), because auth without abuse controls is dangerous.

Alternative (harder): strict Mongo counters as fallback — more load, easy to get wrong.

---

## 15. End-to-end walkthrough (one login)

1. Raj opens shopping app → Login with email.  
2. Auth checks Redis limits → OK.  
3. Mongo: challenge `C1` + outbox committed. API returns `challengeId=C1`, `resendAfter=10`.  
4. Notification P0 sends email with OTP `482193`.  
5. Flash sale floods Normal queue with receipts — OTP still on Priority lane.  
6. Raj mistypes → Auth supersedes `C1`, creates `C2` with new OTP, sends again. Client stores `C2`.  
7. Resend button lights up after 10s — he does not need it.  
8. Raj enters correct code for `C2` twice (double tap).  
9. First verify: consume `C2` → issue JWT once.  
10. Second verify: already CONSUMED → fail or return same session idempotently — **still one login session / no duplicate side effects**.

---

## 16. Rules to memorize

1. **Challenge-scoped OTP** — never global OTP lookup.  
2. **Mongo = truth** for valid / consumed / superseded.  
3. **Redis = keys for cooldown + rate limits** (yes, we store keys there).  
4. **HMAC + pepper** in Mongo; no plaintext OTP in logs.  
5. **Auth does not call SES** — Notification Service on **P0**.  
6. **Outbox** ties challenge creation to delivery request.  
7. **Delivery retry = same OTP**; **Resend / wrong attempt = new OTP + supersede**.  
8. **Cooldown 5–10s** on server, not only in the UI.  
9. **Atomic consume** before user/payment/profile side effects.  
10. **Idempotent** side effects so retries cannot double-create.  
11. **Rate limit email/phone and IP**.  
12. **Fail closed** if Mongo/Redis cannot support a safe auth decision.  
13. **Generic API messages** where needed to reduce account enumeration.  
14. **SENT ≠ DELIVERED** — Notification webhooks track delivery; Auth tracks challenge security.

---

## 17. How this connects to the Notification Service blog

Your notification post already teaches:

- Do not `await sendEmail` inside Auth  
- Transactional outbox  
- Priority vs Normal queues  
- Idempotent consumers  
- Retries, DLQ, webhooks  

This OTP design **reuses** that platform:

```text
Auth (security brain)  →  Notification (delivery muscle, P0)
```

OTP blog story can continue the same shopping-app world:  
login during a flash sale → prove P0 matters → then teach challenges, HMAC, supersede, races, Redis limits.

---

## 18. Self-check questions

Try answering without scrolling up.

1. What is a **challenge**, and why isn’t the OTP enough alone?  
2. What does **cooldown** mean vs **rate limit**?  
3. What does **supersede** do to the old OTP?  
4. Do we store OTP secrets as Redis keys? What *do* we store in Redis?  
5. Why can Redis not be the authority for “OTP is valid”?  
6. Delivery retry vs Resend — which keeps the same OTP?  
7. Two tabs submit the correct OTP together — what stops two payments?  
8. Wrong OTP in this design — what happens to the old challenge?  
9. Why call Notification with priority **P0**?  
10. Mongo down — should we still send email from a Redis-only plan? Why or why not?

### Short answers

1. Challenge = scoped verification session; OTP is proof for that session.  
2. Cooldown = short wait between sends; rate limit = max count per window.  
3. Marks old challenge dead; only new challenge works.  
4. No OTP as authority in Redis; yes we store cooldown/limit **keys** (counters).  
5. Cache can be stale; consume/supersede must be durable in Mongo.  
6. Delivery retry = same; Resend = new.  
7. Atomic CONSUMED + idempotent side effect.  
8. Superseded; new OTP sent if limits allow.  
9. So bulk traffic cannot delay login codes.  
10. No — no durable challenge/outbox → fail closed.

---

## Next step (for you)

1. Re-read sections 2, 4, 6–12 once more.  
2. Sketch the diagram from memory.  
3. Explain Case F out loud in one minute.  
4. When it feels clear, turn this into a beginner-friendly blog like the notification post (progressive stages + running shopping-app login story).

This file is learning material only — not the published blog yet.
