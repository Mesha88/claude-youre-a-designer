// Which button to use, as a chart. It is only there to be read.
import type { ReactNode } from 'react'
import { HALF, type Chart, type Step } from '../core/choose.ts'

/** Down, across and down again, with round corners. */
const line = (x1: number, y1: number, turn: number, x2: number, y2: number) => {
  const d = Math.sign(x2 - x1), r = Math.min(0.75, Math.abs(x2 - x1) / 2)
  return d ? `M${x1} ${y1}V${turn - r}q0 ${r} ${d * r} ${r}H${x2 - d * r}q${d * r} 0 ${d * r} ${r}V${y2}` : `M${x1} ${y1}V${y2}`
}
const top = (x: Step) => x.y - (x.ask ? HALF.ask : HALF.button), TURN = 5

export function Decision({ chart: c, show, name }: { chart: Chart; show: (x: Step) => ReactNode; name: (x: Step) => string }) {
  return (
    <div className="decision" role="img" aria-label={c.says}>
      <div aria-hidden inert style={{ width: `${c.width}em`, height: `${c.height}em` }}>
        <svg viewBox={`0 0 ${c.width} ${c.height}`}>
          {c.ways.map(({ from, to }, i) => <path key={i} pathLength={1} d={line(from.x, from.y + (from.ask ? HALF.ask : 2.75), from.y + TURN, to.x, top(to) - 0.15)} />)}
          {c.steps.slice(1).map((x, i) => <path key={i} className="tip" d={`M${x.x - 0.4} ${top(x) - 0.65}l.4 .6l.4 -.6z`} />)}
        </svg>
        {c.ways.map(({ from, to, say }, i) => say && <div key={i} style={{ left: `${to.x}em`, top: `${from.y + TURN + 1.6}em` }}><small>{say}</small></div>)}
        {c.steps.map((x, i) => (
          <div key={i} className={x.ask ? 'ask' : 'use-this'} style={{ left: `${x.x}em`, top: `${x.y}em` }}>
            {x.ask ? <span>{x.ask}</span> : <><div>{show(x)}</div><small>{name(x)}</small></>}
          </div>
        ))}
      </div>
    </div>
  )
}
