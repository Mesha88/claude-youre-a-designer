import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Check, Globe, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import { addImages, addMark, addSites, askForRule, askWhy, deviceHeight, linksIn, openSite, removeSelected, sendMessage } from '../ai.ts'
import { addComponents } from '../core/library.ts'
import { act, reveal, start } from '../core/play.ts'
import { drawn } from '../core/tokens.ts'
import { topmost } from '../core/tree.ts'
import { outer, shownAs } from '../html.ts'
import { issuesOf, layersOf, pathTo, pick, step as walk } from '../layers.ts'
import { writeRule } from '../library.ts'
import { edit, editMark, featureWith, get, homeTool, inPrototype, onCanvas, openMark, pagesOf, playOf, redo, say, set, undo, use, type Mark, type Project, type Rect, type Ref, type Screen, type Selection, type Site } from '../store.ts'
import { land, landing, openTopic, Pins, Sheet, type Drop, type Extra } from './Blueprint.tsx'
import { Arrows } from './Flow.tsx'
import { NeedsAi, useReady } from './parts.tsx'
import { Tree } from './Tree.tsx'
import { WireFrame, WireRun } from './Wire.tsx'

const clampZoom = (z: number) => Math.min(4, Math.max(0.02, z))
const editing = (el: EventTarget | null) => el instanceof HTMLElement && !!el.closest('input, textarea, select, dialog')

export function zoomBy(factor: number, at?: { x: number; y: number }) {
  const box = document.querySelector('.canvas')!.getBoundingClientRect()
  const c = at ?? { x: box.width / 2, y: box.height / 2 }
  const { view } = get()
  const z = clampZoom(view.z * factor)
  set({ view: { z, x: c.x - ((c.x - view.x) * z) / view.z, y: c.y - ((c.y - view.y) * z) / view.z } })
}

/** Fits one item, a few parts, or everything, below the toolbar. */
export function fit(id?: string | Element[]) {
  const canvas = document.querySelector('.canvas')
  const items = typeof id === 'object' ? id : [...document.querySelectorAll(id ? `[data-item="${id}"]` : '[data-item], .shot-soon, .flow-end, .topic')]
  if (!canvas || !items.length) return
  const box = canvas.getBoundingClientRect()
  const { view } = get()
  const r = items.map((el) => el.getBoundingClientRect())
  const x0 = (Math.min(...r.map((b) => b.left)) - box.left - view.x) / view.z
  const y0 = (Math.min(...r.map((b) => b.top)) - box.top - view.y) / view.z
  const w = (Math.max(...r.map((b) => b.right)) - Math.min(...r.map((b) => b.left))) / view.z
  const h = (Math.max(...r.map((b) => b.bottom)) - Math.min(...r.map((b) => b.top))) / view.z
  const pad = { side: 48, top: 104, bottom: (canvas.querySelector<HTMLElement>('.dock')?.offsetHeight ?? 0) + 48 }
  const z = clampZoom(Math.min((box.width - pad.side * 2) / w, (box.height - pad.top - pad.bottom) / h, 1))
  set({ view: { z, x: (box.width - w * z) / 2 - x0 * z, y: pad.top + (box.height - pad.top - pad.bottom - h * z) / 2 - y0 * z } })
}

/** The browser can't scroll the canvas to what the Tab key has reached, so the view moves there. The start of something wider than the view comes first. */
export function reach(r: { left: number; right: number; top: number; bottom: number }) {
  const box = document.querySelector('.canvas')!.getBoundingClientRect(), { view } = get()
  const by = (from: number, to: number, min: number, max: number) => (from < min ? min - from : to > max ? Math.max(max - to, min - from) : 0)
  const x = by(r.left, r.right, box.left + 48, box.right - 48), y = by(r.top, r.bottom, box.top + 104, box.bottom - 48)
  // A page can send any number here.
  if ((x || y) && Number.isFinite(x + y)) set({ view: { ...view, x: view.x + x, y: view.y + y } })
}

/** The edges of every group. Only the drawing has them, so in the plan it comes back in front of the running page. */
export function showGroups() {
  const { outline, step, tool } = get()
  set({ outline: !outline, tool: step !== 'plan' ? tool : outline ? homeTool() : 'select' })
}

/** Fits everything once React has drawn what was just added. */
export const showAll = () => setTimeout(() => fit())

// ---------- finding layers ----------

export const pageIn = (item: Element) => item.querySelector('iframe')?.contentDocument ?? null
export const plain = (r: DOMRect): Rect => ({ x: r.left, y: r.top, w: r.width, h: r.height })

/** From the window to the item's own coordinates. */
const local = (r: Rect, item: Element): Rect => {
  const b = item.getBoundingClientRect()
  const { z } = get().view
  return { x: (r.x - b.left) / z, y: (r.y - b.top) / z, w: r.w / z, h: r.h / z }
}

/** Every layer of a drawn screen with its place. Prototypes are pages of their own, so theirs come from inside the frame. */
export function boxes(item: HTMLElement): { id: string; r: Rect }[] {
  const page = pageIn(item)
  // A form called querySelectorAll would hide the page's own.
  if (page) return [...Document.prototype.querySelectorAll.call(page, 'body [id]')].map((el) => ({ id: el.id, r: plain(el.getBoundingClientRect()) }))
  return [...item.querySelectorAll<HTMLElement>('[data-node]')].map((el) => ({ id: el.dataset.node!, r: local(plain(el.getBoundingClientRect()), item) }))
}

function layerAt(item: HTMLElement, x: number, y: number): string {
  const page = pageIn(item)
  if (page) {
    const p = local({ x, y, w: 0, h: 0 }, item)
    return page.elementFromPoint(p.x, p.y)?.closest('[id]')?.id ?? ''
  }
  return document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('[data-node]')).find((n) => n && item.contains(n))?.dataset.node ?? ''
}

/** Layers a drawn box covers: those mostly inside it, or else the smallest one around its centre. */
function covered(item: HTMLElement, box: Rect, screen: Screen): string[] {
  const all = boxes(item)
  const inside = all.filter(({ r }) => {
    const w = Math.min(r.x + r.w, box.x + box.w) - Math.max(r.x, box.x)
    const h = Math.min(r.y + r.h, box.y + box.h) - Math.max(r.y, box.y)
    return w > 0 && h > 0 && w * h >= r.w * r.h * 0.6
  }).map((n) => n.id)
  if (inside.length) return screen.stage === 'wire' ? outer(screen.html, inside).ids : topmost(screen.nodes, inside)
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2]
  return all.filter(({ r }) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h)
    .sort((a, b) => a.r.w * a.r.h - b.r.w * b.r.h).slice(0, 1).map((n) => n.id)
}

export function markLayer(screenId: string, nodeId: string) {
  const item = document.querySelector<HTMLElement>(`[data-item="${screenId}"]`)
  const box = item && boxes(item).find((b) => b.id === nodeId)
  if (box) addMark({ item: screenId, nodes: [nodeId], whole: true, rect: box.r })
}

/** look: which picture of the page it is on, when there are several. */
interface Hover { item: string; look: string; id: string; name: string; rect: Rect }

export function Canvas({ children }: { children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  const { project, view, tool, step, job } = { project: use((s) => s.project), view: use((s) => s.view), tool: use((s) => s.tool), step: use((s) => s.step), job: use((s) => s.job) }
  const [space, setSpace] = useState(false)
  const [draft, setDraft] = useState<{ item: string; rect: Rect } | null>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const [target, tab, feature] = [use((s) => s.target), use((s) => s.tab), use((s) => s.feature)]
  const { refs, screens, sites, marks } = useMemo(() => onCanvas(project, step), [project, step, target, tab, feature])
  const plan = step === 'plan', flow = plan && tab === 'flow', board = tab === 'blueprint', run = use((s) => (s.tab === 'prototype' ? s.run.n : 0))
  // The arrows and specs follow whatever the pages show.
  const [drawnAt, setDrawnAt] = useState(0)
  const redrawn = useCallback(() => setDrawnAt((n) => n + 1), [])
  const drafting = job?.draft?.from
  const [drop, setDrop] = useState<Drop | null>(null)
  // The part of the blueprint that was used last. A page is on it several times, and its comment opens there.
  const [zone, setZone] = useState('')

  // Each step, and each page of the plan, starts with everything in view.
  useEffect(() => {
    if (board) return
    fit()
    // A drawn page only has its full height once its frame has loaded.
    el.current!.querySelectorAll('iframe.wire').forEach((f) => f.addEventListener('load', () => setTimeout(fit, 50), { once: true }))
  }, [step, plan && (board ? tab : flow ? `flow ${feature}` : `${screens[0]?.id} ${screens[0]?.width} ${run}`)])
  // Bring a new page into view while it is being drawn. If nothing comes of it, show what is there.
  const drawing = job?.draft ? job.started : 0
  useEffect(() => {
    if (!drawing) return
    const { length } = get().project.screens
    fit('draft')
    return () => { if (get().project.screens.length === length) showAll() }
  }, [drawing])
  // The same goes for a part of the open page that is written below the edge.
  const writing = use((s) => (s.job?.target === s.target ? s.job.live?.at : undefined))
  useEffect(() => {
    const item = document.querySelector<HTMLElement>(`[data-item="${job?.target}"]`), box = writing && item && boxes(item).find((b) => b.id === writing)?.r
    if (!box) return
    const { view: v } = get(), below = item.getBoundingClientRect().top + (box.y + box.h) * v.z - el.current!.getBoundingClientRect().bottom + 48
    if (below > 0) set({ view: { ...v, y: v.y - below } })
  }, [writing])

  useEffect(() => {
    const canvas = el.current!
    const wheel = (e: WheelEvent) => {
      if (editing(e.target)) return
      e.preventDefault()
      const box = canvas.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) return zoomBy(Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 40 ? 0.01 : 0.002)), { x: e.clientX - box.left, y: e.clientY - box.top })
      const { view: v } = get()
      const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY]
      set({ view: { ...v, x: v.x - dx, y: v.y - dy } })
    }
    const down = (e: KeyboardEvent) => {
      if (editing(e.target)) return
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key === '0') { e.preventDefault(); zoomBy(1 / get().view.z) }
        if (key === '=' || key === '+') { e.preventDefault(); zoomBy(1.25) }
        if (key === '-') { e.preventDefault(); zoomBy(0.8) }
        return
      }
      if (key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setSpace(true) }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) walk(e.shiftKey ? 'out' : 'in')
      if (key === 'v') set({ tool: 'select' })
      if (key === 't' && (get().step === 'design' || inPrototype(get()))) set({ tool: 'try' })
      if (key === 'g' && get().step !== 'mood') showGroups()
      if (key === 'w' && get().step === 'plan') set({ words: !get().words })
      if (key === 'm' && get().step !== 'build') set({ tool: 'mark' })
      if (key === 'h') set({ tool: 'pan' })
      if (e.shiftKey && e.code === 'Digit1') fit()
      if (key === 'delete' || key === 'backspace') removeSelected()
      if (key === 'escape') {
        const { sel, tool: t } = get()
        if (t !== 'select' && t !== homeTool()) set({ tool: homeTool() })
        else if (sel?.type === 'node') set({ sel: { type: 'screen', id: sel.screen } })
        else if (sel) set({ sel: null })
        else if (t !== homeTool()) set({ tool: homeTool() })
        else get().job?.stop()
      }
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') setSpace(false) }
    const paste = (e: ClipboardEvent) => {
      if (editing(e.target)) return
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) { e.preventDefault(); void addImages(files, centre()).then(showAll) }
      else bring(e.clipboardData?.getData('text') ?? '', centre())
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('paste', paste)
    return () => {
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('paste', paste)
    }
  }, [])

  const track = (e: PointerEvent, move: (dx: number, dy: number, e: globalThis.PointerEvent) => void, end: (moved: boolean) => void) => {
    const canvas = el.current!
    const [x, y] = [e.clientX, e.clientY]
    let moved = false
    canvas.setPointerCapture(e.pointerId)
    const onMove = (m: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < 4) return
      moved = true
      move(m.clientX - x, m.clientY - y, m)
    }
    const onEnd = (u: globalThis.PointerEvent) => {
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onEnd)
      canvas.removeEventListener('pointercancel', onEnd)
      end(moved && u.type === 'pointerup')
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onEnd)
    canvas.addEventListener('pointercancel', onEnd)
  }

  const pan = (e: PointerEvent, click?: () => void) => {
    const start = get().view
    track(e, (dx, dy) => set({ view: { ...start, x: start.x + dx, y: start.y + dy } }), (moved) => { if (!moved) click?.() })
  }

  const onPointerDown = (e: PointerEvent) => {
    const at = e.target as HTMLElement
    if (at.closest('[data-ui]')) return
    // Trying a design: the click belongs to its buttons, not to the canvas.
    if (e.button === 0 && tool === 'try' && !space && at.closest('.tree')) return
    setHover(null)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (e.button === 1 || (e.button === 0 && (space || tool === 'pan'))) return pan(e)
    if (e.button !== 0) return
    const item = at.closest<HTMLElement>('[data-item]') ?? at.closest('[data-label]')?.parentElement?.querySelector<HTMLElement>('[data-item]')
    const id = item?.dataset.item
    const topic = at.closest<HTMLElement>('.topic'), from = topic?.dataset.topic ?? ''
    if (from && at.closest('.topic-title') && tool === 'select') return carry(e, topic!, from, () => openTopic(from))
    if (!item || !id) return pan(e, () => (topic ? openTopic(from) : set({ sel: null })))
    if (topic) {
      set({ feature: from })
      setZone(at.closest<HTMLElement>('.zone')!.dataset.zone!)
    }
    const screen = project.screens.find((s) => s.id === id)

    if (tool === 'mark') {
      const b = item.getBoundingClientRect()
      const clampX = (x: number) => Math.min(b.right, Math.max(b.left, x))
      const clampY = (y: number) => Math.min(b.bottom, Math.max(b.top, y))
      const from = { x: e.clientX, y: e.clientY }
      let box = new DOMRect(from.x, from.y, 0, 0)
      track(e, (_dx, _dy, m) => {
        const [x, y] = [clampX(m.clientX), clampY(m.clientY)]
        box = new DOMRect(Math.min(from.x, x), Math.min(from.y, y), Math.abs(x - from.x), Math.abs(y - from.y))
        setDraft({ item: id, rect: local(plain(box), item) })
      }, (moved) => {
        setDraft(null)
        if (moved && box.width > 4 && box.height > 4) {
          const rect = local(plain(box), item)
          addMark({ item: id, rect, nodes: screen ? covered(item, rect, screen) : [] })
        } else if (screen) {
          // A click instead of a drag picks the layer under the pointer.
          const node = layerAt(item, from.x, from.y)
          if (node) markLayer(id, node)
        } else {
          const ref = refs.find((r) => r.id === id)
          if (ref) addMark({ item: id, nodes: [], rect: around(ref, local({ ...from, w: 0, h: 0 }, item)) })
        }
      })
      return
    }

    const site = project.sites.find((s) => s.id === id)
    const start = screen ?? site ?? project.refs.find((r) => r.id === id)
    if (!start) return
    const click = () => {
      if (!screen) return set({ sel: { type: site ? 'site' : 'ref', id } })
      // A drawing between the designs is only there to be designed. Its parts are changed in the plan.
      const node = at.closest('.frame') && (plan || screen.stage === 'styled') ? layerAt(item, e.clientX, e.clientY) : ''
      // The empty background is the screen itself, and so is its name above it.
      if (node && pathTo(layersOf(screen), node).length > (screen.stage === 'styled' ? 1 : 0)) pick(screen, node)
      else set({ sel: { type: 'screen', id }, target: id })
    }
    const slot = at.closest<HTMLElement>('.slot')
    if (slot && tool === 'select') return carry(e, slot, from, click)
    // The plan and the blueprint put their pages in place themselves, so dragging one moves the view.
    if (plan || board) return pan(e, click)
    track(e, (dx, dy) => {
      const { z } = get().view
      const to = { x: Math.round(start.x + dx / z), y: Math.round(start.y + dy / z) }
      edit((p) => ({
        ...p,
        screens: p.screens.map((s) => (s.id === id ? { ...s, ...to } : s)),
        refs: p.refs.map((r) => (r.id === id ? { ...r, ...to } : r)),
        sites: p.sites.map((s) => (s.id === id ? { ...s, ...to } : s)),
      }), `move-${id}`)
    }, (moved) => { if (!moved) click() })
  }

  /** Drags a page or a whole feature of the blueprint to another place. */
  const carry = (e: PointerEvent, moved: HTMLElement, from: string, click: () => void) => {
    let [to, went]: [Drop | null, boolean] = [null, false]
    track(e, (dx, dy, m) => {
      const { z } = get().view
      went = true
      moved.dataset.carried = ''
      moved.style.transform = `translate(${dx / z}px, ${dy / z}px)`
      setDrop((to = landing(moved, m.clientX, m.clientY)))
    }, (done) => {
      delete moved.dataset.carried
      moved.style.transform = ''
      setDrop(null)
      if (done && to) land(to, from)
      else if (!went) click()
    })
  }

  /** Shows what a click would pick. */
  const onPointerMove = (e: PointerEvent) => {
    const item = e.buttons || space || !['select', 'mark'].includes(tool) ? null : (e.target as HTMLElement).closest<HTMLElement>('[data-item]')
    const screen = item && !(e.target as HTMLElement).closest('[data-ui]') && screens.find((s) => s.id === item.dataset.item && (plan || s.stage === 'styled'))
    const id = screen ? layerAt(item, e.clientX, e.clientY) : '', look = item?.dataset.look ?? ''
    if (!screen || !id) return hover && setHover(null)
    if (hover?.id === id && hover.item === screen.id && hover.look === look) return
    const layer = layersOf(screen).find((l) => l.id === id)
    const box = boxes(item).find((b) => b.id === id)
    setHover(layer && box ? { item: screen.id, look, id, name: layer.use || layer.name, rect: box.r } : null)
  }

  // The same lists as long as no comment changes, so moving the view doesn't draw every page again.
  const notes = useMemo(() => new Map(marks.map((m) => [m.item, marks.filter((x) => x.item === m.item)])), [marks])
  const overlays = (id: string) => notes.get(id) ?? NONE
  // shortcut: every page runs on its own in each place it is shown, share one copy when a project gets past 20 or so pages.
  const draw = (s: Screen, extra?: Extra) => <ScreenItem key={`${s.id} ${extra?.look?.at ?? ''} ${plan ? run : ''}`} screen={s} project={project} busy={job?.target === s.id} marks={overlays(s.id)} draft={draft?.item === s.id ? draft.rect : null} hover={hover?.item === s.id && hover.look === (extra?.look?.at ?? '') ? hover : null} moved={flow || board ? redrawn : undefined} {...extra} />
  return (
    <div
      ref={el} className="canvas" data-tool={space ? 'pan' : tool} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerLeave={() => setHover(null)} onKeyUp={(e) => { if (e.key === 'Tab' && !(e.ctrlKey || e.altKey || e.metaKey) && (e.target as Element).matches('.world *')) reach((e.target as Element).getBoundingClientRect()) }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const box = el.current!.getBoundingClientRect()
        const to = { x: Math.round((e.clientX - box.left - view.x) / view.z), y: Math.round((e.clientY - box.top - view.y) / view.z) }
        if (e.dataTransfer.files.length) void addImages(e.dataTransfer.files, to).then(showAll)
        else bring(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text'), to)
      }}
    >
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, '--z': view.z } as CSSProperties}>
        {sites.map((s) => <SiteItem key={s.id} site={s} />)}
        {refs.map((r) => <RefItem key={r.id} item={r} marks={overlays(r.id)} draft={draft?.item === r.id ? draft.rect : null} />)}
        {board ? <Sheet draw={draw} drawn={drawnAt} drop={drop} zone={zone} /> : screens.map((s) => s.id !== drafting && draw(s))}
        {flow && <Arrows screens={screens} drawn={drawnAt} />}
        {job?.draft && !flow && !board && (
          <div className="item" style={{ translate: `${job.draft.x}px ${job.draft.y}px`, width: job.draft.width }}>
            <div className="item-label"><span>{job.draft.name}</span></div>
            <div className="frame working" data-item="draft" style={{ minHeight: deviceHeight(job.draft.width) }}>
              {job.draft.stage === 'wire' ? <WireFrame html={job.draft.html} system={project.system} width={job.draft.width} zoom={view.z} />
                : <Tree nodes={job.draft.nodes} system={drawn(addComponents(project.system, job.draft.components))} />}
            </div>
          </div>
        )}
      </div>
      {children}
    </div>
  )
}

export const centre = () => {
  const box = document.querySelector('.canvas')!.getBoundingClientRect()
  const { view } = get()
  return { x: Math.round((box.width / 2 - view.x) / view.z), y: Math.round((box.height / 3 - view.y) / view.z) }
}

/** Links go on the moodboard as snapshots. Anything else that isn't a picture stays out. */
function bring(text: string, at: { x: number; y: number }) {
  const links = linksIn(text)
  if (!links.length) return
  if (get().step !== 'mood') return say(`Links go on the moodboard.${get().step === 'design' ? ' Here you can add pictures.' : ''}`, true)
  void addSites(links, at)
  showAll()
}

/** A click on a picture means the part around it. */
const around = (ref: Ref, p: Rect): Rect => {
  const [w, h] = [Math.min(280, ref.w), Math.min(200, ref.h)]
  return { w, h, x: Math.min(ref.w - w, Math.max(0, p.x - w / 2)), y: Math.min(ref.h - h, Math.max(0, p.y - h / 2)) }
}

const NONE: Mark[] = []
const isSel = (sel: Selection, type: string, id: string) => sel?.type === type && sel.id === id

const ScreenItem = memo(function ScreenItem({ screen, project, busy, marks, draft, hover, moved, no, specs, look, note = true }: { screen: Screen; project: Project; busy: boolean; marks: Mark[]; draft: Rect | null; hover: Hover | null; /** Called when its parts may have moved. */ moved?: () => void } & Partial<Extra>) {
  const { sel, target, tool, outline, zoom, plays } = { sel: use((s) => s.sel), target: use((s) => s.target), tool: use((s) => s.tool), outline: use((s) => s.outline), zoom: use((s) => s.view.z), plays: use((s) => s.play) }
  const wire = screen.stage === 'wire'
  const live = use((s) => (s.job?.target === screen.id ? s.job.live : null))
  const system = useMemo(() => drawn(live ? addComponents(project.system, live.components) : project.system), [project.system, live])
  const frame = useRef<HTMLDivElement>(null)
  // Where the AI is working right now. Measured after the new layers are drawn.
  const [touched, setTouched] = useState<Rect | null>(null)
  useLayoutEffect(() => setTouched(live ? boxes(frame.current!).find((b) => b.id === live.at)?.r ?? null : null), [live])
  const issues = useMemo(() => issuesOf(screen, project), [screen, project])
  const hard = issues.some((i) => i.hard)
  const node = sel?.type === 'node' && sel.screen === screen.id ? sel.id : ''
  // On the blueprint every copy of a page keeps its own look.
  const play = useMemo(() => (look ? reveal(screen.nodes, look.at, start(screen.nodes)) : playOf(screen, plays)), [look, screen, plays])
  const trying = tool === 'try' && !wire
  // In the plan the page runs on top of its drawing. The drawing follows, so a comment sits on what was open at that moment.
  const plan = use((s) => s.step === 'plan'), running = plan && wire && !busy
  // Writing down what a part does changes nothing on the page, so it goes on running.
  const runs = useMemo(() => screen.html.replace(/ data-note="[^"]*"/g, ''), [screen.html])
  const [now, setNow] = useState({ of: '', html: '' })
  const shows = useCallback((html: string) => setNow({ of: runs, html: shownAs(html, runs) }), [runs])
  const [spots, setSpots] = useState<{ id: string; r: Rect }[]>([])
  const measure = useCallback(() => { setSpots(boxes(frame.current!)); moved?.() }, [moved])
  const placed = marks.map((m) => { const spot = m.whole && spots.find((b) => b.id === m.nodes[0])?.r; return spot && spot.w ? { ...m, rect: spot } : m })
  return (
    <div className="item" style={{ translate: `${screen.x}px ${screen.y}px`, width: screen.width }}>
      <div className="item-label" data-label data-active={target === screen.id}>
        <span>{no && <b>{no}</b>}{look?.name || screen.name}</span>
        {(!wire || issues.length > 0) && !look?.at && (
          <span className={hard ? 'badge bad' : issues.length ? 'badge warn' : 'badge good'} title={issues.map((i) => i.text).join('\n') || 'Every value comes from your system'}>
            {issues.length ? <TriangleAlert /> : <Check />}
            {hard ? 'Off system' : issues.length ? `${issues.length} to look at` : 'On system'}
          </span>
        )}
      </div>
      <div ref={frame} className={live ? 'frame live' : busy ? 'frame working' : 'frame'} data-item={screen.id} data-look={look?.at} data-selected={isSel(sel, 'screen', screen.id)} data-target={target === screen.id} data-outline={outline}
        style={{ minHeight: deviceHeight(screen.width), '--device': `${deviceHeight(screen.width)}px` } as CSSProperties}>
        {wire ? <WireFrame html={live?.html ?? (running && now.of === runs ? now.html : screen.html)} system={project.system} width={screen.width} selected={node} outline={outline} zoom={zoom} drawn={measure} />
          : (
            <Tree nodes={live?.nodes ?? screen.nodes} system={system} refs={project.refs} play={play} onUse={trying ? (n, does, text) => {
              if (does) set({ play: { ...get().play, [screen.id]: act(does, playOf(screen, get().play), text) } })
              const next = n?.goTo && pagesOf(project, get().step).find((s) => s.name === n.goTo)
              if (next) { set({ target: next.id, sel: null }); fit(next.id) }
            } : undefined} />
          )}
        {running && <WireRun html={runs} system={project.system} shows={shows} />}
        {hover && hover.id !== node && <div className="hovered" style={at(hover.rect)}><span>{hover.name}</span></div>}
        {specs && !live && <Pins specs={specs} />}
        {touched && <div className="touched" style={at(touched)}><span>AI</span></div>}
        {!live && <Marks marks={placed} draft={draft} role={plan || target === screen.id ? 'change' : 'take'} note={note} />}
      </div>
      {node && !wire && <style>{`[data-item="${screen.id}"] [data-node="${CSS.escape(node)}"]{outline:calc(0.125rem/var(--z)) solid var(--accent) !important;outline-offset:calc(-0.0625rem/var(--z))}`}</style>}
    </div>
  )
})

function SiteItem({ site }: { site: Site }) {
  const sel = use((s) => s.sel)
  const busy = use((s) => s.opening.includes(site.id))
  const host = new URL(site.url).hostname.replace(/^www\./, '')
  return (
    <>
      <div className="item" style={{ translate: `${site.x}px ${site.y}px`, width: site.w }}>
        <div className="site" data-item={site.id} data-selected={isSel(sel, 'site', site.id)} style={{ minHeight: site.h }}>
          <Globe />
          <strong>{site.title || host}</strong>
          <span>{host}</span>
          {busy ? <p role="status">Taking snapshots of the main pages</p> : site.error && <><p className="warn">{site.error}</p><button data-ui onClick={() => void openSite(site.id)}>Try again</button></>}
        </div>
      </div>
      {busy && [0, 1, 2].map((i) => <div key={i} className="item shot-soon" style={{ translate: `${site.x + 360 + i * 520}px ${site.y}px`, width: 480, height: 900 }} />)}
    </>
  )
}

const RefItem = memo(function RefItem({ item, marks, draft }: { item: Ref; marks: Mark[]; draft: Rect | null }) {
  const sel = use((s) => s.sel)
  return (
    <div className="item" style={{ translate: `${item.x}px ${item.y}px`, width: item.w }}>
      <div className="item-label" data-label><span>{item.name}</span></div>
      <div className="frame ref" data-item={item.id} data-selected={isSel(sel, 'ref', item.id)} style={{ height: item.h }}>
        <img src={item.src} alt={item.name} draggable={false} />
        <Marks marks={marks} draft={draft} role="take" />
      </div>
    </div>
  )
})

const at = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h })

/** note: false where only the comment's place is shown, because it opens on another copy of the page. */
function Marks({ marks, draft, role, note = true }: { marks: Mark[]; draft: Rect | null; role: 'change' | 'take'; note?: boolean }) {
  const sel = use((s) => s.sel)
  return (
    <>
      {draft && <div className="mark" data-role={role} style={at(draft)} />}
      {marks.map((m) => (
        <div key={m.id} className="mark" data-role={m.scope === 'rule' ? 'rule' : role} style={at(m.rect)}>
          <button data-ui className="mark-tag" onClick={() => openMark(m.id, m.item)} title={m.note || (role === 'change' ? 'Change this' : 'Take this')}>{m.label}</button>
          {note && isSel(sel, 'mark', m.id) && <MarkNote mark={m} role={role} />}
        </div>
      ))}
    </>
  )
}

function MarkNote({ mark, role }: { mark: Mark; role: 'change' | 'take' }) {
  const box = useRef<HTMLDivElement>(null)
  // The browser would scroll the canvas itself to get to the text box.
  useLayoutEffect(() => box.current!.querySelector('textarea')?.focus({ preventScroll: true }), [mark.id])
  const [step, target, screens, job] = [use((s) => s.step), use((s) => s.target), use((s) => s.project.screens), use((s) => s.job)]
  const connected = use((s) => !!s.status?.connected)
  const ready = useReady()
  const screen = screens.find((s) => s.id === mark.item)
  const design = screen?.stage === 'styled'
  const rule = design && mark.scope === 'rule'
  const feature = use((s) => featureWith(s, mark.item))
  const done = () => set({ sel: null })
  // Brings the note into view when it opens past the edge or behind a message.
  useLayoutEffect(() => {
    const [b, c] = [box.current!.getBoundingClientRect(), document.querySelector('.canvas')!.getBoundingClientRect()]
    const floor = Math.min(c.bottom, document.querySelector('.dock')?.getBoundingClientRect().top ?? c.bottom) - 16
    const { view } = get()
    const [dx, dy] = [Math.min(0, c.right - 16 - b.right) || Math.max(0, c.left + 16 - b.left), Math.min(0, floor - b.bottom) || Math.max(0, c.top + 64 - b.top)]
    if (dx || dy) set({ view: { ...view, x: view.x + dx, y: view.y + dy } })
  }, [mark.id, mark.scope])
  if (step === 'mood') return <div data-ui ref={box} className="mark-note wide-note"><Why mark={mark} done={done} /></div>

  const send = async () => {
    if (!mark.note.trim()) return done()
    if (rule) return connected ? void askForRule(mark.note, mark.item, mark.nodes, mark.id) : writeRule(mark)
    done()
  }
  return (
    <div data-ui ref={box} className="mark-note">
      <strong>{mark.label}: {rule ? 'a rule for every screen' : role === 'change' ? 'change this' : 'take this'}</strong>
      {design && (
        <div className="scope" role="group" aria-label="How far this goes">
          <button aria-pressed={!rule} title="Only changes this screen" onClick={() => editMark(mark.id, { scope: 'once' })}>One time</button>
          <button aria-pressed={rule} title="Goes into the design system and changes every screen" onClick={() => editMark(mark.id, { scope: 'rule' })}>Rule</button>
        </div>
      )}
      <textarea
        rows={3} value={mark.note} aria-label={`Note for comment ${mark.label}`}
        placeholder={rule ? 'Such as: buttons are 12px apart' : role === 'change' ? 'What should change here?' : 'What do you like about it? (optional)'}
        onChange={(e) => editMark(mark.id, { note: e.target.value }, `note-${mark.id}`)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); done() }
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() }
        }}
      />
      {rule && !connected && <p className="hint">The AI is not connected. The rule is saved on the component's page, where you set the values yourself.</p>}
      <div className="mark-actions">
        <button className="icon" aria-label="Remove comment" title="Remove comment" onClick={removeSelected}><Trash2 /></button>
        <span className="grow" />
        {!rule && role === 'change' && target === mark.item && <button disabled={!ready || !mark.note.trim()} onClick={() => void sendMessage({ text: '', step, target, feature, part: '', width: screen!.width })}>Change it now</button>}
        {rule ? <button className="primary" disabled={!mark.note.trim() || !!job} onClick={() => void send()}>{connected ? 'Add rule' : 'Write it down'}</button> : <button onClick={done}>Done</button>}
      </div>
    </div>
  )
}

const WHY = 'Why does this look good?'

/** On the moodboard a comment says what you like, and can be asked about. */
function Why({ mark, done }: { mark: Mark; done: () => void }) {
  const [ask, setAsk] = useState(mark.ask || WHY)
  const job = use((s) => s.job)
  const ready = useReady()
  const busy = job?.kind === 'why' && job.target === mark.id
  const answer = busy ? job.text : mark.answer
  return (
    <>
      <strong>{mark.label}: you like this</strong>
      <textarea rows={2} value={mark.note} aria-label={`Note for comment ${mark.label}`} placeholder="What do you like about it? (optional)"
        onChange={(e) => editMark(mark.id, { note: e.target.value }, `note-${mark.id}`)}
        onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); done() } }} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (ready && ask.trim()) void askWhy(mark, ask.trim()) }}>
        <input className="grow" aria-label="Ask the AI about this" value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') done() }} />
        <button disabled={!ready || !ask.trim()}><Sparkles /> Ask</button>
      </form>
      <NeedsAi />
      {(busy || answer) && <p className="answer" aria-live="polite">{answer || 'Looking at it'}</p>}
      <div className="mark-actions">
        <button className="icon" aria-label="Remove comment" title="Remove comment" onClick={removeSelected}><Trash2 /></button>
        <button onClick={done}>Done</button>
      </div>
    </>
  )
}

export function useHistoryKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || editing(e.target)) return
      const key = e.key.toLowerCase()
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      if (key === 'y') { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
}
