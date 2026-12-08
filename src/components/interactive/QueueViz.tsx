type QueueVizProps = {
  title: string
  items: string[]
  maxVisible?: number
  emptyLabel?: string
  tone?: 'default' | 'dlq' | 'active'
}

export function QueueViz({ title, items, maxVisible = 5, emptyLabel = 'Empty', tone = 'default' }: QueueVizProps) {
  const visible = items.slice(0, maxVisible)
  const hidden = Math.max(0, items.length - visible.length)

  return (
    <div className={`demo-queue-viz tone-${tone}`}>
      <div className="demo-queue-viz-head">
        <h4>{title}</h4>
        <span>{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="demo-queue-viz-empty">{emptyLabel}</p>
      ) : (
        <div className="demo-queue-viz-track" aria-label={`${title}: ${items.length} items`}>
          {visible.map((item, index) => (
            <div key={`${item}-${index}`} className="demo-queue-box-item" title={item}>
              {item}
            </div>
          ))}
          {hidden > 0 && <div className="demo-queue-box-more">… +{hidden}</div>}
        </div>
      )}
    </div>
  )
}
