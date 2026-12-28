// Fonts: what each one is for, the sizes it comes in, and ready-made starting points.
import type { Step, System } from './tokens.ts'

/** In the order they are shown. There is always one for body text, and it does every job no other font has. */
export const JOBS = ['title', 'heading', 'body', 'label'] as const
export type Job = (typeof JOBS)[number]
export const JOB: Record<Job, { label: string; about: string }> = {
  title: { label: 'Title', about: 'The one big line on a page' },
  heading: { label: 'Headings', about: 'Section titles and subtitles' },
  body: { label: 'Body', about: 'Everything people read' },
  label: { label: 'Labels', about: 'Captions and small print' },
}

export interface Font {
  for: Job
  family: string
  weights: number[]
  /** How many sizes it may have. Only counts when the maximum is set per font. */
  max: number
  /** How its sizes were made. Only true for as long as they still are those sizes, see madeBy. */
  made?: Recipe
}
/** A size belongs to a font, so picking a size also picks the font. */
export interface TypeStep extends Step { line: number; font: Job }

// ---------- sizes ----------

/** Picked by hand, the way IBM Carbon, Atlassian, Tailwind and Apple do it: close together for text and further apart for headings. */
export const TYPE_SCALES = {
  compact: [12, 14, 16, 18, 20, 24, 28],
  balanced: [12, 14, 16, 20, 24, 32, 48],
  large: [12, 14, 16, 20, 28, 40, 64],
  /** Seven of the iOS text styles, from Caption 2 to Large Title. */
  apple: [11, 13, 15, 17, 22, 28, 34],
}
export type ScaleName = keyof typeof TYPE_SCALES
export const SCALE_NAMES = Object.keys(TYPE_SCALES) as ScaleName[]

/** all: the only font there is, so it needs sizes for everything. */
type Use = Job | 'all'
const SETS: Record<Use, Partial<Record<ScaleName, number[]>>> = {
  all: TYPE_SCALES,
  title: { compact: [32, 40, 48], balanced: [48, 64, 96], large: [64, 96, 128] },
  heading: { compact: [18, 20, 24, 28], balanced: [20, 24, 32, 40], large: [24, 32, 48, 64] },
  body: { compact: [12, 14, 16], balanced: [14, 16, 20], large: [16, 20, 24], apple: [13, 15, 17] },
  label: { compact: [11, 12], balanced: [12, 14] },
}
/** The hand-picked sets that exist for a font. */
export const setsFor = (use: Use) => Object.keys(SETS[use]) as ScaleName[]

/** The size of running text in a scale. */
export const bodyOf = (scale: ScaleName, body: number) => (scale === 'apple' ? 17 : body < 15 ? 14 : 16)

/** Line heights start on a 4px grid: 12/16, 14/20, 16/24, 17/24, 20/28, 32/40, 48/56. */
export const textStep = (name: string, px: number, font: Job = 'body'): TypeStep =>
  ({ name, px, line: (Math.round((px + (px < 16 ? 5 : 8)) / 4) * 4) / px, font })
export const linePx = (t: TypeStep) => +(t.px * t.line).toFixed(2)

/** body: the size of running text, which gets the name "base". */
export function typeScale(scale: ScaleName, body: number, max: number, use: Use = 'all'): TypeStep[] {
  const set = SETS[use][scale] ?? SETS[use].balanced!
  const text = bodyOf(scale, body)
  if (use !== 'all') {
    // With a lower maximum, titles and headings lose their largest sizes, text keeps the ones around running text.
    const from = { title: 0, heading: 0, body: text, label: 12 }[use]
    return named([...set].sort((a, b) => Math.abs(a - from) - Math.abs(b - from)).slice(0, max).sort((a, b) => a - b), use, text)
  }
  // With a lower maximum these positions go first. The jumps still only grow without them.
  const out = [0, scale === 'apple' ? 2 : 3, 5, 4, 1, 6].slice(0, Math.max(0, 7 - max))
  return named(set.filter((_, i) => !out.includes(i)), use, text)
}

const [SMALLER, LARGER] = [['sm', 'xs', '2xs', '3xs', '4xs', '5xs'], ['lg', 'xl', '2xl', '3xl', '4xl', '5xl']]

/** Body text: the size closest to running text is "base". The others: the smallest is "title", then "title-lg" and up. Labels count down. */
function named(sizes: number[], use: Use, body: number): TypeStep[] {
  const font = use === 'all' ? 'body' : use
  const at = font === 'label' ? sizes.length - 1 : font === 'body' ? sizes.reduce((a, px, i) => (Math.abs(px - body) < Math.abs(sizes[a]! - body) ? i : a), 0) : 0
  return sizes.map((px, i) => {
    const part = i < at ? SMALLER[at - i - 1] ?? `s${at - i}` : i > at ? LARGER[i - at - 1] ?? `l${i - at}` : ''
    return textStep(font === 'body' ? part || 'base' : part ? `${font}-${part}` : font, px, font)
  })
}

/** The ratios type scale tools offer, by the name of the musical interval. */
export const RATIO_NAMES: [number, string][] = [
  [1.067, 'Minor Second'], [1.125, 'Major Second'], [1.2, 'Minor Third'], [1.25, 'Major Third'],
  [1.333, 'Perfect Fourth'], [1.414, 'Augmented Fourth'], [1.5, 'Perfect Fifth'], [1.618, 'Golden Ratio'],
]
export const THREADS = [3, 4, 5, 6, 7]

/**
 * The three ways to get font sizes. hand: picked by hand. ratio: every size is the last one times the ratio (a modular scale).
 * thread: the first jump is the thread, and every next one is that much bigger, so 12 with 4 gives 12, 16, 24, 36, 52.
 */
export type Recipe =
  | { by: 'hand'; scale: ScaleName; body: number }
  | { by: 'ratio'; ratio: number; /** Running text. For the other fonts, their smallest size. */ body: number; /** Rounds to 2 for text and to 4 from 20px up. Otherwise to whole numbers. */ even: boolean }
  | { by: 'thread'; thread: number; start: number }

export function buildType(r: Recipe, max: number, use: Use = 'all'): TypeStep[] {
  const most = Math.min(7, max)
  // Nobody needs seven sizes when the last one no longer fits a screen.
  const largest = use === 'title' ? 160 : 96
  if (r.by === 'hand') return typeScale(r.scale, r.body, most, use)
  if (r.by === 'thread') {
    const sizes = [r.start]
    while (sizes.length < most && sizes.at(-1)! + r.thread * sizes.length <= largest) sizes.push(sizes.at(-1)! + r.thread * sizes.length)
    return named(sizes, use, 16)
  }
  const unit = (px: number) => (!r.even ? 1 : px < 20 ? 2 : 4)
  const near = (px: number) => Math.round(px / unit(px)) * unit(px)
  // A large ratio would make small text too small to read.
  const small = Math.max(12, near(r.body / r.ratio))
  const sizes = (use === 'all' || use === 'body') && small < r.body && most > 1 ? [small, r.body] : [r.body]
  for (let exact = r.body * r.ratio; sizes.length < most; exact *= r.ratio) {
    const [before, last] = [sizes.at(-2), sizes.at(-1)!]
    let px = near(exact)
    if (px <= last) continue
    // Rounding must not make a jump smaller than the one before it.
    const least = last + (before ? last - before : 1)
    if (px < least) px = Math.ceil(least / unit(least)) * unit(least)
    if (px > largest) break
    sizes.push(px)
  }
  return named(sizes, use, r.body)
}

/** The hand-picked set that ends closest to where these sizes end. Text at 17 is Apple's. */
export const closestScale = (steps: Step[], use: Use = 'all'): ScaleName => {
  if (use === 'all' && steps.some((t) => t.px === 17)) return 'apple'
  const off = (n: ScaleName) => Math.abs(SETS[use][n]!.at(-1)! - (steps.at(-1)?.px ?? 0))
  return setsFor(use).filter((n) => n !== 'apple').reduce((a, b) => (off(b) < off(a) ? b : a))
}

// ---------- the fonts of a system ----------

export const mainFont = (s: System): Font => s.fonts.find((f) => f.for === 'body')!
export const fontOf = (s: System, job: Job): Font => s.fonts.find((f) => f.for === job) ?? mainFont(s)
export const sizesOf = (s: System, job: Job) => s.type.filter((t) => t.font === job)
export const useOf = (s: System, job: Job): Use => (s.fonts.length === 1 ? 'all' : job)
export const allWeights = (s: System) => [...new Set(s.fonts.flatMap((f) => f.weights))].sort((a, b) => a - b)
/** The weight a font shows when it is asked for this one. */
export const closestWeight = (weights: number[], w: number) => weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a))

export const setFont = (s: System, job: Job, patch: Partial<Font>): System => ({ ...s, fonts: s.fonts.map((f) => (f.for === job ? { ...f, ...patch } : f)) })

/** Puts in the sizes of one font. A name another font already uses gets a number. */
export function withSizes(s: System, job: Job, steps: TypeStep[]): System {
  const taken = new Set(s.type.filter((t) => t.font !== job).map((t) => t.name))
  const free = (name: string) => { let to = name; for (let i = 2; taken.has(to); i++) to = `${name}-${i}`; taken.add(to); return to }
  const own = steps.map((t) => ({ ...t, name: free(t.name) }))
  return { ...s, type: s.fonts.flatMap((f) => (f.for === job ? own : sizesOf(s, f.for))) }
}

/** How a font's sizes were made, or null when they were changed by hand since. */
export const madeBy = (s: System, job: Job): Recipe | null => {
  const [{ made }, now] = [fontOf(s, job), sizesOf(s, job)]
  return made && now.length && buildType(made, now.length, useOf(s, job)).map((t) => t.px).join() === now.map((t) => t.px).join() ? made : null
}

// ---------- the maximum ----------

export const isPerFont = (s: System) => !!s.perFont && s.fonts.length > 1
/** How many sizes this font may have right now. With one maximum for all, that is what the others leave. */
export const limitOf = (s: System, job: Job) =>
  (isPerFont(s) ? fontOf(s, job).max : Math.max(0, s.limits.type - s.type.filter((t) => t.font !== job).length))
export const typeLimit = (s: System) => (isPerFont(s) ? s.fonts.reduce((n, f) => n + f.max, 0) : s.limits.type)

/** One maximum for all fonts shouldn't be used up by the first font someone sets up. */
const SHARE: Record<Use, number> = { all: 7, title: 3, heading: 4, body: 4, label: 2 }

export const makeSizes = (s: System, job: Job, made: Recipe): System => {
  const max = Math.min(limitOf(s, job), isPerFont(s) ? 7 : SHARE[useOf(s, job)])
  return withSizes(setFont(s, job, { made }), job, buildType(made, Math.max(1, max), useOf(s, job)))
}

/** Sets a maximum: of one font, or of all together. A scale nobody touched since is rebuilt to fit. */
export function withMax(s: System, max: number, job?: Job): System {
  const next = job ? setFont(s, job, { max }) : { ...s, limits: { ...s.limits, type: max } }
  const one = job ?? (s.fonts.length === 1 ? 'body' : null)
  const made = one && madeBy(s, one)
  return made ? makeSizes(next, one, made) : next
}

/** Switches between one maximum for all fonts and one for each. Nothing goes over its new maximum by that. */
export const countPerFont = (s: System, perFont: boolean): System => (perFont
  ? { ...s, perFont, fonts: s.fonts.map((f) => ({ ...f, max: Math.max(1, sizesOf(s, f.for).length) })) }
  : { ...s, perFont, limits: { ...s.limits, type: Math.max(s.limits.type, typeLimit(s)) } })

// ---------- adding and removing fonts ----------

const byPx = (a: Step, b: Step) => a.px - b.px
const FIRST: Record<Job, number> = { title: 48, heading: 20, body: 16, label: 12 }
/** The sizes that are a font's job. */
const ITS: Record<Job, (px: number) => boolean> = { title: (px) => px >= 40, heading: (px) => px >= 20, body: () => false, label: (px) => px <= 13 }

/** A new font takes over the sizes that are its job, so no text on the screens changes size. It starts out looking like body text. */
export function addFont(s: System, job: Job): System {
  const main = mainFont(s)
  const from = s.fonts.filter((f) => f.for === 'body' || (job === 'title' && f.for === 'heading'))
  // Every font keeps at least one size: body text the one for running text, headings their smallest.
  const kept = from.map((f) => sizesOf(s, f.for).reduce<TypeStep | undefined>((a, b) => (a && (f.for !== 'body' || Math.abs(a.px - 16) <= Math.abs(b.px - 16)) ? a : b), undefined))
  const taken = s.type.filter((t) => from.some((f) => f.for === t.font) && !kept.includes(t) && ITS[job](t.px)).sort(byPx)
  const steps = named(taken.length ? taken.map((t) => t.px) : [FIRST[job]], job, 16).map((t, i) => (taken[i] ? { ...t, line: taken[i].line } : t))
  const fonts = [...s.fonts, { for: job, family: main.family, weights: main.weights, max: steps.length }].sort((a, b) => JOBS.indexOf(a.for) - JOBS.indexOf(b.for))
  return withSizes({ ...s, fonts, type: s.type.filter((t) => !taken.includes(t)) }, job, steps)
}

/** Where the sizes of a font go when it is removed: a title becomes a heading, the rest becomes body text. */
export const heirOf = (s: System, job: Job): Job => (job === 'title' && s.fonts.some((f) => f.for === 'heading') ? 'heading' : 'body')

/** Names follow the order of sizes again after this, so layers have to be moved by size: withSystem(p, removeFont(…), true). */
export function removeFont(s: System, job: Job): System {
  if (job === 'body') return s
  const heir = heirOf(s, job)
  const own = sizesOf(s, heir)
  const all = [...own, ...sizesOf(s, job).filter((t) => !own.some((o) => o.px === t.px))].sort(byPx)
  const names = named(all.map((t) => t.px), heir, own.find((t) => t.name === 'base')?.px ?? 16)
  const given = [...SMALLER, 'base', ...LARGER].flatMap((n) => [n, heir, `${heir}-${n}`])
  // A name someone made up themselves stays.
  const steps = all.map((t, i): TypeStep => ({ ...t, font: heir, name: own.includes(t) && !given.includes(t.name) ? t.name : names[i]!.name }))
  const rest = { ...s, fonts: s.fonts.filter((f) => f.for !== job), type: s.type.filter((t) => t.font !== job) }
  return withSizes(setFont(rest, heir, { max: Math.max(fontOf(s, heir).max, steps.length) }), heir, steps)
}

// ---------- presets ----------

export interface Preset { name: string; about: string; fonts: (Omit<Font, 'made'> & { made: Recipe })[] }
const hand = (scale: ScaleName, body = 16): Recipe => ({ by: 'hand', scale, body })
const ratio = (ratio: number, body: number): Recipe => ({ by: 'ratio', ratio, body, even: true })

/** family '': the same as body text. */
export const PRESETS: Preset[] = [
  { name: 'Product UI', about: 'One font with regular steps. For apps and SaaS.', fonts: [
    { for: 'body', family: 'Inter', weights: [400, 500, 600], max: 7, made: hand('balanced') }] },
  { name: 'Dashboard', about: 'One font, close steps and text at 14. For tools people work in all day.', fonts: [
    { for: 'body', family: 'Inter', weights: [400, 500, 600], max: 7, made: hand('compact', 14) }] },
  { name: 'Portfolio', about: 'A very big title, subtitles of their own and quiet text.', fonts: [
    { for: 'title', family: 'Newsreader', weights: [300], max: 2, made: hand('large') },
    { for: 'heading', family: '', weights: [500, 600], max: 3, made: ratio(1.25, 20) },
    { for: 'body', family: 'Instrument Sans', weights: [400, 500], max: 3, made: ratio(1.25, 16) }] },
  { name: 'Editorial', about: 'Serif headings, text at 18 for long reading and small sans labels.', fonts: [
    { for: 'heading', family: 'Playfair Display', weights: [600, 700], max: 3, made: ratio(1.5, 24) },
    { for: 'body', family: 'Source Serif 4', weights: [400, 600], max: 3, made: ratio(1.2, 18) },
    { for: 'label', family: 'Inter', weights: [500], max: 2, made: hand('balanced') }] },
  { name: 'Landing page', about: 'Bold headings that go up to 64, with short text under them.', fonts: [
    { for: 'heading', family: 'Manrope', weights: [600, 700], max: 4, made: hand('large') },
    { for: 'body', family: 'Inter', weights: [400, 500], max: 3, made: hand('balanced') }] },
  { name: 'iPhone app', about: "Apple's own sizes, with text at 17.", fonts: [
    { for: 'body', family: 'Inter', weights: [400, 500, 600], max: 7, made: hand('apple') }] },
]

const presetSizes = (p: Preset) => p.fonts.flatMap((f) => buildType(f.made, f.max, p.fonts.length === 1 ? 'all' : f.for))

/** Sets fonts, weights, sizes and maximums. A typeface the person picked themselves stays, only suggested ones are swapped. */
export function applyPreset(s: System, p: Preset): System {
  // Instrument Serif was the title of an earlier Portfolio preset, so older projects have it without having picked it.
  const suggested = (f: Font) => (f.for === 'title' && f.family === 'Instrument Serif') || (f.for !== 'body' && f.family === mainFont(s).family) || PRESETS.some((x) => x.fonts.some((y) => y.for === f.for && y.family === f.family))
  const pick = (job: Job, family: string) => { const now = s.fonts.find((f) => f.for === job); return now && !suggested(now) ? now.family : family }
  const body = pick('body', p.fonts.find((f) => f.for === 'body')!.family)
  return {
    ...s, perFont: p.fonts.length > 1, limits: { ...s.limits, type: p.fonts.reduce((n, f) => n + f.max, 0) },
    fonts: p.fonts.map((f) => ({ ...f, family: f.for === 'body' ? body : pick(f.for, f.family || body) })), type: presetSizes(p),
  }
}

/** Whether the fonts and sizes are still those of the preset. */
export const isPreset = (s: System, p: Preset) =>
  s.fonts.map((f) => f.for).join() === p.fonts.map((f) => f.for).join() && s.type.map((t) => t.px).join() === presetSizes(p).map((t) => t.px).join()
