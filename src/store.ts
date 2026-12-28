import { useSyncExternalStore } from 'react'
import type { Direction, Plan, ProjectCard, Proposal, Status, Taste } from './core/protocol.ts'
import type { Component } from './core/library.ts'
import { start, type Play } from './core/play.ts'
import { withScale } from './core/taste.ts'
import { DEFAULT_SYSTEM, type Stage, type System } from './core/tokens.ts'
import { upgrade, type Node } from './core/tree.ts'
import { START, startWith, type Parts } from './core/architecture.ts'

export interface Rect { x: number; y: number; w: number; h: number }
export interface Screen {
  id: string; name: string; stage: Stage; width: number; x: number; y: number
  /** Designs are layers, prototypes are HTML. The other one stays empty. */
  nodes: Node[]; html: string
  /** The prototype screen a finished screen was made from. */
  from: string
}
/** Moodboard pictures and design references live on separate canvases. */
export type Board = 'mood' | 'design'
export interface Ref extends Rect { id: string; name: string; src: string; board: Board }
/** A website on the moodboard. Its snapshots are pictures of their own beside it. */
export interface Site extends Rect { id: string; url: string; title: string; /** Measured fonts, colors and corners. */ facts: string; error: string }
export interface Mark {
  id: string; label: string
  /** The screen or reference it sits on, with rect in that item's own coordinates. */
  item: string; rect: Rect
  /** Layers of a design, or element ids of a prototype. */
  nodes: string[]
  /** It sits on that one part as a whole, not on a box someone drew, so it follows when the part moves. */
  whole?: boolean
  note: string
  /** once: change this screen. rule: change the component, on every screen and from now on. */
  scope: 'once' | 'rule'
  /** The last question about it and what the AI said. */
  ask: string; answer: string
}
/** One thing people can do, as the pages they go through in order. */
export interface Feature { id: string; name: string; /** Ids of drawn pages. */ pages: string[]; /** What it has to do, in the person's own words. */ note: string }
/** One message to or from the assistant. about: the id of a page or a feature, or "design" for the design step. */
export interface Said { about: string; who: 'you' | 'ai'; text: string }
export interface Project {
  name: string
  /** What the person wants to make, in their own words. */
  idea: string
  sites: Site[]; refs: Ref[]; marks: Mark[]
  /** The AI's summary of the moodboard. of: the board it was made from. said: what the person wanted different. */
  taste: (Taste & { of: string; said: string[] }) | null
  /** The one the person approved. */
  direction: Direction | null
  system: System; screens: Screen[]; features: Feature[]; chat: Said[]
  /** What whoever builds it has to keep in mind. */
  notes: string[]
  parts: Parts; plan: Plan | null
  /** What the AI wrote for the document. of: what it was written from. */
  handoff: { text: string; of: string } | null
}

export type StepId = 'mood' | 'system' | 'plan' | 'design' | 'build'
/** try: clicks go into the design, so tabs, dialogs and hover work right on the canvas. */
export type Tool = 'select' | 'mark' | 'try' | 'pan'
export type Selection = { type: 'screen' | 'ref' | 'mark' | 'site'; id: string } | { type: 'node'; screen: string; id: string } | null

/** A message to the assistant, with everything it was about when it was sent. target: null is the page that is being drawn, '' a new one. */
export interface Ask { text: string; step: StepId; target: string | null; /** Its chat, if that isn't the page's own. */ feature: string; /** The one part it is about. */ part: string; /** How wide a new page gets. */ width: number }

export interface Job {
  kind: 'screen' | 'feature' | 'rule' | 'why' | 'taste' | 'roles' | 'plan' | 'handoff' | 'ask'
  /** What is being changed, if anything: a screen, or the highlight a question is about. */
  target: string
  label: string
  /** The message it answers, and the chat that message is in. */
  said: string; about: string
  started: number
  layers: number
  draft: (Omit<Screen, 'id'> & { components: Component[] }) | null
  /** An existing screen as it looks halfway through a change. The project itself only changes once the answer is complete and checked. */
  live: { nodes: Node[]; html: string; components: Component[]; at: string } | null
  text: string
  stop: () => void
}

export interface State {
  /** The open project. '' shows all projects. */
  id: string
  cards: ProjectCard[] | null
  project: Project
  past: Project[]
  future: Project[]
  step: StepId
  /** The open page of the design system: a group, "preview", or "component:" and its name. */
  section: string
  /** What the color box changes: a color, such as "brand", or one of its shades, such as "brand-300". */
  color: string
  tool: Tool
  /** Shows the edges of every group and layer. */
  outline: boolean
  /** The plan shows bars instead of words, unless this is on. */
  words: boolean
  /** What was clicked open on each screen while trying it. */
  play: Record<string, Play>
  sel: Selection
  /** The page the assistant will change, and the one that is open in the plan. '' means a new page. */
  target: string
  /** The feature that is open in the plan. '' while a single page is open. */
  feature: string
  /** What a step shows. The plan: a page that runs, a feature with its links, or everything with its specs. The build step: the parts, or the document. */
  tab: 'prototype' | 'flow' | 'blueprint' | 'parts' | 'document'
  /** The prototype in the plan as it is being clicked through. trail: the pages before this one. n: counts every move, so a page always opens fresh. */
  run: { trail: string[]; way: 'on' | 'back'; n: number }
  /** References left out of the next request. */
  off: string[]
  view: { x: number; y: number; z: number }
  job: Job | null
  /** Messages that wait for the one before, and what is typed but not sent. */
  line: Ask[]; typed: string
  /** Websites that are being opened right now. */
  opening: string[]
  proposal: Proposal | null
  notice: { text: string; bad: boolean; undo?: () => void } | null
  status: Status | null
  save: 'loading' | 'saved' | 'saving' | 'failed'
  /** Why the project could not be opened. */
  error: string
}

const EMPTY: Project = {
  name: 'Untitled project', idea: '', sites: [], refs: [], marks: [], taste: null, direction: null,
  system: DEFAULT_SYSTEM, screens: [], features: [], chat: [], notes: [], parts: START, plan: null, handoff: null,
}
const FRESH = {
  project: EMPTY, past: [], future: [], step: 'mood', section: 'type', color: 'brand', tool: 'select', outline: false, words: false, play: {}, sel: null, target: '', feature: '', tab: 'prototype', run: { trail: [], way: 'on', n: 0 }, off: [], view: { x: 80, y: 96, z: 0.5 },
  job: null, line: [], typed: '', opening: [], proposal: null, notice: null, save: 'loading', error: '',
} satisfies Partial<State>

let state: State = { ...FRESH, id: '', cards: null, status: null }
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

export const get = () => state
export const use = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state))

export function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((f) => f())
}

export const newId = () => crypto.randomUUID().slice(0, 8)
export const say = (text: string, bad = false, undo?: () => void) => set({ notice: { text, bad, undo } })

let lastTag = ''
let lastAt = 0

/** Changes the project and records undo. Quick changes with the same tag (a drag, typing) become one undo step. */
export function edit(change: (p: Project) => Project, tag = '') {
  const project = change(state.project)
  if (project === state.project) return
  const same = tag !== '' && tag === lastTag && Date.now() - lastAt < 1000
  lastTag = tag
  lastAt = Date.now()
  // The success message carries an Undo button, which would undo the wrong thing after a newer edit.
  const notice = state.notice?.bad ? state.notice : null
  set({ project, notice, past: same ? state.past : [...state.past.slice(-99), state.project], future: [] })
  scheduleSave()
}

/** What stays open in another version of the project: the feature, and the page or its drawing, as far as they are in it. */
const openIn = (p: Project) => ({
  target: [state.target, state.project.screens.find((s) => s.id === state.target)?.from].find((id) => p.screens.some((s) => s.id === id)) ?? '',
  feature: p.features.some((f) => f.id === state.feature) ? state.feature : '',
})

export function undo() {
  const project = state.past.at(-1)
  if (!project) return
  lastTag = ''
  set({ project, ...openIn(project), past: state.past.slice(0, -1), future: [state.project, ...state.future], notice: null })
  scheduleSave()
}

export function redo() {
  const [project, ...future] = state.future
  if (!project) return
  lastTag = ''
  set({ project, ...openIn(project), past: [...state.past, state.project], future })
  scheduleSave()
}

export const editSystem = (patch: Partial<System>, tag = '') =>
  edit((p) => ({ ...p, system: { ...p.system, ...patch } }), tag)
export const editScreen = (id: string, patch: Partial<Screen>, tag = '') =>
  edit((p) => ({ ...p, screens: p.screens.map((s) => (s.id === id ? { ...s, ...patch } : s)) }), tag)
export const editMark = (id: string, patch: Partial<Mark>, tag = '') =>
  edit((p) => ({ ...p, marks: p.marks.map((m) => (m.id === id ? { ...m, ...patch } : m)) }), tag)
export const editNode = (screen: string, id: string, patch: Partial<Node>, tag = '') =>
  edit((p) => ({
    ...p,
    screens: p.screens.map((s) => (s.id === screen ? { ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) } : s)),
  }), tag)

/** Which tab, dialog and so on a screen shows right now. */
export const playOf = (s: Screen, all: State['play']) => all[s.id] ?? start(s.nodes)

export const boardOf = (step: StepId): Board => (step === 'mood' ? 'mood' : 'design')

/** The tool to go back to. In the plan the prototype runs until something else is picked. */
export const homeTool = (): Tool => (inPrototype(state) ? 'try' : 'select')

/** Whether the canvas shows the running prototype. */
export const inPrototype = (s: State) => s.step === 'plan' && s.tab === 'prototype'

/** In the plan only the layout counts. In the design step a drawing has its words, because they stay. */
export const inBars = (s: State) => s.step === 'plan' && !s.words

/** Moves the prototype to a page. */
export const move = (target: string, trail: string[], way: 'on' | 'back' = 'on') => set({ target, sel: null, notice: null, run: { trail, way, n: state.run.n + 1 } })

/** The pages of a step. After the plan every page is there once: as its design, or as its drawing until there is one. */
export const pagesOf = (p: Project, step: StepId) =>
  p.screens.filter((s) => (step === 'plan' ? s.stage === 'wire' : s.stage === 'styled' || !p.screens.some((d) => d.from === s.id)))

/** What a page of the plan is shown as: its design, once the plan is done and it has one. */
export const versionOf = (page: string) => (state.step !== 'plan' && state.project.screens.find((s) => s.stage === 'styled' && s.from === page)?.id) || page

/** Whether the AI is changing a page right now, or designing it. Until it is done, nobody else should. */
export const worksOn = (job: Job | null, id: string) => job?.target === id || job?.draft?.from === id

/** Pages in a row, with room for arrows between them. */
export function inRow(screens: Screen[]): Screen[] {
  let x = 0
  return screens.map((s) => { x += s.width * 1.45; return { ...s, x: Math.round(x - s.width * 1.45), y: 0 } })
}

/** What the plan shows: the page that is open, a flow in a row, or every page. The blueprint puts them in place itself. */
function planned(p: Project): Screen[] {
  const wires = pagesOf(p, 'plan'), feature = p.features.find((f) => f.id === state.feature)
  if (state.tab === 'blueprint') return wires
  return inRow(state.tab === 'prototype' ? wires.filter((s) => s.id === state.target) : feature ? feature.pages.flatMap((id) => wires.find((w) => w.id === id) ?? []) : wires)
}

/** Opens a comment. In the plan it is always about the page it is on, so that page becomes the one to change. */
export const openMark = (id: string, item: string) => set({ sel: { type: 'mark', id }, ...(state.step === 'plan' && { target: item }) })

/** What the canvas shows in a step. */
export function onCanvas(p: Project, step: StepId) {
  const board = boardOf(step)
  // The build step only shows what is finished.
  const refs = step === 'plan' || step === 'build' ? [] : p.refs.filter((r) => r.board === board)
  const screens = board === 'mood' ? [] : step === 'plan' ? planned(p) : pagesOf(p, step)
  const ids = new Set([...refs, ...screens].map((i) => i.id))
  return { refs, screens, sites: board === 'mood' ? p.sites : [], marks: step === 'build' ? [] : p.marks.filter((m) => ids.has(m.item)) }
}

/** The id a page has in the plan. A design has one of its own. */
export const planId = (p: Project, page: string) => { const from = p.screens.find((s) => s.id === page)?.from; return p.screens.find((s) => s.id === from)?.id ?? page }

/** The open feature, if this page is in it. A page can also be open while a feature it isn't part of still is. */
export const featureWith = (s: State, page: string) => s.project.features.find((f) => f.id === s.feature && f.pages.includes(planId(s.project, page)))?.id ?? ''

export const chatNow = (s: State) => (s.step === 'design' || s.step === 'build' ? s.step : s.feature || s.target)

/** Whether something picked on the canvas has the right panel to itself: a picture, or a layer of a design with all its settings. */
export const aside = (s: State) => s.sel?.type === 'ref' || (s.step !== 'plan' && s.sel?.type === 'node')

/** Opens a step on the page that was open before, which is its design from the design step on and its drawing before. */
export function go(step: StepId) {
  const { screens } = state.project
  const at = screens.find((s) => s.id === state.target)
  const designOf = (id?: string) => screens.find((s) => s.stage === 'styled' && s.from === id)
  const wires = screens.filter((s) => s.stage === 'wire')
  const page = step !== 'design' && step !== 'build' ? (at?.stage === 'styled' ? wires.find((s) => s.id === at.from) : at) ?? (step === 'plan' ? wires[0] : undefined)
    : designOf(at?.id) ?? at ?? wires.find((s) => !designOf(s.id)) ?? screens.find((s) => s.stage === 'styled')
  set({ step, feature: '', tab: step === 'build' ? 'parts' : 'prototype' })
  move(page?.id ?? '', [])
  set({ tool: homeTool() })
  scheduleSave()
}

// ---------- saving ----------

let timer: ReturnType<typeof setTimeout> | undefined
let writing: Promise<void> | null = null
let dirty = false

// Leaving with unsaved work asks first, and saves while the question is open.
window.addEventListener('beforeunload', (e) => {
  if (!dirty) return
  e.preventDefault()
  clearTimeout(timer)
  void write()
})

function scheduleSave() {
  if (state.save === 'loading') return
  dirty = true
  clearTimeout(timer)
  timer = setTimeout(write, 500)
}

const put = (id: string, body: string) => fetch(`/api/projects/${id}`, { method: 'PUT', body }).then((r) => r.ok, () => false)

async function write() {
  clearTimeout(timer)
  while (writing) await writing
  if (!dirty) return
  dirty = false
  set({ save: 'saving' })
  writing = put(state.id, JSON.stringify({ ...state.project, step: state.step })).then((ok) => { if (!ok) dirty = true; set({ save: ok ? 'saved' : 'failed' }) })
  await writing
  writing = null
}

// ---------- projects ----------

/** Shows the project named in the address, or all of them. */
export async function route() {
  const id = location.hash.match(/^#\/p\/([a-z0-9-]+)$/)?.[1] ?? ''
  if (id === state.id && (id ? state.save !== 'loading' : state.cards)) return
  state.job?.stop()
  if (dirty) await write()
  if (state.save === 'failed') {
    // Leaving now would lose the last changes.
    history.replaceState(null, '', `#/p/${state.id}`)
    return say('Your last changes are not saved. Start the server again, then go back.', true)
  }
  dirty = false
  set({ ...FRESH, id, cards: null })
  try {
    if (!id) {
      const cards = await allCards()
      if (state.id === id) set({ cards })
      return
    }
    const saved = await call<(Project & { step: StepId; stack?: string; brief?: string }) | null>(`/api/projects/${id}`)
    if (state.id !== id) return
    if (!saved) throw new Error('There is no project at this address.')
    const { step, stack, brief, ...project } = upgrade(saved)
    set({
      project: {
        ...EMPTY, ...project, parts: project.parts ?? startWith(stack), notes: project.notes ?? (brief ? [brief] : []), direction: project.direction && withScale(project.direction),
        taste: project.taste ? { ...project.taste, directions: project.taste.directions.map(withScale) } : null,
      }, save: 'saved',
    })
    // The plan was called prototype before, and the brief was a step of its own.
    go(['prototype', 'brief'].includes(step) ? 'plan' : step)
  } catch (e) {
    if (state.id === id) set({ error: e instanceof Error ? e.message : String(e) })
  }
}

async function call<T>(path: string, method = 'GET'): Promise<T> {
  const res = await fetch(path, { method })
  if (!res.ok) throw new Error((await res.text()) || 'The local server did not answer.')
  return res.json()
}

const allCards = async () => (await call<ProjectCard[]>('/api/projects')).map((c) => {
  const { system, screens: [screen] } = upgrade({ system: c.system, screens: c.screen ? [c.screen] : [] })
  return { ...c, system, screen: screen ?? null }
})
const refresh = async () => set({ cards: await allCards() })
const orSay = (work: () => Promise<unknown>) => work().catch((e) => say(e instanceof Error ? e.message : String(e), true))

export const openProject = (id: string) => { location.hash = id ? `#/p/${id}` : '' }

const add = async (project: object) => {
  const id = newId()
  if (!(await put(id, JSON.stringify(project)))) throw new Error('The project could not be saved. Is the server running?')
  return id
}

export const createProject = () => orSay(async () => openProject(await add({ ...EMPTY, step: 'mood' })))
export const copyProject = (id: string) => orSay(async () => {
  const p = await call<Project>(`/api/projects/${id}`)
  await add({ ...p, name: `${p.name} copy` })
  await refresh()
})
export const renameProject = (id: string, name: string) => orSay(async () => {
  const p = await call<Project>(`/api/projects/${id}`)
  await put(id, JSON.stringify({ ...p, name }))
  await refresh()
})
export const deleteProject = (id: string, name: string) => orSay(async () => {
  await call(`/api/projects/${id}`, 'DELETE')
  await refresh()
  say(`${name} deleted.`, false, () => orSay(async () => { await call(`/api/projects/${id}`, 'POST'); set({ notice: null }); await refresh() }))
})

export const checkStatus = async () => {
  set({ status: null })
  const status = await fetch('/api/status').then((r) => r.json(), () => ({ connected: false, reason: 'The local server is not running.' }))
  set({ status })
}

/** The "Check again" button: says why when it still doesn't work. */
export const recheck = async () => {
  await checkStatus()
  if (!state.status!.connected) say(state.status!.reason, true)
}
