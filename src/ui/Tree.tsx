import { memo, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { closestWeight, fontOf, mainFont, type Job } from '../core/fonts.ts'
import { rem, type Drawn } from '../core/tokens.ts'
import { resolve } from '../core/library.ts'
import { actions, closes, isOn, shown, start, type Play } from '../core/play.ts'
import { defaults, floats, interactive, root, type IconName, type Node, type Prop } from '../core/tree.ts'
import type { Ref } from '../store.ts'
import { ICON } from './icons.ts'

export const fontStack = (name: string) => `"${name === 'Inter' ? 'Inter Variable' : name}", "Inter Variable", system-ui, sans-serif`

const FLEX: Record<string, string> = { start: 'flex-start', end: 'flex-end', between: 'space-between' }
const flowOf = (n: Node) => n.style.flow ?? (n.kind === 'button' || n.kind === 'input' ? 'row' : 'col')

type Moment = 'hover' | 'pressed'

/** With `spec`, values come out as the CSS variables a coder should use instead of raw numbers. */
function css(n: Node, parent: Node | undefined, s: Drawn, around: Job, state?: Moment, spec = false, holdsMenu = false): CSSProperties {
  const v = n.style
  const px = (group: 'space' | 'radius' | 'size', prop: Prop) => {
    const step = s[group].find((t) => t.name === v[prop])
    return step && (spec ? `var(--${group}-${step.name})` : rem(step.px))
  }
  const hex = (prop: Prop) => {
    const color = s.colors.find((c) => c.name === v[prop])
    if (spec) return color && `var(--color-${color.name})`
    return (state && interactive(n) && color?.[state]) || color?.hex
  }
  const type = s.type.find((t) => t.name === v.size)
  // A size brings its font along. Text that switches to another font starts over in that font's first weight.
  const font = fontOf(s, type?.font ?? around)
  const switches = font.for !== fontOf(s, around).for
  const weight = v.weight ? closestWeight(font.weights, Number(v.weight)) : switches ? font.weights[0] : undefined
  const flow = flowOf(n)
  const inRow = !!parent && (flowOf(parent) === 'row' || flowOf(parent) === 'wrap')
  const inCol = !!parent && flowOf(parent) === 'col'
  const control = n.kind === 'button' || n.kind === 'input'

  const out: CSSProperties = {
    boxSizing: 'border-box', minWidth: 0,
    paddingInline: px('space', 'px'), paddingBlock: px('space', 'py'), gap: px('space', 'gap'),
    background: hex('bg'), color: hex('fg'), borderRadius: px('radius', 'radius'),
    fontSize: type && (spec ? `var(--text-${type.name})` : rem(type.px)), lineHeight: type && (spec ? `var(--leading-${type.name})` : type.line),
    fontWeight: weight && (spec ? `var(--weight-${weight})` : weight),
    fontFamily: switches ? (spec ? `var(--font-${font.for})` : fontStack(font.family)) : undefined, textAlign: v.text as CSSProperties['textAlign'],
  }

  if (flow.startsWith('grid-')) {
    out.display = 'grid'
    out.gridTemplateColumns = `repeat(${flow.slice(5)}, minmax(0, 1fr))`
  } else if (n.kind !== 'text') {
    out.display = 'flex'
    out.flexDirection = flow === 'col' ? 'column' : 'row'
    if (flow === 'wrap') out.flexWrap = 'wrap'
  }
  const align = v.align ?? (control ? 'center' : undefined)
  const justify = v.justify ?? (n.kind === 'button' ? 'center' : undefined)
  out.alignItems = align && (FLEX[align] ?? align)
  out.justifyContent = justify && (FLEX[justify] ?? justify)

  const border = hex('border')
  if (border) {
    const line = `1px solid ${border}`
    if (!v.edge || v.edge === 'all') out.border = line
    else out[`border${v.edge[0].toUpperCase()}${v.edge.slice(1)}` as 'borderTop'] = line
  }

  const w = v.w ?? (n.kind === 'button' || n.kind === 'icon' ? 'hug' : undefined)
  if (w === 'fill' || (n.kind === 'image' && !w)) {
    if (inRow) out.flex = '1 1 0'
    else out.width = '100%'
  } else if (w === 'hug') {
    out.width = 'fit-content'
    if (inCol && !parent.style.align) out.alignSelf = 'flex-start'
    if (inRow) out.flexShrink = 0
  } else if (w) {
    out.width = px('size', 'w')
    out.maxWidth = '100%'
    if (inRow) out.flexShrink = 0
  }
  if (v.h === 'fill') {
    if (inCol) out.flexGrow = 1
    else out.alignSelf = 'stretch'
  } else if (v.h && v.h !== 'hug') {
    out[n.kind === 'image' ? 'height' : 'minHeight'] = px('size', 'h')
    if (inCol) out.flexShrink = 0
  } else if (n.kind === 'image') {
    out.aspectRatio = '16 / 10'
  }
  if (n.kind === 'image') { out.position = 'relative'; out.overflow = 'hidden' }
  if (holdsMenu) out.position = 'relative'
  if (v.place === 'below') Object.assign(out, { position: 'absolute', top: '100%', left: 0, zIndex: 5, minWidth: '100%', width: out.width === '100%' || !out.width ? 'max-content' : out.width })
  if (n.kind === 'text') { out.whiteSpace = 'pre-wrap'; out.overflowWrap = 'break-word' }
  return out
}

/** Classes and values that make a layer change color under the pointer. */
function live(n: Node, s: Drawn) {
  const vars: Record<string, string> = {}
  const names: string[] = []
  for (const prop of ['bg', 'fg', 'border'] as const) {
    const color = interactive(n) && s.colors.find((c) => c.name === n.style[prop])
    if (!color || !color.hover) continue
    names.push(`hover-${prop}`)
    vars[`--${prop}-hover`] = color.hover
    vars[`--${prop}-pressed`] = color.pressed || color.hover
  }
  return { className: names.join(' ') || undefined, vars }
}

function Placeholder() {
  return (
    <svg className="placeholder" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d="M0 0L100 100M100 0L0 100" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

interface Props {
  nodes: Node[]; system: Drawn; refs?: Ref[]
  /** Which tab is picked, which dialog is open and so on. Left out, the screen shows its first moment. */
  play?: Play
  /** Makes it work: called with the layer that was used, or with '' and what to do when a dialog is closed from outside. */
  onUse?: (n: Node | null, does: string, text?: string) => void
  /** Shows every control as if it were hovered or pressed. */
  state?: Moment
  /** Writes the screen out for the coding step: token names instead of values, plus what each control does. */
  spec?: boolean
}

/** Draws a screen from its layers and the system. The same layers draw grey or styled, depending on the system passed in. */
export const Tree = memo(function Tree({ nodes: layers, system, refs = [], play = start(layers), onUse, state, spec }: Props) {
  const nodes = resolve(layers, system, spec ? undefined : (n) => isOn(n, play))
  const top = root(nodes)
  if (!top) return null
  const over: ReactNode[] = []
  const children = new Map<string, Node[]>()
  for (const n of nodes) children.set(n.parent, [...(children.get(n.parent) ?? []), n])

  const draw = (n: Node, parent?: Node, outside: Job = 'body'): ReactNode => {
    if (!spec && !shown(n, nodes, play)) return null
    // Dialogs are drawn outside their parent, so they inherit nothing from it.
    const around = !spec && floats(n) ? 'body' : outside
    const font = system.type.find((t) => t.name === n.style.size)?.font ?? around
    const Icon = ICON[n.icon as IconName]
    const image = n.image && refs.find((r) => r.id === n.image)
    const inside = children.get(n.id) ?? []
    const filters = actions(n.does)?.[0]?.verb === 'filter'
    const use = onUse && parent && (n.goTo || (n.does && !filters))
      ? {
          role: n.goTo ? 'link' : 'button', tabIndex: 0,
          onClick: (e: { stopPropagation(): void }) => { e.stopPropagation(); onUse(n, n.does) },
          onKeyDown: (e: KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onUse(n, n.does) } },
        }
      : {}
    const { className, vars } = onUse ? live(n, system) : { className: undefined, vars: {} }
    const attrs = spec && {
      'data-component': n.use || undefined, 'data-goto': n.goTo || undefined, 'data-note': n.note || undefined,
      'data-does': n.does || undefined, 'data-when': n.when || undefined, 'data-place': n.style.place,
    }
    const el = (
      <div key={n.id} data-node={n.id} style={{ ...css(n, parent, system, around, state, spec, inside.some((k) => k.style.place === 'below')), ...vars }} {...use} {...attrs}
        className={'role' in use ? `opens ${className ?? 'plain'}` : className}>
        {Icon && <Icon size="1.25em" strokeWidth={1.75} style={{ flexShrink: 0 }} aria-hidden />}
        {onUse && n.kind === 'input' && !inside.length
          ? <input className="bare" placeholder={n.text} aria-label={n.text || n.name} onChange={(e) => filters && onUse(n, n.does, e.target.value)} />
          : n.text && (n.kind === 'text' && !Icon ? n.text : <span>{n.text}</span>)}
        {n.kind === 'image' && (image ? <img src={image.src} alt={n.name} className="cover" /> : <Placeholder />)}
        {inside.map((k) => draw(k, n, font))}
      </div>
    )
    if (spec || !parent || !floats(n)) return el
    over.push(
      <div key={n.id} className="over" data-place={n.style.place}
        onClick={(e) => { if (onUse && !(e.target as Element).closest('[data-node]') && closes(n)) onUse(null, closes(n)) }}><div>{el}</div></div>,
    )
    return null
  }

  const screen = draw(top)
  const [d, main] = [defaults(system), mainFont(system)]
  return (
    <div
      className="tree"
      style={spec ? {
        background: d.bg && `var(--color-${d.bg.name})`, color: d.fg && `var(--color-${d.fg.name})`,
        fontSize: `var(--text-${d.size.name})`, lineHeight: `var(--leading-${d.size.name})`, fontFamily: 'var(--font-body)', fontWeight: `var(--weight-${main.weights[0]})`,
      } : {
        background: d.bg?.hex, color: d.fg?.hex, fontSize: rem(d.size.px), lineHeight: d.size.line,
        fontFamily: fontStack(main.family), fontWeight: main.weights[0],
      }}
    >
      {over}
      {screen}
    </div>
  )
})
