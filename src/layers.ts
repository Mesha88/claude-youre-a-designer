// Groups and layers of any screen, whether it is a prototype or a design.
import { reveal } from './core/play.ts'
import { check, kids, root, type Issue } from './core/tree.ts'
import { drawn } from './core/tokens.ts'
import { controlsIn, layersIn } from './html.ts'
import { get, playOf, set, type Project, type Screen } from './store.ts'

export interface Layer { id: string; depth: number; name: string; /** The component it is. */ use?: string }

export function layersOf(s: Screen): Layer[] {
  if (s.stage === 'wire') return layersIn(s.html)
  const out: Layer[] = []
  const walk = (id: string, depth: number) => {
    for (const n of depth ? kids(s.nodes, id) : [root(s.nodes)]) {
      if (!n) return
      out.push({ id: n.id, depth, name: n.text && !n.use ? n.text : n.name || n.id, use: n.use })
      walk(n.id, depth + 1)
    }
  }
  walk('', 0)
  return out
}

/** The layer and everything it sits in, outermost first. */
export function pathTo(list: Layer[], id: string): Layer[] {
  let at = list.findIndex((l) => l.id === id)
  if (at < 0) return []
  const out = [list[at]!]
  while (at-- > 0) if (list[at]!.depth < out[0]!.depth) out.unshift(list[at]!)
  return out
}

/** Selects a layer, and opens the dialog or tab it sits in so it can be seen. */
export function pick(screen: Screen, id: string) {
  const { play } = get()
  const seen = screen.stage === 'styled' ? { ...play, [screen.id]: reveal(screen.nodes, id, playOf(screen, play)) } : play
  set({ sel: { type: 'node', screen: screen.id, id }, target: screen.id, play: seen })
}

/** One step out or in, for the keyboard. */
export function step(way: 'out' | 'in') {
  const { sel, project } = get()
  const screen = project.screens.find((s) => s.id === (sel?.type === 'node' ? sel.screen : sel?.type === 'screen' ? sel.id : ''))
  if (!screen || !sel) return
  const list = layersOf(screen)
  if (way === 'in') {
    const at = sel.type === 'node' ? list.findIndex((l) => l.id === sel.id) : -1
    const next = list[at + 1]
    if (next && (at < 0 || next.depth > list[at]!.depth)) pick(screen, next.id)
    return
  }
  const up = sel.type === 'node' && pathTo(list, sel.id).at(-2)
  if (up) pick(screen, up.id)
  else set({ sel: { type: 'screen', id: screen.id } })
}

export function issuesOf(s: Screen, p: Project): Issue[] {
  const names = p.screens.filter((x) => x.stage === s.stage).map((x) => x.name)
  if (s.stage === 'styled') return check(s.nodes, drawn(p.system), names, p.refs.map((r) => r.id))
  return controlsIn(s.html).filter((c) => c.goTo && !names.includes(c.goTo))
    .map((c) => ({ node: c.id, text: `${c.name}: opens "${c.goTo}", which does not exist yet`, hard: false }))
}
