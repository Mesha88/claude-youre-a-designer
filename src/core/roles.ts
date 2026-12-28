// Semantic colors: what each shade is for, how it changes on hover and press, and what has to stay readable on it.
import { contrast, lch, onTop } from './color.ts'
import { USUAL, curve, familyOf, isDark, shades, tonesFor, type Palette, type Part, type Shade, type Tone } from './palette.ts'

export type Use = 'fill' | 'text' | 'line'

export interface Role {
  name: string
  /** The standard job it does, so previews still find it after a rename. '' for the user's own. */
  job: string
  /** The category of the user's own color. Standard ones have theirs in COLOR_JOBS. */
  group?: string
  use: Use[]
  /** A shade such as "brand-300", or page, white, black. */
  ref: string
  /** 'auto' follows ref, a little darker each time. A shade is used as it is. '' when nothing changes. */
  hover: string
  pressed: string
}
export interface Suggestion extends Role { why: string }
/** A role with real values. Hover and pressed are '' when nothing changes. */
export interface Color { name: string; job: string; group?: string; use: Use[]; hex: string; hover: string; pressed: string }

export const STATES = ['ref', 'hover', 'pressed'] as const
export type State = (typeof STATES)[number]
export const FIXED = ['page', 'white', 'black']

/** Every value a role can point at. */
export const swatches = (p: Palette) => new Map<string, string>([
  ['page', p.base], ['white', '#ffffff'], ['black', '#000000'],
  ...p.palette.flatMap((s) => shades(p, s).map((x): [string, string] => [x.ref, x.hex])),
])

/** The color one (hover) or two (pressed) moves on: the same color a little darker, or lighter where dark has no room. */
function moved(p: Palette, { ref, use }: Pick<Role, 'ref' | 'use'>, hex: string, moves: 1 | 2): string {
  const [l, c] = lch(hex)
  const onPage = contrast(hex, p.base)
  // Quiet greys sit close to the page, where a small move already shows.
  const far = c < 0.04 && onPage < 2 ? 0.025 : 0.05
  const lighter = !isDark(p.base) ? use.includes('fill') && l < 0.3
    // On a dark page, fills with white text go darker, and so do bright ones, which would wash out to white.
    : !use.includes('fill') || onPage < 2 || (l < 0.75 && contrast(hex, '#ffffff') < 4.5)
  const key = p.palette.find((s) => s.name === familyOf(ref))?.key ?? hex
  // A soft tint may get a bit richer, but never jumps to the full color.
  return curve(key, Math.min(1, (1.5 * c) / Math.max(0.001, lch(key)[1])))(lighter ? Math.min(1, Math.max(0.2, l) + far * moves) : Math.max(0, l - far * moves))
}

export function colorsOf(p: Palette, roles: Role[]): Color[] {
  const all = swatches(p)
  // Rows on the page still react without a hover color of their own: they turn into the light background.
  const light = all.get(roles.find((r) => r.job === 'bg-weak')?.ref ?? '') ?? ''
  return roles.flatMap(({ ref, ...r }) => {
    const hex = all.get(ref)
    const state = (v: string, moves: 1 | 2) => (hex && v === 'auto' ? moved(p, { ref, use: r.use }, hex, moves) : all.get(v) ?? '')
    return hex ? [{ ...r, hex, hover: state(r.hover, 1) || (r.job === 'page' ? light : ''), pressed: state(r.pressed, 2) }] : []
  })
}

// ---------- the standard set ----------

const SAYS = { success: 'Something worked.', warning: 'Something needs attention soon.', danger: 'Something went wrong.', info: 'Good to know, no action needed.' }
type Status = keyof typeof SAYS
const STATUSES = Object.keys(SAYS) as Status[]

interface Job { group: string; label: string; use: Use; why: string; ref: number; hover: number; pressed: number }
/** ref, hover, pressed: how many colors a category needs before it gets this one. Infinity: only when someone adds it. */
const job = (group: string, label: string, use: Use, why: string, ref: number, hover = Infinity, pressed = Infinity): Job => ({ group, label, use, why, ref, hover, pressed })

const status = (x: Exclude<Status, 'danger'>, group: string): Record<string, Job> => ({
  [`bg-${x}`]: job(group, 'Default', 'fill', 'Dots, progress bars and switches. Text never sits on it.', 3),
  [`bg-${x}-weak`]: job(group, 'Light', 'fill', `${SAYS[x]} The tint behind the message.`, 1),
  [`text-${x}`]: job(group, 'Text', 'text', `${SAYS[x]} Text and icon.`, 2),
  [`border-${x}`]: job(group, 'Border', 'line', 'The edge around the message.', 4),
})

/** Every job an interface has for color: its category, what it is called there, what it is used as, and where. */
export const COLOR_JOBS: Record<string, Job> = {
  page: job('Background', 'Page', 'fill', 'The background of every screen.', 1),
  'bg-card': job('Background', 'Card', 'fill', 'Lifts a card off the page.', 2),
  'bg-weak': job('Background', 'Light', 'fill', 'Soft areas, tags, and rows under the pointer.', 3, 5, 6),
  'bg-dark': job('Background', 'Dark', 'fill', 'Tooltips, footers and dark sections.', 4),
  text: job('Text', 'Regular', 'text', 'Headings and main text.', 1),
  'text-weak': job('Text', 'Weak', 'text', 'Help text and placeholders.', 2),
  'text-disabled': job('Text', 'Disabled', 'text', 'Text on things that can\'t be used right now.', 3),
  'text-brand': job('Text', 'Link', 'text', 'Links and selected items.', 4, 5, 6),
  'text-on-brand': job('Text on color', 'On brand', 'text', 'The label on bg-brand.', 1),
  'text-on-danger': job('Text on color', 'On danger', 'text', 'The label on bg-danger.', 1),
  'text-on-dark': job('Text on color', 'On dark', 'text', 'Text on bg-dark.', 4),
  'bg-brand': job('Brand', 'Default', 'fill', 'The main button and anything that counts most.', 1, 2, 3),
  'bg-brand-weak': job('Brand', 'Light', 'fill', 'The selected item in a menu or tab bar.', 4, 5, 6),
  'bg-neutral': job('Neutral', 'Default', 'fill', 'Quiet buttons, such as Cancel.', 1, 2, 3),
  'bg-disabled': job('Neutral', 'Disabled', 'fill', 'Buttons and fields that can\'t be used right now.', 4),
  border: job('Border', 'Regular', 'line', 'Card edges and dividers.', 1),
  'border-strong': job('Border', 'Strong', 'line', 'Outlines of form fields, so people can find them.', 2, 5, 6),
  'border-brand': job('Border', 'Focus', 'line', 'The field someone is typing in.', 3),
  'border-danger': job('Border', 'Error', 'line', 'A field with a mistake in it.', 4),
  ...status('success', 'Success'),
  ...status('warning', 'Warning'),
  'bg-danger': job('Danger', 'Default', 'fill', 'Buttons that delete or can\'t be undone.', 1, 4, 5),
  'bg-danger-weak': job('Danger', 'Light', 'fill', `${SAYS.danger} The tint behind the message.`, 3),
  'text-danger': job('Danger', 'Text', 'text', `${SAYS.danger} Text and icon.`, 2),
  ...status('info', 'Info'),
}
const ORDER = Object.keys(COLOR_JOBS)

/** How many colors a category can have by default. */
export const PER_CATEGORY = [2, 3, 4, 5, 6]
const inSet = (name: string, state: State, n: number) => (COLOR_JOBS[name]?.[state] ?? Infinity) <= n

const groupOf = (r: Role) => COLOR_JOBS[r.job]?.group ?? r.group ?? { fill: 'Background', text: 'Text', line: 'Border' }[r.use[0] ?? 'fill']
const PREFIX: Record<string, string> = { Background: 'bg', 'Text on color': 'text' }
/** What names in a category start with. */
const prefixOf = (group: string) => PREFIX[group] ?? (kebab(group) || 'color')
const kebab = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The full name of a color that is called this in its category: "Strong" in Brand is brand-strong. '' when nothing is left of it. */
export function nameFor(role: Role, label: string): string {
  const [own, start] = [kebab(label), `${prefixOf(groupOf(role))}-`]
  if (own === kebab(COLOR_JOBS[role.job]?.label ?? '')) return role.job
  return own && !own.startsWith(start) ? start + own : own
}

/** One row of the list: a color, or what it turns into on hover or when pressed. hex is '' when its shade is gone. */
export interface Entry { role: Role; state: State; label: string; hex: string }

/** All semantic colors, category by category: the brand, the user's own categories, then the standard ones, also when they are empty. */
export function byCategory(p: Palette, roles: Role[]): [group: string, list: Entry[]][] {
  const colors = colorsOf(p, roles)
  const at = (r: Role) => (ORDER.includes(r.job) ? ORDER.indexOf(r.job) : ORDER.length)
  const standard = Object.values(COLOR_JOBS).map((j) => j.group)
  return [...new Set(['Brand', ...roles.map(groupOf).filter((g) => !standard.includes(g)), ...standard])].map((group) => [group, roles
    .filter((r) => groupOf(r) === group).sort((a, b) => at(a) - at(b))
    .flatMap((role) => {
      const color = colors.find((c) => c.name === role.name)
      return STATES.filter((k) => role[k]).map((state) => ({ role, state, label: labelOf(role, state), hex: color?.[state === 'ref' ? 'hex' : state] ?? '' }))
    })])
}

/** The short name of a color inside its category. */
export function labelOf(role: Role, state: State = 'ref'): string {
  const standard = COLOR_JOBS[role.job]
  const start = `${prefixOf(groupOf(role))}-`
  const own = (role.name.startsWith(start) ? role.name.slice(start.length) : role.name).replaceAll('-', ' ')
  const name = standard && role.name === role.job ? standard.label : own[0].toUpperCase() + own.slice(1)
  return state === 'ref' ? name : name === 'Default' ? state[0].toUpperCase() + state.slice(1) : `${name} ${state}`
}

/** What sits on what, and the contrast it needs in every state. */
const PAIRS: [front: string, back: string, need: number][] = [
  ['text', 'page', 4.5], ['text', 'bg-card', 4.5], ['text', 'bg-weak', 4.5], ['text', 'bg-neutral', 4.5], ['text-weak', 'page', 4.5], ['text-weak', 'bg-card', 4.5],
  ['text-brand', 'page', 4.5], ['text-brand', 'bg-brand-weak', 4.5], ['text-on-brand', 'bg-brand', 4.5], ['text-on-danger', 'bg-danger', 4.5], ['text-on-dark', 'bg-dark', 4.5],
  ...STATUSES.flatMap((x): [string, string, number][] => [[`text-${x}`, 'page', 4.5], [`text-${x}`, `bg-${x}-weak`, 4.5]]),
  ['border-strong', 'page', 3], ['border-brand', 'page', 3], ['border-danger', 'page', 3], ['bg-success', 'page', 3], ['bg-warning', 'page', 3], ['bg-info', 'page', 3],
]

/** What a text color or a line usually sits on, to show it there. */
export function behind(p: Palette, roles: Role[], role: Role): string {
  const { job } = role, x = job.slice(job.indexOf('-') + 1), on = groupOf(role) === 'Text on color'
  const under = on ? `bg-${x.slice(3)}` : job !== 'border-danger' && STATUSES.includes(x as Status) ? `bg-${x}-weak` : 'page'
  const colors = colorsOf(p, roles), back = colors.find((c) => c.job === under)?.hex
  // The fill it was made for is not there, so it shows on whatever it can be read on.
  return back ?? (on ? onTop(colors.find((c) => c.name === role.name)?.hex ?? p.base) : p.base)
}

/** How well a color can be seen on everything it sits on. */
function contrasts(colors: Color[], front: Color) {
  return PAIRS.filter(([job]) => job === front.job).flatMap(([, job, need]) => {
    const back = colors.find((c) => c.job === job)
    if (!back) return []
    // The page itself stays as it is while something on it is used.
    const list = (['hex', 'hover', 'pressed'] as const).map((k) => contrast(front[k] || front.hex, (job !== 'page' && back[k]) || back.hex))
    const bad = list.findIndex((x) => x < need)
    return [{ on: back.name, need, rest: list[0], bad: bad < 0 ? null : { got: list[bad], when: ['', ' on hover', ' when pressed'][bad] } }]
  })
}

/** The starting answer for every job, worked out from the contrast each shade really has. */
export function suggest(p: Palette): Suggestion[] {
  const all = swatches(p)
  const list = (part: Part) => { const s = p.palette.find((x) => x.part === part); return s ? shades(p, s) : [] }
  const near = (part: Part, ratio: number, fits: (x: Shade) => boolean = () => true) => {
    const off = (x: Shade) => Math.abs(Math.log(contrast(x.hex, p.base) / ratio))
    return list(part).filter(fits).sort((a, b) => off(a) - off(b))[0]?.ref
  }
  const out: Suggestion[] = []
  const roleFor = (job: string, ref: string): Suggestion => {
    const { use, why, hover } = COLOR_JOBS[job]
    const state = hover < Infinity ? 'auto' : ''
    return { name: job, job, use: [use], ref, hover: state, pressed: state, why }
  }
  const add = (job: string, ref: string | undefined) => { if (ref) out.push(roleFor(job, ref)) }
  const under = (role: Role) => out.filter((r) => r.job === 'bg-weak' || PAIRS.some(([front, back]) => front === role.job && back === r.job))
  const works = (role: Role) => { const colors = colorsOf(p, [...under(role), role]); return contrasts(colors, colors.at(-1)!).every((x) => !x.bad) }
  /** The softest shade that can be seen on everything this job sits on. */
  const readable = (job: string, part: Part) => add(job, (list(part).find((x) => works(roleFor(job, x.ref))) ?? list(part).at(-1))?.ref)
  const strongest = list('neutral').at(-1)?.ref ?? 'black'

  /** A control filled with the color itself, and a label that stays readable on it in every state. */
  const solid = (part: 'brand' | 'danger') => {
    const own = list(part)
    if (!own.length) return
    const from = own.find((x) => x.exact) ?? own.find((x) => contrast(x.hex, p.base) >= 4.5) ?? own.at(-1)!
    // White text on yellow or lime is only readable once the color turns to mud, so bright colors get dark text.
    const bright = lch(from.hex)[0] > 0.72
    const dark = [strongest, 'page', 'black']
    const step = bright === isDark(p.base) ? 1 : -1
    const rest = own.filter((x) => (own.indexOf(x) - own.indexOf(from)) * step > 0 && contrast(x.hex, p.base) >= 1.5)
    const tries = [
      ...[from, ...(step > 0 ? rest : rest.reverse())].flatMap((x) => (bright ? dark : ['white']).map((label) => [x.ref, label])),
      ...[...dark, 'white'].map((label) => [from.ref, label]),
    ]
    const ok = tries.find(([ref, label]) => {
      const [fill] = colorsOf(p, [{ name: '', job: '', use: ['fill'], ref, hover: 'auto', pressed: 'auto' }])
      return [fill.hex, fill.hover, fill.pressed].every((hex) => contrast(hex, all.get(label)!) >= 4.5)
    }) ?? tries[0]
    add(`bg-${part}`, ok[0])
    add(`text-on-${part}`, ok[1])
  }

  add('page', 'page')
  // Light pages lift cards with white, dark pages with the first shade. Quiet buttons take the next, so they show on a card.
  const card = isDark(p.base) ? near('neutral', 1.06) : 'white'
  const soft = (ratio: number) => { const ref = near('neutral', ratio, (x) => x.ref !== card); return ref && contrast(all.get(ref)!, p.base) < 2 ? ref : card }
  add('bg-card', card)
  add('bg-weak', soft(1.14))
  add('bg-dark', isDark(p.base) ? 'black' : strongest)
  add('bg-neutral', soft(1.3))
  add('bg-disabled', soft(1.14))
  add('bg-brand-weak', near('brand', 1.14))
  for (const x of STATUSES) add(`bg-${x}-weak`, near(x, 1.14))
  solid('brand')
  solid('danger')
  add('text', strongest)
  add('text-on-dark', 'white')
  // Faint, but always stronger than the disabled button it sits on.
  const off = contrast(all.get(soft(1.14) ?? 'page')!, p.base)
  add('text-disabled', near('neutral', 2.5, (x) => contrast(x.hex, p.base) > off))
  readable('text-weak', 'neutral')
  readable('text-brand', 'brand')
  for (const x of STATUSES) readable(`text-${x}`, x)
  for (const x of ['success', 'warning', 'info'] as const) { readable(`bg-${x}`, x); add(`border-${x}`, near(x, 1.5)) }
  add('border', near('neutral', 1.5))
  readable('border-strong', 'neutral')
  readable('border-brand', 'brand')
  readable('border-danger', 'danger')
  return out.sort((a, b) => ORDER.indexOf(a.job) - ORDER.indexOf(b.job))
}

/** The suggestions a system starts with when every category gets n colors. */
export const standard = (p: Palette, n: number): Suggestion[] => suggest(p).filter((x) => inSet(x.job, 'ref', n))
  .map((x) => ({ ...x, hover: inSet(x.job, 'hover', n) ? x.hover : '', pressed: inSet(x.job, 'pressed', n) ? x.pressed : '' }))

/** How many colors every category has, or undefined when they differ from every standard set. */
export const countOf = (roles: Role[]) => PER_CATEGORY.find((n) => ORDER.every((name) => {
  const r = roles.find((x) => x.job === name)
  return STATES.every((k) => !!r?.[k] === inSet(name, k, n))
}))

// ---------- changing ----------

/**
 * Applies a palette change. Roles still on their suggested shade move to the new suggestion,
 * so a new brand color can't leave an unreadable button behind. Roles changed by hand stay put,
 * and take the closest shade when theirs is gone. One that uses the exact key color goes on using it.
 */
export function withPalette<S extends Palette & { roles: Role[] }>(s: S, patch: Partial<Palette>): S {
  const next = { ...s, ...patch }
  // A shade picked by hand for a light page can't be read on a dark one.
  if (isDark(s.base) !== isDark(next.base)) next.palette = next.palette.map((x) => ({ ...x, own: undefined }))
  const [before, after] = [suggest(s), suggest(next)]
  const [was, now] = [swatches(s), swatches(next)]
  const keep = (ref: string) => {
    const old = was.get(ref)
    const own = next.palette.find((x) => x.name === familyOf(ref))
    if (!old || !own) return ref
    const before = s.palette.find((x) => x.name === own.name)
    const exact = before && shades(s, before).find((x) => x.exact)?.ref === ref && shades(next, own).find((x) => x.exact)
    if (exact) return exact.ref
    if (now.has(ref)) return ref
    const off = (x: Shade) => Math.abs(Math.log(contrast(x.hex, next.base) / contrast(old, s.base)))
    return shades(next, own).toSorted((a, b) => off(a) - off(b))[0].ref
  }
  const roles = s.roles.map((r) => {
    const [a, b] = [before, after].map((l) => l.find((x) => x.job === r.job))
    return a && b && a.ref === r.ref && [r.hover, r.pressed].every((x) => !x || x === 'auto') ? { ...r, ref: b.ref }
      : { ...r, ref: keep(r.ref), hover: keep(r.hover), pressed: keep(r.pressed) }
  })
  return { ...next, roles }
}

/** Gives every color this many shades. Contrasts changed by hand stay for the shades that stay. */
export const withShades = <S extends Palette & { roles: Role[] }>(s: S, count: number): S =>
  withPalette(s, { tones: tonesFor(count).map((t) => s.tones.find((x) => x.name === t.name) ?? t) })

/** Projects saved when every color had ten shades. The ones left on that default get today's, the rest keep theirs. */
export function upgradeColors<S extends Palette & { roles: Role[] }>(s: S): S {
  if (s.tones) return s
  const { ratios, ...rest } = s as S & { ratios: number[] }
  const names = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900']
  // Hover and pressed used to be the next shades along. That is what 'auto' does now.
  const next = (ref: string, by: number) => { const i = names.indexOf(ref.slice(familyOf(ref).length + 1)); return i < 0 ? '' : `${familyOf(ref)}-${names[i + by]}` }
  const auto = s.roles.map((r) => (r.hover && [1, -1].some((d) => r.hover === next(r.ref, d) && r.pressed === next(r.ref, 2 * d)) || (r.ref === 'page' && r.hover) ? { ...r, hover: 'auto', pressed: 'auto' } : r))
  const old = { ...rest, roles: auto, tones: ratios.map((ratio, i): Tone => ({ name: names[i], ratio })) } as unknown as S
  // Pale brand colors used to sit among the tints. Whatever used the exact color keeps it.
  const exact = new Map(old.palette.map((x) => [`${x.name}-${names[ratios.findLastIndex((r) => contrast(x.key, old.base) >= r)]}`, shades(old, x).find((y) => y.exact)?.ref]))
  old.roles = auto.map((r) => ({ ...r, ref: exact.get(r.ref) ?? r.ref }))
  return ratios.join() === '1.06,1.14,1.3,1.5,2.1,3.1,4.9,7,10,14' ? withPalette(old, { tones: tonesFor(USUAL) }) : old
}

/** Projects saved before categories gave most colors a hover, also ones nobody clicks. Those states go, unless they were picked by hand. */
export const upgradeStates = (roles: Role[]): Role[] => roles.map((r) => {
  const state = (k: 'hover' | 'pressed') => (r[k] === 'auto' && COLOR_JOBS[r.job]?.[k] === Infinity ? '' : r[k])
  return { ...r, hover: state('hover'), pressed: state('pressed') }
})

/** The name itself, or with a number behind it when it is taken. */
const unique = (list: { name: string }[], name: string) => {
  let out = name
  for (let i = 2; list.some((r) => r.name === out); i++) out = `${name}-${i}`
  return out
}

/** A color of the user's own, in one of the categories or a new one. It starts on the last shade used there. */
export function ownRole(p: Palette & { roles: Role[] }, group: string): Role {
  const inside = p.roles.filter((r) => groupOf(r) === group)
  return {
    name: unique(p.roles, `${prefixOf(group)}-${inside.length ? 'new' : 'default'}`), job: '', group,
    use: [group.startsWith('Text') ? 'text' : group === 'Border' ? 'line' : 'fill'],
    ref: inside.at(-1)?.ref ?? suggest(p).find((r) => r.job === 'bg-brand')?.ref ?? 'page', hover: '', pressed: '',
  }
}

/** Adds suggestions, or switches the role that already does that job to them. */
export function accept(roles: Role[], picks: Suggestion[]): Role[] {
  const out = [...roles]
  for (const { why: _, ...pick } of picks) {
    const at = out.findIndex((r) => (pick.job ? r.job === pick.job : r.name === pick.name))
    if (at >= 0) { out[at] = { ...out[at], ref: pick.ref, hover: pick.hover, pressed: pick.pressed }; continue }
    out.push({ ...pick, name: unique(out, pick.name) })
  }
  return out
}

/** The standard jobs no color does yet, out of those that belong to the number of colors the user has picked. */
export const missingJobs = (p: Palette & { roles: Role[] }) => standard(p, countOf(p.roles) ?? 4).filter((x) => !p.roles.some((r) => r.job === x.job))

/** The AI picks shades for the standard jobs. Which of them have a hover follows from what the user has, or from the number per category. */
export function withStates(p: Palette & { roles: Role[] }, pick: Suggestion): Suggestion {
  if (!pick.job) return pick
  const like = p.roles.find((r) => r.job === pick.job) ?? missingJobs(p).find((r) => r.job === pick.job)
  return { ...pick, hover: like?.hover ? 'auto' : '', pressed: like?.pressed ? 'auto' : '' }
}

/** Moves text and outlines that are hard to see to the closest shade that works. */
export function makeReadable(p: Palette, roles: Role[]): Role[] {
  let out = roles
  for (const { name, job } of roles) {
    const works = (list: Role[]) => { const colors = colorsOf(p, list); const own = colors.find((c) => c.name === name); return !!own && contrasts(colors, own).every((x) => !x.bad) }
    if (!job || works(out)) continue
    const now = out.find((r) => r.name === name)!
    const near = (part: (name: string) => boolean) => p.palette.filter((s) => part(s.name)).flatMap((s) => shades(p, s).map((x) => x.ref))
    const family = near((n) => n === familyOf(now.ref))
    const away = (ref: string) => Math.abs(family.indexOf(ref) - family.indexOf(now.ref))
    const own = family.toSorted((a, b) => away(a) - away(b))
    const grey = p.palette.find((s) => s.part === 'neutral')?.name
    for (const ref of [...own, 'white', ...near((n) => n === grey).reverse(), 'page', 'black']) {
      const tried = out.map((r) => (r.name === name ? { ...r, ref } : r))
      if (works(tried)) { out = tried; break }
    }
  }
  return out
}

// ---------- checking ----------

export interface Proposal { roles: Suggestion[] }

/** Why an AI proposal can't be shown yet: jobs nobody does, or pairs that stop being readable. */
export function proposalProblems(p: Palette & { roles: Role[] }, x: Proposal): string[] {
  const merged = accept(p.roles, x.roles)
  const had = reviewRoles(p, p.roles)
  return [
    ...reviewRoles(p, merged).filter((t) => !had.includes(t)),
    ...x.roles.filter((r) => !/^[a-z0-9-]{2,32}$/.test(r.name)).map((r) => `"${r.name}" is not a short kebab-case name.`),
    ...missingJobs({ ...p, roles: merged }).map((r) => `Add a color for ${r.job}.`),
  ]
}

const HUES = ['red', 'orange', 'yellow', 'lime', 'green', 'teal', 'cyan', 'blue', 'indigo', 'violet', 'purple', 'magenta', 'pink', 'brown', 'grey', 'gray']

export function reviewRoles(p: Palette, roles: Role[]): string[] {
  const out: string[] = []
  const colors = colorsOf(p, roles)
  for (const r of roles) {
    if (!colors.some((c) => c.name === r.name)) out.push(`${r.name} points at ${r.ref}, which is no longer in the palette.`)
    const hue = r.name.split('-').find((x) => HUES.includes(x))
    if (hue) out.push(`${r.name} has "${hue}" in its name. Name it after its job, so it still fits when the color changes.`)
  }
  for (const c of colors) {
    for (const x of contrasts(colors, c)) if (x.bad) out.push(`${c.name} on ${x.on} has contrast ${x.bad.got.toFixed(1)}${x.bad.when}, needs ${x.need}.`)
  }
  const fills = colors.filter((c) => c.use.includes('fill'))
  if (!fills.length) out.push('No color can be used as a fill.')
  const texts = colors.filter((c) => c.use.includes('text'))
  if (!texts.length) out.push('No color can be used for text.')
  // What can't be used is faint on purpose.
  for (const t of texts) if (t.job !== 'text-disabled' && fills.length && !fills.some((f) => contrast(t.hex, f.hex) >= 4.5)) out.push(`${t.name} is not readable as text on any of your fills.`)
  return out
}
