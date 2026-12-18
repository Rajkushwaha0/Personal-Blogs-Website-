import type { Post } from '../../types/post'

export const welcomeToRajBlogsPost: Post = {
  slug: 'welcome-to-raj-blogs',
  title: 'Welcome to Raj’s Blogs',
  date: '2026-07-24',
  excerpt:
    'I build media, AI and messaging pipelines. This blog is where I write down what broke, why it broke, and what I changed. Start here for a map of the posts.',
  status: 'published',
  tags: ['meta'],
  content: [
    {
      type: 'paragraph',
      text: 'Most of what I know about backend systems, I learned the day something stopped working. A queue that quietly doubled its work. A stream that ate all the memory. A single user whose 186 images made everyone else wait. Those days are the reason this blog exists.',
    },
    {
      type: 'paragraph',
      text: 'Hi, I’m Raj. I’m a backend engineer, and I spend my time on the unglamorous middle of a product: the queues, workers, schedulers and integrations that turn a click into a finished video, a published post or a delivered notification. This is a place to write down how those systems actually behave under load, and to be honest about what I got wrong first.',
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'How to get the most out of a post',
      text: 'Every post starts from a real problem, then walks through the design one failure at a time. Look for the **Try it** boxes: each one has a short goal and 2–3 steps so you know what to click first. Click any figure to zoom, copy code with one tap, and use the dark mode toggle at the top if you read at night.',
    },

    {
      type: 'heading',
      text: 'What I build',
    },
    {
      type: 'paragraph',
      text: 'My work falls into a few families. The tools change from project to project, but the problems repeat: work arrives faster than it can be done, steps depend on each other, and something external fails at the worst moment.',
    },
    {
      type: 'table',
      headers: ['Area', 'The problem', 'What I used', 'What changed'],
      rows: [
        [
          'Media pipelines',
          'Turn raw uploads into streamable video without blocking the user',
          'SQS, Lambda, FFmpeg, HLS',
          'Processing latency dropped from about 3 minutes to about 45 seconds',
        ],
        [
          'Live streaming',
          'Move live video through ingest, encode and playback reliably',
          'FFmpeg, RTMP, Zego, SQS, Redis',
          'Ingest, encoding and playback coordinated through queues and shared state',
        ],
        [
          'AI agents and generation',
          'Run multi-step AI work across many users and flaky providers',
          'LangGraph, Gemini, SSE, round-robin distribution',
          '8+ workflows and 10,000+ monthly executions, with image results streamed to the UI',
        ],
        [
          'AI media production',
          'Make generated fashion video good enough to publish',
          'Virtual try-on, Gemini, Kling, OpenCV quality checks',
          'Automated quality checks and self-healing retries that produce 9:16 reels',
        ],
        [
          'Workflow orchestration',
          'Run dependent steps (create, upload, publish) safely, and undo them on failure',
          'Dependency-aware workflows, rollback, soft delete, parallel uploads',
          'Ad campaigns that either finish cleanly or roll back, instead of half-existing',
        ],
        [
          'Rendering at scale',
          'Render video programmatically on demand',
          'Remotion on Lambda',
          'About 99% render success rate',
        ],
        [
          'Notifications',
          'Never lose an event, never send it twice',
          'Transactional outbox, SQS, Lambda, SES, Slack',
          '750+ notifications a day with no dual-write gap — [full write-up](/posts/building-a-notification-service-that-handles-10-million)',
        ],
        [
          'Integrations and publishing',
          'Post and respond across platforms that rate-limit you',
          'Schedulers, retries, webhooks, Redis',
          '2,300+ scheduled posts a month; 65K+ comments a month answered in 20 to 45 seconds',
        ],
        [
          'Real-time overlays',
          'Render live graphics with low latency and few API calls',
          'Puppeteer, Redis, SQS, WebSockets, Lambda',
          'Latency from 1.2 s to 490 ms, and 95% fewer rate-limit violations',
        ],
        [
          'Auth and access',
          'Give services and users the least access they need',
          'Argon2, RS256 JWT, JWKS, scoped delegation',
          'A standalone auth service other services can verify without calling it',
        ],
      ],
      caption: 'The tools differ, the shape of the problems does not.',
    },

    {
      type: 'heading',
      text: 'The patterns I keep running into',
    },
    {
      type: 'paragraph',
      text: 'After enough of these projects, the same handful of ideas show up under different names. They are the real subject of this blog.',
    },
    {
      type: 'list',
      items: [
        '**Everything is delivered at least once.** So every worker has to be safe to run twice. Idempotent keys, conditional updates and deterministic output paths beat clever locking.',
        '**State changes must be atomic.** If “this finished” and “start the next thing” can disagree, one day they will. That is what the transactional outbox is for.',
        '**Fairness is a design decision.** A shared queue without it lets one big job starve everyone else.',
        '**Slow consumers need backpressure.** A fast producer and a slow reader is a memory leak waiting for traffic.',
        '**You cannot fix what you cannot trace.** One correlation ID through every log line turns a mystery into a query.',
        '**Failure is a state, not an exception.** Retries, backoff, dead-letter queues and rollbacks are part of the happy path design.',
      ],
    },

    {
      type: 'heading',
      text: 'Start here',
    },
    {
      type: 'paragraph',
      text: 'There is no required order, but this is the route I would suggest depending on what you care about.',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        '[Designing a URL Shortener](/posts/designing-a-url-shortener-unique-id-base62): hash + collision and unique ID + Base62 step by step, a two-method lab, then races, multi-tenant, and viral clicks.',
        '[Building a Production OTP Login System](/posts/building-a-production-otp-login-system): challenges, HMAC, Redis cooldown, atomic consume, and P0 delivery — with a playground that shows Redis keys and verify races.',
        '[Building a Notification Service That Can Handle 10 Million Notifications](/posts/building-a-notification-service-that-handles-10-million): read this for transactional outbox, priority lanes, chunked fan-out and delivery tracking. Break the playground on purpose.',
        '[We Had 15 Users and Our AI Pipeline Started Falling Apart](/posts/we-had-15-users-and-our-ai-pipeline-started-falling-apart): read this for concurrency limits, fairness and why one big campaign should not block a small one. It has a simulator.',
        '[The 500-User Launch That Melted Our Servers](/posts/streaming-llm-tokens-without-melting-your-servers): read this for streaming, backpressure and cancelling work when the user leaves. It has a simulator.',
        '[How Production Workflow Schedulers Actually Work](/posts/production-ready-dag-task-scheduler): read this for dependency graphs, leases, retries and the outbox. You can step through a DAG yourself.',
        '[Designing an End-to-End Media Enrichment Pipeline](/posts/designing-an-end-to-end-media-enrichment-pipeline): read this for upload, fan-out, idempotent workers, CDN sync and deletion. You can inject failures and watch the retries.',
        '[Why Good Logging Matters](/posts/why-good-logging-matters-correlation-ids-and-observability): read this if you have ever grepped a log for an hour. You can filter a fake log stream by request.',
        '[How Real-Time Collaboration Works](/posts/how-google-docs-works-real-time-collaboration): read this for operational transformation, WebSockets and conflict resolution. You can create the conflicts yourself.',
      ],
    },

    {
      type: 'heading',
      text: 'What you will not find here',
    },
    {
      type: 'paragraph',
      text: 'No “ten tips” lists and no architecture diagrams with nothing behind them. Where a number appears, it is there because it explains a decision. Where I simplified something to make it teachable, I try to say so. If you spot a mistake, I would genuinely like to hear about it.',
    },

    {
      type: 'heading',
      text: 'Say hello',
    },
    {
      type: 'paragraph',
      text: 'If a post helped, or if you are building something similar and want to compare notes, reach out: [LinkedIn](https://www.linkedin.com/in/raj-kushwaha-92611b20a/), [GitHub](https://github.com/Rajkushwaha0), [LeetCode](https://leetcode.com/rajkushwaha809/) or [rajkush8090@gmail.com](mailto:rajkush8090@gmail.com).',
    },
    {
      type: 'paragraph',
      text: 'Thanks for reading. Pick a post and dig in.',
    },
  ],
}
