// The design system: what the user allows, and the checks that show whether it is consistent.
import { JOB, isPerFont, linePx, sizesOf, typeLimit, typeScale, type Font, type TypeStep } from './fonts.ts'
import type { Component } from './library.ts'
import { USUAL, addMissing, reviewPalette, tonesFor, type Palette } from './palette.ts'
import { accept, colorsOf, reviewRoles, standard, type Color, type Role } from './roles.ts'

export interface Step { name: string; px: number }

export interface System extends Palette {
  locked: boolean
  /** One for each job, always one for body text. */
  fonts: Font[]
  /** The sizes of all fonts, font by font. */
  type: TypeStep[]
  /** Every font has its own maximum of sizes, instead of one for all of them together. */
  perFont?: boolean
  space: Step[]
  radius: Step[]
  size: Step[]
  /** What the palette is used for. Screens only ever see these, never the palette itself. */
  roles: Role[]
  components: Component[]
  /** Spacing and sizes must be multiples of this. */
  grid: number
  limits: Record<Limited, number>
}

/** A system with its roles turned into the colors a screen is drawn with. */
export interface Drawn extends System { colors: Color[] }

export type ScaleGroup = 'space' | 'radius' | 'size'
export type Group = ScaleGroup | 'type' | 'palette' | 'roles'
/** What has a maximum. Semantic colors have a number for each category instead. */
export type Limited = Exclude<Group, 'roles'>
export type Stage = 'wire' | 'styled'

export const rem = (px: number) => `${+(px / 16).toFixed(4)}rem`

const START: Palette = { base: '#ffffff', tones: tonesFor(USUAL), palette: [] }
START.palette = addMissing({ ...START, palette: [{ name: 'brand', part: 'brand', key: '#2b57e0', auto: false }] })

export const DEFAULT_SYSTEM: System = {
  ...START,
  roles: accept([], standard(START, 4)),
  components: [],
  locked: false,
  fonts: [{ for: 'body', family: 'Inter', weights: [400, 500, 600], max: 7, made: { by: 'hand', scale: 'balanced', body: 16 } }],
  grid: 4,
  limits: { type: 7, space: 8, radius: 4, size: 8, palette: 8 },
  type: typeScale('balanced', 16, 7),
  space: [4, 8, 12, 16, 24, 32, 48, 64].map((px, i) => ({ name: `s${i + 1}`, px })),
  radius: [{ name: 'sm', px: 4 }, { name: 'md', px: 8 }, { name: 'lg', px: 16 }, { name: 'full', px: 999 }],
  size: [
    { name: 'icon', px: 24 }, { name: 'avatar', px: 40 }, { name: 'thumb', px: 80 }, { name: 'card', px: 200 },
    { name: 'sidebar', px: 240 }, { name: 'panel', px: 360 }, { name: 'reading', px: 640 }, { name: 'page', px: 1120 },
  ],
}

export const drawn = (s: System): Drawn => ({ ...s, colors: colorsOf(s, s.roles) })

// ---------- scales ----------

export interface Jump { label: string; ok: boolean }

/** Steps grow by adding: a gap may stay the same or grow, never shrink. slack: by how much it may. most: how many times bigger it may get at once. */
function gaps(steps: Step[], slack: number, most: number, times = false): Jump[] {
  let prev = 0
  return steps.slice(1).map((t, i) => {
    const d = t.px - steps[i].px
    const ok = d > 0 && (prev === 0 || (d >= prev - slack && d <= prev * most))
    if (ok) prev = d
    return { label: times ? `${+(t.px / steps[i].px).toFixed(2)}× bigger` : `+${d}`, ok }
  })
}
/** One px of slack, because Apple goes 17, 20, 22. */
/** times: says how many times bigger a size is, for scales that are made with a ratio. */
export const typeJumps = (steps: Step[], times = false) => gaps(steps, 1, Infinity, times)
export const spaceJumps = (steps: Step[]) => gaps(steps, 0, 2)

/** 1 2 3 4 6 8 12 16 24 32… times the grid. */
export const evenSpace = (steps: Step[], grid: number): Step[] => {
  const mult = [1, 2, 3]
  while (mult.length < steps.length) mult.push(mult[mult.length - 2] * 2)
  return steps.map((t, i) => ({ ...t, px: mult[i] * grid }))
}

// ---------- the report shown beside each section ----------

const and = (list: string[]) => new Intl.ListFormat('en-GB').format(list)

export function review(s: System, group: Group): string[] {
  if (group === 'palette') return reviewPalette(s)
  if (group === 'roles') return reviewRoles(s, s.roles)
  const out: string[] = []
  if (group === 'type') {
    for (const f of s.fonts) {
      const steps = sizesOf(s, f.for)
      typeJumps(steps).forEach((j, i) => {
        if (!j.ok) out.push(`${s.fonts.length > 1 ? `${JOB[f.for].label}: ` : ''}${steps[i].px} to ${steps[i + 1].px} is a smaller jump than the one before it.`)
      })
    }
    const off = s.type.filter((t) => linePx(t) % 1)
    if (off.length) out.push(`The line height of ${and(off.map((t) => t.name))} is not a whole number.`)
    s.type.filter((t) => t.px < 11).forEach((t) => out.push(`${t.name} is ${t.px}px, which is hard to read.`))
    return out
  }
  const steps = s[group]
  if (group === 'space') spaceJumps(steps).forEach((j, i) => { if (!j.ok) out.push(`${steps[i].px} to ${steps[i + 1].px} is out of line with the other jumps.`) })
  if (group === 'space' || group === 'size') {
    steps.filter((t) => t.px % s.grid).forEach((t) => out.push(`${t.name} (${t.px}) is off your ${s.grid}px grid.`))
  }
  if (group === 'radius' || group === 'size') {
    steps.forEach((t, i) => i && t.px === steps[i - 1].px && out.push(`${t.name} repeats ${steps[i - 1].name}.`))
  }
  return out
}

/** Why the system can't be locked yet. Uneven jumps are advice; these would leave the AI nothing to use. */
export function lockBlockers(s: System): string[] {
  const out: string[] = []
  for (const f of s.fonts) if (!sizesOf(s, f.for).length) out.push(s.fonts.length > 1 ? `Add a size for ${JOB[f.for].label}.` : 'Add a font size.')
  if (!s.space.length) out.push('Add a spacing step.')
  if (!s.roles.some((c) => c.use.includes('fill'))) out.push('Give one semantic color the Fill use.')
  if (!s.roles.some((c) => c.use.includes('text'))) out.push('Give one semantic color the Text use.')
  if (isPerFont(s)) {
    for (const f of s.fonts) if (sizesOf(s, f.for).length > f.max) out.push(`${JOB[f.for].label}: ${sizesOf(s, f.for).length} sizes used, limit is ${f.max}.`)
  } else if (s.type.length > typeLimit(s)) out.push(`Font sizes: ${s.type.length} used, limit is ${typeLimit(s)}.`)
  for (const g of ['palette', 'space', 'radius', 'size'] as const) {
    if (s[g].length > s.limits[g]) out.push(`${GROUP_LABEL[g]}: ${s[g].length} used, limit is ${s.limits[g]}.`)
  }
  return out
}

export const GROUP_LABEL: Record<Group, string> = {
  type: 'Font sizes', space: 'Spacing', radius: 'Corners', size: 'Sizes', palette: 'Colors', roles: 'Semantic colors',
}
