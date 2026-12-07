import type { ReactNode } from 'react'

type DemoShellProps = {
  title: string
  goal: string
  steps: string[]
  afterSuccess?: string
  headerAction?: ReactNode
  children: ReactNode
  footnote?: string
}

export function DemoShell({ title, goal, steps, afterSuccess, headerAction, children, footnote }: DemoShellProps) {
  return (
    <div className="demo">
      <div className="demo-header">
        <div>
          <div className="demo-title">{title}</div>
          <p className="demo-goal">
            <span className="demo-goal-label">Goal</span> {goal}
          </p>
        </div>
        {headerAction}
      </div>

      <ol className="demo-steps">
        {steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>

      {children}

      {afterSuccess && <p className="demo-coach">{afterSuccess}</p>}
      {footnote && <p className="demo-footnote">{footnote}</p>}
    </div>
  )
}
