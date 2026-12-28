// A screen is a flat list of layers. Every style value is a token name, never a raw value.
import { contrast } from './color.ts'
import { addFont, allWeights, closestWeight, setFont, sizesOf, type Job, type TypeStep } from './fonts.ts'
import { lookUp, resolve, type Component } from './library.ts'
import { playProblems } from './play.ts'
import { upgradeColors, upgradeStates, type Color, type Use } from './roles.ts'
import type { Drawn, Group, Step, System } from './tokens.ts'

export const KINDS = ['box', 'text', 'button', 'input', 'image', 'icon'] as const
export type Kind = (typeof KINDS)[number]

export const ICONS = [
  'arrow-left', 'arrow-right', 'bell', 'bookmark', 'calendar', 'camera', 'chart', 'check', 'chevron-down', 'chevron-left',
  'chevron-right', 'chevron-up', 'clock', 'credit-card', 'download', 'edit', 'eye', 'file', 'filter', 'folder', 'globe',
  'grid', 'heart', 'help', 'home', 'image', 'info', 'link', 'list', 'lock', 'log-out', 'mail', 'map-pin', 'menu', 'message',
  'minus', 'more', 'phone', 'play', 'plus', 'search', 'send', 'settings', 'share', 'shopping-cart', 'star', 'sun', 'tag',
  'trash', 'upload', 'user', 'users', 'warning', 'x', 'zap',
] as const
export type IconName = (typeof ICONS)[number]

export const PROPS = [
  'flow', 'align', 'justify', 'w', 'h', 'gap', 'px', 'py', 'bg', 'fg', 'border', 'edge', 'radius', 'size', 'weight', 'text', 'place',
] as const
export type Prop = (typeof PROPS)[number]
export type Style = Partial<Record<Prop, string>>

export interface Node {
  id: string
  /** '' for the root layer. */
  parent: string
  kind: Kind
  name: string
  text: string
  icon: string
  /** Name of the screen this layer opens. */
  goTo: string
  /** What it does, in plain words. Feeds the brief. */
  note: string
  /** Id of a reference image on the canvas, or '' for a placeholder. */
  image: string
  /** The component it is: "button", "button/main" for a variant, "button@large" for a size, "card.title" for a part. */
  use: string
  /** What using it changes on this screen, such as "set tab saved". */
  does: string
  /** When it is shown, such as "tab=saved". '' means always. */
  when: string
  /** Only what the component leaves open. */
  style: Style
}

/** The form the AI reads and writes: styles as "prop:token" strings, so one enum covers every legal value. */
export type WireNode = Omit<Node, 'style'> & { style: string[] }
export type Upsert = WireNode & { after: string }

export function allowed(s: Drawn): Record<Prop, string[]> {
  const names = (l: { name: string }[]) => l.map((t) => t.name)
  const use = (u: Use) => names(s.colors.filter((c) => c.use.includes(u)))
  return {
    flow: ['row', 'col', 'wrap', 'grid-2', 'grid-3', 'grid-4', 'grid-7'],
    align: ['start', 'center', 'end', 'stretch', 'baseline'],
    justify: ['start', 'center', 'end', 'between'],
    w: ['hug', 'fill', ...names(s.size)],
    h: ['hug', 'fill', ...names(s.size)],
    gap: names(s.space), px: names(s.space), py: names(s.space),
    bg: use('fill'), fg: use('text'), border: use('line'),
    edge: ['all', 'top', 'right', 'bottom', 'left'],
    radius: names(s.radius),
    size: names(s.type),
    weight: allWeights(s).map(String),
    text: ['start', 'center', 'end'],
    place: ['center', 'right', 'bottom', 'below'],
  }
}

/** Drawn over the whole screen instead of inside their parent. */
export const floats = (n: Node) => !!n.style.place && n.style.place !== 'below'

const TOKEN_GROUP: Partial<Record<Prop, Group>> = {
  w: 'size', h: 'size', gap: 'space', px: 'space', py: 'space',
  bg: 'roles', fg: 'roles', border: 'roles', radius: 'radius', size: 'type',
}

export const styleList = (style: Style) => Object.entries(style).map(([k, v]) => `${k}:${v}`)
export const toWire = (n: Node): WireNode => ({ ...n, style: styleList(n.style) })

export const styleFrom = (list: string[]): Style => Object.fromEntries(list.map((s) => [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)]))
export const fromWire = ({ after: _, ...n }: WireNode & { after?: string }): Node => ({ ...n, style: styleFrom(n.style) })

// ---------- walking ----------

export const kids = (nodes: Node[], id: string) => nodes.filter((n) => n.parent === id)
export const root = (nodes: Node[]) => nodes.find((n) => n.parent === '')

export function subtree(nodes: Node[], id: string): Set<string> {
  const seen = new Set([id])
  const queue = [id]
  while (queue.length) {
    for (const k of kids(nodes, queue.pop()!)) if (!seen.has(k.id)) { seen.add(k.id); queue.push(k.id) }
  }
  return seen
}

export function ancestors(nodes: Node[], id: string): Node[] {
  const by = new Map(nodes.map((n) => [n.id, n]))
  const out: Node[] = []
  for (let n = by.get(id); n && !out.includes(n); n = by.get(n.parent)) out.push(n)
  return out
}

/** Drops ids that already sit inside another listed id. */
export const topmost = (nodes: Node[], ids: string[]) =>
  [...new Set(ids)].filter((id) => !ancestors(nodes, id).slice(1).some((a) => ids.includes(a.id)))

// ---------- checking ----------

export interface Issue { node: string; text: string; hard: boolean }

/** Hard issues break the promise that screens only use the system. Soft ones are advice. */
export function check(layers: Node[], s: Drawn, screens: string[] = [], images: string[] = []): Issue[] {
  const nodes = resolve(layers, s)
  const out: Issue[] = []
  const add = (n: Node, text: string, hard = true) => out.push({ node: n.id, text: `${n.name || n.id}: ${text}`, hard })
  const roots = nodes.filter((n) => n.parent === '')
  if (roots.length !== 1) return [{ node: '', text: `A screen needs exactly one root layer, found ${roots.length}.`, hard: true }]
  const ok = allowed(s)
  const ids = new Set<string>()
  const reachable = subtree(nodes, roots[0].id)
  for (const n of nodes) {
    if (ids.has(n.id)) add(n, `id "${n.id}" is used twice`)
    ids.add(n.id)
    if (!reachable.has(n.id)) add(n, `parent "${n.parent}" does not lead back to the root`)
    if (!KINDS.includes(n.kind)) add(n, `unknown kind "${n.kind}"`)
    for (const [prop, value] of Object.entries(n.style)) {
      if (!ok[prop as Prop]) add(n, `there is no style called "${prop}"`)
      else if (!ok[prop as Prop].includes(value)) add(n, `${prop} "${value}" is not in the system`)
    }
    if (n.use && !lookUp(s.components, n.use)) add(n, `uses "${n.use}", which is not a component`)
    for (const p of playProblems(n, nodes)) add(n, p.text, p.hard)
    if (n.icon && !(ICONS as readonly string[]).includes(n.icon)) add(n, `icon "${n.icon}" does not exist`)
    if (n.image && !images.includes(n.image)) add(n, `image "${n.image}" is not on the canvas`, false)
    if (n.goTo && !screens.includes(n.goTo)) add(n, `opens "${n.goTo}", which does not exist yet`, false)
  }
  if (out.some((i) => i.hard)) return out

  for (const { node, fg, bg, need } of readable(nodes, s)) {
    const got = contrast(fg.hex, bg.hex)
    if (got < need) add(node, `${fg.name} on ${bg.name} has contrast ${got.toFixed(1)}, needs ${need}`, false)
  }
  return out
}

/** Every text and icon with the color behind it and the contrast that needs. */
export function readable(nodes: Node[], s: Drawn) {
  return nodes.flatMap((n) => {
    if (!n.text && n.kind !== 'icon') return []
    const line = ancestors(nodes, n.id)
    const float = line.findIndex(floats)
    const up = float < 0 ? line : line.slice(0, float + 1)
    const find = (p: Prop) => up.find((a) => a.style[p])?.style[p]
    const fg = colorOf(s, find('fg')) ?? defaults(s).fg
    const bg = colorOf(s, find('bg')) ?? defaults(s).bg
    // What can't be used is faint on purpose.
    if (!fg || !bg || fg.job === 'text-disabled') return []
    const px = s.type.find((t) => t.name === find('size'))?.px ?? 16
    const large = px >= 24 || (px >= 18.66 && Number(find('weight') ?? 400) >= 700)
    return [{ node: n, fg, bg, need: large || n.kind === 'icon' ? 3 : 4.5 }]
  })
}

const colorOf = (s: Drawn, name?: string): Color | undefined => s.colors.find((c) => c.name === name)

export const byJob = (s: Drawn, job: string) => s.colors.find((c) => c.job === job)

/** Layers that react to the pointer. */
export const interactive = (n: Node) => n.kind === 'button' || n.kind === 'input' || !!n.goTo || (!!n.does && n.parent !== '')

/** What a screen inherits when no layer says otherwise. */
export function defaults(s: Drawn) {
  const bg = byJob(s, 'page') ?? s.colors.find((c) => c.use.includes('fill'))
  const texts = s.colors.filter((c) => c.use.includes('text'))
  const fg = bg && (byJob(s, 'text') ?? texts.sort((a, b) => contrast(b.hex, bg.hex) - contrast(a.hex, bg.hex))[0])
  return { bg, fg, size: pickSize(s, 'body', 16) }
}

/** A control's height comes from its text and padding, so a typed height is dropped. */
export const clean = <T extends { kind: Kind; style: Style }>(nodes: T[]): T[] =>
  nodes.map((n) => {
    if ((n.kind !== 'button' && n.kind !== 'input') || !n.style.h) return n
    const { h: _, ...style } = n.style
    return { ...n, style }
  })

/** Something people can use on a prototype: what it is called, what it opens and what it does. */
export interface Control { id: string; name: string; goTo: string; note: string }

/** Controls of the prototype that the styled version lost. */
export const lostFunction = (controls: Control[], styled: Node[]) => {
  const have = new Set(styled.map((n) => n.id))
  return controls.filter((c) => !have.has(c.id))
}

/** What a layer opens and does was settled in the prototype, so it is copied, not left to the AI. */
export const keepFunction = (controls: Control[], styled: Node[]) => styled.map((n) => {
  const was = controls.find((c) => c.id === n.id)
  return was ? { ...n, goTo: was.goTo, note: was.note || n.note } : n
})

// ---------- editing ----------

/**
 * Applies an AI change. When `area` is given, anything outside those layers is ignored,
 * so highlighting one part guarantees the rest stays put.
 */
export function applyPatch(nodes: Node[], patch: { remove: string[]; nodes: Upsert[] }, area: string[] | null) {
  const inside = area && new Set(area.flatMap((id) => [...subtree(nodes, id)]))
  const known = new Set(nodes.map((n) => n.id))
  const added = new Set<string>()
  const may = (id: string) => !inside || inside.has(id) || added.has(id)
  let ignored = 0
  let out = nodes

  for (const id of patch.remove) {
    const n = out.find((x) => x.id === id)
    if (!n) continue
    if (!may(id) || n.parent === '') { ignored++; continue }
    const gone = subtree(out, id)
    out = out.filter((x) => !gone.has(x.id))
  }

  for (const u of patch.nodes) {
    const node = fromWire(u)
    const at = out.findIndex((n) => n.id === u.id)
    if (at >= 0) {
      if (!may(u.id)) { ignored++; continue }
      const old = out[at]
      // The marked layer itself stays where it is; layers inside it may move within the area.
      const fixed = old.parent === '' || area?.includes(u.id) || !may(u.parent) || subtree(out, u.id).has(u.parent)
      if (fixed) node.parent = old.parent
      out = out.with(at, node)
      if (fixed || u.after === 'keep') continue
    } else {
      if (known.has(u.id) || !may(u.parent) || !out.some((n) => n.id === u.parent)) { ignored++; continue }
      added.add(u.id)
      out = [...out, node]
    }
    if (u.after === 'keep') continue
    const rest = out.filter((n) => n.id !== u.id)
    const before = rest.findIndex((n) => n.id === u.after && n.parent === node.parent)
    const first = rest.findIndex((n) => n.parent === node.parent)
    const index = u.after === '' ? (first < 0 ? rest.length : first) : before < 0 ? rest.length : before + 1
    out = rest.toSpliced(index, 0, node)
  }
  return { nodes: out, ignored }
}

/** What a style value turns into. '' takes the style away. */
type Rewrite = (prop: Prop, value: string) => string
const rewritten = (style: Style, to: Rewrite): Style =>
  Object.fromEntries(Object.entries(style).map(([p, v]) => [p, to(p as Prop, v)]).filter(([, v]) => v))
const points = (style: Style, group: Group, name: string) => Object.entries(style).some(([p, v]) => TOKEN_GROUP[p as Prop] === group && v === name)

/** A project, as far as names of tokens go. */
interface Named { system: System; screens: { nodes: Node[] }[] }

/** Changes style values everywhere: in components and on every screen. */
function rewrite<P extends Named>(p: P, to: Rewrite): P {
  const go = <T extends { style: Style }>(x: T): T => ({ ...x, style: rewritten(x.style, to) })
  const components = p.system.components.map((c) => ({ ...go(c), variants: c.variants.map(go), ...(c.sizes && { sizes: c.sizes.map(go) }), parts: c.parts.map(go) }))
  return { ...p, system: { ...p.system, components }, screens: p.screens.map((x) => ({ ...x, nodes: x.nodes.map(go) })) }
}

export const renameEverywhere = <P extends Named>(p: P, group: Group, from: string, to: string): P =>
  rewrite(p, (prop, v) => (TOKEN_GROUP[prop] === group && v === from ? to : v))

/** Puts in a system with other fonts or sizes. What used a size or weight that is gone takes the closest one. moved: a name may now mean another size. */
export function withSystem<P extends Named>(p: P, system: System, moved = false): P {
  const weights = allWeights(system)
  const jobs = (s: System) => s.fonts.map((f) => f.for).join()
  // Text stays in its font for as long as the fonts are the same ones.
  const choice = (old: TypeStep) => { const own = sizesOf(system, old.font); return own.length && jobs(system) === jobs(p.system) ? own : system.type }
  return rewrite({ ...p, system }, (prop, v) => {
    if (prop === 'weight') return weights.includes(Number(v)) ? v : String(closestWeight(weights, Number(v)))
    const old = prop === 'size' && (moved || !system.type.some((t) => t.name === v)) && p.system.type.find((t) => t.name === v)
    if (!old || !system.type.length) return v
    return (system.type.find((t) => t.font === old.font && t.px === old.px) ?? nearest(choice(old), old.px)).name
  })
}

/** Brings a saved project up to what the app expects today. */
export function upgrade<P extends Named>(p: P): P {
  const fonts = upgradeFonts(p)
  const q = fonts.system.tones ? fonts : { ...fonts, system: upgradeColors(fonts.system) }
  // Semantic colors had one maximum for all of them before they had categories.
  const { roles: old, ...limits } = q.system.limits as System['limits'] & { roles?: number }
  return old ? { ...q, system: { ...q.system, limits, roles: upgradeStates(q.system.roles) } } : q
}

/**
 * Projects saved before fonts had jobs hold two font names, one list of weights, and layers that name their font.
 * Two different names become a font for headings, with the sizes from 20px up, and one for body text.
 */
function upgradeFonts<P extends Named>(p: P): P {
  if (Array.isArray(p.system.fonts)) return p
  const { fonts, weights, made, ...rest } = p.system as unknown as Omit<System, 'fonts'> & { fonts: { heading: string; body: string }; weights: number[]; made?: System['fonts'][number]['made'] }
  const system: System = {
    ...rest, type: rest.type.map((t) => ({ ...t, font: 'body' })),
    fonts: [{ for: 'body', family: fonts.body, weights: weights.length ? weights : [400], max: rest.limits.type, ...(made && { made }) }],
  }
  const plain = rewrite({ ...p, system }, (prop, v) => ((prop as string) === 'font' ? '' : v))
  return fonts.heading === fonts.body ? plain : withSystem(plain, setFont(addFont(plain.system, 'heading'), 'heading', { family: fonts.heading }))
}

export const usesOf = (nodes: Node[], group: Group, name: string) => nodes.filter((n) => points(n.style, group, name)).length
export const componentsWith = (list: Component[], group: Group, name: string) =>
  list.filter((c) => [c, ...c.variants, ...(c.sizes ?? []), ...c.parts].some((l) => points(l.style, group, name)))

export const nearest = <T extends Step>(steps: T[], px: number): T =>
  steps.reduce((a, b) => (Math.abs(b.px - px) < Math.abs(a.px - px) ? b : a))

const INSTEAD: Record<Job, Job[]> = { title: ['title', 'heading', 'body'], heading: ['heading', 'body'], body: ['body'], label: ['label', 'body'] }
/** The size closest to px in the font for this job, or in the one that does the job when there is none. */
export const pickSize = (s: System, job: Job, px: number): TypeStep =>
  nearest(INSTEAD[job].map((j) => sizesOf(s, j)).find((l) => l.length) ?? s.type, px)
