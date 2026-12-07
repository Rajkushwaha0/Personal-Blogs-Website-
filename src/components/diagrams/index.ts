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
}
