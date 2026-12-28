// Components: one definition per part of the interface. Layers point at it, so changing it changes every screen.
import { subtree, type Kind, type Node, type Prop, type Style } from './tree.ts'

export interface Look { name: string; about: string; style: Style }
export interface Component {
  name: string
  about: string
  /** Situations where it is the right one. */
  use: string[]
  avoid: { situation: string; instead: string }[]
  kind: Kind
  style: Style
  /** A variant called "on" is worn by itself while the layer is switched on. */
  variants: Look[]
  /** What it changes in another size. Every variant comes in all of them. */
  sizes?: Look[]
  /** Layers inside it that also look the same everywhere, such as a card's title. */
  parts: Look[]
  /** What the person decided, in their own words. */
  rules: { id: string; text: string }[]
}

type Has = { components: Component[] }

export const NAME = /^[a-z][a-z0-9-]{0,39}$/

/** What a layer points at: "button", "button/main" for a variant, "button/main@large" for a size, "card.title" for a part. */
export function lookUp(components: Component[], use: string): { component: Component; look: Look | null; size: Look | null; part: boolean } | null {
  const [, name, mark, rest, big] = use.match(/^([^/.@]+)(?:([/.])([^@]+))?(?:@(.+))?$/) ?? []
  const component = components.find((c) => c.name === name)
  if (!component) return null
  const part = mark === '.'
  const size = big ? component.sizes?.find((l) => l.name === big) : null
  const look = mark ? component[part ? 'parts' : 'variants'].find((l) => l.name === rest) : null
  return size === undefined || look === undefined || (part && size) ? null : { component, look, size, part }
}
export const useOf = (name: string, variant = '', size = '') => `${name}${variant && `/${variant}`}${size && `@${size}`}`

/** Layers with the look of their component. The component always wins, so no layer can drift away from it. */
export function resolve(nodes: Node[], s: Has, isOn?: (n: Node) => boolean): Node[] {
  return nodes.map((n) => {
    const found = n.use && lookUp(s.components, n.use)
    if (!found) return n
    const { component: c, look, size, part } = found
    if (part) return { ...n, style: { ...n.style, ...look!.style } }
    const on = isOn?.(n) ? c.variants.find((v) => v.name === 'on')?.style : undefined
    return { ...n, kind: c.kind, style: { ...n.style, ...c.style, ...size?.style, ...look?.style, ...on } }
  })
}

/** What a layer decides for itself as long as its component leaves it open. */
const OWN: Prop[] = ['w', 'h', 'place']
/** What a variant is there for, so it is never changed on the base from there. */
const COLORS: Prop[] = ['bg', 'fg', 'border']
/** The same for a size. */
const SIZED: Prop[] = ['px', 'py', 'gap', 'size']

/** The look a component has only while it is switched on. */
export const litLook = (found: ReturnType<typeof lookUp>, on: boolean) => (on && found && !found.part ? found.component.variants.find((v) => v.name === 'on') : undefined)

/** Gives a layer the style next. On a component that changes the component, and with it every layer that uses it. on: it is switched on right now. */
export function restyle(components: Component[], node: Node, next: Style, on = false): { style: Style; components: Component[] } {
  const found = node.use ? lookUp(components, node.use) : null
  if (!found) return { style: next, components }
  const { component: c, look, size, part } = found
  const [base, own, big, mine] = [{ ...c.style }, { ...look?.style }, { ...size?.style }, { ...node.style }]
  const light = litLook(found, on), lit = { ...light?.style }
  const fixed: Style = part ? own : { ...base, ...big, ...own, ...lit }
  const shown: Style = { ...mine, ...fixed }
  for (const k of Object.keys({ ...shown, ...next }) as Prop[]) {
    if (next[k] === shown[k]) continue
    const at = OWN.includes(k) && !(k in fixed) ? mine : k in lit || (light && COLORS.includes(k)) ? lit : part || k in own || (look && COLORS.includes(k)) ? own : k in big || (size && SIZED.includes(k)) ? big : base
    // An old value on the layer itself would show up again as soon as the component has none.
    delete mine[k]
    if (next[k]) at[k] = next[k]
    else delete at[k]
  }
  const put = (list: Look[]) => list.map((l) => (l === light ? { ...l, style: lit } : l === look ? { ...l, style: own } : l === size ? { ...l, style: big } : l))
  return { style: mine, components: components.map((x) => (x !== c ? x : { ...c, style: base, variants: put(c.variants), ...(c.sizes && { sizes: put(c.sizes) }), parts: put(c.parts) })) }
}

export const nameOf = (use: string) => use.split(/[/.@]/)[0]
/** Layers that are this component, leaving out the parts inside it. */
export const instances = (nodes: Node[], name: string) => nodes.filter((n) => nameOf(n.use) === name && !n.use.includes('.'))

export const renameUse = (nodes: Node[], from: string, to: string) =>
  nodes.map((n) => (nameOf(n.use) === from ? { ...n, use: to + n.use.slice(from.length) } : n))

/** Gives layers the component's look for good, so the component can be removed without changing a screen. */
export function detach(nodes: Node[], s: Has, name: string): Node[] {
  const looks = resolve(nodes, s)
  return nodes.map((n, i) => (nameOf(n.use) === name ? { ...looks[i], use: '' } : n))
}

/** Adds the components an answer brought along. One that exists already stays as it is. */
export const addComponents = <S extends Has>(s: S, added: Component[]): S => {
  const fresh = added.filter((c, i) => !s.components.some((x) => x.name === c.name) && added.findIndex((x) => x.name === c.name) === i)
  return fresh.length ? { ...s, components: [...s.components, ...fresh] } : s
}

export function componentProblems(list: Component[]): string[] {
  return list.flatMap((c) => {
    const names = [c, ...c.variants, ...(c.sizes ?? []), ...c.parts].map((x) => x.name)
    const twice = [c.variants, c.sizes ?? [], c.parts].some((l) => new Set(l.map((x) => x.name)).size < l.length)
    return [
      ...names.filter((n) => !NAME.test(n)).map((n) => `"${n}" in the component "${c.name}" is not a short kebab-case name.`),
      ...(twice ? [`The component "${c.name}" has two variants, sizes or parts with one name.`] : []),
    ]
  })
}

const sameStyle = (a: Style, b: Style) => {
  const [x, y] = [Object.entries(a), Object.entries(b)]
  return x.length === y.length && x.every(([k, v]) => b[k as keyof Style] === v)
}

/** Loose layers that look exactly like this one. */
export const twins = (nodes: Node[], of: Node) => nodes.filter((n) => !n.use && n.kind === of.kind && sameStyle(n.style, of.style))

/** The first version of a component, taken from a layer. */
export function componentFrom(n: Node, taken: string[]): Component {
  const base = (n.name || n.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-?\d*-?$/g, '').slice(0, 32) || n.kind
  let name = base
  for (let i = 2; taken.includes(name); i++) name = `${base}-${i}`
  return { name, about: '', use: [], avoid: [], kind: n.kind, style: n.style, variants: [], parts: [], rules: [] }
}

const without = (style: Style, prop: keyof Style): Style => {
  const { [prop]: _, ...rest } = style
  return rest
}

/** The same system with dialogs and menus lying flat, so they can be shown on a page. */
export const flat = <S extends Has>(s: S): S => ({
  ...s,
  components: s.components.map((c) => ({
    ...c, style: without(c.style, 'place'), variants: c.variants.map((v) => ({ ...v, style: without(v.style, 'place') })),
  })),
})

/** One real example with everything inside it, taken from the screens. Made up when no screen uses it yet. */
export function exampleOf(c: Component, screens: { nodes: Node[] }[], variant = '', text = '', size = ''): Node[] {
  const use = useOf(c.name, variant, size)
  const all = screens.flatMap(({ nodes }) => instances(nodes, c.name).map((first) => ({ nodes, first })))
  // One with words says more than an icon button.
  const pick = (list: typeof all) => list.find((x) => x.first.text) ?? list[0]
  const found = pick(all.filter((x) => x.first.use === use)) ?? pick(all)
  if (found) {
    const { nodes, first } = found
    const inside = subtree(nodes, first.id)
    return nodes.filter((n) => inside.has(n.id)).map((n) => (n === first
      ? { ...n, parent: '', use, does: '', when: '', text: text || n.text, style: without(n.style, 'place') }
      // What it filters may be outside this example.
      : n.does.includes('filter ') ? { ...n, does: '' } : n))
  }
  const blank = { icon: '', goTo: '', note: '', image: '', does: '', when: '', style: {} }
  const label = variant || c.name.replaceAll('-', ' ')
  const words = c.kind === 'image' || c.kind === 'icon' || c.parts.length ? '' : text || label[0].toUpperCase() + label.slice(1)
  return [
    { ...blank, id: 'example', parent: '', kind: c.kind, name: c.name, text: words, use, icon: c.kind === 'icon' ? 'star' : '' },
    ...c.parts.map((p): Node => ({ ...blank, id: `part-${p.name}`, parent: 'example', kind: 'text', name: p.name, text: p.name, use: `${c.name}.${p.name}` })),
  ]
}
