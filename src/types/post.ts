export type PostStatus = 'published' | 'coming_soon'

export type PostSummary = {
  slug: string
  title: string
  date: string
  excerpt: string
  status: PostStatus
  series?: string
  part?: number
  tags?: string[]
}

export type DiagramId =
  | 'llm-localhost-vs-production'
  | 'llm-proxy-buffering'
  | 'llm-backpressure-flow'
  | 'docs-zero-latency-typing'
  | 'docs-collaboration-strategies'
  | 'docs-ot-sequence'
  | 'dag-failure-timeline'
  | 'dag-failure-recovery'
  | 'log-incident'
  | 'log-unstructured-vs-structured'
  | 'log-request-lifecycle'
  | 'media-architecture'
  | 'media-parallel-workers'
  | 'users-burst-90'
  | 'notif-architecture'
  | 'notif-outbox-lifecycle'
  | 'notif-priority-lanes'
  | 'notif-failure-matrix'
  | 'otp-architecture'
  | 'otp-request-flow'
  | 'otp-verify-race'
  | 'otp-redis-keys'
  | 'shortener-hash-collision'
  | 'shortener-create-flow'
  | 'shortener-redirect-flow'
  | 'shortener-architecture'

export type DemoId =
  | 'dag-counter'
  | 'llm-backpressure'
  | 'fair-scheduler'
  | 'ot-playground'
  | 'log-explorer'
  | 'media-stage-walker'
  | 'ttfv-compare'
  | 'proxy-buffer'
  | 'lease-expiry'
  | 'permission-revoke'
  | 'notification-pipeline'
  | 'otp-pipeline'
  | 'shortener-lab'

export type CalloutTone = 'insight' | 'warning' | 'tip'

export type PostContentBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string; level?: 2 | 3 }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'callout'; title: string; text: string; tone?: CalloutTone }
  | {
      type: 'image'
      src: string
      alt: string
      caption?: string
      width?: number
      height?: number
    }
  | {
      type: 'table'
      headers: string[]
      rows: string[][]
      caption?: string
    }
  | {
      type: 'code'
      code: string
      language?: string
      caption?: string
    }
  | { type: 'diagram'; id: DiagramId; caption?: string }
  | { type: 'interactive'; id: DemoId; caption?: string }

export type Post = PostSummary & {
  content: string | PostContentBlock[]
}
