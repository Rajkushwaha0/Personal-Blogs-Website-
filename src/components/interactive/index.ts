import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { DemoId } from '../../types/post'
import '../../styles/demos.css'

export const demoRegistry: Record<DemoId, LazyExoticComponent<ComponentType>> = {
  'dag-counter': lazy(() => import('./DagCounterDemo')),
  'llm-backpressure': lazy(() => import('./BackpressureDemo')),
  'fair-scheduler': lazy(() => import('./FairSchedulerDemo')),
  'ot-playground': lazy(() => import('./OtPlaygroundDemo')),
  'log-explorer': lazy(() => import('./LogExplorerDemo')),
  'media-stage-walker': lazy(() => import('./MediaStageWalkerDemo')),
  'ttfv-compare': lazy(() => import('./TtfvCompareDemo')),
  'proxy-buffer': lazy(() => import('./ProxyBufferDemo')),
  'lease-expiry': lazy(() => import('./LeaseExpiryDemo')),
  'permission-revoke': lazy(() => import('./PermissionRevokeDemo')),
}
