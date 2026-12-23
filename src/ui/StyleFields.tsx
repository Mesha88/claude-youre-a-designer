// The style of a layer or a component, as dropdowns that only hold what the system has.
import { allowed, type Kind, type Prop, type Style } from '../core/tree.ts'
import type { Drawn } from '../core/tokens.ts'
import { Row, both } from './controls.tsx'

export const LABEL: Record<Prop, string> = {
  flow: 'Layout', align: 'Align', justify: 'Distribute', w: 'Width', h: 'Height', gap: 'Gap', px: 'Side padding', py: 'Top padding',
  bg: 'Fill', fg: 'Text color', border: 'Line', edge: 'Line side', radius: 'Corners', size: 'Font size', weight: 'Weight', text: 'Text align', place: 'Position',
}
const WORDS: Record<string, string> = {
  row: 'Row', col: 'Column', wrap: 'Wrap', 'grid-2': '2 columns', 'grid-3': '3 columns', 'grid-4': '4 columns', 'grid-7': '7 columns',
}
const PLACES: Record<string, string> = { center: 'Dialog', right: 'Side panel', bottom: 'Message at the bottom', below: 'Menu under its parent' }
export const SETS: [string, Prop[]][] = [
  ['Layout', ['flow', 'align', 'justify', 'gap', 'px', 'py', 'w', 'h', 'place']],
  ['Look', ['bg', 'fg', 'border', 'edge', 'radius']],
  ['Text', ['size', 'weight', 'text']],
]
const DEAD: Partial<Record<Kind, Prop[]>> = {
  text: ['flow', 'justify', 'gap'], icon: ['flow', 'gap', 'justify', 'text', 'weight'],
  button: ['h'], input: ['h'], image: ['flow', 'gap', 'align', 'justify', 'px', 'py', 'size', 'weight', 'text', 'fg'],
}

/** The real value behind a token, such as "12px, 0.75rem" or "#2b57e0". */
export function valueOf(prop: Prop, name: string, s: Drawn): string {
  const steps = { gap: s.space, px: s.space, py: s.space, radius: s.radius, size: s.type, w: s.size, h: s.size }[prop as 'gap']
  const px = steps?.find((t) => t.name === name)?.px
  if (px !== undefined) return both(px)
  return s.colors.find((c) => ['bg', 'fg', 'border'].includes(prop) && c.name === name)?.hex ?? (prop === 'place' ? PLACES[name] : WORDS[name]) ?? ''
}

export function StyleFields({ kind, style, system, fixed = {}, by, onChange }: {
  kind: Kind; style: Style; system: Drawn; /** Values the component decides, so they can't be changed here. */ fixed?: Style; by?: string; onChange: (style: Style) => void
}) {
  const options = allowed(system)
  const setStyle = (prop: Prop, value: string) => {
    const { [prop]: _, ...rest } = style
    onChange(value ? { ...rest, [prop]: value } : rest)
  }
  const describe = (prop: Prop, name: string) => {
    const value = valueOf(prop, name, system)
    if (prop === 'flow' || prop === 'place') return value
    return value.includes('px,') ? `${name}, ${parseFloat(value)}` : name
  }
  return SETS.map(([title, props]) => {
    const live = props.filter((p) => !DEAD[kind]?.includes(p))
    return live.length > 0 && (
      <section key={title}>
        <h2>{title}</h2>
        {live.map((p) => {
          const value = fixed[p] ?? style[p] ?? ''
          const hex = ['bg', 'fg', 'border'].includes(p) && system.colors.find((c) => c.name === value)?.hex
          return (
            <Row key={p} label={LABEL[p]}>
              {hex && <i className="swatch" style={{ background: hex }} />}
              <select aria-label={LABEL[p]} disabled={p in fixed} title={p in fixed ? `Set by ${by}` : valueOf(p, value, system) || undefined} value={value} onChange={(e) => setStyle(p, e.target.value)}>
                <option value="">–</option>
                {value && !options[p].includes(value) && <option value={value}>{value} (removed)</option>}
                {options[p].map((o) => <option key={o} value={o}>{describe(p, o)}</option>)}
              </select>
            </Row>
          )
        })}
      </section>
    )
  })
}
