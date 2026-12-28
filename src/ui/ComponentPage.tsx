// One page per component. Everything on it is drawn from the component, as big as it really is and right on the page.
import { Fragment, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Code, LetterText, Plus, Ruler, Trash2, TriangleAlert, X } from 'lucide-react'
import { askForRule } from '../ai.ts'
import { chartOf } from '../core/choose.ts'
import { contrast } from '../core/color.ts'
import { mainFont } from '../core/fonts.ts'
import { exampleOf, flat, instances, resolve, type Component, type Look } from '../core/library.ts'
import { paint, sizesFor, statesOf, typesOf, type Paint, type State } from '../core/looks.ts'
import { isDark } from '../core/palette.ts'
import { drawn, rem, type Drawn, type System } from '../core/tokens.ts'
import { byJob, defaults, interactive, readable, type Node, type Prop, type Style } from '../core/tree.ts'
import { editComponent, removeComponent, renameComponent } from '../library.ts'
import { go, newId, set, use, type Screen } from '../store.ts'
import { Field, Row } from './controls.tsx'
import { Decision } from './Decision.tsx'
import { NeedsAi, freeName, useReady } from './parts.tsx'
import { LABEL, StyleFields, valueOf } from './StyleFields.tsx'
import { css, Tree } from './Tree.tsx'

const TABS = ['Playground', 'Specs', 'Usage', 'Accessibility', 'All variants', 'Rules'] as const
const ICONS = ['none', 'left', 'right', 'only'] as const
type IconAt = (typeof ICONS)[number]
const title = (name: string) => { const t = name.replaceAll('-', ' '); return t[0]!.toUpperCase() + t.slice(1) }
const nameOf = (type: string) => title(type || 'base')
const many = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
const nothing = () => {}

interface Props { c: Component; system: Drawn; designs: Screen[] }

export function ComponentPage({ name, system }: { name: string; system: System }) {
  const screens = use((s) => s.project.screens)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Playground')
  const look = useMemo(() => flat(drawn(system)), [system])
  const c = look.components.find((x) => x.name === name)!
  const props: Props = { c, system: look, designs: screens.filter((s) => s.stage === 'styled') }
  const used = props.designs.reduce((n, s) => n + instances(s.nodes, name).length, 0)
  const root = resolve(exampleOf(c, props.designs), look)[0]!
  const counts = [[typesOf(c).length, 'type'], [sizesFor(c, look).length, 'size'], [statesOf(root).length, 'state']] as [number, string][]
  const { bg, fg } = defaults(look), chart = chartFor(c, look)
  const [width, probe] = useRealWidth(name, look, props.designs)
  return (
    <article className="page" style={{ '--surface': bg?.hex, '--on-surface': fg?.hex, '--real': width, colorScheme: isDark(bg?.hex ?? look.base) ? 'dark' : 'light' } as CSSProperties}>
      {probe}
      <header>
        <p className="hint">Components / {title(name)}</p>
        <h1>{title(name)}</h1>
        {c.about && <p className="lead">{c.about}</p>}
        <p className="hint">{title([...counts.filter(([n]) => n > 1).map(([n, what]) => many(n, what)), used ? `used ${many(used, 'time')}` : 'not on a screen yet'].join(', '))}</p>
      </header>
      <div className="tabs" role="tablist" aria-label="Sections">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t === 'Usage' && chart ? 'Decision flow' : t}{t === 'Rules' && c.rules.length > 0 && ` ${c.rules.length}`}</button>)}
      </div>
      <div role="tabpanel" className="page-body" key={tab}>
        {tab === 'Playground' && <Playground {...props} />}
        {tab === 'Specs' && <Specs {...props} />}
        {tab === 'Usage' && <Usage {...props} />}
        {tab === 'Accessibility' && <Accessibility {...props} />}
        {tab === 'All variants' && <Variants {...props} />}
        {tab === 'Rules' && <Rules {...props} />}
      </div>
    </article>
  )
}

/** How wide it is on the first screen that shows it. That screen is laid out once, out of sight. */
function useRealWidth(name: string, system: Drawn, designs: Screen[]): [string | undefined, ReactNode] {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState<string>()
  const found = useMemo(() => designs.flatMap((s) => instances(s.nodes, name).map((n) => ({ s, id: n.id }))), [name])
  const home = found[0]?.s
  useLayoutEffect(() => {
    // Another screen can have a layer with the same id that is something else.
    const wide = found.filter(({ s }) => s === home).flatMap(({ id }) => ref.current?.querySelector(`[data-node="${CSS.escape(id)}"]`)?.getBoundingClientRect().width ?? [])[0]
    setWidth(wide ? rem(wide) : undefined)
  }, [found])
  // A component that is only on a page nobody opens first, or in a dialog, is not there to measure.
  return [width, home && !width && <div ref={ref} className="probe" aria-hidden inert><div style={{ width: rem(home.width) }}><Tree nodes={home.nodes} system={system} /></div></div>]
}

interface Shown { type?: string; size?: string; state?: State; focus?: boolean; icon?: IconAt; text?: string }

/** A button that holds nothing but its own text, with a gap that keeps an icon away from it. */
const canHaveIcon = (nodes: Node[], c: Component) => c.kind === 'button' && nodes.length === 1 && !!(nodes[0]!.icon || c.style.gap)
const iconAt = (n: Node): IconAt => (!n.icon ? 'none' : n.text ? 'left' : 'only')

/** The layers of one variant. */
function variant({ c, designs }: Props, { type = '', size = '', icon, text }: Shown): Node[] {
  const nodes = exampleOf(c, designs, type, text, size), [root] = nodes as [Node]
  // One that only ever holds an icon stays that way.
  if (!icon || (root.icon ? !root.text : icon === 'none') || !canHaveIcon(nodes, c)) return nodes
  // The same one in every variant, so only what differs between them looks different.
  const picture = designs.flatMap((s) => instances(s.nodes, c.name)).find((n) => n.icon)?.icon ?? 'star'
  if (icon !== 'right') return [{ ...root, icon: icon === 'none' ? '' : picture, text: icon === 'only' ? '' : root.text || title(c.name) }]
  const inside = (id: string, more: Partial<Node>): Node => ({ ...root, kind: 'text', use: '', icon: '', text: '', style: {}, id, parent: root.id, ...more })
  return [{ ...root, text: '', icon: '' }, inside('label', { text: root.text || title(c.name) }), inside('icon', { kind: 'icon', icon: picture })]
}

/** The component itself. With `live` it reacts to the pointer, otherwise it is a picture of one state. */
function Show({ live, state = 'default', focus, ...rest }: Props & Shown & { live?: boolean }) {
  const refs = use((s) => s.project.refs)
  const nodes = variant(rest, rest), root = resolve(nodes, rest.system)[0]!
  const { w } = root.style
  const fit = w ? (w === 'fill' ? 'wide' : 'hug') : ['button', 'icon', 'text'].includes(root.kind) ? 'hug' : 'wide'
  return <div className="example" data-fit={fit}><Tree nodes={nodes} system={rest.system} refs={refs} state={state === 'default' ? undefined : state} focus={focus} onUse={live && state === 'default' ? nothing : undefined} /></div>
}

const Group = <T extends string>({ label, list, value, set, name = title }: { label: string; list: readonly T[]; value: T; set: (v: T) => void; name?: (v: T) => string }) => (
  <div className="toggles" role="group" aria-label={label}>{list.map((x) => <button key={x} aria-pressed={x === value} onClick={() => set(x)}>{name(x)}</button>)}</div>
)
const Token = ({ paint: p }: { paint?: Paint }) => (p ? <span className="token-of"><i className="swatch" style={{ background: p.hex }} /><code>{p.token}</code></span> : <span className="hint">none</span>)
/** A token and what it stands for. The px are what a designer reads in Figma. */
const Value = ({ prop, style, system }: { prop: Prop; style: Style; system: Drawn }) => {
  const token = style[prop]
  return token ? <span><code>{token}</code> {valueOf(prop, token, system).split(',')[0]}</span> : <span className="hint">none</span>
}

// ---------- playground ----------

function Playground(props: Props) {
  const { c, system, designs } = props, types = typesOf(c), sizes = sizesFor(c, system)
  const first = { type: types[0]!.name, size: '', state: 'default' as State, focus: false }
  const [pick, setPick] = useState<Shown & typeof first>(first), change = (p: Shown) => setPick((old) => ({ ...old, ...p }))
  const [long, setLong] = useState(false), [measure, setMeasure] = useState(false), [code, setCode] = useState(false)
  // Someone can remove a type or a size on the right while it is picked here.
  const type = types.some((t) => t.name === pick.type) ? pick.type : first.type, size = sizes.some((z) => z.name === pick.size) ? pick.size : ''
  const plain = exampleOf(c, designs, type), start = plain[0]!, root = resolve(plain, system)[0]!, states = statesOf(root)
  const icon = pick.icon ?? iconAt(start), words = pick.text || start.text || title(c.name)
  const show: Shown = { ...pick, type, size, icon, text: long ? `${words} with a much longer label than anyone planned for` : words }
  if (!start.text && icon === iconAt(start)) show.text = ''
  const tool = (label: string, Icon: typeof Ruler, on: boolean, flip: (v: boolean) => void) => <button className="icon" aria-pressed={on} aria-label={label} title={label} onClick={() => flip(!on)}><Icon /></button>
  const rows: [string, ReactNode, string][] = [
    ...(types.length > 1 ? [['Type', <Group label="Type" list={types.map((t) => t.name)} value={type} set={(type) => change({ type })} name={nameOf} />, nameOf(first.type)] as [string, ReactNode, string]] : []),
    ...(sizes.length > 1 ? [['Size', <Group label="Size" list={sizes.map((z) => z.name)} value={size} set={(size) => change({ size })} name={(x) => title(sizes.find((z) => z.name === x)!.label)} />, title(sizes.find((z) => !z.name)!.label)] as [string, ReactNode, string]] : []),
    ...(states.length > 1 ? [
      ['State', <Group label="State" list={states} value={pick.state} set={(state) => change({ state })} />, 'Default'],
      ['Focus', <Group label="Focus" list={['false', 'true']} value={`${pick.focus}`} set={(x) => change({ focus: x === 'true' })} />, 'False'],
    ] as [string, ReactNode, string][] : []),
    ...(canHaveIcon(plain, c) ? [['Icon', <Group label="Icon" list={ICONS} value={icon} set={(icon) => change({ icon })} />, title(iconAt(start))] as [string, ReactNode, string]] : []),
    ...(start.text ? [['Label', <input aria-label="Label" value={pick.text ?? start.text} onChange={(e) => change({ text: e.target.value })} />, start.text] as [string, ReactNode, string]] : []),
  ]
  const it = <Show {...props} {...show} live />
  return (
    <section>
      <div className="playground">
        <header><h2>Preview</h2>{start.text && tool('Long text', LetterText, long, setLong)}{tool('Measure', Ruler, measure, setMeasure)}{tool('Code', Code, code, setCode)}</header>
        <div className="try">
          <div className="try-it" data-measured={measure}>{measure ? <Redlines {...props} show={show}>{it}</Redlines> : it}</div>
          {code && <pre>{codeOf(props, show)}</pre>}
        </div>
        {rows.length > 0 && (
          <table className="doc">
            <thead><tr><th scope="col">Property</th><th scope="col">Control</th><th scope="col">Default</th></tr></thead>
            <tbody>{rows.map(([name, control, normal]) => <tr key={name}><th scope="row">{name}</th><td>{control}</td><td><code>{normal}</code></td></tr>)}</tbody>
          </table>
        )}
      </div>
    </section>
  )
}

/** What a coder would write for it, with the same variables as in tokens.css. */
function codeOf(props: Props, show: Shown): string {
  const { c, system } = props, nodes = resolve(variant(props, show), system), root = nodes[0]!
  const kebab = (k: string) => k.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)
  const block = (name: string, style: CSSProperties) => `${name} {\n${Object.entries(style).filter(([, v]) => v !== undefined).map(([k, v]) => `  ${kebab(k)}: ${v};`).join('\n')}\n}`
  const names = [c.name, show.type, show.size].filter(Boolean), at = `.${names.join('.')}`
  const { boxSizing: _, minWidth: __, ...look } = css(root, undefined, system, 'body', undefined, true)
  if (show.icon === 'only') look.paddingInline = look.paddingBlock ?? look.paddingInline
  const tag = root.kind === 'button' ? 'button' : root.kind === 'input' ? 'input' : 'div', on = tag === 'div' ? at : `${at}:enabled`
  const states: [State, string][] = [['hover', `${on}:hover`], ['pressed', `${on}:active`], ['disabled', `${at}:disabled`]]
  const moves = states.filter(([s]) => statesOf(root).includes(s)).flatMap(([s, name]) => {
    const own = Object.fromEntries((['bg', 'fg', 'border'] as const).flatMap((k) => { const p = paint(root, system, k, s); return p && p.token !== paint(root, system, k)?.token ? [[{ bg: 'background', fg: 'color', border: 'borderColor' }[k], `var(--color-${p.token})`]] : [] }))
    return Object.keys(own).length ? [block(name, own)] : []
  })
  const ring = interactive(root) && byJob(system, 'border-brand')
  const text = nodes.map((n) => n.text).find(Boolean) ?? ''
  const inner = tag === 'div' && nodes.length > 1 ? '…' : nodes.map((n) => (n.icon && '<svg aria-hidden="true">…</svg>') + n.text).filter(Boolean).join(' ')
  const more = [show.state === 'disabled' && ' disabled', show.state === 'loading' && ' aria-busy="true"', tag === 'button' && !text && ` aria-label="${show.text || title(c.name)}"`].filter(Boolean).join('')
  return [
    tag === 'input' ? `<input class="${names.join(' ')}" placeholder="${text}"${more}>` : `<${tag} class="${names.join(' ')}"${more}>${inner}</${tag}>`,
    block(at, look), ...moves, ...(ring ? [block(`${at}:focus-visible`, { outline: `2px solid var(--color-${ring.name})`, outlineOffset: '2px' })] : []),
  ].join('\n\n')
}

// ---------- measuring ----------

interface Box { x: number; y: number; w: number; h: number }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Where the component and what sits directly in it are, compared to the element around it. */
function useBoxes(find: (el: HTMLElement) => Element[]) {
  const ref = useRef<HTMLDivElement>(null), [boxes, setBoxes] = useState<Box[]>([])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const o = el.getBoundingClientRect()
      const next = find(el).map((x) => { const r = x.getBoundingClientRect(); return { x: r.x - o.x, y: r.y - o.y, w: r.width, h: r.height } })
      setBoxes((old) => (same(old, next) ? old : next))
    }
    // Fonts that arrive late change every width.
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    measure()
    return () => watch.disconnect()
  })
  return [ref, boxes] as const
}

const shown = (el: HTMLElement) => el.querySelector('.tree > [data-node]')!
const inside = (el: Element) => [...el.children].filter((x) => !x.classList.contains('busy'))

/** Red lines at every edge inside the component, with the token and the size of the space between them, and how wide and high it is. */
function Redlines({ system, show, children, ...rest }: Props & { show: Shown; children: ReactNode }) {
  const [ref, [box, ...kids]] = useBoxes((el) => [shown(el), ...inside(shown(el))])
  const { style } = resolve(variant({ system, ...rest }, show), system)[0]!
  const step = (prop: 'px' | 'py' | 'gap') => system.space.find((x) => x.name === style[prop])
  const alone = show.icon === 'only' && rest.c.kind === 'button', [side, top, gap] = [step(alone ? 'py' : 'px') ?? step('px'), step('py'), step('gap')]
  // The space inside starts after the line around it.
  const edge = (at: string) => (style.border && ['all', at].includes(style.edge ?? 'all') ? 1 : 0)
  const lines: { way: 'x' | 'y'; from: number; name: string; px: number; end?: boolean }[] = []
  if (box) {
    if (side?.px) lines.push({ way: 'x', from: edge('left'), ...side }, { way: 'x', from: box.w - side.px - edge('right'), ...side, end: true })
    if (top?.px) lines.push({ way: 'y', from: edge('top'), ...top }, { way: 'y', from: box.h - top.px - edge('bottom'), ...top, end: true })
    // Only where the space is really there. Parts that are pushed apart have more of it.
    for (const way of ['x', 'y'] as const) {
      const [at, long] = way === 'x' ? (['x', 'w'] as const) : (['y', 'h'] as const)
      const i = kids.findIndex((k, i) => gap?.px && kids[i + 1] && Math.abs(kids[i + 1]![at] - k[at] - k[long] - gap.px) < 0.6)
      if (i >= 0) lines.push({ way, from: kids[i]![at] + kids[i]![long] - box[at], ...gap! })
    }
  }
  return (
    <div ref={ref} className="redlines">
      {children}
      {box && (
        <div aria-hidden style={{ left: rem(box.x), top: rem(box.y), width: rem(box.w), height: rem(box.h) }}>
          {lines.map((l, i) => {
            const at = l.way === 'x' ? 'left' : 'top'
            return (
              <Fragment key={i}>
                <i className={`red-${l.way}`} style={{ [at]: rem(l.from) }} /><i className={`red-${l.way}`} style={{ [at]: rem(l.from + l.px) }} />
                <b className={`red-${l.way}`} style={{ [at]: rem(l.from + l.px / 2) }}>{l.name}<small>{l.px}</small></b>
              </Fragment>
            )
          })}
          <span className="dim-x">{Math.round(box.w)}px</span><span className="dim-y">{Math.round(box.h)}px</span>
        </div>
      )}
    </div>
  )
}

// ---------- specs ----------

const MEASURES: Prop[] = ['px', 'py', 'gap', 'w', 'h', 'radius', 'size', 'weight']
const facts = (style: Style, props: Prop[]) => props.filter((p) => style[p])
/** What text looks like where nothing says otherwise. */
const fontOf = (s: Drawn): Style => ({ size: defaults(s).size.name, weight: String(mainFont(s).weights[0]) })

function Specs(props: Props) {
  const { c, system, designs } = props, types = typesOf(c), sizes = sizesFor(c, system)
  const [state, setState] = useState<State>('default')
  const rootOf = (type: string, size = '') => resolve(exampleOf(c, designs, type, '', size), system)[0]!
  const states = statesOf(rootOf('')), hug = c.kind === 'button' || c.kind === 'icon'
  const paints = (n: Node) => (['bg', 'fg', 'border'] as const).map((k) => paint(n, system, k, state))
  const columns = (['Fill', 'Text', 'Line'] as const).filter((_, i) => types.some((t) => paints(rootOf(t.name))[i]))
  const plain = exampleOf(c, designs), label = plain[0]!.text && title(c.name), icon = canHaveIcon(plain, c) ? label ? 'left' as const : 'only' as const : undefined
  /** With the font it takes from around it, when it sets none. */
  const measured = (size: string): Style => { const { style } = rootOf(types[0]!.name, size); return label ? { ...fontOf(system), ...style } : style }
  const measures = MEASURES.filter((p) => sizes.some((z) => measured(z.name)[p]))
  return (
    <>
      {columns.length > 0 && (
        <section>
          <div className="spec-head"><h2>Colors</h2>{states.length > 1 && <Group label="State" list={states} value={state} set={setState} />}</div>
          <table className="doc facts">
            <thead><tr>{[...(types.length > 1 ? ['Type'] : []), ...columns].map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
            <tbody>{types.map((t) => {
              const all = paints(rootOf(t.name))
              return <tr key={t.name}>{types.length > 1 && <th scope="row">{hug ? <Show {...props} type={t.name} state={state} icon="none" text={label && nameOf(t.name)} /> : nameOf(t.name)}</th>}{columns.map((x) => <td key={x}><Token paint={all[['Fill', 'Text', 'Line'].indexOf(x)]} /></td>)}</tr>
            })}</tbody>
          </table>
        </section>
      )}
      <section>
        <h2>Size and spacing</h2>
        <div className="specimens">{sizes.map((z) => {
          const show: Shown = { type: types[0]!.name, size: z.name, icon, ...(hug && { text: label }) }
          return <Redlines key={z.name} {...props} show={show}><Show {...props} {...show} /></Redlines>
        })}</div>
        {measures.length > 0 && (
          <table className="doc facts">
            <thead><tr>{sizes.length > 1 && <th scope="col">Size</th>}{measures.map((p) => <th key={p} scope="col">{LABEL[p]}</th>)}</tr></thead>
            <tbody>{sizes.map((z) => {
              const style = measured(z.name)
              return <tr key={z.name}>{sizes.length > 1 && <th scope="row">{title(z.label)}</th>}{measures.map((p) => <td key={p}><Value prop={p} style={style} system={system} /></td>)}</tr>
            })}</tbody>
          </table>
        )}
      </section>
      <Parts {...props} />
    </>
  )
}

/** The component with a number on every part, and what each part is made of. */
function Parts(props: Props) {
  const { c, system, designs } = props, type = typesOf(c)[0]!.name
  const nodes = resolve(exampleOf(c, designs, type), system), root = nodes[0]!
  const control = c.kind === 'button' && nodes.length === 1, icon = canHaveIcon(nodes, c)
  const look = (n: Node) => ({ paint: paint(n, system, n.kind === 'text' || n.kind === 'icon' ? 'fg' : 'bg'), style: n.style, props: facts(n.style, ['size', 'weight', 'radius']) })
  // Parts that repeat, such as three identical buttons, are explained once. Layers that only hold others have nothing to explain.
  const found = nodes.filter((n, i) => n.parent && nodes.findIndex((o) => (n.use ? o.use === n.use : o.id === n.id)) === i && (n.use || look(n).paint || look(n).props.length)).slice(0, 8)
  const text: Style = { ...fontOf(system), ...root.style }
  const parts: { name: string; own?: boolean; paint?: Paint; style: Style; props: Prop[] }[] = [
    { name: 'Container', paint: paint(root, system, 'bg'), style: root.style, props: facts(root.style, ['radius']) },
    ...(control ? [
      ...(icon ? [{ name: 'Icon', paint: paint(root, system, 'fg'), style: text, props: ['size'] as Prop[] }] : []),
      ...(root.text ? [{ name: 'Label', paint: paint(root, system, 'fg'), style: text, props: ['size', 'weight'] as Prop[] }] : []),
    ] : found.map((n) => {
      const [, whole = '', part, type] = n.use.match(/^([^./@]+)(?:\.(.+))?(?:\/([^@]+))?/) ?? []
      return { name: title(part || whole || n.name || n.id) + (type ? `, ${type}` : ''), own: !!whole && !part, ...look(n) }
    })),
  ]
  const [ref, spots] = useBoxes((el) => [shown(el), ...(control ? inside(shown(el)) : found.flatMap((n) => el.querySelector(`[data-node="${CSS.escape(n.id)}"]`) ?? []))])
  if (parts.length < 2) return null
  return (
    <section>
      <h2>Parts</h2>
      <div className="parts" data-lines={control}>
        <div ref={ref} className="redlines">
          <Show {...props} type={type} icon={icon && root.text ? 'left' : undefined} text={control && root.text ? title(c.name) : undefined} />
          {spots.map((s, i) => {
            const at = control ? [s.x + (i ? s.w / 2 : icon ? s.w - 8 : 4), s.y + s.h - (i ? s.h / 4 : 4)] : [s.x, s.y + (i && !nodes.some((n) => n.parent === found[i - 1]?.id) ? s.h / 2 : 0)]
            return <span key={i} className="points-at" aria-hidden style={{ left: rem(at[0]!), top: rem(at[1]!) }}><b>{i + 1}</b></span>
          })}
        </div>
        <table className="doc facts">
          <thead><tr>{['Part', 'Color', 'Style'].map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
          <tbody>{parts.map((p, i) => (
            <tr key={i}><th scope="row"><b className="part-no">{i + 1}</b>{p.name}</th>{p.own ? <td colSpan={2}><span className="hint">Has its own page</span></td> : <><td><Token paint={p.paint} /></td><td className="values">{p.props.map((k) => <Value key={k} prop={k} style={p.style} system={system} />)}</td></>}</tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  )
}

// ---------- usage ----------

const chartFor = (c: Component, s: Drawn) => (c.kind === 'button' ? chartOf(typesOf(c).map((t) => t.name), sizesFor(c, s).map((z) => z.name)) : null)

function Usage(props: Props) {
  const { c, system, designs } = props, chart = chartFor(c, system)
  const on = designs.map((s) => ({ s, n: instances(s.nodes, c.name) })).filter((x) => x.n.length)
  // What the chart has no place for, such as a type with a name of its own, is explained in words.
  const types = [...typesOf(c).filter((t) => !chart || chart.left.types.includes(t.name)), ...(c.sizes ?? []).filter((z) => !chart || chart.left.sizes.includes(z.name))]
  return (
    <>
      {chart && (
        <Decision chart={chart} name={(x) => (x.size === undefined ? nameOf(x.type!) : title(sizesFor(c, system).find((z) => z.name === x.size)!.label))}
          show={(x) => { const type = x.type ?? chart.steps.find((y) => y.type !== undefined)!.type; return <Show {...props} type={type} size={x.size} icon="none" text={exampleOf(c, designs, type)[0]!.text && x.label} /> }} />
      )}
      {types.length > (chart ? 0 : 1) && (
        <section>
          <h2>Which one to use</h2>
          <table className="doc facts">
            <thead><tr><th scope="col">Type</th><th scope="col">Use it for</th></tr></thead>
            <tbody>{types.map((v) => <tr key={v.name}><th scope="row">{nameOf(v.name)}</th><td colSpan={3}>{v.about}</td></tr>)}</tbody>
          </table>
        </section>
      )}
      <section>
        <h2>When to use</h2>
        {c.use.length ? <ul className="ticks">{c.use.map((u) => <li key={u}><Check className="good" />{u}</li>)}</ul> : <p className="hint">Nothing written yet.</p>}
      </section>
      <section>
        <h2>When not to use</h2>
        {c.avoid.length ? (
          <table className="doc facts">
            <thead><tr><th scope="col">Situation</th><th scope="col">Use instead</th></tr></thead>
            <tbody>{c.avoid.map((a, i) => <tr key={i}><td>{a.situation}</td><td>{a.instead}</td></tr>)}</tbody>
          </table>
        ) : <p className="hint">Nothing written yet.</p>}
      </section>
      <section>
        <h2>Where it is used</h2>
        {on.length ? (
          <ul className="where">
            {on.map(({ s, n }) => (
              <li key={s.id}><button onClick={() => { go('design'); set({ sel: { type: 'node', screen: s.id, id: n[0]!.id }, target: s.id }) }}>{s.name}</button> {many(n.length, 'time')}</li>
            ))}
          </ul>
        ) : <p className="hint">On no screen yet.</p>}
      </section>
    </>
  )
}

// ---------- accessibility ----------

const SEE = { normal: 'Normal', blind: 'Red-green blind', grey: 'Gray' }

function Accessibility(props: Props) {
  const { c, system, designs } = props, types = typesOf(c), hug = c.kind === 'button' || c.kind === 'icon'
  const [see, setSee] = useState<keyof typeof SEE>('normal')
  const label = exampleOf(c, designs)[0]!.text
  const rows = types.flatMap((t) => {
    const all = readable(resolve(exampleOf(c, designs, t.name), system), system)
    const pairs = all.filter((x, i) => all.findIndex((y) => y.fg === x.fg && y.bg === x.bg && y.need === x.need) === i)
    return pairs.map((x, i) => ({ ...x, type: t.name, rows: i ? 0 : pairs.length, got: contrast(x.fg.hex, x.bg.hex) }))
  })
  const root = resolve(exampleOf(c, designs), system)[0]!, states = statesOf(root), place = c.style.place ?? designs.flatMap((s) => instances(s.nodes, c.name)).find((n) => n.style.place)?.style.place
  const keys = (root.kind === 'input' ? [['Tab', 'Moves to the field and shows a ring'], ['Typing', 'The label stays in view']]
    : interactive(root) ? [['Tab', 'Moves to it and shows a ring'], [root.goTo ? 'Enter' : 'Enter or Space', root.goTo ? 'Opens it' : 'Presses it'], ...(states.includes('loading') ? [['While loading', 'Announced as busy, keeps its width'], ['Icon only', 'Reads its label out loud']] : [])]
      : [['Tab', 'Skips it and goes to what is inside']])
    .concat(c.variants.some((v) => v.name === 'on') ? [['Picked', 'Announced too, not only shown with a color']] : [], place === 'center' || place === 'right' ? [['While open', 'Tab stays inside'], ['Escape', 'Closes it']] : [])
  return (
    <div className="page-body" data-see={see}>
      {/* What people with the most common kind of color blindness see. */}
      <svg width="0" height="0" aria-hidden><filter id="red-green"><feColorMatrix values="0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0" /></filter></svg>
      {rows.length > 0 && (
        <section>
          <div className="spec-head"><h2>Contrast</h2><Group label="See it as" list={Object.keys(SEE) as (keyof typeof SEE)[]} value={see} set={setSee} name={(k) => SEE[k]} /></div>
          <table className="doc facts ratios">
            <thead><tr>{['Type', 'Text', 'Background', 'Contrast'].map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}>
                {r.rows > 0 && <th scope="rowgroup" rowSpan={r.rows}>{hug ? <Show {...props} type={r.type} icon="none" text={label && nameOf(r.type)} /> : nameOf(r.type)}</th>}
                <td><Token paint={{ token: r.fg.name, hex: r.fg.hex }} /></td><td><Token paint={{ token: r.bg.name, hex: r.bg.hex }} /></td>
                <td><span><b>{r.got.toFixed(1)}</b><em data-ok={r.got >= r.need}>{r.got >= r.need ? <Check /> : <TriangleAlert />}{r.got < r.need ? `Needs ${r.need}` : r.got >= (r.need > 3 ? 7 : 4.5) ? 'AAA' : 'AA'}</em></span></td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
      <section>
        <h2>Keyboard and screen reader</h2>
        <table className="doc facts">
          <tbody>{keys.map(([key, what]) => <tr key={key}><th scope="row"><kbd>{key}</kbd></th><td colSpan={3}>{what}</td></tr>)}</tbody>
        </table>
      </section>
      {interactive(root) && (
        <section>
          <h2>Tap area</h2>
          <div className="specimens taps">{sizesFor(c, system).map((z) => <TapArea key={z.name}><Show {...props} type={types[0]!.name} size={z.name} icon="none" text={hug ? label && title(z.label) : undefined} /></TapArea>)}</div>
        </section>
      )}
    </div>
  )
}

/** Fingers always get 44px, however small it looks. */
function TapArea({ children }: { children: ReactNode }) {
  const [ref, [box]] = useBoxes((el) => [shown(el)]), high = Math.max(44, box?.h ?? 0)
  return <div ref={ref} className="redlines">{children}{box && <div aria-hidden className="tap" style={{ left: rem(box.x), width: rem(box.w), top: rem(box.y + (box.h - high) / 2), height: rem(high) }}><span className="dim-y">{Math.round(high)}px</span></div>}</div>
}

// ---------- all variants ----------

/** One column per size, and the states of a type below each other. */
function Variants(props: Props) {
  const { c, system, designs } = props, types = typesOf(c), sizes = sizesFor(c, system)
  const nodes = exampleOf(c, designs), states = statesOf(resolve(nodes, system)[0]!)
  const icons: (IconAt | undefined)[] = canHaveIcon(nodes, c) && nodes[0]!.text ? ['left', 'only'] : [undefined]
  const text = c.kind === 'button' ? nodes[0]!.text && title(c.name) : undefined
  return (
    <section>
      <div className="vset">
        <table>
          <thead>
            <tr>{types.length > 1 && <th scope="col" rowSpan={icons.length}>Type</th>}{states.length > 1 && <th scope="col" rowSpan={icons.length}>State</th>}{sizes.map((z) => <th key={z.name} scope="colgroup" colSpan={icons.length}><b>{sizes.length > 1 ? title(z.label) : title(c.name)}</b></th>)}</tr>
            {icons.length > 1 && <tr>{sizes.map((z) => <Fragment key={z.name}><th scope="col">Icon and text</th><th scope="col">Icon only</th></Fragment>)}</tr>}
          </thead>
          {types.map((t) => (
            <tbody key={t.name}>{states.map((state, i) => (
              <tr key={state}>
                {!i && types.length > 1 && <th scope="rowgroup" rowSpan={states.length}><b>{nameOf(t.name)}</b></th>}
                {states.length > 1 && <th scope="row">{title(state)}</th>}
                {sizes.flatMap((z) => icons.map((icon) => <td key={z.name + icon}><Show {...props} type={t.name} size={z.name} state={state} icon={icon} text={text} /></td>))}
              </tr>
            ))}</tbody>
          ))}
        </table>
      </div>
    </section>
  )
}

// ---------- rules ----------

function Rules({ c, designs }: Props) {
  const [text, setText] = useState('')
  const ready = useReady()
  const on = designs.find((s) => instances(s.nodes, c.name).length)
  const write = () => { editComponent(c.name, { rules: [...c.rules, { id: newId(), text: text.trim() }] }); setText('') }
  return (
    <section>
      <h2>Rules</h2>
      {c.rules.length ? (
        <ol className="rules">
          {c.rules.map((r) => (
            <li key={r.id}><span>{r.text}</span>
              <button className="icon" aria-label={`Remove rule: ${r.text}`} title="Remove the rule. The look stays as it is." onClick={() => editComponent(c.name, { rules: c.rules.filter((x) => x.id !== r.id) })}><Trash2 /></button></li>
          ))}
        </ol>
      ) : <p>No rules yet.</p>}
      <textarea rows={2} aria-label="New rule" placeholder={`Such as "${title(c.name)} always has 12px of space inside"`} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row">
        <button className="primary" disabled={!ready || !text.trim() || !on} title={on ? undefined : 'No design uses it yet, so there is nothing to change'}
          onClick={async () => { if (await askForRule(`${text.trim()} (this is about the component "${c.name}")`, on!.id, instances(on!.nodes, c.name).map((n) => n.id))) setText('') }}>Apply everywhere</button>
        <button disabled={!text.trim()} title="Adds the text without changing the look" onClick={write}>Only write it down</button>
        <NeedsAi />
      </div>
    </section>
  )
}

/** The panel beside the page: its look, its words, its variants. */
export function ComponentEditor({ name, system }: { name: string; system: System }) {
  const c = system.components.find((x) => x.name === name)!
  const [which, setWhich] = useState('')
  const [group, item] = which.split('.') as ['variants' | 'sizes' | 'parts', string?]
  const list = c[group] ?? [], look = item ? list.find((l) => l.name === item) : undefined
  const look2 = useMemo(() => drawn(system), [system])
  const save = (style: Style) => editComponent(name, look ? { [group]: list.map((l) => (l === look ? { ...l, style } : l)) } : { style })
  const patchLook = (change: Partial<Look>, tag = '') => editComponent(name, { [group]: list.map((l) => (l === look ? { ...l, ...change } : l)) }, tag)
  const add = (to: 'variants' | 'sizes', name: string) => {
    editComponent(c.name, { [to]: [...(c[to] ?? []), { name, about: '', style: {} }] })
    setWhich(`${to}.${name}`)
  }
  const more = ['small', 'large', 'x-large'].find((s) => !c.sizes?.some((v) => v.name === s))
  return (
    <>
      <section>
        <h2>Component</h2>
        <Row label="Name"><Field label="Component name" className="grow" value={c.name} commit={(v) => renameComponent(name, v)} /></Row>
        <textarea rows={2} aria-label="What it is for" placeholder="What is it for?" value={c.about} onChange={(e) => editComponent(name, { about: e.target.value }, 'about')} />
      </section>
      <section>
        <h2>Change the look of</h2>
        <Row label="Part">
          <select aria-label="Part to change" value={look ? which : ''} onChange={(e) => setWhich(e.target.value)}>
            <option value="">Base</option>
            {c.variants.map((v) => <option key={v.name} value={`variants.${v.name}`}>Variant: {v.name}</option>)}
            {c.sizes?.map((v) => <option key={v.name} value={`sizes.${v.name}`}>Size: {v.name}</option>)}
            {c.parts.map((p) => <option key={p.name} value={`parts.${p.name}`}>Part: {p.name}</option>)}
          </select>
        </Row>
        {look && <textarea rows={2} aria-label="What this one is for" placeholder="When is this one right?" value={look.about} onChange={(e) => patchLook({ about: e.target.value }, `about-${which}`)} />}
        <button className="wide" onClick={() => add('variants', freeName(c.variants, 'variant-'))}><Plus /> Add a variant</button>
        {more && ['button', 'input'].includes(c.kind) && <button className="wide" onClick={() => add('sizes', more)}><Plus /> Add a size</button>}
      </section>
      <StyleFields kind={group === 'parts' && look ? 'box' : c.kind} style={look?.style ?? c.style} system={look2} over={group === 'variants' && look ? 'all' : undefined} onChange={save} />
      <section>
        <h2>When to use</h2>
        <textarea rows={3} aria-label="When to use, one per line" placeholder="One situation per line" value={c.use.join('\n')}
          onChange={(e) => editComponent(name, { use: e.target.value.split('\n') }, 'use')} onBlur={() => editComponent(name, { use: c.use.filter((u) => u.trim()) })} />
        <h2>When not to use</h2>
        {c.avoid.map((a, i) => (
          <div key={i} className="avoid">
            <input aria-label="Situation" placeholder="Situation" value={a.situation} onChange={(e) => editComponent(name, { avoid: c.avoid.with(i, { ...a, situation: e.target.value }) }, `avoid-${i}`)} />
            <input aria-label="Use instead" placeholder="Use instead" value={a.instead} onChange={(e) => editComponent(name, { avoid: c.avoid.with(i, { ...a, instead: e.target.value }) }, `instead-${i}`)} />
            <button className="icon" aria-label="Remove" onClick={() => editComponent(name, { avoid: c.avoid.toSpliced(i, 1) })}><X /></button>
          </div>
        ))}
        <button className="wide" onClick={() => editComponent(name, { avoid: [...c.avoid, { situation: '', instead: '' }] })}><Plus /> Add a situation</button>
      </section>
      <section><button className="wide" onClick={() => removeComponent(name)}><Trash2 /> Remove component</button><p className="hint">Screens keep how they look.</p></section>
    </>
  )
}
