import type { Post } from '../../types/post'

const img = 'blog/we-had-15-users-and-our-ai-pipeline-started-falling-apart'

export const fifteenUsersAiPipelinePost: Post = {
  slug: 'we-had-15-users-and-our-ai-pipeline-started-falling-apart',
  title: 'We Had 15 Users and Our AI Pipeline Started Falling Apart',
  date: '2026-09-21',
  excerpt:
    'How a 186-image campaign forced me to rethink concurrency, fairness, retries, and time-to-first-value.',
  status: 'published',
  tags: ['ai', 'pipelines', 'architecture', 'system-design', 'redis', 'queues'],
  content: [
    {
      type: 'paragraph',
      text: 'On paper, the feature sounded like a straightforward engineering sprint: build an autonomous, AI-powered social media campaign runner.',
    },
    {
      type: 'paragraph',
      text: 'A user gives the system a product brief, selects their target platform, picks how long the campaign should run, and sets a posting cadence. The backend takes over from there: drafting captions, structuring hashtag clusters, calculating publication timetables, and prompting an AI model to render custom visual assets for every single post.',
    },
    {
      type: 'callout',
      title: 'How to read this',
      text: 'This is not an abstract lecture on queue theory. It is a blow-by-blow walkthrough of an architecture that felt lightning-fast on localhost, collapsed the instant 15 real users clicked "Generate", and how fixing it taught me that scalability is never about speed — it is about controlling how work flows through your system.',
    },

    {
      type: 'heading',
      text: 'The math that looked completely harmless',
    },
    {
      type: 'paragraph',
      text: 'To understand why our first implementation crashed, you have to look at what a typical marketing campaign looks like on the platform.',
    },
    {
      type: 'paragraph',
      text: 'Marketing teams do not plan three days at a time. They plan quarterly or bi-monthly launches. A standard configuration looked like this:',
    },
    {
      type: 'list',
      ordered: false,
      items: [
        'Duration: 2 months (62 days)',
        'Posting frequency: Daily',
        'Posts per day: 3 (morning insight, afternoon spotlight, evening recap)',
      ],
    },
    {
      type: 'paragraph',
      text: 'Multiply those numbers together:',
    },
    {
      type: 'image',
      src: `${img}/campaign-math.webp`,
      alt: 'Campaign generation math: 2 months times 31 days times 3 posts per day equals 186 AI images',
      caption: 'A single campaign configuration quietly demanded 186 bespoke AI image generations.',
    },
    {
      type: 'paragraph',
      text: 'Generating 186 AI images sequentially across an external model API — where each generation takes between 4 to 7 seconds — would take roughly 18 minutes per user. Forcing someone to stare at a blank screen for 18 minutes is a product death sentence.',
    },
    {
      type: 'paragraph',
      text: 'So, like any pragmatic engineer looking for speed, I reached for parallelism.',
    },

    {
      type: 'heading',
      text: 'The localhost paradise (Version 1)',
    },
    {
      type: 'paragraph',
      text: 'The initial design was straightforward: when a campaign was submitted, the server created a pool of 6 parallel worker requests. Instead of waiting for images one by one, the application blasted 6 requests simultaneously, processed the responses as they returned, and immediately launched the next batch of 6.',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'The naive implementation: unbounded per-campaign concurrency.',
      code: `// Initial implementation: each campaign spawns its own concurrency pool
async function generateCampaignNaive(campaignId: string, posts: PostPlan[]) {
  const CONCURRENCY = 6;
  const chunks = chunkArray(posts, CONCURRENCY);

  for (const chunk of chunks) {
    // 6 parallel calls straight to third-party AI provider
    await Promise.all(
      chunk.map(async (post) => {
        const imageBuffer = await aiImageProvider.generate({
          prompt: post.imagePrompt,
          aspectRatio: "1:1"
        });
        await s3.upload(\`campaigns/\${campaignId}/\${post.id}.png\`, imageBuffer);
      })
    );
  }
}`,
    },
    {
      type: 'paragraph',
      text: 'On localhost, this was pure magic. Generating 186 images dropped from nearly 20 minutes down to ~3.5 minutes. The developer machine was responsive, network buffers stayed clear, and our third-party API keys never complained. We deployed it to staging, ran a demo, and felt confident.',
    },
    {
      type: 'paragraph',
      text: 'Then we shared the tool with a pilot group of 15 users.',
    },

    {
      type: 'heading',
      text: 'The 15-user meltdown',
    },
    {
      type: 'paragraph',
      text: 'On launch morning, 15 users logged into the platform during an onboarding workshop and clicked "Generate Campaign" within minutes of each other.',
    },
    {
      type: 'paragraph',
      text: 'Here is the simple math that destroyed Version 1:',
    },
    {
      type: 'diagram',
      id: 'users-burst-90',
      caption: 'Local optimization created global catastrophe: 15 independent campaigns spawned 90 concurrent requests.',
    },
    {
      type: 'paragraph',
      text: 'From the vantage point of each individual campaign, running 6 parallel requests was entirely rational. It was the fastest way to finish that specific user’s workload.',
    },
    {
      type: 'paragraph',
      text: 'But the external AI provider has no concept of our distinct users, workspaces, or frontend tabs. All it saw was a single client credentials token suddenly slamming its gateway with 90 simultaneous generative inferences.',
    },
    {
      type: 'callout',
      title: 'The architectural truth',
      text: 'Uncontrolled parallelism is not scalability. When multiple independent actors each perform locally optimal parallelism, they create massive global contention.',
    },

    {
      type: 'heading',
      text: 'What actually broke: The cascade of failures',
    },
    {
      type: 'paragraph',
      text: 'Instead of just running slow, the system underwent a rapid, compounding failure. Four separate design flaws collided at once:',
    },

    {
      type: 'heading',
      level: 3,
      text: '1. The HTTP 429 rate limit wall',
    },
    {
      type: 'paragraph',
      text: 'Most enterprise AI APIs enforce a concurrency quota (for example, 30 requests in flight at the same time). When our 90 requests hit the gateway, the first 30 were accepted; the remaining 60 were instantly rejected with `HTTP 429 Too Many Requests`. Two thirds of the burst failed immediately, and every campaign lost part of its work.',
    },

    {
      type: 'heading',
      level: 3,
      text: '2. The naive retry storm',
    },
    {
      type: 'paragraph',
      text: 'Our initial code had a naive retry block: `catch (err) { return generate(prompt); }`. It immediately re-fired failed calls. When an upstream dependency tells you it is out of capacity, retrying immediately is effectively running a self-inflicted Denial of Service (DDoS) attack against your own account. It turned temporary bursts into permanent throttling.',
    },

    {
      type: 'heading',
      level: 3,
      text: '3. The 20-minute black hole UX',
    },
    {
      type: 'paragraph',
      text: 'Because our frontend waited for the entire array of 186 images before rendering the campaign calendar, users saw nothing except a spinning progress bar. If an unhandled timeout occurred on image #152 after 14 minutes, the request dropped, the browser threw an error, and the user had to start completely over.',
    },

    {
      type: 'heading',
      level: 3,
      text: '4. Head-of-line blocking and multi-tenant starvation',
    },
    {
      type: 'paragraph',
      text: 'Imagine User A submitted a 2-month, 186-image campaign at 9:00 AM. Five seconds later, User B submitted a tiny 2-day test campaign containing just 6 images. Because workers were claimed greedily on a first-come, first-served basis, User A monopolized the entire pool. User B had to wait 20 minutes just to generate 6 images.',
    },

    {
      type: 'heading',
      text: 'The redesign: The three controls of a governed pipeline',
    },
    {
      type: 'paragraph',
      text: 'A lot of engineering write-ups summarize scaling fixes with a single sentence: "We added a queue." But a queue by itself does not fix rate limits, starvation, or user perception. We needed four distinct controls:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'A Global Queue — to control where work lives and decouple generation from HTTP requests.',
        'A Concurrency Governor — to place a strict, predictable ceiling on in-flight calls.',
        'A Fair-Share Scheduler — to prevent heavy tenants from starving light tenants.',
        'Jittered Exponential Backoff — to retry failures without turning them into a storm.',
      ],
    },

    {
      type: 'heading',
      level: 3,
      text: 'Control 1: The Global Queue (Centralizing pending work)',
    },
    {
      type: 'paragraph',
      text: 'In Version 1, each campaign ran its own detached execution loop in memory. If a server process rebooted or dropped, the in-memory promises evaporated. More dangerously, there was no central coordinator with visibility into how much total work was pending across the cluster.',
    },
    {
      type: 'paragraph',
      text: 'By funneling all image tasks into a centralized persistent Redis-backed queue, pending work was decoupled from the incoming web requests. The HTTP handler simply validates the request, records the campaign state in the database, pushes individual image generation tasks to the queue, and returns an HTTP 202 Accepted within 80 milliseconds.',
    },

    {
      type: 'heading',
      level: 3,
      text: 'Control 2: The Concurrency Governor (Bounding the ceiling)',
    },
    {
      type: 'paragraph',
      text: 'The central realization was this: `The number of active users must never determine the number of requests sent to an external dependency.`',
    },
    {
      type: 'paragraph',
      text: 'Instead of campaigns spawning unbounded workers, we created a governed worker fleet with a strict global concurrency cap `N`:',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'The Concurrency Governor: worker pool size is fixed globally.',
      code: `// The concurrency governor is detached from user count
const MAX_GLOBAL_CONCURRENCY = 24; // 80% of the provider's 30 in-flight request quota

export class GenerationWorkerGovernor {
  private activeJobs = 0;

  async start() {
    while (true) {
      if (this.activeJobs < MAX_GLOBAL_CONCURRENCY) {
        const job = await scheduler.getNextJob();
        if (job) {
          this.activeJobs++;
          this.executeWithBackoff(job).finally(() => {
            this.activeJobs--;
          });
          continue;
        }
      }
      // Wait for availability or next job signal
      await sleep(50);
    }
  }
}`,
    },
    {
      type: 'paragraph',
      text: 'How did we select `MAX_GLOBAL_CONCURRENCY = 24`? It is not an arbitrary number. The provider allows 30 requests in flight at once. Capping ourselves at 24 uses 80% of that quota and leaves 6 slots of headroom for retries, other internal callers, and timing jitter at the edges.',
    },
    {
      type: 'paragraph',
      text: 'The cap also fixes our throughput, which follows from Little\'s Law: with each image taking about 4.5 seconds, 24 slots complete roughly `24 / 4.5 ≈ 5.3` images per second for the entire platform. That capacity is shared by every tenant, which is exactly why fairness becomes the next problem.',
    },

    {
      type: 'heading',
      level: 3,
      text: 'Control 3: Round-Robin Scheduling (Fairness over FIFO)',
    },
    {
      type: 'paragraph',
      text: 'Once all jobs entered a single queue, a standard First-In, First-Out (FIFO) strategy immediately failed the multi-tenancy test. If User A queued 186 images, the FIFO queue would process `A1, A2, A3 ... A186` before touching `B1`. User B was held hostage.',
    },
    {
      type: 'interactive',
      id: 'fair-scheduler',
      caption:
        'Press Run on “Everyone rushes”, then try “Take turns”. Watch when User B finishes and how often the provider says too many requests.',
    },
    {
      type: 'paragraph',
      text: 'We replaced the flat FIFO queue with an interleaved round-robin scheduler. Each campaign maintains its own sub-queue key in Redis. The scheduler pulls one job from Campaign A, one from Campaign B, one from Campaign C, and loops back:',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'Fair-share dispatching across active campaigns.',
      code: `// Multi-tenant fair dispatcher. The whole decision runs as ONE Lua script,
// so concurrent workers can never read the same cursor or race on SREM.
const FAIR_POP = \`
  local n = redis.call('SCARD', KEYS[1])
  if n == 0 then return nil end

  local ids = redis.call('SMEMBERS', KEYS[1])
  table.sort(ids)                                   -- SMEMBERS order is not stable
  local cursor = redis.call('INCR', KEYS[2])
  local id = ids[(cursor % n) + 1]                  -- next campaign in the rotation

  local job = redis.call('RPOP', 'campaign:jobs:' .. id)   -- exactly one job per turn
  if redis.call('LLEN', 'campaign:jobs:' .. id) == 0 then
    redis.call('SREM', KEYS[1], id)                 -- drained: leave the rotation
  end
  return job
\`;

async function getNextFairJob(): Promise<Job | null> {
  const payload = await redis.eval(
    FAIR_POP, 2, 'active_campaigns', 'scheduler:round_robin_idx',
  );
  return payload ? JSON.parse(payload as string) : null;
}`,
    },
    {
      type: 'paragraph',
      text: 'Our first version made these as five separate Redis calls (`SMEMBERS`, `INCR`, `RPOP`, `LLEN`, `SREM`). With one worker that is fine. With several workers, two can read the same cursor and pop from the same campaign, and one can remove a campaign from the active set just as another refilled it. A Lua script runs atomically inside Redis, so the decision is one indivisible step. (On Redis Cluster, keep the keys the script touches in one hash slot with a shared hash tag.)',
    },
    {
      type: 'paragraph',
      text: 'With this change, User B’s 6-image campaign completed in approximately 55 seconds, even while User A was generating 186 images in the exact same system. The arithmetic: about 5.3 images per second of total capacity, split across roughly 50 active campaigns, is about 0.1 image per second each, so 6 images take close to a minute. Fewer active campaigns, faster turnaround, and no campaign is ever stuck behind another.',
    },

    {
      type: 'heading',
      level: 3,
      text: 'Control 4: Jittered Exponential Backoff',
    },
    {
      type: 'paragraph',
      text: 'When transient network glitches or occasional 429s did occur, workers no longer retried instantly. We implemented a strict exponential backoff ladder with randomized jitter:',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'Exponential backoff formula with jitter to prevent herd-thundering.',
      code: `// Spaced retries: 3s -> 9s -> 27s with randomized jitter
function calculateBackoffDelay(attempt: number): number {
  const baseDelay = Math.pow(3, attempt) * 1000; // 3s, 9s, 27s
  const jitter = Math.floor(Math.random() * 800); // 0-800ms random offset
  return baseDelay + jitter;
}`,
    },

    {
      type: 'heading',
      text: 'I stopped optimizing for total completion time',
    },
    {
      type: 'paragraph',
      text: 'Even with a governed queue and fair scheduling, a 186-image campaign still takes roughly 15 to 20 minutes when dozens of campaigns share the same 5.3 images per second. The breakthrough was realizing that users did not actually care about total completion time. They cared about Time to First Value (TTFV).',
    },
    {
      type: 'image',
      src: `${img}/time-to-first-value.webp`,
      alt: 'Bar chart comparing 1,180 second wait for all 186 images vs 58 second wait for Batch 1 preview',
      caption: 'The total workload did not shrink — we changed when the user received value.',
    },
    {
      type: 'paragraph',
      text: 'No creator sits down and inspects 186 posts all at once. They want to review the first few days of the campaign: Are the brand colors accurate? Is the caption tone right? Do the image styles look sharp?',
    },
    {
      type: 'paragraph',
      text: 'We restructured the generation pipeline into discrete delivery batches of 6 posts:',
    },
    {
      type: 'list',
      ordered: false,
      items: [
        'Batch 1 (Posts 1–6): Prioritized with elevated queue urgency. Renders and delivers in ~58 seconds.',
        'Immediate Interaction: The user immediately sees their first week of content, begins editing captions, and approves visual themes.',
        'Batches 2–31 (Posts 7–186): Generate progressively in the background over the next 15 minutes while the user is actively working.',
      ],
    },
    {
      type: 'interactive',
      id: 'ttfv-compare',
      caption:
        'Same workload, different wait. Compare “Wait for all 186” with “Show first 6” and feel time-to-first-value.',
    },

    {
      type: 'heading',
      text: 'Pushing updates without polling: Redis Pub/Sub + SSE',
    },
    {
      type: 'paragraph',
      text: 'How should the browser know when Batch 1 or Batch 5 has finished rendering? The naive approach is HTTP polling: every 2 seconds, the client sends a `GET /campaigns/:id/status` request.',
    },
    {
      type: 'paragraph',
      text: 'With 50 active users, polling generates 1,500 redundant database queries every single minute, 98% of which return "still generating." It consumes server CPU, exhausts database connection pools, and increases cloud hosting bills for zero user benefit.',
    },
    {
      type: 'paragraph',
      text: 'We replaced client polling with an event-driven architecture using Redis Pub/Sub and Server-Sent Events (SSE):',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'When a worker finishes the final image of a batch, it publishes a compact event: `redis.publish("campaign_events", JSON.stringify({ campaignId, batchIndex, posts }))`.',
        'The API web node subscribes to the Redis channel.',
        'The API server pushes the event down an existing, lightweight HTTP Server-Sent Events stream straight to the client browser.',
        'The frontend appends the newly rendered posts into the user’s interactive calendar in real time with zero manual page reloads.',
      ],
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Pub/Sub is fire-and-forget',
      text: 'Redis Pub/Sub does not store messages. If the browser is between SSE connections (a phone switching networks, a laptop waking up) it silently misses the batch event. So the SSE endpoint first sends the current batch state read from the database, then streams new events, and tags each event with an `id:` so a reconnecting browser can send `Last-Event-ID` and catch up. The database is the source of truth; Pub/Sub is only the wake-up call.',
    },
    {
      type: 'table',
      caption: 'Clear separation of responsibilities across the pipeline components.',
      headers: ['Component', 'Primary Responsibility'],
      rows: [
        ['Central Global Queue', 'Holds pending image jobs; buffers upstream spikes safely'],
        ['Round-Robin Scheduler', 'Interleaves tasks across tenants to eliminate starvation'],
        ['Concurrency Governor', 'Enforces strict max limit (N=24) on active API requests'],
        ['Generation Workers', 'Pulls jobs, calls AI provider with exponential backoff'],
        ['Redis Pub/Sub', 'Decouples backend worker state from client HTTP connections'],
        ['Server-Sent Events (SSE)', 'Pushes batch completion events to the browser in real time'],
      ],
    },

    {
      type: 'heading',
      text: 'The complete architecture',
    },
    {
      type: 'paragraph',
      text: 'Here is how all six building blocks assemble into a cohesive, production-hardened system:',
    },
    {
      type: 'image',
      src: `${img}/full-architecture-pipeline.webp`,
      alt: 'End-to-end architecture diagram showing Client, API, Global Queue, Round-Robin Scheduler, Governor, AI Provider, Redis Pub/Sub, and SSE',
      caption: 'The complete pipeline: requests flow from web clients into a governed, event-driven queue.',
    },

    {
      type: 'heading',
      text: 'What changed: The results',
    },
    {
      type: 'paragraph',
      text: 'The difference between the uncoordinated prototype and the governed pipeline was night and day:',
    },
    {
      type: 'table',
      caption: 'Measured architectural performance before and after the redesign.',
      headers: ['Metric / System Behavior', 'Before (Uncoordinated Parallel)', 'After (Governed Pipeline)'],
      rows: [
        ['Max Stable Active Campaigns', '~15 users (system collapsed)', '50+ concurrent campaigns handled smoothly'],
        ['Time to First Reviewable Post', '~19.6 minutes (all-or-nothing)', '~58 seconds (Batch 1 preview via SSE)'],
        ['In-Flight API Concurrency', 'Unbounded (90+ simultaneous calls)', 'Strictly governed ceiling (capped at 24)'],
        ['Multi-Tenant Fairness', 'Greedy FIFO (User A blocks everyone)', 'Round-robin fair share (zero starvation)'],
        ['Retry Strategy', 'Immediate re-fire (retry storms)', 'Jittered exponential backoff (3s → 9s → 27s)'],
        ['Frontend Synchronization', 'Repetitive HTTP polling', 'Real-time Server-Sent Events (SSE)'],
      ],
    },

    {
      type: 'heading',
      text: 'The biggest lesson',
    },
    {
      type: 'paragraph',
      text: 'When I first wrote this feature, I operated on an intuitive developer assumption: if one campaign can generate six images in parallel, fifteen campaigns should simply run six images in parallel too.',
    },
    {
      type: 'paragraph',
      text: 'That assumption was fundamentally wrong.',
    },
    {
      type: 'paragraph',
      text: 'The failure was not because our Node.js runtime was weak or because our database was slow. The failure occurred because every campaign was allowed to optimize itself independently, without regard for global resource limits.',
    },
    {
      type: 'paragraph',
      text: 'Once concurrency, queue fairness, backoff pacing, and progressive delivery were unified under a governed pipeline, the system became predictable and resilient. It can still fail, but its failure modes became ones we could reason about, measure, and bound.',
    },
    {
      type: 'callout',
      title: 'The core takeaway',
      text: 'Scalability is not about making operations faster or running more jobs simultaneously. Scalability is about controlling how work enters the system, who gets served next, how external rate limits are respected, and how early the user receives real value.',
    },
  ],
}
