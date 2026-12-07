import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

export function LocalhostVsProduction() {
  return (
    <Diagram
      title="Localhost vs production"
      label="On localhost one developer streams through Node.js with about 180 MB of RAM. In production 500 web and mobile clients go through an NGINX proxy to one Node.js server; 500 sockets stay open for about 45 seconds each, RAM climbs from 200 MB to 3.8 GB, and the container is OOM killed with exit code 137."
    >
      <Panels>
        <Panel title="1. Localhost — one user" tone="ok">
          <Flow>
            <Node title="Developer">1 browser tab</Node>
            <Arrow label="SSE" />
            <Node title="Node.js" tone="ok">
              RAM ≈ 180 MB
            </Node>
            <Arrow label="tokens" />
            <Node title="LLM API">streams tokens</Node>
          </Flow>
          <Note tone="ok">One socket, fast network, nothing to buffer. The happy path.</Note>
        </Panel>
        <Panel title="2. Production — 500 concurrent users" tone="danger">
          <Flow>
            <Node title="500 clients">web + mobile, mixed networks</Node>
            <Arrow />
            <Node title="NGINX proxy" tone="warn">
              buffers chunks · read timeouts
            </Node>
            <Arrow />
            <Node title="Node.js server" tone="danger">
              500 sockets open ~45 s each
            </Node>
          </Flow>
          <div className="dg-badges">
            <Badge tone="danger">RAM 200 MB → 3.8 GB</Badge>
            <Badge tone="danger">Exit code 137 · OOM killed</Badge>
          </div>
        </Panel>
      </Panels>
    </Diagram>
  )
}

export function ProxyBuffering() {
  return (
    <Diagram
      title="The middleman problem"
      label="By default an NGINX reverse proxy holds streamed chunks in a buffer of about 4 KB, so the browser shows a spinner for around 25 seconds and then receives the whole answer at once. With the X-Accel-Buffering no header, or proxy_buffering off, each token passes straight through and the browser shows a live typewriter effect."
    >
      <Panels>
        <Panel title="Default proxy behaviour: the 25-second freeze" tone="danger">
          <Flow>
            <Node title="LLM tokens">streaming</Node>
            <Arrow label="small chunks" />
            <Node title="NGINX · buffering on" tone="danger">
              holds chunks until ~4 KB
            </Node>
            <Arrow />
            <Node title="Browser">spinner… "did my Wi-Fi die?"</Node>
          </Flow>
          <Note tone="danger">The answer arrives as one batch dump, long after the first token was generated.</Note>
        </Panel>
        <Panel title="Fix: X-Accel-Buffering: no" tone="ok">
          <Flow>
            <Node title="LLM tokens">streaming</Node>
            <Arrow label="small chunks" tone="ok" />
            <Node title="NGINX · buffering off" tone="ok">
              passes each chunk through
            </Node>
            <Arrow tone="ok" />
            <Node title="Browser">live typewriter effect</Node>
          </Flow>
          <Note tone="ok">Each token reaches the screen as soon as it is produced.</Note>
        </Panel>
      </Panels>
    </Diagram>
  )
}

export function BackpressureFlow() {
  return (
    <Diagram
      title="The firehose and the straw"
      label="Without backpressure, the LLM produces 80 tokens per second, Node.js keeps calling res.write even when it returns false, and the overflow piles up in Node's own writable buffer inside the process heap while a slow 3G client reads 10 tokens per second. With backpressure, Node pauses pulling tokens when write returns false and resumes on the drain event, so the buffer stays bounded and memory stays flat."
    >
      <Panels cols={2}>
        <Panel title="1. Blind piping" tone="danger">
          <Flow vertical>
            <Node title="LLM stream">80 tokens/s</Node>
            <Arrow label="res.write() returns false — ignored" tone="danger" />
            <Node title="Node.js writable buffer" tone="danger">
              lives in the process heap · grows without limit
            </Node>
            <Arrow label="kernel socket buffer is fixed-size" />
            <Node title="Phone on 3G">reads 10 tokens/s</Node>
          </Flow>
          <Note tone="danger">
            The overflow is queued in user-space memory, one queue per slow socket. Multiply by hundreds of
            sockets and the heap only grows.
          </Note>
        </Panel>
        <Panel title="2. Backpressure" tone="ok">
          <Flow vertical>
            <Node title="LLM stream">pulled only when there is room</Node>
            <Arrow label="write() === false → await 'drain'" tone="ok" />
            <Node title="Node.js writable buffer" tone="ok">
              capped near highWaterMark (~16 KB)
            </Node>
            <Arrow label="'drain' → resume pulling" tone="ok" />
            <Node title="Phone on 3G">reads at its own pace</Node>
          </Flow>
          <Note tone="ok">The producer slows to the consumer. Memory stays flat at ~180 MB.</Note>
        </Panel>
      </Panels>
    </Diagram>
  )
}
