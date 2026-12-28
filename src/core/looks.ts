// Every look a component can have: its types, its sizes, and its states with the colors they bring.
import type { Component, Look } from './library.ts'
import type { Drawn } from './tokens.ts'
import { byJob, defaults, interactive, type Node, type Prop } from './tree.ts'

export const STATES = ['default', 'hover', 'pressed', 'disabled', 'loading'] as const
export type State = (typeof STATES)[number]

/** Which states a layer can be in. Focus is none of them: a control can have its ring in any state. */
export const statesOf = (n: Node): readonly State[] =>
  n.kind === 'button' ? STATES : n.kind === 'input' ? ['default', 'hover', 'disabled'] : interactive(n) ? ['default', 'hover', 'pressed'] : ['default']

const COLORS = ['bg', 'fg', 'border'] as const
const colored = (l: Pick<Look, 'style'>) => COLORS.some((k) => l.style[k])

/** The types to choose from. The base is one of them, unless only the variants have colors: then nobody uses it as it is. A picked tab is no type, the others beside it are the base. */
export const typesOf = (c: Component): Pick<Look, 'name' | 'about'>[] =>
  [...(!colored(c) && c.variants.some((v) => v.name !== 'on' && colored(v)) ? [] : [{ name: '', about: c.about }]), ...c.variants]

/** Every size from small to large. The base is the one in the middle, with '' as its name. */
export function sizesFor(c: Component, s: Drawn): { name: string; label: string }[] {
  const space = (name = '') => s.space.find((x) => x.name === name)?.px ?? 0
  // Two sizes can be equally high. Then the wider one is the larger one.
  const tall = (l?: Look) => { const v = { ...c.style, ...l?.style }, t = s.type.find((x) => x.name === v.size) ?? defaults(s).size; return t.px * t.line + 2 * space(v.py) + space(v.px) / 1000 }
  const base = { name: '', label: c.sizes?.some((l) => l.name === 'medium') ? 'normal' : 'medium', at: tall() }
  return [base, ...(c.sizes ?? []).map((l) => ({ name: l.name, label: l.name, at: tall(l) }))].sort((a, b) => a.at - b.at)
}

export interface Paint { token: string; hex: string }

/** The color of a layer in a state, with the token behind it. Most colors have a shade for it. A button without a fill gets one. */
export function paint(n: Node, s: Drawn, prop: Prop, state: State = 'default'): Paint | undefined {
  const own = s.colors.find((c) => c.name === n.style[prop])
  const color = state !== 'disabled' ? own : prop === 'fg' ? byJob(s, 'text-disabled') ?? own : prop === 'bg' ? own && (byJob(s, 'bg-disabled') ?? own) : own
  const moves = interactive(n) && (state === 'hover' || state === 'pressed') && state
  if (color) return moves && color[moves] ? { token: `${color.name}-${moves}`, hex: color[moves] } : { token: color.name, hex: color.hex }
  const quiet = moves && prop === 'bg' && n.kind === 'button' && n.style.px && !isLink(n) ? byJob(s, 'bg-neutral') : undefined
  return quiet && (moves === 'pressed' && quiet.hover ? { token: `${quiet.name}-hover`, hex: quiet.hover } : { token: quiet.name, hex: quiet.hex })
}

/** A button that looks like a link. It has no box, so it gets none on hover either. */
const isLink = (n: Node) => /\/link(@|$)/.test(n.use)
