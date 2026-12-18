import type { Post } from '../../types/post'

export const urlShortenerPost: Post = {
  slug: 'designing-a-url-shortener-unique-id-base62',
  title: 'Designing a URL Shortener: Hash Collisions, Base62, and What Breaks in Production',
  date: '2026-12-18',
  excerpt:
    'Hash + collision (same URL vs real collision), unique ID + Base62, correct click events on cache hits, atomic idempotency, and viral traffic — with a two-method lab.',
  status: 'published',
  tags: ['system-design', 'architecture', 'caching', 'distributed-systems', 'interview'],
  content: [
    {
      type: 'paragraph',
      text: 'A shopping app needs short links for ads and SMS. Long URLs break in messages. So we build **Linkly**: long URL in, short URL out, click goes to the original page.',
    },
    {
      type: 'paragraph',
      text: 'The hard part is not the redirect. The hard part is: **how do you invent that short string**, keep it unique, and survive double-clicks, two brands, and a viral link?',
    },
    {
      type: 'callout',
      title: 'Running example',
      text: 'Marketing shortens a summer-sale URL. Later Brand A and Brand B join. Later one link gets a huge click spike. One story the whole way.',
      tone: 'insight',
    },
    {
      type: 'callout',
      title: 'How to study this',
      text: 'Part 1: APIs + size. Part 2: Hash + collision. Part 3: Unique ID + Base62. Part 4: short notes. Part 5: races, cache, clicks, multi-tenant. Lab after Parts 2–3. Code blocks are **pseudocode** unless noted.',
      tone: 'tip',
    },
    {
      type: 'callout',
      title: 'About TinyURL / Bitly',
      text: 'Useful product examples. Exact internals are not fully public. We teach common patterns — especially unique ID + Base62 — not one vendor’s private code.',
      tone: 'warning',
    },

    // ─── PART 1 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 1 — The problem and the size',
    },
    {
      type: 'heading',
      text: 'Two APIs',
      level: 3,
    },
    {
      type: 'code',
      language: 'http',
      code: `POST /api/v1/shorten
{ "longUrl": "https://shop.com/sale?c=ig" }
→ { "shortUrl": "https://lnk.ly/2TX" }

GET /2TX
→ 302 Location: https://shop.com/sale?c=ig`,
      caption: 'Create a mapping. Resolve a mapping.',
    },
    {
      type: 'heading',
      text: 'Assumptions',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Topic', 'Decision'],
      rows: [
        ['Create + redirect', 'Yes'],
        ['Alphabet', '0-9, a-z, A-Z (62 chars)'],
        ['Update destination', 'No (immutable)'],
        ['Delete', 'Soft-disable + cache invalidate'],
        ['Multi-tenant + analytics', 'Yes — Part 5'],
      ],
    },
    {
      type: 'heading',
      text: 'Back-of-the-envelope',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Assume **100M new links/day**, keep **10 years**, reads ≈ **10×** writes:',
    },
    {
      type: 'table',
      headers: ['Math', 'Result', 'Why'],
      rows: [
        ['100M / 86,400', '~1,160 writes/s', 'DB + ID load'],
        ['×10 reads', '~11,600 reads/s', 'Need cache'],
        ['×10 peak', '~11k / ~116k', 'Design for spikes'],
        ['100M × 365 × 10', '~365B rows', 'Code length + storage'],
        ['365B × 100 bytes', '~36.5 TB logical', 'Indexes/replicas cost more'],
      ],
      caption: 'Concurrency ≈ QPS × latency. Peak matters more than the daily average.',
    },
    {
      type: 'paragraph',
      text: 'With 62 characters, how long should codes be?',
    },
    {
      type: 'table',
      headers: ['Length', 'About how many codes'],
      rows: [
        ['6', '57B — too small for 365B rows'],
        ['7', '3.5T — enough room'],
        ['8', '218T — extra headroom'],
      ],
    },
    {
      type: 'callout',
      title: 'Capacity ≠ collision-free',
      text: '62⁷ being larger than 365B only means “enough slots.” Random or truncated-hash codes still hit the birthday problem long before the space is full. Unique IDs avoid that loop on the create path.',
      tone: 'warning',
    },

    {
      type: 'heading',
      text: 'Data model',
      level: 3,
    },
    {
      type: 'code',
      language: 'sql',
      code: `-- Pseudocode / Postgres-shaped sketch
CREATE TABLE urls (
  id           BIGINT PRIMARY KEY,
  short_code   VARCHAR(16) NOT NULL,  -- generated public code
  long_url     TEXT NOT NULL,         -- destination we redirect to
  canonical_url TEXT NOT NULL,        -- normalized form for dedupe
  tenant_id    UUID NOT NULL,
  url_hash     BYTEA NOT NULL,        -- hash(canonical_url)
  disabled     BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX urls_short_code_uq ON urls (short_code);
CREATE UNIQUE INDEX urls_tenant_url_uq ON urls (tenant_id, url_hash);

-- Optional later: vanity aliases (separate from generated codes)
-- CREATE UNIQUE INDEX aliases_tenant_uq ON aliases (tenant_id, alias);

CREATE TABLE idempotency_keys (
  tenant_id UUID NOT NULL,
  key       TEXT NOT NULL,
  status    TEXT NOT NULL,           -- reserved | completed
  request_hash BYTEA NOT NULL,       -- hash of canonical create body
  short_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);`,
      caption: 'Generated short_code is globally unique. Tenant aliases (if any) use a separate unique rule.',
    },

    // ─── PART 2 HASH ────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 2 — Method 1: Hash + collision resolution',
    },
    {
      type: 'paragraph',
      text: 'Idea: fingerprint the long URL, keep **7 alphabet characters** as the short code. Simple. Pain: after cutting the hash, **two different URLs can share a code**.',
    },
    {
      type: 'heading',
      text: 'Normalize before you hash',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Keep two ideas separate:',
    },
    {
      type: 'list',
      items: [
        '**Destination URL** — what the browser opens (preserve what the product needs).',
        '**Canonical URL** — normalized form used for dedupe / identity (scheme/host rules you choose).',
      ],
    },
    {
      type: 'paragraph',
      text: 'Do not blindly reorder query params or strip trailing slashes — that can change behavior. Host case is usually insensitive; the rest is a product policy. Hash the **canonical** form. If `(tenant, url_hash)` collides, compare canonical strings before treating destinations as equal.',
    },
    {
      type: 'heading',
      text: 'Step by step',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Build `canonicalUrl = normalizeForDedup(longUrl)`.',
        'Hash the canonical URL → bytes.',
        'Map into the 62-char alphabet → 7-char candidate `shortCode`.',
        'If a row exists for that code: **same tenant + same canonical** → return it; **different URL** → collision → salt and retry.',
        'If free → insert. On unique violation → **re-read** and apply the same three-way decision (do not always salt).',
      ],
    },
    {
      type: 'diagram',
      id: 'shortener-hash-collision',
      caption: 'Hash → check → same URL / other URL / free.',
    },
    {
      type: 'code',
      language: 'ts',
      code: `// Pseudocode — teaching mapping (simplified)
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Demo only: first 7 bytes, each % 62. Biased and uses little entropy. */
function toCode7Simple(digest: Uint8Array): string {
  let out = "";
  for (let i = 0; i < 7; i++) out += ALPHABET[digest[i]! % 62];
  return out;
}

/**
 * Stronger sketch: treat digest as a big integer, reduce mod 62^7,
 * encode with left-pad to exactly 7 chars. Still collides — must.
 */
function toCode7Mod(digest: Uint8Array): string {
  let n = 0n;
  for (const b of digest) n = (n << 8n) + BigInt(b);
  const space = 62n ** 7n;
  n %= space;
  let out = "";
  for (let i = 0; i < 7; i++) {
    out = ALPHABET[Number(n % 62n)] + out;
    n /= 62n;
  }
  return out;
}

async function shortenByHash(tenantId: string, longUrl: string): Promise<string> {
  const canonicalUrl = normalizeForDedup(longUrl);
  const urlHash = sha256(canonicalUrl);
  let material = canonicalUrl;

  for (let attempt = 0; attempt < 5; attempt++) {
    const digest = sha256(material);
    const shortCode = toCode7Simple(digest); // swap for toCode7Mod in stricter designs

    const existing = await db.findByShortCode(shortCode);
    if (existing) {
      if (
        existing.tenantId === tenantId &&
        existing.canonicalUrl === canonicalUrl
      ) {
        return \`https://lnk.ly/\${existing.shortCode}\`;
      }
      material = \`\${canonicalUrl}#\${attempt + 1}\`;
      continue;
    }

    try {
      await db.insert({
        tenantId,
        shortCode,
        longUrl,           // destination
        canonicalUrl,
        urlHash,
      });
      return \`https://lnk.ly/\${shortCode}\`;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;

      // Re-read — conflict may be short_code OR (tenant_id, url_hash)
      const byCode = await db.findByShortCode(shortCode);
      if (
        byCode &&
        byCode.tenantId === tenantId &&
        byCode.canonicalUrl === canonicalUrl
      ) {
        return \`https://lnk.ly/\${byCode.shortCode}\`;
      }

      const byUrl = await db.findByTenantUrl(tenantId, urlHash);
      if (byUrl && byUrl.canonicalUrl === canonicalUrl) {
        return \`https://lnk.ly/\${byUrl.shortCode}\`;
      }

      // True short_code collision with a different destination
      material = \`\${canonicalUrl}#\${attempt + 1}\`;
    }
  }
  throw new Error("Could not allocate short code");
}`,
      caption: 'Simple byte%62 mapping is for teaching. After insert races, always re-read before salting.',
    },
    {
      type: 'callout',
      title: 'Simplified hash → code mapping',
      text: 'Taking seven bytes and `% 62` is intentional demo code: reproducible, easy to show, slightly biased (256 % 62 ≠ 0), and uses little of the digest. A stricter design maps the full digest into `62^7` (mod + pad). Either way, truncation/folding means collisions — the unique index + retry path stays.',
      tone: 'tip',
    },
    {
      type: 'list',
      items: [
        '**Solves:** no ID service; fixed-length codes.',
        '**Breaks:** collisions; extra DB work; birthday pressure; must separate same-URL from other-URL.',
      ],
    },

    // ─── PART 3 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 3 — Method 2: Unique ID + Base62',
    },
    {
      type: 'paragraph',
      text: 'We have a working hash shortener. But every create may check the DB, and under concurrency the unique index must save us. Can we avoid the collision loop on the normal path?',
    },
    {
      type: 'paragraph',
      text: 'Instead of fingerprinting the URL, **mint a unique ID**, then rewrite that number as a short string. That rewrite is Base62.',
    },
    {
      type: 'callout',
      title: 'Base62 vs Base64',
      text: 'Base62 (0-9 a-z A-Z) is popular for short links — only alphanumerics. Standard Base64 adds `+` `/` `=` which need care in URLs. **Base64url** is another URL-safe option; we still use Base62 here to match the 62-char alphabet in the requirements.',
      tone: 'insight',
    },
    {
      type: 'heading',
      text: 'Worked example: 11157 → 2TX',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Divide by 62, keep remainders, read **last → first**:',
    },
    {
      type: 'table',
      headers: ['Step', 'Divide', 'Remainder', 'Next'],
      rows: [
        ['1', '11157 ÷ 62', '59 → X', '179'],
        ['2', '179 ÷ 62', '55 → T', '2'],
        ['3', '2 ÷ 62', '2 → 2', '0'],
      ],
      caption: '2, T, X → short code 2TX. Small IDs → shorter codes (length grows with the ID).',
    },
    {
      type: 'callout',
      title: 'Length is not fixed',
      text: 'Hash truncation → fixed width. ID + Base62 → width grows with the number (pad if the product wants fixed 7).',
      tone: 'warning',
    },
    {
      type: 'diagram',
      id: 'shortener-create-flow',
      caption: 'API → new ID → Base62 → DB → short URL.',
    },
    {
      type: 'code',
      language: 'ts',
      code: `// Pseudocode
const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function toBase62(id: bigint): string {
  if (id === 0n) return "0";
  let n = id;
  let out = "";
  while (n > 0n) {
    out = BASE62[Number(n % 62n)] + out;
    n /= 62n;
  }
  return out;
}

async function shortenById(tenantId: string, longUrl: string): Promise<string> {
  const canonicalUrl = normalizeForDedup(longUrl);
  const urlHash = sha256(canonicalUrl);

  const existing = await db.findByTenantUrl(tenantId, urlHash);
  if (existing && existing.canonicalUrl === canonicalUrl) {
    return \`https://lnk.ly/\${existing.shortCode}\`;
  }

  const id = await nextUniqueId(); // bigint
  const shortCode = toBase62(id);
  await db.insert({ id, tenantId, shortCode, longUrl, canonicalUrl, urlHash });
  return \`https://lnk.ly/\${shortCode}\`;
}`,
      caption: 'If IDs are unique, short codes do not collide on the happy path. Base62 only encodes.',
    },
    {
      type: 'table',
      headers: ['ID source', 'Pros', 'Cons'],
      rows: [
        ['DB auto-increment', 'Simple', 'Hard across regions'],
        ['Range blocks', 'Fast', 'Wasted IDs on crash'],
        ['Snowflake-style', 'Distributed', 'Worker IDs + clocks'],
      ],
    },
    {
      type: 'heading',
      text: 'Hash vs ID + Base62',
      level: 3,
    },
    {
      type: 'table',
      headers: ['', 'Hash + collision', 'ID + Base62'],
      rows: [
        ['Code length', 'Fixed (e.g. 7)', 'Grows with ID'],
        ['Needs ID service?', 'No', 'Yes'],
        ['Create collisions?', 'Yes — resolve', 'No if IDs unique'],
        ['Guess next code?', 'Harder', 'Easy if IDs are 1,2,3…'],
      ],
    },
    {
      type: 'heading',
      text: 'What would you choose?',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Situation', 'Reasonable choice'],
      rows: [
        ['Small learning project', 'Hash or random codes'],
        ['Predictable high-volume creates', 'Unique ID + Base62'],
        ['Many app servers', 'Distributed ID allocation'],
        ['Smooth low-latency allocation', 'Pre-generated ID pool'],
        ['Human-readable brand links', 'Custom alias + tenant uniqueness'],
      ],
    },

    // ─── TRY IT ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Try it — both methods',
    },
    {
      type: 'paragraph',
      text: 'Hash: switch **Free / Same URL / Collision**. ID: try `11157` → `2TX`, then a bigger ID.',
    },
    {
      type: 'interactive',
      id: 'shortener-lab',
      caption: 'Two methods. Hash scenarios match same-URL vs collision.',
    },

    // ─── PART 4 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 4 — Two other ideas (short)',
    },
    {
      type: 'paragraph',
      text: '**Random Base62** — draw 7 chars, insert, retry on conflict. Easy; more retries under load.',
    },
    {
      type: 'paragraph',
      text: '**Pre-made ID pool** — workers fill IDs; create pops one and Base62-encodes. Handle empty pool and crash recovery.',
    },

    // ─── PART 5 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 5 — Redirect, races, multi-tenant, viral clicks',
    },
    {
      type: 'paragraph',
      text: 'Creating a link is straightforward now. Redirects happen far more often. What if one short URL suddenly gets millions of hits?',
    },
    {
      type: 'heading',
      text: 'Redirect + cache (count every eligible click)',
      level: 3,
    },
    {
      type: 'diagram',
      id: 'shortener-redirect-flow',
      caption: 'Lookup via cache or DB. Emit click on both paths. Invalidate cache on disable.',
    },
    {
      type: 'callout',
      title: 'Lesson',
      text: 'Cache speeds **destination lookup**. It must not decide whether a click is counted. Every eligible redirect passes click instrumentation — hit or miss.',
      tone: 'insight',
    },
    {
      type: 'code',
      language: 'ts',
      code: `// Pseudocode
async function resolve(shortCode: string): Promise<string | null> {
  const key = \`u:\${shortCode}\`;
  let longUrl = await redis.get(key);

  if (!longUrl) {
    const row = await db.findByShortCode(shortCode);
    if (!row || row.disabled) return null;
    longUrl = row.longUrl;
    await redis.set(key, longUrl, { ex: 86400 });
  }

  // Best-effort analytics on BOTH cache hit and miss.
  // Trade-off: redirect stays fast; some events may be lost if send fails.
  void clickQueue
    .send({ shortCode, at: Date.now(), eventId: newId() })
    .catch((err) => log.warn("click_event_failed", err));

  return longUrl; // caller: res.redirect(302, longUrl)
}

async function disableShortCode(shortCode: string) {
  await db.markDisabled(shortCode);
  await redis.del(\`u:\${shortCode}\`); // required — else cache serves a disabled link
}`,
      caption: 'Soft-disable without cache delete = stale redirects for up to TTL.',
    },
    {
      type: 'table',
      headers: ['Analytics SLO', 'Meaning'],
      rows: [
        ['Best-effort', 'Fire-and-forget; redirect never waits; some clicks lost'],
        ['Durable', 'Confirm event accept (or local buffer) before/around redirect'],
        ['Billing-grade', 'Event IDs, idempotent consumers, retain + reconcile'],
      ],
      caption: 'Do not promise exact counts from best-effort void send().',
    },
    {
      type: 'table',
      headers: ['Status', 'Practical note'],
      rows: [
        ['301', 'Permanent; browsers/CDNs may cache more aggressively'],
        ['302', 'Temporary; usually better when you want traffic back on your service'],
      ],
      caption: 'Neither status guarantees exact click counts. Design event collection on purpose.',
    },
    {
      type: 'heading',
      text: 'Idempotency (must be atomic)',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Check-then-act is not safe: two parallel requests with the same key can both “not find” it and create two short URLs. Also: create can succeed and crash before saving the idempotency row.',
    },
    {
      type: 'paragraph',
      text: '**Important:** two browser tabs do not share a key unless the client reuses one for the same logical operation.',
    },
    {
      type: 'code',
      language: 'ts',
      code: `// Pseudocode — reserve key first (UNIQUE tenant_id + key)
async function shortenIdempotent(req: {
  tenantId: string;
  longUrl: string;
  idempotencyKey: string;
}) {
  const requestHash = sha256(stableStringify({ longUrl: normalizeForDedup(req.longUrl) }));

  try {
    await db.insertIdempotency({
      tenantId: req.tenantId,
      key: req.idempotencyKey,
      status: "reserved",
      requestHash,
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const row = await db.findIdempotency(req.tenantId, req.idempotencyKey);
    if (row.requestHash !== requestHash) {
      throw new Error("Idempotency-Key reused with different body");
    }
    if (row.status === "completed" && row.shortCode) {
      return \`https://lnk.ly/\${row.shortCode}\`;
    }
    // reserved by in-flight twin — wait/poll or return 409 Conflict-Retry
    return waitForIdempotencyResult(req.tenantId, req.idempotencyKey);
  }

  try {
    // Prefer one transaction: insert url + mark idempotency completed
    const shortUrl = await shortenById(req.tenantId, req.longUrl);
    const shortCode = shortUrl.split("/").pop()!;
    await db.completeIdempotency(req.tenantId, req.idempotencyKey, shortCode);
    return shortUrl;
  } catch (e) {
    await db.releaseIdempotency(req.tenantId, req.idempotencyKey); // or mark failed
    throw e;
  }
}`,
      caption: 'UNIQUE(tenant_id, key) + reserve → create → complete. Same key + different body → reject.',
    },
    {
      type: 'callout',
      title: 'Concept: idempotency',
      text: 'What: same logical request → same result. Why: retries. How: unique key reservation, then atomic complete with the short code. Senior: TTL, body hash, and what waiters do while status is reserved.',
      tone: 'tip',
    },
    {
      type: 'heading',
      text: 'Parallel create races',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Case', 'Situation', 'Fix'],
      rows: [
        ['P1', 'Same logical create retried', 'Shared Idempotency-Key + atomic reserve'],
        ['P2', 'Two users, same long URL', 'Product: share per tenant+URL, or per user'],
        ['P3', 'Same URL, different keys', 'May be two intentional links'],
        ['P4', 'ID minted, insert never ran', 'Waste ID'],
        ['P5', 'Create OK, client never saw response', 'Retry same key → completed row'],
      ],
    },
    {
      type: 'heading',
      text: 'Collision cases',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Case', 'Situation', 'Fix'],
      rows: [
        ['C1', 'Two URLs → same truncated code', 'Salt + retry; unique index'],
        ['C2', 'Insert race on short_code', 'Re-read; same URL return; else retry'],
        ['C3', 'Two tenants want alias /summer', 'UNIQUE(tenant_id, alias) — separate from short_code'],
        ['C4', 'Sequential codes enumerable', 'Opaque IDs; rate-limit 404s'],
        ['C5', 'Bloom says maybe taken', 'Still check DB'],
      ],
    },
    {
      type: 'heading',
      text: 'Multi-tenant',
      level: 3,
    },
    {
      type: 'list',
      items: [
        '**Generated codes** — globally unique `short_code` (simple public resolve).',
        '**Tenant vanity aliases** — `UNIQUE(tenant_id, alias)`; routing differs (`/acme/summer`).',
        '**Custom domain** — DNS + certs + tenant lookup.',
      ],
    },
    {
      type: 'paragraph',
      text: 'Do not force vanity aliases through the same global `short_code` unique index — two brands both want `/summer`. Keep generated codes and aliases as separate uniqueness rules.',
    },
    {
      type: 'heading',
      text: 'Viral clicks',
      level: 3,
    },
    {
      type: 'code',
      language: 'sql',
      code: `UPDATE urls SET clicks = clicks + 1 WHERE short_code = '2TX';
-- hot row · lock storm · slow redirects`,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        '302 as fast as possible.',
        'Emit click event (hit and miss).',
        'Batch in workers.',
        'Roll up to Redis / analytics DB.',
        'Dashboard reads aggregates; billing reconciles if needed.',
      ],
    },
    {
      type: 'heading',
      text: 'Edge-case gallery',
      level: 3,
    },
    {
      type: 'table',
      headers: ['Area', 'Failure', 'Do this'],
      rows: [
        ['Redirect', 'Cache hit skips click event', 'Emit on hit and miss'],
        ['Redirect', 'Cached URL is disabled', 'Delete/version cache on disable'],
        ['Create', 'Same idempotency key concurrent', 'Atomic reserve + unique constraint'],
        ['Create', 'Same key, different body', 'Reject'],
        ['Create', 'Hash insert race', 'Re-read; branch same vs other URL'],
        ['Create', 'Normalization mismatch', 'One canonical function everywhere'],
        ['Create', 'Bot flood', 'Rate limit IP + tenant'],
        ['Analytics', 'Queue send fails', 'Define best-effort vs durable'],
        ['Analytics', 'Duplicate events', 'eventId + idempotent consumers'],
        ['Cache', 'Stampede / hot key', 'Single-flight; local cache'],
        ['Security', 'Bad scheme / phishing', 'Allowlist; async scan'],
        ['Security', 'SSRF via preview bots', 'Block private ranges on egress'],
        ['Security', 'Code scanning', 'Opaque IDs; rate-limit 404'],
        ['Ops', 'ID service down', 'Fail creates; redirects OK'],
      ],
    },

    // ─── PART 6 ─────────────────────────────────────────────
    {
      type: 'heading',
      text: 'Part 6 — Architecture that grows',
    },
    {
      type: 'diagram',
      id: 'shortener-architecture',
      caption: 'Write path · read path · analytics path. Earn each box.',
    },
    {
      type: 'table',
      headers: ['Scale', 'Ship'],
      rows: [
        ['Day 1', 'API + DB + unique short_code + 302'],
        ['Growing', '+ cache (+ invalidate on disable) + atomic idempotency + rate limits'],
        ['Busy', '+ distributed IDs + click queue on every redirect + batch counters + quotas'],
      ],
    },
    {
      type: 'heading',
      text: 'Takeaways',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Size QPS and code space; capacity ≠ no collisions.',
        'Hash: same URL ≠ salt; after races, re-read before retry.',
        'ID + Base62: ID uniqueness; Base62 only encodes; length grows.',
        'Idempotency needs a unique key reservation — not check-then-act.',
        'Cache speeds lookup; click events on hit and miss; invalidate on disable.',
        'Clicks are events. Pick best-effort vs durable on purpose.',
      ],
    },
    {
      type: 'heading',
      text: 'Self-check',
      level: 3,
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Cache hit — do you still emit a click event?',
        'Two parallel creates, same idempotency key — what stops two short codes?',
        'Hash insert unique violation — what do you do before salting?',
        'Admin disables a link — why must you delete the cache key?',
        'Does Base62 guarantee uniqueness?',
      ],
    },
    {
      type: 'paragraph',
      text: 'If you can answer those and walk both create methods, you understand the design — including where the guarantees actually come from.',
    },
  ],
}
