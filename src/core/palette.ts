// The palette: colors with a few shades each, where every shade hits a contrast target against the page, plus the recommendations.
import { contrast, hueGap, lch, toHex } from './color.ts'

/** A shade every color has: its name, and the contrast with the page it has to reach. */
export interface Tone { name: string; ratio: number }
/** Every shade there can be. The ones a short scale needs most come first, so a longer scale only adds to a shorter one. */
const ALL: [name: string, ratio: number][] = [
  ['100', 1.14], ['600', 6.3], ['900', 14], ['300', 1.5], ['500', 3.1], ['700', 8], ['200', 1.3], ['800', 11], ['400', 2.1], ['50', 1.06], ['950', 16],
]
export const COUNTS = ALL.map((_, i) => i + 1).slice(2)
export const USUAL = 4
export const tonesFor = (count: number): Tone[] => ALL.slice(0, count).map(([name, ratio]) => ({ name, ratio })).sort((a, b) => a.ratio - b.ratio)
/** Below this a shade is only a tint of the page. */
const SOFT = 1.4
/** What a shade is strong enough for. */
export const goodFor = (ratio: number) => (ratio < SOFT ? 'Soft fills' : ratio < 3 ? 'Borders' : ratio < 4.5 ? 'Icons' : ratio < 12 ? 'Text, buttons' : 'Main text')

export type Status = 'success' | 'warning' | 'danger' | 'info'
export type Part = 'neutral' | 'brand' | Status | 'accent'
/** What a palette has to cover before it can carry an interface. */
export const BASICS = ['neutral', 'brand', 'success', 'warning', 'danger', 'info'] as const

export interface Scale {
  name: string
  part: Part
  /** The color the family is built from. */
  key: string
  /** Follows the brand color until someone changes it by hand. */
  auto: boolean
}
export interface Palette { base: string; tones: Tone[]; palette: Scale[] }
export interface Shade { ref: string; hex: string; ratio: number; /** This is the key color itself. */ exact: boolean }

/** "brand-500" belongs to "brand". */
export const familyOf = (ref: string) => ref.slice(0, Math.max(0, ref.lastIndexOf('-')))

/** Light turns colors toward yellow, cyan or magenta, shadow turns them toward red, green or blue. */
const inLight = (h: number) => (h < 20 || h >= 290 ? 328 : h < 130 ? 110 : 195)
const inShadow = (h: number) => (h < 112 || h >= 328 ? 29 : h < 195 ? 142 : 264)

/** One color at any lightness, the way light and shadow change it: lighter is paler, darker is richer, and the hue turns up to 12 degrees. most: how much of its strength may stay. */
export function curve(key: string, most = 1) {
  const [keyL, keyC, hue] = lch(key)
  return (l: number) => {
    const lighter = l > keyL
    const strength = lighter ? (1 - l) / Math.max(0.05, 1 - keyL) : (l / Math.max(0.05, keyL)) ** 0.6
    const way = (((lighter ? inLight(hue) : inShadow(hue)) - hue + 540) % 360) - 180
    const turn = Math.sign(way) * Math.min(Math.abs(way), 12 * Math.min(1, Math.abs(l - keyL) / 0.35))
    return toHex([l, keyC * Math.min(most, strength), (hue + turn + 360) % 360])
  }
}

/** The shade of this color that is just past the target contrast with the page. Works for light and dark pages. */
function shade(key: string, base: string, target: number): string {
  // Tints stay soft, also those of a bright color.
  const at = curve(key, target < SOFT ? 0.35 : 1)
  let [near, far] = [lch(base)[0], isDark(base) ? 1 : 0]
  for (let i = 0; i < 16; i++) {
    const mid = (near + far) / 2
    if (contrast(at(mid), base) >= target) far = mid
    else near = mid
  }
  return at(far)
}

export const isDark = (base: string) => contrast(base, '#ffffff') > contrast(base, '#000000')

// Dragging a color asks for the same shades many times over.
const known = new Map<string, Shade[]>()

export function shades({ base, tones }: Palette, scale: Scale): Shade[] {
  const id = [scale.name, scale.part, scale.key, base, ...tones.flatMap((t) => [t.name, t.ratio])].join()
  const old = known.get(id)
  if (old) return old
  const own = contrast(scale.key, base)
  // The key color takes the place of the last shade it is strong enough for, so your exact color is always in there.
  // A near miss counts too, or two shades would look the same.
  let exact = tones.findLastIndex((t) => own >= t.ratio * 0.9)
  if (scale.part !== 'neutral') exact = own < 1.03 ? -1 : Math.max(exact, tones.findIndex((t) => t.ratio >= SOFT))
  // Greys carry the borders and quiet text, so a grey only joins where it fits.
  else if (exact < tones.length - 1 && own > tones[exact]?.ratio * 1.2) exact = -1
  const list = tones.map(({ name, ratio }, i) => ({
    ref: `${scale.name}-${name}`, ratio, exact: i === exact, hex: i === exact ? scale.key : shade(scale.key, base, ratio),
  }))
  if (known.size > 400) known.clear()
  known.set(id, list)
  return list
}

// ---------- recommendations ----------

/** Hues people read as each status, and how far they can move before the meaning is lost. */
const STATUS: Record<Status, { hue: number; from: number; to: number; l: number; c: number }> = {
  success: { hue: 150, from: 140, to: 168, l: 0.62, c: 0.15 },
  warning: { hue: 75, from: 62, to: 92, l: 0.8, c: 0.16 },
  danger: { hue: 25, from: 10, to: 34, l: 0.57, c: 0.2 },
  info: { hue: 240, from: 200, to: 250, l: 0.62, c: 0.13 },
}

/** A color that fits the brand: a grey with a hint of it, or a status color of the same strength that keeps its distance. */
export function recommend(part: Part, brand: string): string {
  const [, c, h] = lch(brand)
  if (part === 'brand' || part === 'accent') return brand
  if (part === 'neutral') return toHex([0.55, Math.min(0.018, c), h])
  const s = STATUS[part]
  const grey = c < 0.04
  const clash = !grey && hueGap(h, s.hue) < 30
  const hue = !clash ? s.hue : hueGap(h, s.from) > hueGap(h, s.to) ? s.from : s.to
  return toHex([s.l, s.c * (grey ? 1 : Math.min(1.1, Math.max(0.6, c / 0.18))), hue])
}

export const newScale = (part: Part, brand: string, taken: string[]): Scale => {
  let name: string = part
  for (let i = 2; taken.includes(name); i++) name = `${part}-${i}`
  return { name, part, key: recommend(part, brand), auto: part !== 'brand' && part !== 'accent' }
}

export const HARMONIES = {
  near: { label: 'Neighbors', about: 'Calm. The accent feels like part of the brand.', turns: [-35, 35] },
  opposite: { label: 'Opposite', about: 'Loudest contrast. Good for one thing that must stand out.', turns: [180] },
  split: { label: 'Split', about: 'Strong contrast that is easier to balance than a straight opposite.', turns: [150, 210] },
  triad: { label: 'Triad', about: 'Lively and even. Good for charts and categories.', turns: [120, 240] },
} as const
export type Harmony = keyof typeof HARMONIES

export interface Idea { key: string; /** The status color people could mistake it for, or ''. */ near: string }

export function ideas(p: Palette, harmony: Harmony): Idea[] {
  const brand = p.palette.find((s) => s.part === 'brand')
  if (!brand) return []
  const [l, c, h] = lch(brand.key)
  return HARMONIES[harmony].turns.map((turn) => {
    const hue = (h + turn + 360) % 360
    const near = p.palette.find((s) => s.part in STATUS && hueGap(lch(s.key)[2], hue) < 25)
    return { key: toHex([Math.min(0.72, Math.max(0.5, l)), Math.max(0.1, c), hue]), near: near?.name ?? '' }
  })
}

const ORDER: Part[] = ['brand', 'neutral', 'success', 'warning', 'danger', 'info', 'accent']
/** Brand first, then greys, status colors and accents. */
export const inOrder = (palette: Scale[]) => palette.toSorted((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part))

export function reviewPalette(p: Palette): string[] {
  const out = BASICS.filter((b) => !p.palette.some((s) => s.part === b)).map((b) => `There is no ${b} color yet.`)
  const vivid = p.palette.map((s) => ({ ...s, lch: lch(s.key) })).filter((s) => s.lch[1] > 0.04)
  vivid.forEach((a, i) => vivid.slice(i + 1).forEach((b) => {
    if (hueGap(a.lch[2], b.lch[2]) < 20) out.push(`${a.name} and ${b.name} are nearly the same hue. Add an icon or a word wherever the difference matters.`)
  }))
  p.tones.forEach((t, i) => { if (i && t.ratio <= p.tones[i - 1].ratio) out.push(`Shade ${t.name} needs more contrast than shade ${p.tones[i - 1].name}.`) })
  const most = Math.max(contrast(p.base, '#ffffff'), contrast(p.base, '#000000'))
  if (most < p.tones.at(-1)!.ratio) out.push(`Shade ${p.tones.at(-1)!.name} needs a contrast of ${p.tones.at(-1)!.ratio}, and the most this page color allows is ${most.toFixed(1)}.`)
  for (const s of p.palette) if (s.part !== 'neutral' && contrast(s.key, p.base) < 1.03) out.push(`${s.name} is almost the page color, so your exact color is not one of its shades.`)
  return out
}

/** Adds every color an interface needs that isn't there yet, matched to the brand. */
export function addMissing(p: Palette): Scale[] {
  const out = [...p.palette]
  const brand = out.find((s) => s.part === 'brand')?.key ?? '#2b57e0'
  for (const b of BASICS) if (!out.some((s) => s.part === b)) out.push(newScale(b, brand, out.map((s) => s.name)))
  return out
}
