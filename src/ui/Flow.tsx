// The arrows of a flow, drawn over its pages. Each one starts at the part that opens the next page, and a new one is pulled out of the picked part.
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Check, Play } from 'lucide-react'
import { arrowsOf, type Exit, type Stop } from '../flow.ts'
import { labelOf, setData } from '../html.ts'
import { pick } from '../layers.ts'
import { editScreen, get, set, use, worksOn, type Screen } from '../store.ts'
import { boxes, fit, pageIn, plain } from './Canvas.tsx'

const spot = (x: number, y: number): CSSProperties => ({ left: x, top: y })

/** The parts that open another page, read from the page as it is shown, so what its script makes counts too. A list opens the same page from every row, and one arrow says that: the others are twins. */
function exitsOf(page: Document, s: Screen, height: number): Exit[] {
  const seen: { el: HTMLElement; goTo: string; name: string; menu: boolean; around: Element | null }[] = []
  return [...page.querySelectorAll<HTMLElement>('[data-goto]')].map((el) => {
    const one = { el, goTo: el.dataset.goto!, name: labelOf(el), menu: !!el.closest('nav'), around: el.parentElement!.closest('[id]') }
    const twin = seen.some((o) => o.goTo === one.goTo && o.menu === one.menu && (o.name === one.name || o.el.parentElement === el.parentElement || (o.around && o.around === one.around && !el.id)))
    seen.push(one)
    const r = plain(el.getBoundingClientRect())
    // A closed dialog has no place of its own, so its arrow starts at the edge of the page.
    const box = r.w ? { ...r, x: r.x + s.x, y: r.y + s.y } : { x: s.x, y: s.y, w: s.width, h: height * 0.84 }
    return { id: el.id, name: one.name, goTo: one.goTo, menu: one.menu, twin, box }
  })
}

function measure(screens: Screen[], root: Element): Stop[] | null {
  const stops = screens.map((s): Stop | null => {
    const item = root.querySelector<HTMLElement>(`[data-item="${s.id}"]`), page = item && pageIn(item)
    if (!page?.body?.childElementCount) return null
    const h = item!.offsetHeight
    return { id: s.id, name: s.name, x: s.x, y: s.y, w: s.width, h, exits: exitsOf(page, s, h) }
  })
  return stops.every((s) => s !== null) ? stops : null
}

/** drawn: goes up whenever something on one of the pages may have moved. topic: the feature these pages belong to, when several flows are on the canvas at once. */
export const Arrows = memo(function Arrows({ screens, drawn, topic }: { screens: Screen[]; drawn: number; topic?: string }) {
  // With several flows, a picked part only gets its handle in the one it was picked in.
  const sel = use((s) => (topic === undefined || s.feature === topic ? s.sel : null))
  // A feature is a path from start to end. All pages together are not, so they only show what is linked.
  const path = use((s) => topic !== undefined || !!s.feature)
  // The answer replaces the page, and with it everything that was changed on it meanwhile.
  const busy = use((s) => s.sel?.type === 'node' && worksOn(s.job, s.sel.screen))
  const svg = useRef<SVGSVGElement>(null)
  const [stops, setStops] = useState<Stop[]>([])
  const [pull, setPull] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => setPull(null), [sel])
  useLayoutEffect(() => {
    const found = measure(screens, svg.current!.parentElement!)
    if (found) setStops(found)
  }, [screens, drawn])

  // The start and end only show up once the pages are measured, and they have to be in view too.
  const row = stops.map((s) => s.id).join()
  useEffect(() => { if (row && topic === undefined) fit() }, [row, topic])

  // Until the new pages are measured, the old arrows would point at nothing.
  if (!stops.length || stops.length !== screens.length || stops.some((s, i) => s.id !== screens[i]!.id)) return <svg ref={svg} className="arrows" aria-hidden />
  const arrows = arrowsOf(stops, sel?.type === 'node' ? sel : undefined).filter((a) => path || a.way !== 'missing')
  const [first, last] = [stops[0]!, stops.at(-1)!], out = first.w / 10
  // Zoomed out, labels grow until they fill the space between two pages.
  const room = Math.min(10, ...stops.slice(1).map((s, i) => (s.x - stops[i]!.x - stops[i]!.w) / 80))
  const from = sel?.type === 'node' ? screens.find((s) => s.id === sel.screen) : undefined
  const item = from && svg.current?.parentElement?.querySelector<HTMLElement>(`[data-item="${from.id}"]`)
  const part = item && boxes(item).find((b) => sel?.type === 'node' && b.id === sel.id)?.r
  // A part in a closed dialog has no place to pull from.
  const grip = from && part?.w && !busy ? { x: from.x + part.x + part.w, y: from.y + part.y + part.h / 2 } : null

  const at = (e: PointerEvent) => {
    const zero = svg.current!.getBoundingClientRect(), { z } = get().view
    return { x: (e.clientX - zero.left) / z, y: (e.clientY - zero.top) / z }
  }
  const drop = (e: PointerEvent) => {
    setPull(null)
    const over = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>('[data-item]')).find((el) => !!el)
    const to = screens.find((s) => s.id === over?.dataset.item)
    if (from && to && to.id !== from.id && sel?.type === 'node') editScreen(from.id, { html: setData(from.html, sel.id, 'goto', to.name) })
  }
  return (
    <>
      <svg ref={svg} className="arrows" aria-hidden>
        {/* The tips keep their size at any zoom, because they are drawn in line widths. */}
        <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 8 4 0 8Z" fill="context-stroke" /></marker>
        {path && <path className="arrow" data-way="next" d={`M${first.x - out} ${first.y + first.h * 0.42}H${first.x}`} markerEnd="url(#tip)" />}
        {arrows.map((a, i) => (
          <g key={`${a.from} ${a.el || a.name} ${a.to}`} data-way={a.way} data-on={sel?.type === 'node' && sel.screen === a.from && sel.id === a.el} style={{ '--i': i } as CSSProperties}>
            <path className="arrow" d={a.d} pathLength={a.way === 'missing' ? undefined : 1} />
            <path className="arrow tip" d={a.d} markerEnd="url(#tip)" />
            <circle className="arrow-dot" cx={a.start[0]} cy={a.start[1]} />
          </g>
        ))}
        {path && <path className="arrow" data-way="next" d={`M${last.x + last.w} ${last.y + last.h * 0.42}h${out}`} markerEnd="url(#tip)" />}
        {grip && pull && <path className="arrow" data-way="next" d={`M${grip.x} ${grip.y}L${pull.x} ${pull.y}`} markerEnd="url(#tip)" />}
      </svg>
      {path && (
        <>
          <span className="flow-end" data-side="start" style={spot(first.x - out, first.y + first.h * 0.42)}><Play /> Start</span>
          <span className="flow-end" data-side="end" style={spot(last.x + last.w + out, last.y + last.h * 0.42)}><Check /> Done</span>
        </>
      )}
      {arrows.map((a, i) => a.label && (
        <button key={`${a.from} ${a.el || a.name} ${a.to}`} data-ui className="flow-label" data-way={a.way} disabled={!a.el} style={{ ...spot(...a.label), '--i': i, '--room': room } as CSSProperties} onClick={() => { if (topic !== undefined) set({ feature: topic }); pick(screens.find((s) => s.id === a.from)!, a.el) }}>{a.name}</button>
      ))}
      {grip && <button data-ui className="grip" tabIndex={-1} aria-label="Pull an arrow to another page" title="Pull an arrow to another page" style={spot(grip.x, grip.y)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPull(at(e)) }} onPointerMove={(e) => pull && setPull(at(e))} onPointerUp={drop} onPointerCancel={() => setPull(null)} />}
    </>
  )
})
