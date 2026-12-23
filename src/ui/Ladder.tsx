import type { ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { rem, type Jump, type Step } from '../core/tokens.ts'

/**
 * Every step of a scale at its real size, with the jump to the next one drawn between them.
 * Good jumps make a staircase that only grows, so a bad step shows at a glance.
 */
export function Ladder<T extends Step>({ steps, jumps, caption, children }: {
  steps: T[]; jumps?: Jump[]; caption: string; children: (step: T) => ReactNode
}) {
  const max = Math.max(...(jumps ?? []).map((j) => j.amount), 0.0001)
  const share = (amount: number) => `${Math.max(2, (amount / max) * 100)}%`
  return (
    <div className={jumps ? 'ladder with-jumps' : 'ladder'}>
      <div className="ladder-head">
        <span>Name</span><span>Size</span><span>In code</span><span />
        {jumps && <span className="ladder-caption">{caption}</span>}
      </div>
      <ol>
        {steps.map((step, i) => {
          const jump = jumps?.[i]
          return (
            <li key={step.name}>
              <span className="ladder-name">{step.name}</span>
              <span className="ladder-px">{step.px}</span>
              <span className="ladder-rem">{rem(step.px)}</span>
              <div className="ladder-show">{children(step)}</div>
              {jumps && (
                <div className="jump-slot">
                  {jump && (
                    <div
                      className={jump.ok ? 'jump' : 'jump off'}
                      title={`${step.px} to ${steps[i + 1].px}: ${jump.label}${jump.ok ? '' : ', out of line with the others'}`}
                    >
                      <span className="jump-track">
                        <span className="jump-bar" style={{ width: share(jump.amount) }} />
                      </span>
                      <span className="jump-label">{!jump.ok && <TriangleAlert aria-label="Out of line" />}{jump.label}</span>
                    </div>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
