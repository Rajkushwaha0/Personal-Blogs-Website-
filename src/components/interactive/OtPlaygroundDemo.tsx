import { useMemo, useState } from 'react'

type OpKind = 'insert' | 'delete'

type OpInput = { kind: OpKind; pos: number; text: string; length: number }

type Client = 'Alice' | 'Bob'

type Applied =
  | { kind: 'insert'; pos: number; text: string; client: Client }
  | { kind: 'delete'; ranges: Array<{ pos: number; length: number }>; client: Client }

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function toApplied(op: OpInput, client: Client, doc: string): Applied {
  if (op.kind === 'insert') return { kind: 'insert', pos: clamp(op.pos, 0, doc.length), text: op.text, client }
  const pos = clamp(op.pos, 0, doc.length)
  return { kind: 'delete', ranges: [{ pos, length: clamp(op.length, 0, doc.length - pos) }], client }
}

function apply(doc: string, op: Applied): string {
  if (op.kind === 'insert') return doc.slice(0, op.pos) + op.text + doc.slice(op.pos)
  let out = doc
  for (const r of [...op.ranges].sort((a, b) => b.pos - a.pos)) {
    out = out.slice(0, r.pos) + out.slice(r.pos + r.length)
  }
  return out
}

function charIndices(op: Extract<Applied, { kind: 'delete' }>): number[] {
  return op.ranges.flatMap((r) => Array.from({ length: r.length }, (_, i) => r.pos + i))
}

function toRanges(indices: number[]) {
  const sorted = [...indices].sort((a, b) => a - b)
  const ranges: Array<{ pos: number; length: number }> = []
  for (const i of sorted) {
    const last = ranges[ranges.length - 1]
    if (last && last.pos + last.length === i) last.length += 1
    else ranges.push({ pos: i, length: 1 })
  }
  return ranges
}

/** Transform op `x` so it applies after `y` has already been applied. */
function transform(x: Applied, y: Applied): Applied {
  if (y.kind === 'insert') {
    const len = y.text.length
    if (x.kind === 'insert') {
      const yGoesLeft = y.pos < x.pos || (y.pos === x.pos && y.client < x.client)
      return { ...x, pos: yGoesLeft ? x.pos + len : x.pos }
    }
    const mapped = charIndices(x).map((i) => (i < y.pos ? i : i + len))
    return { ...x, ranges: toRanges(mapped) }
  }

  const deleted = new Set(charIndices(y))
  const shift = (i: number) => {
    let s = 0
    for (const d of deleted) if (d < i) s += 1
    return i - s
  }
  if (x.kind === 'insert') {
    let pos = x.pos
    for (const d of deleted) if (d < x.pos) pos -= 1
    return { ...x, pos }
  }
  const survivors = charIndices(x).filter((i) => !deleted.has(i)).map(shift)
  return { ...x, ranges: toRanges(survivors) }
}

function describe(op: Applied) {
  if (op.kind === 'insert') return `insert(${op.pos}, "${op.text}")`
  if (op.ranges.length === 0) return 'delete(nothing left — already deleted)'
  return op.ranges.map((r) => `delete(${r.pos}, ${r.length})`).join(' + ')
}

function OpEditor({ name, op, onChange, docLength }: { name: Client; op: OpInput; onChange: (op: OpInput) => void; docLength: number }) {
  return (
    <div className={`ot-op ot-${name.toLowerCase()}`}>
      <div className="ot-op-title">{name}</div>
      <div className="demo-segmented small" role="radiogroup" aria-label={`${name} operation`}>
        {(['insert', 'delete'] as OpKind[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={op.kind === k} className={op.kind === k ? 'active' : ''} onClick={() => onChange({ ...op, kind: k })}>
            {k}
          </button>
        ))}
      </div>
      <label className="demo-field">
        <span>Position</span>
        <input type="number" min={0} max={docLength} value={op.pos} onChange={(e) => onChange({ ...op, pos: +e.target.value })} />
      </label>
      {op.kind === 'insert' ? (
        <label className="demo-field">
          <span>Text</span>
          <input type="text" value={op.text} onChange={(e) => onChange({ ...op, text: e.target.value })} />
        </label>
      ) : (
        <label className="demo-field">
          <span>Length</span>
          <input type="number" min={0} max={docLength} value={op.length} onChange={(e) => onChange({ ...op, length: +e.target.value })} />
        </label>
      )}
    </div>
  )
}

export default function OtPlaygroundDemo() {
  const [doc, setDoc] = useState('Hello World')
  const [alice, setAlice] = useState<OpInput>({ kind: 'insert', pos: 6, text: 'Beautiful ', length: 5 })
  const [bob, setBob] = useState<OpInput>({ kind: 'insert', pos: 6, text: 'Amazing ', length: 5 })
  const [first, setFirst] = useState<Client>('Alice')

  const result = useMemo(() => {
    const a = toApplied(alice, 'Alice', doc)
    const b = toApplied(bob, 'Bob', doc)
    const [firstOp, secondOp] = first === 'Alice' ? [a, b] : [b, a]
    const afterFirst = apply(doc, firstOp)
    const transformed = transform(secondOp, firstOp)
    const converged = apply(afterFirst, transformed)
    const naive = apply(afterFirst, secondOp)
    const otherOrder = apply(apply(doc, secondOp), transform(firstOp, secondOp))
    return { firstOp, secondOp, afterFirst, transformed, converged, naive, otherOrder }
  }, [doc, alice, bob, first])

  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">OT playground</div>
          <p className="demo-hint">
            Both users edit the same base version at the same time. Change positions, text, or who reaches the
            server first.
          </p>
        </div>
      </div>

      <label className="demo-field wide">
        <span>Base document (v100)</span>
        <input type="text" value={doc} onChange={(e) => setDoc(e.target.value)} />
      </label>
      <div className="ot-ruler" aria-hidden="true">
        {doc.split('').map((ch, i) => (
          <span key={i} className="ot-cell">
            <span className="ot-char">{ch === ' ' ? '␣' : ch}</span>
            <span className="ot-index">{i}</span>
          </span>
        ))}
      </div>

      <div className="ot-ops">
        <OpEditor name="Alice" op={alice} onChange={setAlice} docLength={doc.length} />
        <OpEditor name="Bob" op={bob} onChange={setBob} docLength={doc.length} />
      </div>

      <div className="demo-segmented" role="radiogroup" aria-label="Who arrives first">
        {(['Alice', 'Bob'] as Client[]).map((c) => (
          <button key={c} type="button" role="radio" aria-checked={first === c} className={first === c ? 'active' : ''} onClick={() => setFirst(c)}>
            {c} reaches the server first
          </button>
        ))}
      </div>

      <ol className="ot-steps">
        <li>
          <span>Apply {result.firstOp.client}: <code>{describe(result.firstOp)}</code></span>
          <code className="ot-doc">{result.afterFirst}</code>
        </li>
        <li>
          <span>
            Transform {result.secondOp.client}: <code>{describe(result.secondOp)}</code> →{' '}
            <code>{describe(result.transformed)}</code>
          </span>
        </li>
        <li className="ok">
          <span>Commit v102</span>
          <code className="ot-doc">{result.converged}</code>
        </li>
      </ol>

      <div className="demo-stats">
        <div className="demo-stat">
          <span className="demo-stat-label">Without transform (naive)</span>
          <code className={`demo-stat-value ${result.naive === result.converged ? 'good' : 'bad'}`}>{result.naive}</code>
        </div>
        <div className="demo-stat">
          <span className="demo-stat-label">Other arrival order</span>
          <code className={`demo-stat-value ${result.otherOrder === result.converged ? 'good' : 'bad'}`}>
            {result.otherOrder === result.converged ? 'Same result — converged' : result.otherOrder}
          </code>
        </div>
      </div>
      <p className="demo-footnote">Ties at the same index are broken by client id (Alice before Bob), so every replica orders them the same way.</p>
    </div>
  )
}
