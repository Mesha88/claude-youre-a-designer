import type {
  Answer, AskRequest, FeaturePlan, FeatureRequest, HandoffRequest, Highlight, Picture, Plan, PlanRequest, Proposal, RolesRequest, RuleRequest, ScreenEvent, ScreenRequest,
  Sheet, Snapshot, Taste, TasteRequest, TextEvent, ValueEvent, WhyRequest,
} from './core/protocol.ts'
import { chooseAll, partsText } from './core/architecture.ts'
import { stamp } from './core/handoff.ts'
import { addComponents, type Component } from './core/library.ts'
import { applyRule, type RuleAnswer } from './core/rule.ts'
import { directionText } from './core/taste.ts'
import { root, subtree, topmost, type Node } from './core/tree.ts'
import { controlsIn, elementIn, outer, swap, tidy } from './html.ts'
import { placePage } from './features.ts'
import { briefOf } from './spec.tsx'
import { boardOf, edit, editMark, featureWith, get, homeTool, move, newId, onCanvas, openMark, pagesOf, planId, say, set, worksOn, type Ask, type Board, type Job, type Mark, type Project, type Rect, type Ref, type Screen, type Site } from './store.ts'

export const deviceHeight = (width: number) => (width < 600 ? 844 : width < 1000 ? 1024 : 900)
const drawnHeight = (id: string, width: number) =>
  document.querySelector<HTMLElement>(`[data-item="${id}"]`)?.offsetHeight ?? deviceHeight(width)

// ---------- talking to the server ----------

async function events<T>(path: string, body: unknown, signal: AbortSignal | undefined, on: (e: T) => void) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) throw new Error((await res.text()) || 'The local server did not answer.')
  let rest = ''
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream()) as unknown as AsyncIterable<string>) {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()!
    for (const line of lines) if (line) on(JSON.parse(line) as T)
  }
}

const CUT = 'The connection closed before the answer was finished. Nothing was changed. Try again.'

async function value<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let out: { value: T } | null = null
  await events<ValueEvent<T>>(path, body, signal, (e) => {
    if (e.t === 'error') throw new Error(e.message)
    if (e.t === 'retry') patchJob({ label: 'Fixing an answer that broke the rules' })
    if (e.t === 'done') out = e
  })
  if (!out) throw new Error(CUT)
  return (out as { value: T }).value
}

async function writing(path: string, body: unknown, signal: AbortSignal): Promise<string> {
  let [text, finished] = ['', false]
  await events<TextEvent>(path, body, signal, (e) => {
    if (e.t === 'text') patchJob({ text: (text += e.text) })
    if (e.t === 'error') throw new Error(e.message)
    if (e.t === 'done') finished = true
  })
  if (!finished) throw new Error(CUT)
  return text.trim()
}

const patchJob = (patch: Partial<Job>) => { const { job } = get(); if (job) set({ job: { ...job, ...patch } }) }

/** Runs one AI job with a Stop button. Resolves false when it failed or was stopped. */
async function run(job: Pick<Job, 'kind' | 'label'> & Partial<Job>, work: (signal: AbortSignal) => Promise<void>): Promise<boolean> {
  if (get().job) return false
  const stop = new AbortController()
  set({ notice: null, job: { target: '', said: '', about: '', started: Date.now(), layers: 0, draft: null, live: null, text: '', ...job, stop: () => stop.abort() } })
  try {
    await work(stop.signal)
    return true
  } catch (e) {
    if (!stop.signal.aborted) say(e instanceof Error ? e.message : String(e), true)
    return false
  } finally {
    set({ job: null })
  }
}

// ---------- pictures ----------

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const img = new Image()
  img.onload = () => ok(img)
  img.onerror = () => no(new Error('This image could not be read.'))
  img.src = src
})

async function jpeg(src: CanvasImageSource, from: [number, number, number, number], scale: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(from[2] * scale))
  canvas.height = Math.max(1, Math.round(from[3] * scale))
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.drawImage(src, ...from, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.86)
}

const strip = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1)

async function shrink(src: string, longest = 1568) {
  const img = await loadImage(src)
  const [w, h] = [img.naturalWidth, img.naturalHeight]
  return strip(Math.max(w, h) <= longest ? src : await jpeg(img, [0, 0, w, h], longest / Math.max(w, h)))
}

async function crop(ref: Ref, mark: Mark) {
  const img = await loadImage(ref.src)
  const k = img.naturalWidth / ref.w
  const [w, h] = [mark.rect.w * k, mark.rect.h * k]
  return strip(await jpeg(img, [mark.rect.x * k, mark.rect.y * k, w, h], Math.min(2, 1568 / Math.max(w, h))))
}

// ---------- placing things on the canvas ----------

/** Moves a box right or down until it covers nothing on its canvas. */
function free(p: Project, board: Board, box: Rect, way: 'right' | 'down', gap: number) {
  const items: Rect[] = [
    ...p.refs.filter((r) => r.board === board),
    ...(board === 'mood' ? p.sites.map((s) => ({ ...s, w: ROW })) : p.screens.map((s) => ({ x: s.x, y: s.y, w: s.width, h: drawnHeight(s.id, s.width) }))),
  ]
  const { w, h } = box
  let { x, y } = box
  for (;;) {
    const hit = items.find((i) => x < i.x + i.w + gap && x + w + gap > i.x && y < i.y + i.h + gap && y + h + gap > i.y)
    if (!hit) return { x, y }
    if (way === 'right') x = hit.x + hit.w + gap
    else y = hit.y + hit.h + gap
  }
}

/** A design takes the place of its drawing. Anything else goes next to what is there. */
function place(p: Project, stage: Screen['stage'], width: number, from?: Screen) {
  if (from) return { x: from.x, y: from.y }
  const first = p.screens.find((s) => s.stage === stage)
  return free(p, 'design', { x: first?.x ?? 0, y: first?.y ?? 0, w: width, h: deviceHeight(width) }, 'right', 120)
}

export async function addImages(files: Iterable<File>, at: { x: number; y: number }) {
  if (['plan', 'build'].includes(get().step)) return say('Pictures go on the moodboard or into the design step.', true)
  const board = boardOf(get().step)
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue
    const url = URL.createObjectURL(file)
    try {
      const img = await loadImage(url)
      const [w, h] = [img.naturalWidth, img.naturalHeight]
      const src = await jpeg(img, [0, 0, w, h], Math.min(1, 1600 / Math.max(w, h)))
      const show = Math.min(1, 900 / w)
      const box: Rect = { ...at, w: Math.round(w * show), h: Math.round(h * show) }
      const ref: Ref = { id: newId(), board, name: file.name.replace(/\.\w+$/, '') || 'Reference', src, ...box, ...free(get().project, board, box, 'down', 160) }
      edit((p) => ({ ...p, refs: [...p.refs, ref] }))
      at = { x: ref.x + ref.w + 160, y: ref.y }
    } catch {
      say(`${file.name} is not an image this browser can read.`, true)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

// ---------- websites on the moodboard ----------

export const CARD = { w: 320, h: 200 }
export const SHOT = { w: 480, h: 900, gap: 40 }
/** A card with its three snapshots. */
const ROW = CARD.w + 3 * (SHOT.w + SHOT.gap)

/** The links in a pasted text, or nothing when it holds anything else. */
export function linksIn(text: string): string[] {
  const words = text.trim().split(/[\s,]+/).filter(Boolean)
  const links = words.map((w) => (/^https?:\/\//i.test(w) ? w : /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?$/i.test(w) ? `https://${w}` : ''))
  return links.every((l) => l && URL.canParse(l)) ? links : []
}

export async function addSites(links: string[], at: { x: number; y: number }) {
  const added = links.map((url): Site => {
    const box = { ...at, w: ROW, h: SHOT.h }
    const site: Site = { id: newId(), url, title: '', facts: '', error: '', ...CARD, ...free(get().project, 'mood', box, 'down', 120) }
    edit((p) => ({ ...p, sites: [...p.sites, site] }), 'sites')
    return site
  })
  set({ opening: [...get().opening, ...added.map((s) => s.id)] })
  // Every link starts a browser of its own, so only three run at once.
  const line = added.values()
  await Promise.all([1, 2, 3].map(async () => { for (const s of line) await openSite(s.id) }))
}

export async function openSite(id: string) {
  const { id: project, opening } = get()
  const site = () => (get().id === project ? get().project.sites.find((s) => s.id === id) : undefined)
  const patch = (change: Partial<Site>, refs: Ref[] = []) =>
    edit((p) => ({ ...p, refs: [...p.refs, ...refs], sites: p.sites.map((s) => (s.id === id ? { ...s, ...change } : s)) }), `site-${id}`)
  const url = site()?.url
  if (!url) return
  if (!opening.includes(id)) set({ opening: [...opening, id] })
  try {
    const shot = await value<Snapshot>('/api/snapshot', { url })
    const pages = await Promise.all(shot.pages.map(async (page) => {
      const src = `data:image/jpeg;base64,${page.jpeg}`
      const img = await loadImage(src)
      return { url: new URL(page.url), src, h: Math.round((img.naturalHeight * SHOT.w) / img.naturalWidth) }
    }))
    const card = site()
    if (!card) return
    patch({ title: shot.title, facts: shot.facts, error: '' }, pages.map((page, i): Ref => ({
      id: newId(), board: 'mood', src: page.src, name: (page.url.hostname.replace(/^www\./, '') + page.url.pathname).replace(/\/$/, ''),
      x: card.x + CARD.w + SHOT.gap + i * (SHOT.w + SHOT.gap), y: card.y, w: SHOT.w, h: page.h,
    })))
  } catch (e) {
    if (site()) patch({ error: e instanceof Error ? e.message : String(e) })
  } finally {
    set({ opening: get().opening.filter((x) => x !== id) })
  }
}

export const askWhy = (mark: Mark, question: string) => {
  const ref = get().project.refs.find((r) => r.id === mark.item)
  if (!ref) return
  return run({ kind: 'why', target: mark.id, label: `Looking at ${mark.label}` }, async (signal) => {
    const [whole, part] = await Promise.all([shrink(ref.src), crop(ref, mark)])
    const body: WhyRequest = { question, note: mark.note, from: ref.name, whole, part }
    const answer = await writing('/api/why', body, signal)
    editMark(mark.id, { ask: question, answer })
  })
}

/** Requests with many pictures get slow and expensive, so only this many go along. */
export const MOST_PICTURES = 40

/** Everything the summary is made from. A different value means the board changed since. */
export function boardKey(p: Project) {
  const { refs, sites, marks } = onCanvas(p, 'mood')
  return JSON.stringify([p.idea, refs.map((r) => r.id), sites.map((s) => s.facts), marks.map((m) => [m.item, m.rect, m.note, m.answer])])
}

/** Sums up the moodboard. wish: what should be different about the summary they are looking at. */
export const askForTaste = (wish = '') => run({ kind: 'taste', label: wish ? 'Updating the summary' : 'Summing up your moodboard' }, async (signal) => {
  const { project: p } = get()
  const { refs, marks } = onCanvas(p, 'mood')
  const { of: _, said = [], ...earlier } = p.taste ?? {}
  const now = { of: boardKey(p), said: wish ? [...said, wish] : said }
  const body: TasteRequest = {
    idea: p.idea,
    pictures: await Promise.all(refs.slice(0, MOST_PICTURES).map(async (r): Promise<Picture> => ({ id: r.id, name: r.name, jpeg: await shrink(r.src) }))),
    sites: p.sites.filter((s) => s.facts).map((s) => ({ name: s.title || s.url, facts: s.facts })),
    likes: await Promise.all(marks.map(async (m) => {
      const ref = refs.find((r) => r.id === m.item)!
      return { label: m.label, from: ref.name, note: m.note, answer: m.answer, jpeg: await crop(ref, m) }
    })),
    earlier: p.taste && (earlier as Taste), said: now.said,
  }
  const taste = await value<Taste>('/api/taste', body, signal)
  edit((q) => ({ ...q, taste: { ...taste, ...now } }))
})

export const askForRoles = () => run({ kind: 'roles', label: 'Picking semantic colors' }, async (signal) => {
  const { idea, direction, system } = get().project
  const body: RolesRequest = { about: idea, direction: directionText(direction), system }
  set({ proposal: await value<Proposal>('/api/roles', body, signal) })
})

// ---------- screens ----------

async function highlightsFor(p: Project, target: string, marks: Mark[]): Promise<Highlight[]> {
  return Promise.all(marks.map(async (m): Promise<Highlight> => {
    const base = { label: m.label, note: m.note, role: m.item === target ? 'change' as const : 'take' as const }
    const screen = p.screens.find((s) => s.id === m.item)
    if (screen?.stage === 'wire') return { ...base, from: `the screen "${screen.name}"`, html: outer(screen.html, m.nodes).html }
    if (screen) {
      const ids = base.role === 'change' ? new Set(m.nodes) : new Set(m.nodes.flatMap((id) => [...subtree(screen.nodes, id)]))
      return { ...base, from: `the screen "${screen.name}"`, nodes: screen.nodes.filter((n) => ids.has(n.id)) }
    }
    const ref = p.refs.find((r) => r.id === m.item)!
    return { ...base, from: `the reference picture "${ref.name}"`, jpeg: await crop(ref, m) }
  }))
}

/** Links point at names, so no two pages share one. A design has the name of its drawing. */
const uniqueName = (p: Project, name: string, from?: Screen) => {
  const names = p.screens.filter((s) => s.id !== from?.id).map((s) => s.name)
  if (!names.includes(name)) return name
  let i = 2
  while (names.includes(`${name} ${i}`)) i++
  return `${name} ${i}`
}

type Content = { nodes: Node[]; html: string; components?: Component[] }

export function addScreen(name: string, stage: Screen['stage'], width: number, { components = [], ...content }: Content, from?: Screen, usedMarks = new Set<string>()) {
  const id = newId()
  edit((p) => ({ ...p, system: addComponents(p.system, components), marks: p.marks.filter((m) => !usedMarks.has(m.id)), screens: [...p.screens, { id, name: uniqueName(p, name, from), stage, width, ...content, from: from?.id ?? '', ...place(p, stage, width, from) }] }), id)
  return id
}

const toSheet = ({ name, nodes, html }: Screen): Sheet => ({ name, nodes, html })

const isRoot = (s: Screen, id: string) => s.stage === 'styled' && root(s.nodes)?.id === id

/** Adds a message and its answer. The tag joins them with the change they are about into one undo step. */
const chat = (about: string, you: string, ai: string, tag: string) =>
  edit((p) => ({ ...p, chat: [...p.chat, { about, who: 'you', text: you }, { about, who: 'ai', text: ai }] }), tag)

/** The last messages, which the AI gets to read again, so "a bit more" means something. */
const earlier = (p: Project, about: string) => p.chat.filter((c) => c.about === about).slice(-10).map(({ who, text }) => ({ who, text }))

/** Runs one request. Resolves true when it was answered. */
async function askForScreen({ text: instruction, target: to, feature, step, part, width }: Ask): Promise<boolean> {
  const { project: p, off } = get(), target = to ?? ''
  const screen = p.screens.find((s) => s.id === target)
  const design = step === 'design' && screen?.stage === 'wire'
  const mode: ScreenRequest['mode'] = !screen ? 'new' : design ? 'design' : 'change'
  const stage = step === 'design' ? 'styled' : 'wire'
  const { refs, screens } = onCanvas(p, step), from = new Set([target, ...refs.map((r) => r.id), ...(design || step === 'plan' ? [] : screens.map((s) => s.id))])
  // Rules are sent on their own, so they never turn into a change to one screen.
  // The plan and a page that gets its design only take their own, so the comments on the other pages are still there for them.
  const marks = p.marks.filter((m) => m.scope === 'once' && from.has(m.item))
  const w = screen?.width ?? width
  const said = [instruction, ...marks.filter((m) => m.note.trim()).map((m) => `${m.label}: ${m.note}`)].filter(Boolean).join('\n') || `Design ${screen?.name}`
  const about = step === 'design' ? 'design' : feature || target

  return run({
    kind: 'screen', target: mode === 'change' ? target : '', said, about,
    label: mode === 'change' ? `Changing ${screen!.name}` : design ? `Designing ${screen!.name}` : 'Drawing the page',
    draft: mode === 'change' ? null : { name: screen?.name ?? 'New page', from: design ? target : '', stage, width: w, nodes: [], html: '', components: [], ...place(p, stage, w, design ? screen : undefined) },
  }, async (signal) => {
    // Comments on their own only change what they sit on. A message along with them can be about the whole page.
    const noted = mode === 'change' && !instruction ? marks.filter((m) => m.item === target).flatMap((m) => m.nodes) : []
    const marked = part && mode === 'change' && !isRoot(screen!, part) ? [part] : noted
    const area = !marked.length ? [] : stage === 'wire' ? outer(screen!.html, marked).ids : topmost(screen!.nodes, marked)
    const body: ScreenRequest = {
      mode, stage, system: p.system, brief: briefOf(p), direction: directionText(p.direction), width: w, instruction,
      earlier: about ? earlier(p, about) : [],
      highlights: await highlightsFor(p, target, marks),
      refs: refs.filter((r) => !off.includes(r.id)).map((r) => ({ id: r.id, name: r.name, jpeg: strip(r.src) })),
      screen: screen ? toSheet(screen) : null, controls: design ? controlsIn(screen.html) : [],
      area: area.length ? area : null,
      others: p.screens.filter((s) => s.stage === stage && s.id !== target).map(toSheet),
    }
    let done: Extract<ScreenEvent, { t: 'done' }> | null = null
    await events<ScreenEvent>('/api/screen', body, signal, (e) => {
      const draft = get().job?.draft
      if (e.t === 'draft') patchJob(draft ? { layers: e.nodes.length, draft: { ...draft, nodes: e.nodes, components: e.components } } : { live: { ...e, html: '' } })
      if (e.t === 'html') {
        if (draft) patchJob({ draft: { ...draft, html: e.html } })
        else {
          const now = swap(screen!.html, e.html, body.area, true)
          if (now.swapped) patchJob({ live: { nodes: [], components: [], html: now.html, at: now.at } })
        }
      }
      if (e.t === 'retry') patchJob({ label: 'Fixing values outside your system', layers: 0, live: null })
      if (e.t === 'error') throw new Error(e.message)
      if (e.t === 'done') done = e
    })
    const result = done as Extract<ScreenEvent, { t: 'done' }> | null
    if (!result) throw new Error(CUT)

    let { html, ignored } = result, changed = target
    const onlyAnswered = mode === 'change' && !html && !result.nodes.length
    if (onlyAnswered) { /* the page stays as it is */ } else if (stage === 'wire' && mode === 'change') {
      const swapped = swap(screen!.html, html, body.area)
      if (!swapped.swapped) throw new Error('The answer changed nothing you pointed at, so the screen stays as it was. Try again.')
      ;({ html, ignored } = swapped)
    } else if (html) html = tidy(html)

    // A question leaves the comments alone, unless they were the question.
    const sent = new Set(marks.filter((m) => !onlyAnswered || (!instruction && m.item === target)).map((m) => m.id))
    if (onlyAnswered) {
      if (sent.size) edit((q) => ({ ...q, marks: q.marks.filter((m) => !sent.has(m.id)) }), target)
    } else if (mode === 'change') {
      edit((q) => ({
        ...q,
        system: addComponents(q.system, result.components),
        screens: q.screens.map((s) => (s.id === target ? { ...s, nodes: result.nodes, html } : s)),
        marks: q.marks.filter((m) => !sent.has(m.id)),
      }), target)
    } else {
      changed = addScreen(result.name, stage, w, { nodes: result.nodes, html, components: result.components }, design ? screen : undefined, sent)
      // Whoever is still on this page goes along to what it became, and so do the messages for it.
      set({ line: get().line.map((a) => (a.target === null ? { ...a, target: changed } : a)) })
      const now = get()
      if (now.target === target && now.step === step && now.feature === feature) move(changed, [])
    }
    // What was selected stays selected, so the next message can go on about it.
    const { sel } = get(), kept = sel?.type === 'node' && get().project.screens.find((s) => s.id === sel.screen)
    if (kept && !(kept.stage === 'wire' ? elementIn(kept.html, sel.id) : kept.nodes.some((n) => n.id === sel.id))) set({ sel: null })
    // A page that was just drawn starts its own chat.
    chat(about || changed, said, result.summary + (ignored ? ` ${ignored} change${ignored > 1 ? 's' : ''} outside the part you picked ignored.` : ''), changed)
  })
}

/** Fills a feature with the pages people go through. */
const askForFeature = (feature: string, wish: string) => {
  const { project: p } = get()
  return run({ kind: 'feature', said: wish, about: feature, label: 'Planning the feature' }, async (signal) => {
    const wires = pagesOf(p, 'plan'), { name } = p.features.find((f) => f.id === feature)!
    const body: FeatureRequest = { brief: briefOf(p), name, wish, pages: wires.map(toSheet) }
    const plan = await value<FeaturePlan>('/api/feature', body, signal)
    const pages = plan.pages.map((page) => wires.find((w) => w.name === page)!.id)
    edit((q) => ({ ...q, features: q.features.map((f) => (f.id === feature ? { ...f, name: plan.name, pages: pages.filter((id) => q.screens.some((s) => s.id === id)) } : f)) }), feature)
    chat(feature, wish, plan.summary, feature)
    if (get().feature === feature) move(pages[0]!, [])
  })
}

/** Sends a message, or puts it in line while the AI works. The line is worked through whatever is on screen meanwhile. */
export async function sendMessage(first: Ask, more: Ask[] = []) {
  const { id, job } = get()
  if (job) return set({ line: [...get().line, first] })
  set({ line: more })
  for (let next: Ask | undefined = first; next && get().id === id;) {
    const { text } = next, { screens, features } = get().project
    const feature = features.find((f) => f.id === next!.feature)
    // A feature without pages is planned first. What was said meanwhile is about the page it starts with.
    // A page can get its design while a message about it waits. Then the message is about that design.
    const target = (next.step === 'design' && screens.find((s) => s.stage === 'styled' && s.from === next!.target)?.id) || next.target || (feature?.pages[0] ?? next.target)
    const gone = (!!next.feature && !feature) || (!!target && !screens.some((s) => s.id === target))
    if (gone || !await (next.step === 'build' ? askAnything(text) : feature && !feature.pages.length ? askForFeature(feature.id, text) : askForScreen({ ...next, target }))) {
      if (get().id !== id) return
      // Nothing typed gets lost when it fails, is stopped, or its page is deleted.
      const back = [text, ...(gone ? [] : get().line.map((a) => a.text)), get().typed]
      set({ typed: back.filter(Boolean).join('\n'), line: gone ? get().line : [] })
    }
    next = get().line[0]
    set({ line: get().line.slice(1) })
  }
}

/** Puts a comment into the design system: the component changes, and every design that uses it follows. */
export const askForRule = (text: string, screen: string, area: string[], mark = '') => run({ kind: 'rule', target: screen, said: `Rule: ${text}`, about: 'design', label: 'Adding your rule to the design system' }, async (signal) => {
  const { project: p } = get()
  const designs = (q: Project) => q.screens.filter((s) => s.stage === 'styled')
  const from = p.screens.find((s) => s.id === screen)!
  const body: RuleRequest = {
    system: p.system, text, from: from.name, area, images: p.refs.map((r) => r.id),
    screens: designs(p).map(({ name, nodes }) => ({ name, nodes })),
  }
  const answer = await value<RuleAnswer>('/api/rule', body, signal)
  let component = ''
  edit((q) => {
    const done = applyRule(q.system, designs(q), answer)
    component = done.component
    return {
      ...q, system: done.system, marks: q.marks.filter((m) => m.id !== mark),
      screens: q.screens.map((s) => ({ ...s, nodes: s.stage === 'styled' ? done.screens.find((d) => d.name === s.name)!.nodes : s.nodes })),
    }
  }, 'rule')
  set({ sel: null })
  chat('design', `Rule: ${text}`, `${answer.summary} Saved as a rule of ${component}.`, 'rule')
})

// ---------- the build step ----------

/** Answers a question in the build step, or changes what it is built with when the message asks for that. */
const askAnything = (message: string) => run({ kind: 'ask', said: message, about: 'build', label: 'Thinking' }, async (signal) => {
  const { project: p } = get(), tag = newId()
  const body: AskRequest = {
    project: p.name, message, earlier: earlier(p, 'build'), parts: p.parts, brief: briefOf(p), steps: p.plan?.tasks ?? [],
    designs: p.screens.filter((s) => s.stage === 'styled').map((s) => s.name), document: p.handoff?.text ?? '',
  }
  const { text, parts, note } = await value<Answer>('/api/ask', body, signal)
  edit((q) => ({ ...q, parts: chooseAll(q.parts, parts), notes: note && !q.notes.includes(note) ? [...q.notes, note] : q.notes }), tag)
  chat('build', message, text, tag)
})

/** What the steps are about: the architecture, the notes and the finished pages. */
const planOf = (p: Project) => stamp(JSON.stringify([p.parts, p.notes, p.screens.filter((s) => s.stage === 'styled').map((s) => s.name)]))
export const planFits = (p: Project) => p.plan?.for === planOf(p)

/** keep: brings the steps up to date, so what the person wrote into them stays. Steps of an older version were about something else. */
export const askForPlan = (keep = false) => run({ kind: 'plan', label: 'Planning the build steps' }, async (signal) => {
  const { project: p } = get()
  const body: PlanRequest = { project: p.name, stack: partsText(p.parts), brief: briefOf(p), direction: directionText(p.direction), screens: p.screens.filter((s) => s.stage === 'styled').map((s) => s.name), steps: keep && p.plan?.for ? p.plan.tasks : [] }
  const plan = await value<Plan>('/api/plan', body, signal)
  edit((q) => ({ ...q, plan: { ...plan, for: planOf(p) } }))
})

/** Everything the AI writes the document from. When this changes, the document is out of date. */
export const handoffOf = (p: Project) => stamp(JSON.stringify([p.name, p.parts, p.plan?.tasks, briefOf(p), p.screens.map((s) => [s.name, s.stage, s.nodes, s.html])]))

/** Writes the document another agent builds from. It can be read while it is being written. */
export const askForHandoff = () => run({ kind: 'handoff', label: 'Writing the document' }, async (signal) => {
  const { project: p } = get(), designs = p.screens.filter((s) => s.stage === 'styled'), used = new Set(designs.map((s) => s.from)), wires = p.screens.filter((s) => s.stage === 'wire')
  const body: HandoffRequest = {
    project: p.name, stack: partsText(p.parts), brief: briefOf(p), steps: p.plan?.tasks ?? [], designs: designs.map(toSheet),
    drawings: wires.filter((s) => used.has(s.id)).map(toSheet), open: wires.filter((s) => !used.has(s.id)).map((s) => s.name),
  }
  const text = await writing('/api/handoff', body, signal)
  if (!/^## .*Brief/m.test(text)) throw new Error('The answer was not a whole document, so nothing was changed. Try again.')
  edit((q) => ({ ...q, handoff: { text, of: handoffOf(p) } }))
})

// ---------- highlights ----------

const letters = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letters(Math.floor(i / 26) - 1) + letters(i % 26))

export function addMark(mark: Pick<Mark, 'item' | 'rect' | 'nodes' | 'whole'>) {
  const id = newId()
  edit((p) => {
    // Letters are also taken by comments this step doesn't show: the plan has one page at a time, and the design step no drawing that has a design.
    const mood = new Set(p.refs.filter((r) => r.board === 'mood').map((r) => r.id))
    const taken = new Set(p.marks.filter((m) => mood.has(m.item) === mood.has(mark.item)).map((m) => m.label))
    let i = 0
    while (taken.has(letters(i))) i++
    return { ...p, marks: [...p.marks, { ...mark, id, label: letters(i), note: '', scope: 'once', ask: '', answer: '' }] }
  })
  // In the plan a comment is written on the running prototype, which goes on afterwards.
  openMark(id, mark.item)
  set({ tool: homeTool() })
}

export function removeSelected() {
  const { sel, target, project, job } = get(), feature = sel ? featureWith(get(), sel.id) : ''
  // The AI's answer would bring back anything removed from the screen it is changing.
  if (!sel || worksOn(job, sel.type === 'node' ? sel.screen : sel.id)) return
  if (sel.type === 'node') {
    const screen = project.screens.find((s) => s.id === sel.screen)
    if (screen?.stage === 'wire') {
      const html = swap(screen.html, `<i id="${sel.id}" data-remove></i>`, [sel.id]).html
      edit((p) => ({ ...p, screens: p.screens.map((s) => (s.id === sel.screen ? { ...s, html } : s)) }))
    } else {
      const node = screen?.nodes.find((n) => n.id === sel.id)
      if (!node || node.parent === '') return
      edit((p) => ({ ...p, screens: p.screens.map((s) => { if (s.id !== sel.screen) return s; const gone = subtree(s.nodes, sel.id); return { ...s, nodes: s.nodes.filter((n) => !gone.has(n.id)) } }) }))
    }
  } else if (sel.type === 'screen' && feature) {
    // In a feature this takes the page out of it. The page itself stays.
    edit((p) => ({ ...p, features: placePage(p.features, planId(p, sel.id), feature, '', 0) }))
  } else {
    // Deleting a drawing takes its design along. Deleting a design brings the drawing back.
    const gone = new Set([sel.id, ...project.screens.filter((s) => s.from === sel.id).map((s) => s.id)])
    edit((p) => ({
      ...p,
      screens: p.screens.filter((s) => !gone.has(s.id)),
      features: p.features.map((f) => (f.pages.includes(sel.id) ? { ...f, pages: f.pages.filter((id) => id !== sel.id) } : f)),
      chat: p.chat.filter((c) => c.about !== sel.id),
      refs: p.refs.filter((r) => r.id !== sel.id),
      sites: p.sites.filter((s) => s.id !== sel.id),
      marks: p.marks.filter((m) => m.id !== sel.id && !gone.has(m.item)),
    }))
    const drawing = project.screens.find((s) => s.id === target)?.from, { screens } = get().project
    if (gone.has(target)) set({ target: ((drawing && screens.find((s) => s.from === drawing)) || screens.find((s) => s.id === drawing))?.id ?? '' })
  }
  set({ sel: null })
}
