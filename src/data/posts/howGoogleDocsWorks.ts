import type { Post } from '../../types/post'

const img = 'blog/how-google-docs-works-real-time-collaboration'

export const howGoogleDocsWorksPost: Post = {
  slug: 'how-google-docs-works-real-time-collaboration',
  title: 'How Real-Time Collaboration Works: Designing a Google Docs-Style Editor',
  date: '2026-09-17',
  excerpt:
    'Two users edit the same paragraph at the same millisecond. One deletes it, another formats it, and an admin revokes permissions mid-keystroke. Here is how real-time collaborative editors achieve instant responsiveness and consistent convergence without losing data.',
  status: 'published',
  tags: ['system-design', 'architecture', 'distributed-systems', 'websockets', 'database'],
  content: [
    {
      type: 'paragraph',
      text: 'Two users open the same document at 9:00 AM.',
    },
    {
      type: 'paragraph',
      text: 'Both see version 100 on their screens. Within the exact same second, Alice inserts a sentence at the top. Bob deletes the second paragraph. Charlie fixes a typo in the title. David goes through a subway tunnel, stays offline for 30 seconds, and reconnects with five uncommitted edits. Meanwhile, the document owner clicks a button to revoke Emma’s editing access while she is in the middle of typing a word.',
    },
    {
      type: 'paragraph',
      text: 'All of this happens simultaneously. There is no pause button, no lock on the screen, and no loading spinner blocking their keyboards.',
    },
    {
      type: 'paragraph',
      text: 'Yet, a fraction of a second later, every single person in the room sees an identical, fully consistent document without any corrupted text or lost work.',
    },
    {
      type: 'callout',
      title: 'The Central Question',
      text: 'How can thousands of independent web clients modify one shared document simultaneously without constantly overwriting each other, corrupting memory, or waiting on network round trips? The trick is that the system does not treat every user’s screen as a competing version of the document. It treats every user’s action as a change that must be incorporated into a shared history.',
    },
    {
      type: 'paragraph',
      text: 'If you ask a junior engineer how Google Docs works, the answer is almost always: "It uses WebSockets." But WebSockets only explain how bytes fly through a network wire. They do not explain how two conflicting thoughts typed on opposite sides of the globe merge into a single truth.',
    },
    {
      type: 'paragraph',
      text: 'Whether you are preparing for a system design interview or building your own collaborative canvas, this article breaks down the distributed architecture, data structures, and failure recoveries that make real-time collaboration possible.',
    },

    {
      type: 'heading',
      text: '1. Why normal CRUD completely breaks',
    },
    {
      type: 'paragraph',
      text: 'To understand why collaborative editing is difficult, you must first understand why standard web architecture fails. In traditional web applications, data is managed using CRUD (Create, Read, Update, Delete) over standard REST APIs.',
    },
    {
      type: 'paragraph',
      text: 'Imagine a document sitting in your database at Version 10 with the text:',
    },
    {
      type: 'code',
      code: 'Hello World',
      language: 'text',
      caption: 'Initial document state at Version 10',
    },
    {
      type: 'paragraph',
      text: 'Alice and Bob both fetch the document. Both of their browsers read Version 10. Then both decide to add an adjective at the exact same moment:',
    },
    {
      type: 'list',
      items: [
        'Alice types: "Hello Beautiful World"',
        'Bob types: "Hello Amazing World"',
      ],
    },
    {
      type: 'paragraph',
      text: 'Under traditional REST architecture, both browsers send an HTTP PATCH request containing their updated document:',
    },
    {
      type: 'code',
      code: `// Alice sends:
PATCH /api/documents/123
{ "content": "Hello Beautiful World", "baseVersion": 10 }

// Bob sends:
PATCH /api/documents/123
{ "content": "Hello Amazing World", "baseVersion": 10 }`,
      language: 'json',
      caption: 'The naive REST approach: sending entire updated strings',
    },
    {
      type: 'paragraph',
      text: 'To understand how systems handle this, it helps to distinguish three distinct levels of concurrency control:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Naive CRUD (Last Write Wins): Alice’s request arrives first and updates the text. Milliseconds later, Bob’s request arrives and overwrites the entire row. Alice’s word "Beautiful" vanishes silently. This is the classic lost update problem.',
        'Optimistic Concurrency Control (Version Checks): Bob’s request sends baseVersion: 10. Because Alice already incremented the version to 11, the database rejects Bob with an HTTP 409 Conflict. This prevents silent overwrites, but forces Bob to refresh and lose his uncommitted edit. In an active document with 10 people typing, every single keystroke triggers conflict errors.',
        'Collaborative Editing (Operation-Level Reconciliation): Instead of submitting entire document strings, clients submit granular mutations. The server reconciles these concurrent changes so that both Alice’s and Bob’s edits survive cleanly.',
      ],
    },
    {
      type: 'diagram',
      id: 'docs-collaboration-strategies',
      caption:
        'Standard REST treats documents as static states, causing silent overwrites. Collaborative engines treat documents as a continuous stream of atomic mutations.',
    },
    {
      type: 'paragraph',
      text: 'This leads to the first major architectural shift: Instead of sending the new document, you must send what happened to the document.',
    },

    {
      type: 'heading',
      text: '2. The fundamental abstraction: Operations',
    },
    {
      type: 'paragraph',
      text: 'When you type the letter "B" into a collaborative editor, your computer does not send the whole paragraph across the wire. Instead, it generates a tiny, structured payload describing a single mutation. In distributed systems, this is called an Operation.',
    },
    {
      type: 'paragraph',
      text: 'A text editor might represent these operations as character insertions, deletions, formatting changes, structural updates, and other editor-specific mutations.',
    },
    {
      type: 'paragraph',
      text: 'When Alice adds the word "Beautiful " to "Hello World", her client generates an operation that looks conceptually like this:',
    },
    {
      type: 'code',
      code: `{
  "type": "insert",
  "position": 6,
  "text": "Beautiful ",
  "baseVersion": 100,
  "operationId": "clientA:981",
  "userId": "user_alice"
}`,
      language: 'json',
      caption: 'An atomic Operation payload describing intent relative to a known base version',
    },
    {
      type: 'paragraph',
      text: 'Notice the difference in intent. Alice is no longer asserting: "Here is what the document looks like." She is stating: "I was looking at Version 100, and at position 6, I inserted these characters."',
    },
    {
      type: 'callout',
      title: 'The Key Mental Model',
      text: 'A collaborative document is not merely a blob of text. It is a baseline state plus a history of changes that produced that state. This formulation forms the foundation for synchronization, reconnection, revision history, conflict resolution, periodic snapshots, auditing, and collaborative undo/redo.',
    },
    {
      type: 'code',
      code: `Document(Version N) = Snapshot + Operations(snapshotVersion + 1 ... N)`,
      language: 'text',
      caption: 'The fundamental formula of collaborative document storage',
    },

    {
      type: 'heading',
      text: '3. The transport layer: Why WebSockets are not collaboration',
    },
    {
      type: 'paragraph',
      text: 'Once we understand operations, we need a way to transport them between browsers and servers. This is where persistent connections like WebSockets enter.',
    },
    {
      type: 'paragraph',
      text: 'In traditional HTTP polling, a browser would ask the server every second: "Any new edits?" This introduces high latency, wastes server CPU on empty HTTP handshakes, and causes keystrokes to stutter across screens.',
    },
    {
      type: 'paragraph',
      text: 'A WebSocket opens a persistent, bidirectional TCP connection. Once established, the connection allows both sides to send messages without repeatedly creating new HTTP request/response cycles.',
    },
    {
      type: 'paragraph',
      text: 'However, a WebSocket does not magically produce low latency by itself. End-to-end latency still depends on network round-trip time (RTT), geographic distance, packet congestion, server queueing, and client rendering performance.',
    },
    {
      type: 'callout',
      title: 'The Common Interview Mistake',
      text: 'WebSockets tell you how changes travel. They do not tell you how concurrent changes are reconciled. A WebSocket is just a network pipe; if two contradictory operations travel down that pipe at the same time, the pipe does nothing to prevent them from corrupting the document.',
    },

    {
      type: 'heading',
      text: '4. The lifecycle of joining a document room',
    },
    {
      type: 'paragraph',
      text: 'Let us trace step-by-step what happens when a user opens a collaborative document in their browser:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Initial HTTP Fetch: The browser issues an authenticated GET /documents/123 to the Document API.',
        'Snapshot Retrieval: The server loads the latest checkpoint snapshot of the document (say, Version 100) along with any recent operations from storage.',
        'Local Client Initialization: The browser parses Version 100 and renders "Hello World" into the editor DOM. The client initializes its local tracking: confirmedServerVersion = 100, pendingOperations = [].',
        'Upgrade to WebSocket: The browser establishes a persistent WebSocket connection to the Collaboration Gateway and sends a join payload: JOIN { documentId: "123", baseVersion: 100 }.',
        'Room Registration: The gateway registers this connection into a logical entity called the Document Room.',
      ],
    },
    {
      type: 'paragraph',
      text: 'When Bob opens the same document a moment later, he follows an identical lifecycle. Now both Alice and Bob are registered participants in the Document Room for document-123, both synchronized to base Version 100.',
    },

    {
      type: 'heading',
      text: '5. The Document Room: Authoritative ordering and gateway routing',
    },
    {
      type: 'paragraph',
      text: 'In distributed systems, you cannot allow clients to unilaterally decide the final ordering of events. If Alice’s computer thinks her edit came first, but Bob’s computer thinks his edit came first, their documents will diverge permanently.',
    },
    {
      type: 'paragraph',
      text: 'The server must act as the ultimate ordering authority. But how does this scale across a fleet of servers?',
    },
    {
      type: 'callout',
      title: 'Critical Distinction: Gateway ≠ Coordinator',
      text: 'The WebSocket gateway holding the user’s physical TCP connection does not have to be the server owning the document’s ordering state. Alice can connect to Gateway 1 in Virginia, and Bob can connect to Gateway 8 in Frankfurt. Both gateways route their operations to the specific Document Coordinator responsible for document-123.',
    },
    {
      type: 'paragraph',
      text: 'Documents are partitioned across coordinator nodes by documentId, using a consistent-hash ring (or an explicit shard map) so that every operation for a document lands on the same coordinator:',
    },
    {
      type: 'code',
      code: `// Each coordinator node owns many points ("virtual nodes") on a hash ring.
// A document belongs to the first node clockwise from hash(documentId).
coordinatorNode = ring.lookup(hash(documentId))

// Adding or removing one node only moves the documents between it and its
// neighbour on the ring, roughly 1/N of all documents.`,
      language: 'text',
      caption: 'Consistent routing ensures all mutations for a specific document reach the same logical coordinator',
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Why not hash(documentId) % shards?',
      text: 'Plain modulo hashing looks simpler, but changing the shard count from N to N+1 changes the answer for almost every document: roughly N out of every N+1 documents would move to a different coordinator at once. A consistent-hash ring, or a shard map stored in a coordination service, moves only a small slice of documents when you scale.',
    },
    {
      type: 'paragraph',
      text: 'The Document Coordinator establishes a single authoritative serialization order for accepted operations (Op 101, Op 102, Op 103). This monotonically increasing sequence is the authoritative ordered history of the document.',
    },

    {
      type: 'heading',
      text: '6. The first collision: What is Operational Transformation (OT)?',
    },
    {
      type: 'paragraph',
      text: 'Now let us watch what happens when Alice and Bob type at the exact same moment. Both start at Version 100 with the text "Hello World".',
    },
    {
      type: 'list',
      items: [
        'Alice types: INSERT(position=6, text="Beautiful ", baseVersion=100)',
        'Bob types: INSERT(position=6, text="Amazing ", baseVersion=100)',
      ],
    },
    {
      type: 'paragraph',
      text: 'Alice’s packet reaches the coordinator first. Since Alice’s baseVersion (100) matches the current server version (100), it applies cleanly. The document updates to "Hello Beautiful World", and the server version becomes 101.',
    },
    {
      type: 'paragraph',
      text: 'Four milliseconds later, Bob’s operation arrives: INSERT(position=6, text="Amazing ", baseVersion=100).',
    },
    {
      type: 'paragraph',
      text: 'The server detects a version mismatch. Bob created his edit against Version 100, but the document is already at Version 101. If the server naively inserts at position 6, it will slice right into the middle of Alice’s new word "Beautiful"!',
    },
    {
      type: 'paragraph',
      text: 'This is the exact problem that Operational Transformation (OT) was designed to solve.',
    },
    {
      type: 'diagram',
      id: 'docs-ot-sequence',
      caption:
        'Operational Transformation (OT): The server transforms Bob’s operation against Alice’s committed operation, shifting Bob’s insertion index from 6 to 16.',
    },
    {
      type: 'paragraph',
      text: 'Operational Transformation (OT) does not merge text strings. It transforms operations so they can be applied to a document that has moved ahead.',
    },
    {
      type: 'paragraph',
      text: 'Notice one more detail: both operations insert at exactly position 6. When two inserts land on the same index, the algorithm needs a deterministic rule for which one goes first, otherwise two replicas could order them differently and diverge. Real engines break the tie with a stable key such as the client id, and Edge Case B below shows how.',
    },
    {
      type: 'paragraph',
      text: 'The coordinator inspects the history: "What happened between Bob’s baseVersion (100) and the current server version (101)?" The answer is: Alice inserted 10 characters ("Beautiful ") starting at index 6. Because Alice inserted text at or before Bob’s target index, Bob’s target index is shifted forward by 10 positions:',
    },
    {
      type: 'code',
      code: `originalIndex (6) + lengthOfAliceInsert (10) = newIndex (16)`,
      language: 'text',
      caption: 'Index shifting: transforming Bob’s operation against Alice’s mutation',
    },
    {
      type: 'paragraph',
      text: 'Bob’s operation is transformed into: INSERT(position=16, text="Amazing ", baseVersion=101). The server applies it, advances the document to Version 102, and broadcasts the transformed operation. The text cleanly becomes: "Hello Beautiful Amazing World". Both changes survive.',
    },
    {
      type: 'interactive',
      id: 'ot-playground',
      caption:
        'Start with “Both type same spot”, flip who arrives first, then compare the transformed result with the broken naive one.',
    },
    {
      type: 'callout',
      title: 'Beyond Simple Index Shifting',
      text: 'Index shifting is only the simplest example of transformation. Real OT algorithms define rigorous transformation rules for all pairs of concurrent mutations: insert-vs-insert, insert-vs-delete, delete-vs-delete, and formatting operations. Furthermore, real editors cannot casually assume that one visible character equals one byte or one JavaScript string index; Unicode code points, surrogate pairs, and grapheme clusters complicate position handling.',
    },

    {
      type: 'heading',
      text: '7. Operational Transformation (OT) vs Conflict-free Replicated Data Types (CRDT)',
    },
    {
      type: 'paragraph',
      text: 'In modern system design discussions, you will frequently hear two major algorithmic paradigms compared: Operational Transformation (OT) and Conflict-free Replicated Data Types (CRDT).',
    },
    {
      type: 'table',
      headers: [
        'Dimension',
        'Operational Transformation (OT)',
        'Conflict-free Replicated Data Types (CRDT)',
      ],
      rows: [
        [
          'Core Idea',
          'Transforms concurrent operations so they remain applicable to the current state.',
          'Represents replicated state so concurrent updates can be merged deterministically.',
        ],
        [
          'Coordination',
          'Often used with a central server/ordering point.',
          'Can work without a single mutation authority, although many production systems still use servers.',
        ],
        [
          'State Model',
          'Usually operation-oriented.',
          'Usually state/data-structure-oriented.',
        ],
        [
          'Offline Collaboration',
          'Possible, but requires reconciliation machinery.',
          'Often a strong fit for disconnected replicas.',
        ],
        [
          'Metadata',
          'Can be relatively compact depending on implementation.',
          'Can require substantial metadata depending on data type and design.',
        ],
        [
          'Main Complexity',
          'Transformation correctness and rule combinations.',
          'Merge semantics, identity, metadata, and garbage collection.',
        ],
        [
          'Production Advice',
          'Use a mature implementation.',
          'Use a mature implementation.',
        ],
      ],
      caption: 'Defensible architectural comparison: Operational Transformation (OT) versus CRDTs',
    },
    {
      type: 'paragraph',
      text: 'A correctly designed CRDT provides convergence guarantees under its defined mathematical assumptions. Rather than debating theoretical purity, modern engineering teams focus on practical trade-offs: memory footprint, network payload size, garbage collection of deleted tombstones, and operational complexity.',
    },
    {
      type: 'callout',
      title: 'Rule of Thumb for Real Projects',
      text: 'Never try to write an Operational Transformation (OT) or Conflict-free Replicated Data Type (CRDT) engine from scratch for a production system. Real text engines must handle complex tree hierarchies, tables, undo/redo stacks, and formatting spans. Always adopt a battle-tested engine (such as Yjs, Automerge, or ShareDB).',
    },

    {
      type: 'heading',
      text: '8. Real-world edge cases: Syntactic convergence vs. Semantic correctness',
    },
    {
      type: 'paragraph',
      text: 'Handling two inserts in "Hello World" is easy. Real collaborative editing engines earn their keep in complex edge cases.',
    },

    {
      type: 'heading',
      text: 'Edge Case A: Same paragraph, different locations',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Consider the sentence: "The cat sat on the mat." (Version 100).',
    },
    {
      type: 'list',
      items: [
        'Alice inserts "black " at index 4: "The black cat sat on the mat."',
        'Bob inserts "quietly " at index 8: "The cat quietly sat on the mat."',
      ],
    },
    {
      type: 'paragraph',
      text: 'Alice’s edit commits at Version 101. When Bob’s edit arrives at the coordinator, Bob’s target index (8) is greater than Alice’s insertion index (4). The engine automatically shifts Bob’s target forward by the length of "black " (6 characters): 8 + 6 = 14. The final text converges deterministically on both screens to: "The black cat quietly sat on the mat."',
    },

    {
      type: 'heading',
      text: 'Edge Case B: Two users typing at the exact same index',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'What happens if the text is "ABC" and Alice types "X" at index 1 while Bob types "Y" at index 1? Does the final word become "AXBC" or "AYBC"?',
    },
    {
      type: 'paragraph',
      text: 'Wall-clock timestamps cannot be used to break ties. In distributed systems, machine clocks drift by milliseconds, NTP adjustments cause non-monotonic jumps, and network jitter makes arrival timestamps unreliable.',
    },
    {
      type: 'paragraph',
      text: 'Instead, the collaboration engine uses a deterministic logical tie-breaker. For instance, each operation carries a unique tuple:',
    },
    {
      type: 'code',
      code: `tieBreakerKey = (clientId, sequenceNumber)`,
      language: 'text',
      caption: 'Deterministic tie-breaking key guarantees identical ordering across all replicas',
    },
    {
      type: 'paragraph',
      text: 'If Alice’s clientId is "client_A" and Bob’s is "client_B", the algorithm lexicographically orders "client_A" before "client_B". Every single client on the planet will place "X" before "Y", resulting in "AXYBC". Convergence is guaranteed.',
    },

    {
      type: 'heading',
      text: 'Edge Case C: Delete vs. Edit semantic conflicts',
      level: 3,
    },
    {
      type: 'paragraph',
      text: 'Suppose Paragraph 2 is 100 characters long. Alice is actively typing a new sentence inside Paragraph 2. At the exact same time, Bob highlights the entire paragraph and hits Backspace.',
    },
    {
      type: 'callout',
      title: 'Syntactic Convergence vs. Semantic Correctness',
      text: 'Syntactic Convergence asks: Can all replicas reach the exact same state without corrupting the document parser? (Yes, the algorithm handles index math cleanly). Semantic Correctness asks: Did the resulting state match what the human users intended? Distributed systems can solve convergence. They cannot automatically solve human intent.',
    },
    {
      type: 'paragraph',
      text: 'Depending on the editor’s data model and product semantics, the system may enforce different policies:',
    },
    {
      type: 'list',
      items: [
        'Delete Wins Policy: If Bob’s delete covers the character range where Alice inserted text, Alice’s insertion is swallowed (transformed into a no-op). The paragraph disappears cleanly.',
        'Preserve Content Policy: Alice’s inserted text survives and is anchored to the nearest surviving boundary (e.g., appended to the preceding paragraph), ensuring no typed words are silently lost.',
      ],
    },

    {
      type: 'heading',
      text: '9. Cursors, comments, and stable identity',
    },
    {
      type: 'paragraph',
      text: 'Collaborative editing does not stop at text. The visual references pointing into the document must also survive concurrent edits.',
    },
    {
      type: 'paragraph',
      text: 'Imagine your cursor is sitting right before the word "World" in "Hello |World" at character index 6. Your friend types "Beautiful " at the beginning of the sentence. If your cursor stays at index 6, your cursor will suddenly jump backwards into the middle of their new word!',
    },
    {
      type: 'paragraph',
      text: 'Because of this, every collaborator’s cursor position and selection range must be transformed through incoming document operations just like text operations.',
    },
    {
      type: 'callout',
      title: 'Position ≠ Identity',
      text: 'A numeric position like position = 120 is fragile. If someone adds a single line at the top of the file, every position number in the document shifts. Advanced collaborative editors assign stable unique IDs to structural elements (e.g., paragraphId = "p-82", textNodeId = "n-392"). Comments, bookmarks, annotations, and collaborator selections anchor to stable IDs rather than raw character offsets.',
    },
    {
      type: 'paragraph',
      text: 'If text referenced by a comment is edited, the comment anchor slides naturally with the text node. If the referenced text is deleted entirely, the system marks the comment as "orphaned" or "context deleted" rather than corrupting the document.',
    },

    {
      type: 'heading',
      text: '10. Why typing feels instantaneous: Optimistic local execution',
    },
    {
      type: 'paragraph',
      text: 'If your keyboard had to wait for a network round trip to a remote data center before displaying each letter, typing would feel sluggish and unresponsive. At an 80ms ping, typing 60 words per minute would cause jarring visual lag.',
    },
    {
      type: 'paragraph',
      text: 'Collaborative editors achieve immediate local response using Optimistic Local Execution.',
    },
    {
      type: 'diagram',
      id: 'docs-zero-latency-typing',
      caption:
        'The 3-State Client Machine: Keystrokes render locally at 0ms. Network latency and acknowledgment occur completely in the background.',
    },
    {
      type: 'paragraph',
      text: 'The client editor maintains three distinct states at all times:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Confirmed State: The last official document version acknowledged by the server (e.g., serverVersion = 100).',
        'In-Flight Operations: The single operation packet currently traveling across the network waiting for an acknowledgment (e.g., Op 101).',
        'Pending Local Operations: Keystrokes the user typed while waiting for the in-flight operation to be acknowledged (e.g., Op 102, Op 103, Op 104).',
      ],
    },
    {
      type: 'paragraph',
      text: 'The visible document rendered on the screen is effectively the Confirmed State plus the client’s unacknowledged local operations, reconciled with any incoming remote operations. The user never waits for the network.',
    },

    {
      type: 'heading',
      text: '11. Handling subway disconnects and catching up',
    },
    {
      type: 'paragraph',
      text: 'What happens when a user enters a subway tunnel, loses connectivity for 30 seconds, and continues typing?',
    },
    {
      type: 'paragraph',
      text: 'The browser does not lock up. It simply pauses network transmissions and accumulates keystrokes into its local pending queue. On the user’s screen, all edits render seamlessly.',
    },
    {
      type: 'paragraph',
      text: 'When the train exits the tunnel and connectivity is restored, the client executes a structured catch-up flow:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Handshake: The client sends a reconnection packet specifying its last confirmed server version: RESUME { docId: "123", lastConfirmedVersion: 102 }.',
        'Catch-Up Delta: The server inspects its history. Other collaborators advanced the document to Version 115 while David was offline. The server streams operations 103 through 115 down to the client.',
        'Local Reconciliation: The client transforms its local pending operations against the 12 missed server operations.',
        'Submit Reconciled Edits: The client submits its reconciled operations to the server, which applies them cleanly at the current head of the document.',
      ],
    },

    {
      type: 'heading',
      text: '12. Why you need both an operation log and periodic snapshots',
    },
    {
      type: 'paragraph',
      text: 'If a document has been edited continuously for three years, it might accumulate over 2,000,000 operations. If a new user opens that document, you cannot make their browser download and replay 2,000,000 individual keystroke mutations.',
    },
    {
      type: 'paragraph',
      text: 'This is why production collaborative systems use a Log + Checkpoint storage pattern:',
    },
    {
      type: 'list',
      items: [
        'Append-Only Operation Log: An immutable record storing every accepted operation (Op 1001, Op 1002, etc.). This plays a write-ahead log-like role for durability and auditing.',
        'Periodic Snapshots: Periodically (e.g., every 100 or 500 operations), the current state is compacted into a full document snapshot stored in object storage (e.g., AWS S3 or Google Cloud Storage) or a document database.',
      ],
    },
    {
      type: 'paragraph',
      text: 'When a new user opens the document, the server loads Snapshot Version 1000, fetches only the subsequent operations (1001 through 1042) from the log, and sends them to the client. Initial page load remains fast regardless of document age.',
    },

    {
      type: 'heading',
      text: '13. How does it know who is editing? Durable identity vs. Ephemeral presence',
    },
    {
      type: 'paragraph',
      text: 'When you look at the top-right corner of a document and see colorful avatars, or when you see "Raj is typing..." with a colored flag moving across the page, that information does not touch the document database.',
    },
    {
      type: 'paragraph',
      text: 'In production system design, you must strictly separate durable identity from ephemeral presence:',
    },
    {
      type: 'table',
      headers: ['Dimension', 'Durable Identity & Document State', 'Ephemeral Presence State'],
      rows: [
        [
          'Data Content',
          'Text mutations, formatting, comments, userId, displayName, avatar.',
          'Connection status, cursor offset, selection range, typing indicator.',
        ],
        [
          'Storage Destination',
          'Durable Database (Postgres, Spanner, DynamoDB) + Snapshot Object Storage.',
          'Ephemeral layer: Gateway memory, Redis, or in-memory pub/sub cluster.',
        ],
        [
          'Delivery Guarantee',
          'Strictly ordered, lossless, guaranteed delivery.',
          'Lossy, latest-value-wins. Dropping a cursor update causes zero data loss.',
        ],
        [
          'Persistence Lifetime',
          'Permanent (stored forever in revision history).',
          'Expires in 10 to 15 seconds if heartbeats stop.',
        ],
      ],
      caption: 'Separating permanent document mutations and identity from disposable presence state',
    },
    {
      type: 'paragraph',
      text: 'Presence information is managed using Ephemeral Heartbeat Leases. When connected, the client sends a heartbeat every 5 seconds. If a user slams their laptop shut, no disconnect message is sent. The server does not wait forever: the lease expires because heartbeats stopped, and the server automatically broadcasts a USER_LEFT event to remove their cursor from all screens.',
    },

    {
      type: 'heading',
      text: '14. The hardest edge case: Access revoked while actively typing',
    },
    {
      type: 'paragraph',
      text: 'Imagine Alice is actively typing confidential text. The document owner suddenly opens the Share modal and clicks "Remove Access" on Alice.',
    },
    {
      type: 'paragraph',
      text: 'What happens to the keystrokes Alice has already typed that are currently flying across the network wire?',
    },
    {
      type: 'callout',
      title: 'The Core Security Principle',
      text: 'Authorization must be enforced at the authoritative mutation boundary. Never rely solely on authentication verified when the WebSocket first connected. If you do, a demoted or evicted user could continue modifying the document for hours as long as their TCP socket remains open.',
    },
    {
      type: 'code',
      code: `Alice's Browser             WebSocket Gateway           Document Coordinator       Permission Service
      │                             │                             │                        │
      │─── (1) Types Op #104 ──────►│                             │                        │
      │    [In-flight in wire]      │                             │                        │
      │                             │                             │◄── (2) Revoke Alice ───│
      │                             │                             │    [User demoted]      │
      │                             │─── (3) Forwards Op #104 ───►│                        │
      │                             │                             │─── (4) Check Perms ───┐
      │                             │                             │    [OP_REJECTED]      │
      │                             │◄── (5) EVICT_CLIENT ────────│◄──────────────────────┘
      │◄── (6) Close Socket ────────│
      │    [Show Access Revoked]    │`,
      language: 'text',
      caption: 'The race condition: an in-flight operation arriving after a permission revocation event',
    },
    {
      type: 'interactive',
      id: 'permission-revoke',
      caption:
        'Revoke Alice, then send her in-flight keystroke. The coordinator rejects it even if the socket is still open.',
    },
    {
      type: 'paragraph',
      text: 'When the owner revokes Alice’s access, the Permission Service publishes an invalidation event across the internal event bus (e.g., Pub/Sub, Kafka, or Redis Streams) to the Document Coordinator. When Alice’s in-flight Op #104 reaches the coordinator, the coordinator checks Alice’s current permission lease. Because her access is REVOKED, the mutation is rejected with OP_REJECTED, never touches the document log, and is not broadcast to other users.',
    },
    {
      type: 'paragraph',
      text: 'Simultaneously, the gateway terminates Alice’s WebSocket connection. On Alice’s browser, the editor immediately enters a read-only lock state and displays: "You no longer have permission to access this document."',
    },

    {
      type: 'heading',
      text: '15. How WebSockets really work here (and what Google Docs actually did)',
    },
    {
      type: 'paragraph',
      text: 'When engineers say "it uses WebSockets," they rarely stop to explain what actually happens on the wire. How does a browser establish a real-time channel, and did Google Docs even use WebSockets in the first place?',
    },
    {
      type: 'paragraph',
      text: 'A WebSocket does not begin as a WebSocket. It begins as a normal HTTP/1.1 request called an Upgrade Handshake:',
    },
    {
      type: 'code',
      code: `// Client sends over TCP port 443:
GET /collaboration/v1/doc-123 HTTP/1.1
Host: realtime.example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

// Server responds:
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=`,
      language: 'http',
      caption: 'The WebSocket upgrade handshake: transitioning from HTTP request/response to a persistent duplex socket',
    },
    {
      type: 'paragraph',
      text: 'The moment that 101 Switching Protocols response is received, HTTP ceases to exist on that socket. The underlying TCP connection remains wide open in full-duplex mode. Either side can now send raw frames without waiting for a request.',
    },
    {
      type: 'paragraph',
      text: 'The real magic for typing latency is frame overhead. A standard HTTP request carries 500 to 1,000 bytes of headers (cookies, user-agent, cache policies) on every single click. A WebSocket frame header is tiny: 2 to 14 bytes (the 4-byte masking key that browsers must add to client-to-server frames is included in that upper bound). That minimal overhead allows a client to stream single keystroke operations continuously without bloating bandwidth or exhausting socket buffers.',
    },
    {
      type: 'callout',
      title: 'Did Google Docs Actually Use WebSockets?',
      text: 'Historically, no! Google Docs launched years before the WebSocket standard (RFC 6455) was finalized in 2011. Google Docs famously relied on an internal transport called BrowserChannel (HTTP Long-Polling with chunked streaming). The browser held an open HTTP GET request hanging for minutes to stream edits down from the server, while the client pushed upstream keystrokes via separate asynchronous HTTP POST requests. Why? Because in corporate and banking networks, enterprise firewalls and proxy servers routinely killed or stripped WebSocket connections.',
    },
    {
      type: 'paragraph',
      text: 'Today, many modern collaborative products and services (Figma, Notion, Linear, Liveblocks) use secure WebSockets (wss://). Google has not published the current details of its own transport, so treat Docs as a historical example of long-polling rather than a statement about today. In any case, production-grade systems still tend to keep an HTTP long-polling or Server-Sent Events (SSE) fallback for restrictive enterprise firewalls.',
    },
    {
      type: 'paragraph',
      text: 'WebSockets also suffer from one notable limitation: TCP Head-of-Line Blocking. Because WebSockets run on top of a single TCP stream, TCP guarantees strict packet ordering. If one packet is dropped on weak coffee shop Wi-Fi, TCP pauses delivery of all subsequent frames until that missing packet is retransmitted. Even if you moved your mouse cursor three times in the meantime, those newer cursor frames are stuck waiting in line. This is why cutting-edge collaboration engines are actively exploring WebTransport (HTTP/3 over QUIC/UDP), where independent streams ensure lost cursor frames never delay critical document text edits.',
    },

    {
      type: 'heading',
      text: '16. What actually happens when you press a key? (The Journey of a Single Keystroke)',
    },
    {
      type: 'paragraph',
      text: 'To tie all these concepts together, let us follow one single keystroke from the moment a human finger strikes a key to its final commit:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'DOM Keypress Event: Alice presses "A" at index 6.',
        'Local Operation Creation: The editor constructs Op { type: "insert", pos: 6, char: "A", baseVersion: 100 }.',
        'Optimistic Local Render: The editor paints "A" on Alice’s screen immediately.',
        'In-Flight Dispatch: The operation is queued into the WebSocket buffer and sent across the TCP socket.',
        'Gateway Ingestion: The Collaboration Gateway receives the frame, verifies the session token, and forwards it to the Document Coordinator.',
        'Authorization Check: The coordinator validates that Alice holds active WRITE permissions at this exact millisecond.',
        'Transformation & Ordering: If other edits committed while Alice’s packet was in flight, the coordinator transforms Alice’s operation forward.',
        'Authoritative Commit: The coordinator assigns the next monotonic version (Version 101) and appends the operation to the database log.',
        'Fan-Out Broadcast: The coordinator pushes the committed operation to all active gateways hosting listeners for this document.',
        'Remote Client Render: Bob’s browser receives the operation, transforms it against Bob’s own in-flight and pending operations (the server and every client each transform, so all replicas converge), and paints "A" onto Bob’s screen.',
        'Client ACK: Alice receives an ACK confirmation, advancing her local confirmed baseVersion to 101 and clearing Op 101 from her in-flight queue.',
      ],
    },
    {
      type: 'paragraph',
      text: 'One keystroke looks trivial in the UI. Distributed across the system, it is a small transaction flowing through authentication, concurrency control, persistence, ordering, and fan-out.',
    },
    {
      type: 'code',
      code: `Alice                         Server                         Bob

V100                          V100                           V100
 │                             │                              │
 │ INSERT A (base V100)        │                              │
 ├────────────────────────────►│                              │
 │                             │ commits V101                 │
 │                             │                              │
 │                             │◄──────── INSERT B ───────────┤
 │                             │   (base V100)                │
 │                             │                              │
 │                             │ transform(B against A)       │
 │                             │ commits V102                 │
 │                             │                              │
 │                             ├─────────────────────────────►│
 │◄──────── ACK A (V101) ──────┤                              │`,
      language: 'text',
      caption: 'The Two Timelines: Client version, server version, and transformation over time',
    },

    {
      type: 'heading',
      text: '17. The complete production architecture',
    },
    {
      type: 'paragraph',
      text: 'Here is how all these pieces fit together into a cohesive, production-grade distributed architecture:',
    },
    {
      type: 'image',
      src: `${img}/full-collaborative-architecture.webp`,
      alt: 'End-to-end production architecture showing Client Browsers, WebSocket Collaboration Gateways, Document Coordinators partitioned by documentId, Redis Presence, Operation Log Database, and Snapshot Storage',
      caption:
        'The Complete System Architecture: Separation of real-time streaming gateways, centralized ordering coordinators, and persistent multi-tiered storage.',
    },
    {
      type: 'list',
      items: [
        'Client Layer: Runs the rich text editor, renders edits immediately via optimistic local execution, maintains the in-flight and pending queues, and slides local cursors.',
        'WebSocket Collaboration Gateway: Terminates TLS, authenticates user tokens, manages connection pools, and routes traffic via consistent document-affinity hashing.',
        'Document Room Coordinator: The single logical authority for a document. Enforces authoritative serialization, executes the transformation engine, and advances version numbers.',
        'Redis / Ephemeral Cluster: Powers ephemeral presence, active user lists, live cursor broadcast channels, and fast pub/sub distribution.',
        'Append-Only Operation Log Database: The immutable record of all committed mutations (Postgres, Google Cloud Spanner, AWS DynamoDB, or MongoDB).',
        'Snapshot Object Storage (S3 / GCS): Stores compressed document checkpoints every few hundred operations to ensure sub-second initial load times.',
      ],
    },

    {
      type: 'heading',
      text: '18. Scaling to 10,000 users in a single document',
    },
    {
      type: 'paragraph',
      text: 'What happens when a public document is opened by 10,000 people simultaneously?',
    },
    {
      type: 'paragraph',
      text: 'The greatest bottleneck in massive documents is not disk storage or the transformation algorithm. The bottleneck is Broadcast Fan-Out.',
    },
    {
      type: 'paragraph',
      text: 'A naive one-message-per-recipient implementation could create hundreds of thousands of outbound deliveries for a single burst of typing. If 50 people type simultaneously, that is 50 operations multiplied by ~10,000 recipients: roughly 500,000 deliveries at that instant.',
    },
    {
      type: 'paragraph',
      text: 'To handle this extreme fan-out in production, collaborative systems employ three critical optimizations:',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'Separating Viewers from Editors: 99% of people in a 10,000-user document are only reading. Viewers are shifted to a read-only gateway fan-out tier powered by a lightweight pub/sub distribution tree, completely shielding the Document Coordinator from socket pressure.',
        'Backpressure & Presence Throttling: While document edits must preserve guaranteed delivery semantics, presence updates (cursor and selection frames) are throttled to 30–50ms. If a client’s network becomes congested, ephemeral cursor frames are dropped first without affecting text integrity.',
        'Client-Side Operation Batching: The client editor batches rapid consecutive keystrokes from the same author into composite operations before dispatching them over the wire, reducing message overhead.',
      ],
    },

    {
      type: 'heading',
      text: '19. System failure scenarios and recovery',
    },
    {
      type: 'paragraph',
      text: 'In distributed systems, whatever can fail will eventually fail. Here is how a resilient collaborative editor recovers from each failure mode:',
    },
    {
      type: 'table',
      headers: ['Failure Mode', 'System Reaction & Recovery Mechanism'],
      rows: [
        [
          'Client Wi-Fi Disconnects',
          'Client buffers edits locally. On reconnect, client sends lastConfirmedVersion, receives missed server ops, reconciles pending edits, and submits them.',
        ],
        [
          'Gateway Node Crashes',
          'Client TCP connection drops. Client automatically reconnects to another healthy gateway and resumes its session.',
        ],
        [
          'Coordinator Loses In-Memory State',
          'Coordinator actor is spun up on another node via consistent hashing, reconstructing its document state from the latest snapshot and operation log.',
        ],
        [
          'Duplicate Operation Arrives',
          'Operation ID (clientId + sequence) enables idempotent deduplication; duplicate is acknowledged without re-applying.',
        ],
        [
          'Client Receives Out-of-Order Ops',
          'Client buffers incoming operations and applies them in strict monotonic version order.',
        ],
        [
          'Snapshot Creation Fails',
          'Existing snapshot remains valid; operation log continues recording mutations without disruption.',
        ],
        [
          'Redis Presence Node Dies',
          'Presence data disappears temporarily. Clients re-register heartbeats on the new node within 5 seconds. Document text remains 100% unaffected.',
        ],
        [
          'User Permission Revoked',
          'Coordinator checks authorization on commit. In-flight operations are rejected with OP_REJECTED; WebSocket gateway closes the connection.',
        ],
      ],
      caption: 'Fault tolerance matrix for a production real-time collaborative system',
    },

    {
      type: 'heading',
      text: '20. What Google Docs-style systems do NOT magically solve',
    },
    {
      type: 'paragraph',
      text: 'One of the most valuable insights for an engineering team is understanding the boundaries of collaboration algorithms. Concurrency algorithms like Operational Transformation (OT) and Conflict-free Replicated Data Types (CRDT) do NOT solve:',
    },
    {
      type: 'list',
      items: [
        'Authentication & Authorization: Ensuring users only see and edit documents they have permissions for.',
        'Persistence & Durability: Writing operations to durable disks before acknowledging.',
        'Presence & Awareness: Tracking active cursors and who is currently viewing the page.',
        'Network Failure Recovery: Reconnection handshakes and resynchronization.',
        'Collaborative Undo/Redo: Inverting an author’s own past operations without reverting edits made by collaborators in the meantime.',
        'Business Rules & Data Integrity: Ensuring tables have valid rows and columns, schema validation, and permissions.',
      ],
    },
    {
      type: 'paragraph',
      text: 'There is no single "Google Docs technology." A collaborative editor is a symphony composed of a Collaboration Engine + Transport + Persistence + Authorization + Presence + Recovery + Scaling.',
    },

    {
      type: 'heading',
      text: '21. The System Design Interview Blueprint: How to answer in 90 seconds',
    },
    {
      type: 'paragraph',
      text: 'If an interviewer asks you: "How would you design a Google Docs-style real-time collaborative editor?", here is the exact architectural summary to deliver:',
    },
    {
      type: 'callout',
      title: 'The 90-Second Interview Answer',
      text: '"I would separate the system into two distinct paths: A standard REST API for document loading, metadata, permissions, and sharing, and a real-time WebSocket path for live collaboration. Clients never send whole documents; they send atomic operations against a known base version. The browser applies edits optimistically at 0ms so typing never waits for network round trips. Operations route through WebSocket gateways to a single authoritative Document Coordinator partitioned by document ID. The coordinator uses Operational Transformation or CRDT-based reconciliation to serialize concurrent edits into an authoritative monotonic sequence. Committed operations are written to an append-only log and broadcast to other collaborators. Periodically, the coordinator creates document snapshots in object storage so new clients can load instantly without replaying millions of past operations. Finally, ephemeral presence like live cursors and typing indicators is decoupled from durable text and managed via in-memory heartbeat leases."',
    },

    {
      type: 'heading',
      text: '22. Summary: The 5 core principles of collaborative architecture',
    },
    {
      type: 'list',
      ordered: true,
      items: [
        'State → Operations: Do not synchronize competing full document states. Synchronize incremental changes to a shared state.',
        'Transport → Concurrency: WebSockets move changes across the wire. Operational Transformation (OT) or Conflict-free Replicated Data Types (CRDT) determine how concurrent changes converge.',
        'Ordering → Authority: Every document requires an authoritative coordination model to establish a monotonic sequence of accepted mutations.',
        'Latency → Optimistic Local State: The user interface never waits on the server before displaying the author’s own keystrokes.',
        'Durable → Ephemeral: Document history must survive crashes and disk failures; presence state can disappear and be rebuilt in seconds.',
      ],
    },
    {
      type: 'paragraph',
      text: 'The next time you open a shared document and watch a colleague’s cursor glide across the page while words appear seamlessly between your screens, you will recognize the quiet orchestra of operations, transforms, queues, and leases making that magic feel effortless.',
    },
  ],
}
