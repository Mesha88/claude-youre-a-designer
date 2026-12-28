// The whole project on one canvas, laid out as a handoff: features one below the other, and for each its screens in blue, its flow in yellow and its specs in green.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { placeFeature, placePage, topicsOf, type Spot, type Topic } from '../features.ts'
import { controlsIn, labelOf } from '../html.ts'
import { pick } from '../layers.ts'
import { edit, get, inRow, set, use, type Rect, type Screen, type State } from '../store.ts'
import { fit, pageIn, plain } from './Canvas.tsx'
import { Arrows } from './Flow.tsx'
import { DEVICES } from './Side.tsx'

const useTopics = () => {
  const { features, screens } = use((s) => s.project)
  return useMemo(() => topicsOf({ features, screens }), [features, screens])
}

/** Opens a feature without picking any of its pages. */
export function openTopic(id: string) {
  const { project, target } = get()
  set({ feature: id, sel: null, target: project.features.find((f) => f.id === id)?.pages[0] ?? target })
}

/** Brings part of the board into view, once React has drawn it. A feature is as wide as the longest one, so what counts is what is in it. */
export const show = (topic: string, page = '') => setTimeout(() => fit([...document.querySelectorAll(`.topic[data-topic="${topic}"] ${page ? `[data-page="${page}"]` : ':is(.topic-title button, .slot, .zone-empty)'}`)]))

/** Every feature with its pages, numbered like on the board. */
export function Outline({ add }: { add: () => void }) {
  const { sel, feature, target } = { sel: use((s) => s.sel), feature: use((s) => s.feature), target: use((s) => s.target) }
  return (
    <>
      {useTopics().map((t) => (
        <section key={t.id} className="outline">
          <button className="nav" aria-current={!!t.id && feature === t.id && !sel} onClick={() => { openTopic(t.id); show(t.id) }}><b>{t.no}</b><span className="clip">{t.name}</span></button>
          {t.pages.map((p) => (
            <button key={p.screen.id} className="nav" aria-current={!!sel && feature === t.id && target === p.screen.id} onClick={() => { set({ feature: t.id, target: p.screen.id, sel: { type: 'screen', id: p.screen.id } }); show(t.id, p.screen.id) }}><b>{p.no}</b><span className="clip">{p.screen.name}</span></button>
          ))}
        </section>
      ))}
      <button className="nav ghost" disabled={!use((s) => s.project.screens.length)} onClick={() => { add(); show(get().feature) }}><Plus /> New feature</button>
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
  if (page) set({ feature: topic, target: page, sel: { type: 'screen', id: page } })
}

/** The line that shows where it lands: before this one, or after the last. */
const line = (i: number, count: number, at: number | undefined) => (i === at ? 'before' : i === count - 1 && at === count ? 'after' : undefined)

// ---------- the board ----------

/** One thing a part of a page does. more: how many parts beside it do the same. */
export interface Spec { id: string; name: string; more: number; goTo: string; note: string; box: Rect }

/** note: this is the place where a comment on the page opens. */
export interface Extra { no: string; note: boolean; specs?: Spec[] }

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
    else out.push({ id: el.id, name: labelOf(el), more: 0, goTo, note, box: plain(el.getBoundingClientRect()), around, beside })
  }
  return out
}

/** drawn: goes up whenever something on one of the pages may have moved. */
export function Sheet({ draw, drawn, drop, zone }: { draw: (screen: Screen, extra: Extra) => ReactNode; drawn: number; drop: Drop | null; /** The part of the board that was used last. */ zone: string }) {
  const topics = useTopics(), feature = use((s) => s.feature)
  const root = useRef<HTMLDivElement>(null)
  const [specs, setSpecs] = useState(new Map<string, Spec[]>())
  useLayoutEffect(() => {
    setSpecs(new Map(topics.flatMap((t) => t.pages).flatMap(({ screen: { id, html } }) => {
      const item = root.current!.querySelector(`[data-item="${id}"]`), page = item && pageIn(item)
      return page?.body ? [[id, specsOf(page, html)] as const] : []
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
        const others = t.pages.filter((p) => p.screen.id !== drop?.page), here = !!drop?.page && drop.topic === t.id
        return (
          <section key={t.id} className="topic" data-topic={t.id} data-on={!!t.id && t.id === feature} data-drop={drop && !drop.page ? line(movable.indexOf(t), movable.length, drop.at) : undefined}>
            <h2 className="topic-title" title={t.id ? 'Drag to move it' : undefined}><button onClick={() => openTopic(t.id)}><b>{t.no}</b>{t.name}</button></h2>
            <Zone kind="screens" title="Screens" drop={here && (!t.id || !others.length)}>
              {t.pages.map((p) => (
                <div key={p.screen.id} className="slot" data-page={p.screen.id} data-drop={here && t.id ? line(others.indexOf(p), others.length, drop.at) : undefined}>
                  {draw(p.screen, { no: p.no, note: opens(t, p, 'screens'), specs: p.same ? undefined : specs.get(p.screen.id) })}
                </div>
              ))}
              {!t.pages.length && <p className="zone-empty">Drag a page here</p>}
            </Zone>
            {t.id && t.pages.length > 0 && <Zone kind="flow" title="Flow"><FlowRow topic={t} drawn={drawn} draw={(p) => draw(p.screen, { no: p.no, note: opens(t, p, 'flow') })} /></Zone>}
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
                {specs.get(screen.id)?.map((s, i) => (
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
    </>
  )
}

/** The numbers on a screen. They match the points of its specs. */
export const Pins = ({ specs }: { specs: Spec[] }) => specs.map(({ box: r }, i) => {
  // On a line or two of text the number would cover the first letter, so there it goes in front of it.
  const word = r.h < 150
  return r.w > 0 && <b key={i} className="pin" style={{ left: word ? r.x - 24 : r.x, top: word ? r.y + r.h / 2 : r.y }}>{i + 1}</b>
})
