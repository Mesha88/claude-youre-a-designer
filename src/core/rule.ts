// A rule is a comment that counts everywhere: it changes a component, and every screen that uses the component follows.
import { addComponents, componentProblems, instances, nameOf, type Component, type Look } from './library.ts'
import { drawn, type System } from './tokens.ts'
import { applyPatch, check, clean, styleFrom, type Node, type Upsert } from './tree.ts'

type WireLook = Omit<Look, 'style'> & { style: string[] }
/** The form the AI writes: styles as "prop:token" strings, like layers. */
export type WireComponent = Omit<Component, 'style' | 'variants' | 'sizes' | 'parts' | 'rules'> & { style: string[]; variants: WireLook[]; sizes: WireLook[]; parts: WireLook[] }

export const readComponent = (c: WireComponent): Component => {
  const look = (l: WireLook): Look => ({ ...l, style: styleFrom(l.style) })
  const [own] = clean([{ ...c, style: styleFrom(c.style) }])
  return { ...own!, variants: c.variants.map(look), sizes: c.sizes.map(look), parts: c.parts.map(look), rules: [] }
}

export interface RuleAnswer {
  summary: string
  /** The rule in one clear sentence, for the component's page. */
  rule: string
  component: WireComponent
  /** Layers that are this component but aren't linked to it yet. */
  uses: { screen: string; layer: string; use: string }[]
  /** Only for rules about what is inside, such as "every card has a date". */
  changes: { screen: string; remove: string[]; nodes: Upsert[] }[]
}
export interface Ruled { summary: string; component: string; system: System; screens: { name: string; nodes: Node[] }[] }

export function applyRule(system: System, screens: { name: string; nodes: Node[] }[], a: RuleAnswer): Ruled {
  const made = readComponent(a.component)
  const old = system.components.find((c) => c.name === made.name)
  const component = { ...made, rules: [...(old?.rules ?? []), { id: crypto.randomUUID().slice(0, 8), text: a.rule }] }
  return {
    summary: a.summary, component: made.name,
    system: old ? { ...system, components: system.components.map((c) => (c === old ? component : c)) } : addComponents(system, [component]),
    screens: screens.map((s) => {
      const uses = new Map(a.uses.filter((u) => u.screen === s.name).map((u) => [u.layer, u.use]))
      const linked = s.nodes.map((n) => (uses.has(n.id) ? { ...n, use: uses.get(n.id)! } : n))
      return { name: s.name, nodes: clean(a.changes.filter((c) => c.screen === s.name).reduce((nodes, c) => applyPatch(nodes, c, null).nodes, linked)) }
    }),
  }
}

/** Why a rule can't be used: it breaks a screen that was fine, or nothing on any screen follows it. */
export function ruleProblems(system: System, screens: { name: string; nodes: Node[] }[], a: RuleAnswer, r: Ruled, images: string[]): string[] {
  const names = screens.map((s) => s.name)
  const hard = (sys: System, nodes: Node[]) => check(nodes, drawn(sys), names, images).filter((i) => i.hard).map((i) => i.text)
  const out = componentProblems([r.system.components.find((c) => c.name === r.component)!])
  if (!a.rule.trim()) out.push('The rule has no text.')
  for (const u of a.uses) {
    if (!screens.find((s) => s.name === u.screen)?.nodes.some((n) => n.id === u.layer)) out.push(`There is no layer "${u.layer}" on a screen called "${u.screen}".`)
    if (nameOf(u.use) !== r.component) out.push(`uses can only link layers to "${r.component}", not "${u.use}".`)
  }
  for (const c of a.changes) if (!names.includes(c.screen)) out.push(`There is no screen called "${c.screen}".`)
  r.screens.forEach((s, i) => {
    const was = hard(system, screens[i]!.nodes)
    out.push(...hard(r.system, s.nodes).filter((t) => !was.includes(t)).map((t) => `On "${s.name}", ${t}`))
  })
  if (!r.screens.some((s) => instances(s.nodes, r.component).length)) out.push(`No layer uses "${r.component}", so the rule changes nothing. Link the layers it is about in uses.`)
  return out
}
