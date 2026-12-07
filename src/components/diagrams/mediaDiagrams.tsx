import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

export function MediaArchitecture() {
  return (
    <Diagram
      title="The full lifecycle of video.mp4"
      subtitle="50,000+ assets per day · at-least-once delivery · idempotent workers"
      label="Media pipeline lifecycle in four stages. Upload: the client gets a presigned URL, uploads directly to a private S3 quarantine prefix, content is validated, the media record is created and the object is promoted. Fan-out: an SNS topic delivers the event to an HLS queue and an enrichment queue, each with its own dead-letter queue. Processing: the HLS worker produces 240p to 1080p renditions and an m3u8 playlist; the enrichment worker extracts media info, aspect ratio, thumbnails and compression; both write back to the media document. Delivery and deletion: a CDN sync worker copies to CloudFront, Shopify, Gumlet or client CDNs through adapters; deletion is a soft delete, a 3 to 6 month retention window, then a cleanup worker deletes every copy."
    >
      <Panels cols={4}>
        <Panel title="1 · Upload">
          <Flow vertical>
            <Node title="Presigned URL">multipart for large files</Node>
            <Arrow />
            <Node title="S3 quarantine/">private, not yet trusted</Node>
            <Arrow />
            <Node title="Validate" tone="warn">
              magic bytes · ffprobe · limits
            </Node>
            <Arrow />
            <Node title="Media record" tone="accent">
              promote original
            </Node>
          </Flow>
        </Panel>
        <Panel title="2 · Fan-out">
          <Flow vertical>
            <Node title="SNS topic" tone="accent">
              media.uploaded
            </Node>
            <Arrow label="one copy per queue" />
            <div className="dg-stack">
              <Badge>SQS · hls (+ DLQ)</Badge>
              <Badge>SQS · enrichment (+ DLQ)</Badge>
            </div>
          </Flow>
        </Panel>
        <Panel title="3 · Process">
          <Flow vertical>
            <Node title="HLS worker">240p · 480p · 720p · 1080p → m3u8</Node>
            <Node title="Enrichment worker">media info · aspect ratio · thumbnails · compression</Node>
            <Arrow label="write back stage flags" />
            <Node title="Media document" tone="accent">
              single source of truth
            </Node>
          </Flow>
        </Panel>
        <Panel title="4 · Deliver & delete">
          <Flow vertical>
            <Node title="CDN sync (adapters)">CloudFront · Shopify · Gumlet · client CDN</Node>
            <Arrow />
            <Node title="Soft delete" tone="warn">
              isDeleted · 3–6 month retention
            </Node>
            <Arrow />
            <Node title="Cleanup worker" tone="danger">
              delete every copy, retry per destination
            </Node>
          </Flow>
        </Panel>
      </Panels>
      <Note>
        Every stage retries with backoff, tracks attempts, and writes deterministic keys so a repeat is a no-op.
      </Note>
    </Diagram>
  )
}

export function ParallelWorkers() {
  return (
    <Diagram
      title="One upload event, two independent branches"
      label="An SNS topic fans the upload event out to two SQS queues. The HLS queue feeds the HLS worker, which writes 240p to 1080p renditions and an m3u8 playlist. The enrichment queue feeds the enrichment worker, which extracts media info, aspect ratio, thumbnails and a compressed derivative. Each queue has its own dead-letter queue, and both workers write back to the same media document."
    >
      <Flow>
        <Node title="SNS · media.uploaded" tone="accent">
          fan-out
        </Node>
      </Flow>
      <Panels>
        <Panel title="Branch A">
          <Flow vertical>
            <Node title="SQS · hls-queue">DLQ after 3 attempts</Node>
            <Arrow />
            <Node title="HLS worker">240p → 480p → 720p → 1080p · m3u8 playlist</Node>
          </Flow>
        </Panel>
        <Panel title="Branch B">
          <Flow vertical>
            <Node title="SQS · enrichment-queue">DLQ after 3 attempts</Node>
            <Arrow />
            <Node title="Enrichment worker">media info · aspect ratio · thumbnails · compression</Node>
          </Flow>
        </Panel>
      </Panels>
      <Flow>
        <Node title="Media document" tone="ok">
          processing.hls · processing.thumbnails · processing.mediaInfo …
        </Node>
      </Flow>
      <Note>
        A single SQS message is consumed by one worker, so fan-out happens before the queues: one SNS topic, one
        queue per branch.
      </Note>
    </Diagram>
  )
}
