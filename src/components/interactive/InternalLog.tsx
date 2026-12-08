type InternalLogProps = {
  lines: string[]
  ok?: boolean
}

export function InternalLog({ lines, ok }: InternalLogProps) {
  if (lines.length === 0) return null
  return (
    <div className="demo-log" aria-live="polite">
      {ok && <div className="demo-log-line ok">Internal run finished.</div>}
      {lines.map((line, index) => (
        <div key={`${index}-${line}`} className="demo-log-line">
          {line}
        </div>
      ))}
    </div>
  )
}
