// The whole project on one canvas, laid out as a handoff: features one below the other, and for each its screens in blue, its flow in yellow and its specs in green.
// The build step shows the finished designs on it, with everything that opens on a page beside it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { nameOf } from '../core/library.ts'
import { statesOf, type State as Look } from '../core/play.ts'
import { placeFeature, placePage, pointsOf, topicsOf, type Point, type Spot, type Topic } from '../features.ts'
import { controlsIn, labelOf, menuIn } from '../html.ts'
import { pick } from '../layers.ts'
import { openComponent } from '../library.ts'
import { edit, get, inRow, set, use, versionOf, type Rect, type Screen, type State } from '../store.ts'
import { boxes, fit, pageIn, plain } from './Canvas.tsx'
import { Arrows } from './Flow.tsx'
import { DEVICES } from './Side.tsx'

const useTopics = () => {
  const { features, screens } = use((s) => s.project), finished = use((s) => s.step !== 'plan')
  return useMemo(() => topicsOf({ features, screens }, finished), [features, screens, finished])
}

/** Opens a feature without picking any of its pages. */
export function openTopic(id: string) {
  const { project, target } = get(), first = project.features.find((f) => f.id === id)?.pages[0]
  set({ feature: id, sel: null, target: first ? versionOf(first) : target })
}

/** Brings part of the board into view, once React has drawn it. A feature is as wide as the longest one, so what counts is what is in it. */
export const show = (topic: string, page = '') => setTimeout(() => fit([...document.querySelectorAll(`.topic[data-topic="${topic}"] ${page ? `[data-page="${page}"]` : ':is(.topic-title button, .slot, .zone-empty)'}`)]))

/** Every feature with its pages, numbered like on the board. */
export function Outline({ add }: { add?: () => void }) {
  const { sel, feature, target, empty } = { sel: use((s) => s.sel), feature: use((s) => s.feature), target: use((s) => s.target), empty: use((s) => !s.project.screens.length) }
  return (
    <>
      {useTopics().map((t) => (
        <section key={t.id} className="outline">
          <button className="nav" aria-current={!!t.id && feature === t.id && !sel} onClick={() => { openTopic(t.id); show(t.id) }}><b>{t.no}</b><span className="clip">{t.name}</span></button>
          {t.pages.map((p) => (
            <button key={p.page} className="nav" aria-current={!!sel && feature === t.id && target === p.screen.id} onClick={() => { set({ feature: t.id, target: p.screen.id, sel: { type: 'screen', id: p.screen.id } }); show(t.id, p.page) }}><b>{p.no}</b><span className="clip">{p.screen.name}</span></button>
          ))}
        </section>
      ))}
      {add && <button className="nav ghost" disabled={empty} onClick={() => { add(); show(get().feature) }}><Plus /> New feature</button>}
    </>
  )
}

// ---------- dragging ----------

/** Where something that is dragged would land. page: '' when a whole feature is moved. at: counted without the thing itself. */
export interface Drop { page: string; topic: string; at: number }

/** moved: the page or feature being dragged. It lands by what is under the pointer. */
export function landing(moved: HTMLElement, x: number, y: number): Drop | null {
  const topics = [...document.querySelectorAll<HTMLElement>('.topic')], rect = (el: Element) => el.getBoundingClientRect()
  const { page = '', topic = '' } = moved.dataset
  if (topic) return { page, topic, at: topics.filter((t) => t !== moved && t.dataset.topic && rect(t).top + rect(t).height / 2 < y).length }
  // A feature is planned with drawings. Without one, the plan would show an empty feature and draw over the design.
  if (get().project.screens.find((s) => s.id === page)?.stage !== 'wire') return null
  const over = topics.find((t) => y >= rect(t).top && y <= rect(t).bottom)
  if (!over) return null
  const others = [...over.querySelectorAll<HTMLElement>('.slot')].filter((s) => s.dataset.page !== page)
  return { page, topic: over.dataset.topic!, at: others.filter((s) => rect(s).left + rect(s).width / 2 < x).length }
}

export function land({ page, topic, at }: Drop, from: string) {
  const { job } = get()
  // The answer puts in the pages of the feature, and what was dragged there in the meantime would be gone.
  if (page && job?.kind === 'feature' && [from, topic].includes(job.about)) return
  edit((p) => {
    const features = page ? placePage(p.features, page, from, topic, at) : placeFeature(p.features, topic, at)
    return JSON.stringify(features) === JSON.stringify(p.features) ? p : { ...p, features }
  })
  if (page) set({ feature: topic, target: versionOf(page), sel: { type: 'screen', id: versionOf(page) } })
}

/** The line that shows where it lands: before this one, or after the last. */
const line = (i: number, count: number, at: number | undefined) => (i === at ? 'before' : i === count - 1 && at === count ? 'after' : undefined)

// ---------- the board ----------

/** box: where it is, or nothing when this drawing of the page doesn't show it. */
export interface Spec extends Point { box: Rect }

/** note: this is the place where a comment on the page opens. look: what is open on a finished page. */
export interface Extra { no: string; note: boolean; specs?: Spec[]; look?: Look }

const CLOSED: Look = { at: '', name: '' }, NOWHERE: Rect = { x: 0, y: 0, w: 0, h: 0 }

/** What the parts of a page do, from top to bottom, read from the page as it is shown, so what its script makes counts too. The menu is left out. The running page has no notes, so they come from its HTML. */
function specsOf(page: Document, html: string): Spec[] {
  const notes = new Map(controlsIn(html).filter((c) => c.note).map((c) => [c.id, c.note]))
  const out: (Spec & { around: Element | null; beside: Element | null })[] = []
  for (const el of page.querySelectorAll<HTMLElement>('[data-goto], [data-note], [id]')) {
    const { goto: goTo = '' } = el.dataset, note = notes.get(el.id) ?? el.dataset.note ?? ''
    if (!(goTo || note) || el.closest('nav')) continue
    const beside = el.parentElement, around = beside!.closest('[id]')
    const same = out.find((o) => o.goTo === goTo && o.note === note && (o.beside === beside || (!el.id && around && o.around === around)))
    if (same) same.more++
    else out.push({ id: el.id, name: labelOf(el), padded: el.matches('button, input, select, textarea'), more: 0, goTo, note, box: plain(el.getBoundingClientRect()), around, beside })
  }
  return out
}

/** drawn: goes up whenever something on one of the pages may have moved. */
export function Sheet({ draw, drawn, drop, zone }: { draw: (screen: Screen, extra: Extra) => ReactNode; drawn: number; drop: Drop | null; /** The part of the board that was used last. */ zone: string }) {
  const topics = useTopics(), feature = use((s) => s.feature), finished = use((s) => s.step !== 'plan'), all = use((s) => s.project.screens)
  /** A finished page once as it opens, and once for everything that opens on it. */
  const looks = useMemo(() => new Map(topics.flatMap((t) => t.pages).filter((p) => !p.same && p.screen.stage === 'styled').map((p) => [p.page, [CLOSED, ...statesOf(p.screen.nodes)]])), [topics])
  const root = useRef<HTMLDivElement>(null)
  const [specs, setSpecs] = useState(new Map<string, Spec[]>())
  useLayoutEffect(() => {
    setSpecs(new Map(topics.flatMap((t) => t.pages).flatMap(({ page, screen: { id, html, stage, nodes, from }, same }): [string, Spec[]][] => {
      const frames = [...root.current!.querySelectorAll<HTMLElement>(`.slot [data-item="${id}"]`)], shown = frames[0] && pageIn(frames[0])
      if (stage === 'wire') return shown?.body ? [[`${id} 0`, specsOf(shown, html)]] : []
      if (same) return []
      const points = pointsOf(nodes, menuIn(all.find((s) => s.id === from)?.html ?? '')), seen = new Set<string>()
      // Each point has its number where it shows up first: on the page, or on what opens on it.
      return frames.slice(0, looks.get(page)!.length).map((frame, i) => {
        const here = new Map(boxes(frame).filter((b) => !seen.has(b.id)).map((b) => [b.id, b.r]))
        here.forEach((_, layer) => seen.add(layer))
        return [`${id} ${i}`, points.map((p) => ({ ...p, box: here.get(p.id) ?? NOWHERE }))]
      })
    })))
  }, [topics, drawn])
  // Pages get their real height once they have loaded. Until the person moves the view, the whole board stays in it.
  const fitted = useRef<State['view'] | null>(null)
  useEffect(() => {
    if (fitted.current && fitted.current !== get().view) return
    fit()
    fitted.current = get().view
  }, [specs])

  /** Whether a comment on this page opens here: in the feature that is open, or else where the page is first. */
  const opens = (t: Topic, p: Spot, place: string) => {
    const homes = topics.filter((x) => x.pages.some((y) => y.screen.id === p.screen.id))
    return t === (homes.find((x) => x.id === feature) ?? homes[0]) && place === (zone === 'flow' && t.id ? 'flow' : 'screens')
  }
  const big = Math.max(1, ...topics.flatMap((t) => t.pages).map((p) => p.screen.width / 700))
  const movable = topics.filter((t) => t.id && !(drop && !drop.page && t.id === drop.topic))
  return (
    <div ref={root} className="blueprint" style={{ '--big': big } as CSSProperties}>
      {topics.map((t) => {
        const others = t.pages.filter((p) => p.page !== drop?.page), here = !!drop?.page && drop.topic === t.id
        return (
          <section key={t.id} className="topic" data-topic={t.id} data-on={!!t.id && t.id === feature} data-drop={drop && !drop.page ? line(movable.indexOf(t), movable.length, drop.at) : undefined}>
            <h2 className="topic-title" title={t.id ? 'Drag to move it' : undefined}><button onClick={() => openTopic(t.id)}><b>{t.no}</b>{t.name}</button></h2>
            <Zone kind="screens" title="Screens" drop={here && (!t.id || !others.length)}>
              {t.pages.map((p) => (
                <div key={p.page} className="slot" data-page={p.page} data-drop={here && t.id ? line(others.indexOf(p), others.length, drop.at) : undefined}>
                  {(p.same ? [CLOSED] : looks.get(p.page) ?? [CLOSED]).map((look, i) => draw(p.screen, { no: p.no, note: opens(t, p, 'screens'), specs: p.same ? undefined : specs.get(`${p.screen.id} ${i}`), look: finished ? look : undefined }))}
                </div>
              ))}
              {!t.pages.length && <p className="zone-empty">Drag a page here</p>}
            </Zone>
            {/* Finished pages already show where they lead, so a second row of them would only repeat them. */}
            {t.id && t.pages.length > 0 && !finished && <Zone kind="flow" title="Flow"><FlowRow topic={t} drawn={drawn} draw={(p) => draw(p.screen, { no: p.no, note: opens(t, p, 'flow') })} /></Zone>}
            {(t.pages.length > 0 || t.note) && <Zone kind="specs" title="Specs"><Specs topic={t} topics={topics} specs={specs} /></Zone>}
          </section>
        )
      })}
    </div>
  )
}

const Zone = ({ kind, title, drop, children }: { kind: 'screens' | 'flow' | 'specs'; title: string; drop?: boolean; children: ReactNode }) => (
  <section className="zone" data-zone={kind} data-drop={drop}><h3>{title}</h3><div>{children}</div></section>
)

function FlowRow({ topic, drawn, draw }: { topic: Topic; drawn: number; draw: (page: Spot) => ReactNode }) {
  const row = useMemo(() => inRow(topic.pages.map((p) => p.screen)), [topic])
  return (
    <div className="flow-row" style={{ width: row.at(-1)!.x + row.at(-1)!.width }}>
      {topic.pages.map((p, i) => <div key={p.screen.id} style={{ marginLeft: i && row[i]!.x - row[i - 1]!.x - row[i - 1]!.width }}>{draw(p)}</div>)}
      <Arrows screens={row} drawn={drawn} topic={topic.id} />
    </div>
  )
}

function Specs({ topic, topics, specs }: { topic: Topic; topics: Topic[]; specs: Map<string, Spec[]> }) {
  const sel = use((s) => s.sel)
  const finished = use((s) => s.step !== 'plan'), components = use((s) => s.project.system.components)
  const used = new Set(topic.pages.flatMap((p) => p.screen.nodes.map((n) => nameOf(n.use)))), parts = finished ? components.filter((c) => used.has(c.name)) : []
  /** The number of a page, in this feature if it is there. */
  const find = (name: string) => [topic, ...topics].flatMap((t) => t.pages).find((p) => p.screen.name === name)?.no ?? ''
  return (
    <>
      {topic.note && <p className="spec spec-note">{topic.note}</p>}
      {topic.pages.map(({ screen, no, same }) => (
        <article key={screen.id} className="spec">
          <h4><b>{no}</b>{screen.name}</h4>
          {same ? <p>Same page as {same}</p> : (
            <>
              <p>{DEVICES.find(([w]) => w === screen.width)?.[1]}, {screen.width} wide</p>
              <ol>
                {specs.get(`${screen.id} 0`)?.map((s, i) => (
                  <li key={i}>
                    <button data-ui disabled={!s.id} aria-current={sel?.type === 'node' && sel.screen === screen.id && sel.id === s.id} onClick={() => { set({ feature: topic.id }); pick(screen, s.id) }}>
                      <b className="pin">{i + 1}</b>
                      <span><strong>{s.name}{s.more > 0 && ` and ${s.more} more`}</strong>{s.note && <span>{s.note}</span>}{s.goTo && <span>Opens {find(s.goTo)} {s.goTo}</span>}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </article>
      ))}
      {parts.length > 0 && (
        <article className="spec spec-parts">
          <h4>Components</h4>
          <div>{parts.map((c) => <button key={c.name} data-ui onClick={() => openComponent(c.name)}>{c.name.replaceAll('-', ' ')}</button>)}</div>
        </article>
      )}
    </>
  )
}

/** The numbers on a screen. They match the points of its specs. */
export const Pins = ({ specs }: { specs: Spec[] }) => specs.map(({ box: r, padded }, i) => {
  // On a line or two of text the number would cover the first letter, so there it goes in front of it.
  const word = r.h < 150 && !padded
  return r.w > 0 && <b key={i} className="pin" style={{ left: word ? r.x - 24 : r.x, top: word ? r.y + r.h / 2 : r.y }}>{i + 1}</b>
})
