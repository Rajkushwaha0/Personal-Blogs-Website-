import { Arrow, Badge, Diagram, Flow, Mono, Node, Note, Panel, Panels } from './kit'

export function ZeroLatencyTyping() {
  return (
    <Diagram
      title="Three client states behind instant typing"
      label="The client keeps a confirmed state at server version 100 with the text Hello, one in-flight operation 101 inserting space w o waiting for an acknowledgment, and pending operations 102 to 104 inserting r, l and d. The screen shows confirmed plus in-flight plus pending, Hello world, rendered immediately while the network catches up."
    >
      <Panels cols={3}>
        <Panel title="1. Confirmed state">
          <Node title="Server version 100" tone="accent" mono>
            "Hello"
          </Node>
          <Note>Last version the server acknowledged.</Note>
        </Panel>
        <Panel title="2. In-flight (one op)" tone="warn">
          <Node title="Op 101 · insert(5, ' wo')" tone="warn" mono>
            sent · waiting for ACK
          </Node>
          <Note>Only one op travels at a time; it is transformed if others commit first.</Note>
        </Panel>
        <Panel title="3. Pending local ops">
          <div className="dg-stack">
            <Badge>Op 102 · 'r'</Badge>
            <Badge>Op 103 · 'l'</Badge>
            <Badge>Op 104 · 'd'</Badge>
          </div>
          <Note>Typed while Op 101 is in flight; sent (batched) after its ACK.</Note>
        </Panel>
      </Panels>
      <Flow>
        <Node title="What the user sees at 0 ms" tone="ok" mono>
          "Hello world"
        </Node>
        <Arrow label="= confirmed + in-flight + pending" tone="ok" />
        <Node title="ACK v101 arrives" mono>
          send ops 102–104
        </Node>
      </Flow>
    </Diagram>
  )
}

export function CollaborationStrategies() {
  return (
    <Diagram
      title="Sending documents vs sending operations"
      label="With full-document PATCH, Client A and Client B both read version 10 of Hello World; A writes Hello Beautiful World, B writes Hello Amazing World, and B's request overwrites A's, so the word Beautiful is lost. With operations, A sends insert at 6 Beautiful and B sends insert at 6 Amazing, both against version 100; the coordinator applies A first and transforms B to position 16, so both edits survive as Hello Beautiful Amazing World."
    >
      <Panels>
        <Panel title="Full-document PATCH (last write wins)" tone="danger">
          <Flow vertical>
            <Node title="Client A · read v10" mono>
              PATCH "Hello Beautiful World"
            </Node>
            <Node title="Client B · read v10" mono>
              PATCH "Hello Amazing World"
            </Node>
            <Arrow label="B arrives second and overwrites the row" tone="danger" />
            <Node title="Stored" tone="danger" mono>
              "Hello Amazing World"
            </Node>
          </Flow>
          <Note tone="danger">"Beautiful" silently disappears — the lost update problem.</Note>
        </Panel>
        <Panel title="Operations + transformation" tone="ok">
          <Flow vertical>
            <Node title="Client A · base v100" mono>
              insert(6, "Beautiful ")
            </Node>
            <Node title="Client B · base v100" mono>
              insert(6, "Amazing ")
            </Node>
            <Arrow label="coordinator applies A, transforms B: 6 → 16" tone="ok" />
            <Node title="Version 102" tone="ok" mono>
              "Hello Beautiful Amazing World"
            </Node>
          </Flow>
          <Note tone="ok">Both intents survive because the server merges changes, not snapshots.</Note>
        </Panel>
      </Panels>
    </Diagram>
  )
}

export function OtSequence() {
  return (
    <Diagram
      title="Operational Transformation, step by step"
      label="Alice and Bob both start at version 100 with Hello World. Alice's insert at 6 of Beautiful with a trailing space, length 10, reaches the server first and becomes version 101. Bob's insert at 6 of Amazing was based on version 100, so the server shifts it by 10 to position 16 and commits version 102. Both clients converge on Hello Beautiful Amazing World."
    >
      <Panels cols={3}>
        <Panel title="Alice">
          <Node title="v100" mono>
            "Hello World"
          </Node>
          <Arrow label="sends first" tone="ok" />
          <Node title="insert(6, 'Beautiful ')" tone="ok" mono>
            length = 10
          </Node>
        </Panel>
        <Panel title="Coordinator" tone="accent">
          <Node title="Commit v101" tone="accent" mono>
            "Hello Beautiful World"
          </Node>
          <Arrow label="Bob's op is based on v100" />
          <Mono>{`transform(B, A):
  A.pos (6) <= B.pos (6)
  → B.pos = 6 + 10 = 16`}</Mono>
          <Node title="Commit v102" tone="ok" mono>
            insert(16, 'Amazing ')
          </Node>
        </Panel>
        <Panel title="Bob">
          <Node title="v100" mono>
            "Hello World"
          </Node>
          <Arrow label="arrives 4 ms later" tone="warn" />
          <Node title="insert(6, 'Amazing ')" tone="warn" mono>
            base v100
          </Node>
        </Panel>
      </Panels>
      <Flow>
        <Node title="Everyone converges on v102" tone="ok" mono>
          "Hello Beautiful Amazing World"
        </Node>
      </Flow>
      <Note>
        Equal positions need a deterministic tie-break (here: the op that committed first stays left). Real
        engines use a stable key such as clientId so every replica orders ties the same way.
      </Note>
    </Diagram>
  )
}
