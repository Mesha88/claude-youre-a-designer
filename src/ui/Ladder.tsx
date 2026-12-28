import type { ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { rem, type Jump, type Step } from '../core/tokens.ts'

/**
 * Every step of a scale at its real size. The bar is the whole size, its colored end is what this step adds to the one before.
 * Good jumps make a staircase that only grows, so a bad step shows at a glance.
 */
export function Ladder<T extends Step>({ steps, jumps, caption, children }: {
  steps: T[]; jumps?: Jump[]; caption: string; children: (step: T) => ReactNode
}) {
  const max = Math.max(...steps.map((s) => s.px), 0.0001)
  return (
    <div className={jumps ? 'ladder with-jumps' : 'ladder'}>
      <div className="ladder-head">
        <span>Name</span><span>Size</span><span>In code</span><span />
        {jumps && <span className="ladder-caption">{caption}</span>}
      </div>
      <ol>
        {steps.map((step, i) => {
          const before = i ? steps[i - 1]!.px : step.px, jump = i ? jumps?.[i - 1] : undefined
          return (
            <li key={step.name}>
              <span className="ladder-name">{step.name}</span>
              <span className="ladder-px">{step.px}</span>
              <span className="ladder-rem">{rem(step.px)}</span>
              <div className="ladder-show">{children(step)}</div>
              {jumps && (
                <div className={jump && !jump.ok ? 'jump off' : 'jump'} title={jump && `${before} to ${step.px}: ${jump.label}${jump.ok ? '' : ', out of line with the others'}`}>
                  <span className="jump-track">
                    <span className="jump-bar" style={{ width: `${(step.px / max) * 100}%` }}><i style={{ width: `${Math.max(0, 1 - before / step.px) * 100}%` }} /></span>
                  </span>
                  {jump && <span className="jump-label">{!jump.ok && <TriangleAlert aria-label="Out of line" />}{jump.label}</span>}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
