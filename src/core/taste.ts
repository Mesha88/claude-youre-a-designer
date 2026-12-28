// Turning a taste into a design system, and a design system into files a coder can use.
import { parseHex } from './color.ts'
import { recommend, shades, type Scale } from './palette.ts'
import { JOB, addFont, allWeights, buildType, linePx, mainFont, setFont, sizesOf, type ScaleName } from './fonts.ts'
import type { Direction, Taste } from './protocol.ts'
import { withPalette } from './roles.ts'
import { drawn, rem, type System } from './tokens.ts'

/** Sets colors, fonts, type scale and corners from a direction. Limits and everything else stay. */
export function applyDirection(s: System, d: Direction): System {
  const kept = s.palette.filter((x) => x.part !== 'accent')
  const accents = d.accents.map((key, i): Scale => ({ name: i ? `accent-${i + 1}` : 'accent', part: 'accent', key, auto: false }))
  // An accent that a semantic color points at can't go, so it stays beside the new ones.
  const needed = s.palette.filter((x) => x.part === 'accent' && !accents.some((a) => a.name === x.name)
    && s.roles.some((r) => [r.ref, r.hover, r.pressed].some((ref) => ref.startsWith(`${x.name}-`))))
  const themed = withPalette(s, {
    base: d.page,
    palette: withBrand([...kept, ...needed, ...accents], d.brand),
  })
  const corner = [d.radius / 2, d.radius, d.radius * 2]
  const made = { by: 'hand' as const, scale: d.scale, body: d.base }
  const next: System = {
    ...themed,
    locked: false,
    perFont: false,
    fonts: [{ for: 'body', family: d.body, weights: mainFont(s).weights, max: 7, made }],
    type: buildType(made, s.limits.type),
    radius: s.radius.map((r, i) => (r.px > 100 || i >= corner.length ? r : { ...r, px: Math.round(corner[i]) })),
  }
  return d.heading === d.body ? next : setFont(addFont(next, 'heading'), 'heading', { family: d.heading })
}

/** A new brand color. The families that follow the brand move with it, and shades changed by hand for the old one go. */
const withBrand = (palette: Scale[], key: string) =>
  palette.map((x) => (x.part === 'brand' ? { ...x, key, own: undefined } : x.auto ? { ...x, key: recommend(x.part, key), own: undefined } : x))

/** Why a direction the AI wrote can't be shown. */
export function directionProblems(list: Direction[]): string[] {
  const out: string[] = []
  if (list.length < 2 || list.length > 4) out.push(`Send two to four directions, not ${list.length}.`)
  for (const d of list) {
    for (const hex of [d.page, d.brand, ...d.accents]) if (!parseHex(hex)) out.push(`${d.name}: "${hex}" is not a hex color.`)
    if (d.rules.length < 3 || d.rules.length > 6) out.push(`${d.name}: write 3 to 6 rules, not ${d.rules.length}.`)
    for (const rule of d.rules) if (!/\d/.test(rule)) out.push(`${d.name}: the rule "${rule}" has no number in it.`)
    for (const font of [d.heading, d.body]) if (!/^[\w ]{2,40}$/.test(font)) out.push(`${d.name}: "${font}" is not a font name.`)
    if (d.accents.length > 2) out.push(`${d.name}: at most two accents.`)
  }
  return out
}

export const tidyDirection = (d: Direction): Direction =>
  ({ ...d, page: parseHex(d.page)!, brand: parseHex(d.brand)!, accents: d.accents.map((a) => parseHex(a)!) })

/** Directions saved before there were named scales have a ratio in that place. */
export const withScale = (d: Direction): Direction => Object.fromEntries(Object.entries(d).map(([k, v]) =>
  (k === 'ratio' ? ['scale', (v <= 1.2 ? 'compact' : v < 1.5 ? 'balanced' : 'large') satisfies ScaleName] : [k, v]))) as unknown as Direction

/** Why a summary can't be shown. labels: the comments on the board, none of which may get lost. */
export function tasteProblems(t: Taste, labels: string[]): string[] {
  const used = new Set(t.likes.flatMap((l) => l.from))
  return [
    ...(t.likes.length ? [] : ['Say in "likes" what they like.']),
    ...labels.filter((l) => !used.has(l)).map((l) => `Comment ${l} is missing from "likes".`),
    ...[...used].filter((l) => !labels.includes(l)).map((l) => `There is no comment ${l}.`),
    ...directionProblems(t.directions),
  ]
}

/** What approving a direction keeps: its values, and what the person said they like. */
export const approved = (t: Taste, d: Direction): Direction => ({ ...d, likes: t.likes.map((l) => l.point) })

export const directionText = (d: Direction | null) =>
  d ? `${d.name}. Feels: ${d.feels}\n${d.likes?.length ? `They like:\n${d.likes.map((l) => `- ${l}`).join('\n')}\nRules:\n` : ''}${d.rules.map((r) => `- ${r}`).join('\n')}\nAvoid: ${d.avoid}` : ''

/** The whole system as CSS variables. */
export function tokensCss(s: System): string {
  const lines = [
    ...drawn(s).colors.flatMap((c) => [
      `--color-${c.name}: ${c.hex};`,
      ...(c.hover ? [`--color-${c.name}-hover: ${c.hover};`] : []),
      ...(c.pressed ? [`--color-${c.name}-pressed: ${c.pressed};`] : []),
    ]),
    ...s.palette.flatMap((p) => shades(s, p).map((x) => `--palette-${x.ref}: ${x.hex};`)),
    ...allWeights(s).map((w) => `--weight-${w}: ${w};`),
    ...s.fonts.flatMap((f) => [
      `/* ${s.fonts.length > 1 ? `${JOB[f.for].label}: ${JOB[f.for].about.toLowerCase()}. These sizes are always set in --font-${f.for}` : 'Every size is set in --font-body'}, in weight ${f.weights.join(', ')}. */`,
      `--font-${f.for}: "${f.family}", system-ui, sans-serif;`,
      ...sizesOf(s, f.for).flatMap((t) => [`--text-${t.name}: ${rem(t.px)};`, `--leading-${t.name}: calc(${linePx(t)} / ${t.px});`]),
    ]),
    ...s.space.map((t) => `--space-${t.name}: ${rem(t.px)};`),
    ...s.radius.map((t) => `--radius-${t.name}: ${rem(t.px)};`),
    ...s.size.map((t) => `--size-${t.name}: ${rem(t.px)};`),
  ]
  return `/* Made by Design Wizard. The palette is only here for reference. Use the semantic colors. */\n:root {\n${lines.map((l) => `  ${l}`).join('\n')}\n}\n`
}
