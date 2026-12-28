// Changes to components that a person makes by hand.
import { NAME, componentFrom, detach, lookUp, renameUse, restyle, twins, type Component } from './core/library.ts'
import type { Node, Style } from './core/tree.ts'
import { edit, get, go, newId, set, type Mark, type Project } from './store.ts'

const inDesigns = (p: Project, change: (nodes: Node[]) => Node[]) => p.screens.map((s) => (s.stage === 'styled' ? { ...s, nodes: change(s.nodes) } : s))
const patch = (p: Project, name: string, change: Partial<Component>): Project =>
  ({ ...p, system: { ...p.system, components: p.system.components.map((c) => (c.name === name ? { ...c, ...change } : c)) } })

export const openComponent = (name: string) => { go('system'); set({ section: `component:${name}` }) }
export const editComponent = (name: string, change: Partial<Component>, tag = '') => edit((p) => patch(p, name, change), tag && `${name}-${tag}`)

/** Changes how a layer looks. When it is a component, all of them change. */
export const restyleLayer = (screen: string, node: Node, next: Style, on = false) => edit((p) => {
  const { style, components } = restyle(p.system.components, node, next, on)
  return {
    ...p, system: { ...p.system, components },
    screens: p.screens.map((s) => (s.id === screen ? { ...s, nodes: s.nodes.map((n) => (n.id === node.id ? { ...n, style } : n)) } : s)),
  }
})

export function renameComponent(from: string, raw: string): boolean {
  const to = raw.trim().toLowerCase().replace(/\s+/g, '-')
  if (!NAME.test(to) || get().project.system.components.some((c) => c.name === to)) return false
  edit((p) => ({ ...patch(p, from, { name: to }), screens: inDesigns(p, (nodes) => renameUse(nodes, from, to)) }))
  set({ section: `component:${to}` })
  return true
}

/** Screens keep the look, so nothing on them changes. */
export function removeComponent(name: string) {
  edit((p) => ({
    ...p, screens: inDesigns(p, (nodes) => detach(nodes, p.system, name)),
    system: { ...p.system, components: p.system.components.filter((c) => c.name !== name) },
  }))
  set({ section: 'preview' })
}

/** Turns a layer, and every layer that looks exactly like it, into a new component. */
function make(p: Project, node: Node): { project: Project; name: string } {
  const made = componentFrom(node, p.system.components.map((c) => c.name))
  return {
    name: made.name,
    project: {
      ...p, system: { ...p.system, components: [...p.system.components, made] },
      screens: inDesigns(p, (nodes) => { const same = new Set(twins(nodes, node)); return nodes.map((n) => (same.has(n) ? { ...n, use: made.name, style: {} } : n)) }),
    },
  }
}

export function makeComponent(node: Node) {
  let name = ''
  edit((p) => { const made = make(p, node); name = made.name; return made.project })
  openComponent(name)
}

/** Without an AI the rule is still written down on its component's page, which opens so the values can be set there. */
export function writeRule(mark: Mark) {
  let name = ''
  edit((p) => {
    const node = p.screens.find((s) => s.id === mark.item)?.nodes.find((n) => n.id === mark.nodes[0])
    if (!node) return p
    const known = lookUp(p.system.components, node.use)?.component
    const made = known ? { project: p, name: known.name } : make(p, node)
    name = made.name
    const component = made.project.system.components.find((c) => c.name === name)!
    return {
      ...patch(made.project, name, { rules: [...component.rules, { id: newId(), text: mark.note.trim() }] }),
      marks: p.marks.filter((m) => m.id !== mark.id),
    }
  })
  if (name) openComponent(name)
}
