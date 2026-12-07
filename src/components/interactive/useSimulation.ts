import { useEffect, useRef, useState } from 'react'

/**
 * Drives a fixed-step simulation while running. `step` receives simulated seconds per tick.
 * Pass `finished` so the loop stops itself once the simulation is complete.
 */
export function useSimulation(step: (dt: number) => void, finished: boolean, tickMs = 100, speed = 1) {
  const [running, setRunning] = useState(false)
  const stepRef = useRef(step)

  useEffect(() => {
    stepRef.current = step
  })

  useEffect(() => {
    if (!running || finished) return
    const id = window.setInterval(() => stepRef.current((tickMs / 1000) * speed), tickMs)
    return () => window.clearInterval(id)
  }, [running, finished, tickMs, speed])

  return { running: running && !finished, setRunning }
}
