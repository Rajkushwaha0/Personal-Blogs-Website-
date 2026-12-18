import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { DiagramId } from '../../types/post'
import '../../styles/diagrams.css'

type Loader = () => Promise<Record<string, ComponentType>>

function pick(load: Loader, name: string): LazyExoticComponent<ComponentType> {
  return lazy(() => load().then((mod) => ({ default: mod[name] })))
}

const llm: Loader = () => import('./llmDiagrams')
const docs: Loader = () => import('./docsDiagrams')
const dag: Loader = () => import('./dagDiagrams')
const logging: Loader = () => import('./loggingDiagrams')
const media: Loader = () => import('./mediaDiagrams')
const users: Loader = () => import('./usersDiagrams')
const notif: Loader = () => import('./notificationDiagrams')
const otp: Loader = () => import('./otpDiagrams')
const shortener: Loader = () => import('./shortenerDiagrams')

/** Chunk loader per diagram id — shared chunks load once per session. */
const diagramChunkById: Record<DiagramId, Loader> = {
  'llm-localhost-vs-production': llm,
  'llm-proxy-buffering': llm,
  'llm-backpressure-flow': llm,
  'docs-zero-latency-typing': docs,
  'docs-collaboration-strategies': docs,
  'docs-ot-sequence': docs,
  'dag-failure-timeline': dag,
  'dag-failure-recovery': dag,
  'log-incident': logging,
  'log-unstructured-vs-structured': logging,
  'log-request-lifecycle': logging,
  'media-architecture': media,
  'media-parallel-workers': media,
  'users-burst-90': users,
  'notif-architecture': notif,
  'notif-outbox-lifecycle': notif,
  'notif-priority-lanes': notif,
  'notif-failure-matrix': notif,
  'otp-architecture': otp,
  'otp-request-flow': otp,
  'otp-verify-race': otp,
  'otp-redis-keys': otp,
  'shortener-hash-collision': shortener,
  'shortener-create-flow': shortener,
  'shortener-redirect-flow': shortener,
  'shortener-architecture': shortener,
}

export const diagramRegistry: Record<DiagramId, LazyExoticComponent<ComponentType>> = {
  'llm-localhost-vs-production': pick(llm, 'LocalhostVsProduction'),
  'llm-proxy-buffering': pick(llm, 'ProxyBuffering'),
  'llm-backpressure-flow': pick(llm, 'BackpressureFlow'),
  'docs-zero-latency-typing': pick(docs, 'ZeroLatencyTyping'),
  'docs-collaboration-strategies': pick(docs, 'CollaborationStrategies'),
  'docs-ot-sequence': pick(docs, 'OtSequence'),
  'dag-failure-timeline': pick(dag, 'FailureTimeline'),
  'dag-failure-recovery': pick(dag, 'FailureRecovery'),
  'log-incident': pick(logging, 'IncidentWhatHappened'),
  'log-unstructured-vs-structured': pick(logging, 'UnstructuredVsStructured'),
  'log-request-lifecycle': pick(logging, 'RequestLifecycle'),
  'media-architecture': pick(media, 'MediaArchitecture'),
  'media-parallel-workers': pick(media, 'ParallelWorkers'),
  'users-burst-90': pick(users, 'UsersBurst90'),
  'notif-architecture': pick(notif, 'NotifArchitecture'),
  'notif-outbox-lifecycle': pick(notif, 'NotifOutboxLifecycle'),
  'notif-priority-lanes': pick(notif, 'NotifPriorityLanes'),
  'notif-failure-matrix': pick(notif, 'NotifFailureMatrix'),
  'otp-architecture': pick(otp, 'OtpArchitecture'),
  'otp-request-flow': pick(otp, 'OtpRequestFlow'),
  'otp-verify-race': pick(otp, 'OtpVerifyRace'),
  'otp-redis-keys': pick(otp, 'OtpRedisKeys'),
  'shortener-hash-collision': pick(shortener, 'ShortenerHashCollision'),
  'shortener-create-flow': pick(shortener, 'ShortenerCreateFlow'),
  'shortener-redirect-flow': pick(shortener, 'ShortenerRedirectFlow'),
  'shortener-architecture': pick(shortener, 'ShortenerArchitecture'),
}

/** Warm the JS chunk for a diagram (no React render). Safe across deploys: Vite hashes change. */
export function prefetchDiagram(id: DiagramId): Promise<unknown> {
  return diagramChunkById[id]()
}
