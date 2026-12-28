// Makes a design react without code. A click sets or toggles a named value, and layers show up while a value matches.
import { ancestors, kids, root, type Node } from './tree.ts'

export type Play = Record<string, string>
interface Act { verb: 'set' | 'toggle' | 'filter'; key: string; value: string }

const typed = (list: string) => `filter:${list}`

/** What a layer does when it is used, or null when it can't be read. */
export function actions(does: string): Act[] | null {
  const out: Act[] = []
  for (const part of does.split(';').map((p) => p.trim()).filter(Boolean)) {
    const [, verb, key, value = ''] = part.match(/^(set|toggle|filter) ([\w-]+)(?: ([\w-]+))?$/) ?? []
    if (!verb || (verb !== 'set' && value)) return null
    out.push({ verb: verb as Act['verb'], key, value })
  }
  return out
}

export function condition(when: string) {
  const [all, key, sign, value] = when.match(/^([\w-]+)(!?=)([\w-]*)$/) ?? []
  return all ? { key, not: sign === '!=', value } : null
}

export function act(does: string, play: Play, text = ''): Play {
  const next = { ...play }
  for (const { verb, key, value } of actions(does) ?? []) {
    if (verb === 'set') next[key] = value
    if (verb === 'toggle') next[key] = next[key] === 'on' ? '' : 'on'
    if (verb === 'filter') next[typed(key)] = text.toLowerCase().trim()
  }
  return next
}

/** What the root layer does happens when the screen opens. */
export const start = (nodes: Node[]): Play => act(root(nodes)?.does ?? '', {})

/** Switched on: its value is the picked one, or its toggle is on. */
export function isOn(n: Node, play: Play): boolean {
  const first = actions(n.does)?.[0]
  if (!first || first.verb === 'filter') return false
  return play[first.key] === (first.verb === 'set' ? first.value : 'on') && play[first.key] !== ''
}

const words = (nodes: Node[], n: Node): string => [n.text, ...kids(nodes, n.id).map((k) => words(nodes, k))].filter(Boolean).join(' ')

export function shown(n: Node, nodes: Node[], play: Play): boolean {
  const c = condition(n.when)
  if (c && ((play[c.key] ?? '') === c.value) === c.not) return false
  const query = play[typed(n.parent)]
  return !query || words(nodes, n).toLowerCase().includes(query)
}

/** Changes the values so this layer can be seen, for picking a closed dialog in the layer list. */
export function reveal(nodes: Node[], id: string, play: Play): Play {
  const next = { ...play }
  for (const n of ancestors(nodes, id)) {
    const c = condition(n.when)
    if (c && !shown(n, nodes, next)) next[c.key] = c.not ? '' : c.value
    delete next[typed(n.parent)]
  }
  return next
}

/** Another way a screen can look. at: a layer that only shows then. name: what opens it. */
export interface State { at: string; name: string }

/** Every tab, dialog and message that is closed when the screen opens. */
export function statesOf(nodes: Node[]): State[] {
  const first = start(nodes), out = new Map<string, State>()
  for (const n of nodes) {
    const c = condition(n.when)
    if (!c || c.not || (first[c.key] ?? '') === c.value || out.has(n.when)) continue
    const by = nodes.find((x) => c.value && actions(x.does)?.some((a) => a.key === c.key && (a.verb === 'toggle' ? 'on' : a.value) === c.value))
    if (by) out.set(n.when, { at: n.id, name: words(nodes, by) || by.name })
  }
  return [...out.values()]
}

/** What closes a dialog when someone clicks beside it. */
export const closes = (n: Node) => {
  const c = condition(n.when)
  return c && !c.not ? `set ${c.key}` : ''
}

export interface Snag { text: string; hard: boolean }

export function playProblems(n: Node, nodes: Node[]): Snag[] {
  const out: Snag[] = []
  const list = actions(n.does)
  if (!list) out.push({ text: `does "${n.does}" can't be read. Use "set KEY VALUE", "toggle KEY" or "filter LAYER-ID"`, hard: true })
  for (const a of list ?? []) if (a.verb === 'filter' && !nodes.some((x) => x.id === a.key)) out.push({ text: `filters "${a.key}", which does not exist`, hard: true })
  if (!n.when) return out
  const c = condition(n.when)
  if (!c) return [...out, { text: `when "${n.when}" can't be read. Use "KEY=VALUE" or "KEY!=VALUE"`, hard: true }]
  if (n.parent === '') return [...out, { text: 'the root layer is always shown, so it can\'t have a when', hard: true }]
  const set = nodes.some((x) => actions(x.does)?.some((a) => a.verb !== 'filter' && a.key === c.key && (a.verb === 'toggle' ? 'on' : a.value) === c.value))
  if (c.value && !set) out.push({ text: `waits for ${c.key} to be ${c.value}, but nothing sets that`, hard: false })
  return out
}
