import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { DemoId } from '../../types/post'
import '../../styles/demos.css'

type DemoModule = { default: ComponentType }
type DemoLoader = () => Promise<DemoModule>

const demoLoaders: Record<DemoId, DemoLoader> = {
  'dag-counter': () => import('./DagCounterDemo'),
  'llm-backpressure': () => import('./BackpressureDemo'),
  'fair-scheduler': () => import('./FairSchedulerDemo'),
  'ot-playground': () => import('./OtPlaygroundDemo'),
  'log-explorer': () => import('./LogExplorerDemo'),
  'media-stage-walker': () => import('./MediaStageWalkerDemo'),
  'ttfv-compare': () => import('./TtfvCompareDemo'),
  'proxy-buffer': () => import('./ProxyBufferDemo'),
  'lease-expiry': () => import('./LeaseExpiryDemo'),
  'permission-revoke': () => import('./PermissionRevokeDemo'),
  'notification-pipeline': () => import('./NotificationPipelineDemo'),
  'otp-pipeline': () => import('./OtpPipelineDemo'),
  'shortener-lab': () => import('./ShortenerLabDemo'),
}

export const demoRegistry: Record<DemoId, LazyExoticComponent<ComponentType>> = {
  'dag-counter': lazy(demoLoaders['dag-counter']),
  'llm-backpressure': lazy(demoLoaders['llm-backpressure']),
  'fair-scheduler': lazy(demoLoaders['fair-scheduler']),
  'ot-playground': lazy(demoLoaders['ot-playground']),
  'log-explorer': lazy(demoLoaders['log-explorer']),
  'media-stage-walker': lazy(demoLoaders['media-stage-walker']),
  'ttfv-compare': lazy(demoLoaders['ttfv-compare']),
  'proxy-buffer': lazy(demoLoaders['proxy-buffer']),
  'lease-expiry': lazy(demoLoaders['lease-expiry']),
  'permission-revoke': lazy(demoLoaders['permission-revoke']),
  'notification-pipeline': lazy(demoLoaders['notification-pipeline']),
  'otp-pipeline': lazy(demoLoaders['otp-pipeline']),
  'shortener-lab': lazy(demoLoaders['shortener-lab']),
}

/** Warm a demo JS chunk (no React render). New deploys get new hashed filenames. */
export function prefetchDemo(id: DemoId): Promise<unknown> {
  return demoLoaders[id]()
}
