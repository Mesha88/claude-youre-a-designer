// The look of a layer or a component, laid out like the design panel of Figma. Every field only offers what the system has.
import type { CSSProperties, ReactNode } from 'react'
import {
  AlignCenter, AlignHorizontalSpaceAround, AlignLeft, AlignRight, AlignVerticalSpaceAround, ArrowDown, ArrowRight, BetweenHorizontalStart, LayoutGrid, SquareRoundCorner, WrapText,
} from 'lucide-react'
import { allowed, type Kind, type Prop, type Style } from '../core/tree.ts'
import type { Drawn } from '../core/tokens.ts'
import { both } from './controls.tsx'

export const LABEL: Record<Prop, string> = {
  flow: 'Layout', align: 'Align', justify: 'Distribute', w: 'Width', h: 'Height', gap: 'Gap', px: 'Side padding', py: 'Top padding',
  bg: 'Fill', fg: 'Text color', border: 'Line', edge: 'Line side', radius: 'Corners', size: 'Font size', weight: 'Weight', text: 'Text align', place: 'Position',
}
const WORDS: Partial<Record<Prop, Record<string, string>>> = {
  flow: { row: 'Row', col: 'Column', wrap: 'Wrap', 'grid-2': '2 columns', 'grid-3': '3 columns', 'grid-4': '4 columns', 'grid-7': '7 columns' },
  place: { center: 'Dialog', right: 'Side panel', bottom: 'Message at the bottom', below: 'Menu under its parent' },
  edge: { all: 'All sides', top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' },
  w: { hug: 'Hug', fill: 'Fill' }, h: { hug: 'Hug', fill: 'Fill' },
}
export const SETS: [string, Prop[]][] = [
  ['Layout', ['flow', 'align', 'justify', 'gap', 'px', 'py', 'w', 'h', 'place']],
  ['Look', ['bg', 'fg', 'border', 'edge', 'radius']],
  ['Text', ['size', 'weight', 'text']],
]
const DEAD: Partial<Record<Kind, Prop[]>> = {
  text: ['flow', 'justify', 'gap'], icon: ['flow', 'gap', 'justify', 'text', 'weight'],
  button: ['h'], input: ['h'], image: ['flow', 'gap', 'align', 'justify', 'px', 'py', 'size', 'weight', 'text', 'fg'],
}
const FLOWS = [['row', ArrowRight], ['col', ArrowDown], ['wrap', WrapText], ['grid', LayoutGrid]] as const
const TEXTS = [['start', AlignLeft, 'Left'], ['center', AlignCenter, 'Center'], ['end', AlignRight, 'Right']] as const
const SPOTS = ['start', 'center', 'end'] as const

/** The real value behind a token, such as "12px, 0.75rem" or "#2b57e0". */
export function valueOf(prop: Prop, name: string, s: Drawn): string {
  const steps = { gap: s.space, px: s.space, py: s.space, radius: s.radius, size: s.type, w: s.size, h: s.size }[prop as 'gap']
  const px = steps?.find((t) => t.name === name)?.px
  if (px !== undefined) return both(px)
  return s.colors.find((c) => ['bg', 'fg', 'border'].includes(prop) && c.name === name)?.hex ?? (prop === 'flow' || prop === 'place' ? WORDS[prop]![name] : '') ?? ''
}

/** over: what a variant sets on top of its component. Emptied, those fall back to the component. */
export function StyleFields({ kind, style, system, over = {}, onChange }: { kind: Kind; style: Style; system: Drawn; over?: Style | 'all'; onChange: (style: Style) => void }) {
  const options = allowed(system)
  const has = (...props: Prop[]) => props.some((p) => !DEAD[kind]?.includes(p))
  const save = (change: Style) => {
    const next = { ...style, ...change }
    for (const k of Object.keys(change) as Prop[]) if (!next[k]) delete next[k]
    onChange(next)
  }
  const say = (prop: Prop, name: string) => {
    const px = parseFloat(valueOf(prop, name, system).match(/^\d+(?=px)/)?.[0] ?? '')
    return WORDS[prop]?.[name] ?? (px >= 0 ? `${px}, ${name}` : name)
  }
  const pick = (prop: Prop, sign: ReactNode, empty = '–', start = '') => {
    const value = style[prop] ?? start
    return has(prop) && (
      <label className="field" title={LABEL[prop]}>
        <span>{sign}</span>
        <select aria-label={LABEL[prop]} value={value} onChange={(e) => save({ [prop]: e.target.value })}>
          {!start && <option value="">{empty}</option>}
          {value && !options[prop].includes(value) && <option value={value}>{value} (removed)</option>}
          {options[prop].map((o) => <option key={o} value={o}>{say(prop, o)}</option>)}
        </select>
      </label>
    )
  }
  const color = (prop: 'bg' | 'fg' | 'border') => {
    const value = style[prop] ?? '', hex = valueOf(prop, value, system)
    const shade = (name: string) => ({ '--shade': valueOf(prop, name, system) }) as CSSProperties
    return (
      <div className="fill">
        <i className="swatch" data-none={!hex && prop !== 'fg'} style={{ background: hex || undefined }} />
        <select className="token-picker" aria-label={LABEL[prop]} value={value} onChange={(e) => save({ [prop]: e.target.value })}>
          <option value="">{over === 'all' || prop in over ? 'Like the base' : prop === 'fg' ? 'Like its parent' : 'None'}</option>
          {value && !options[prop].includes(value) && <option value={value}>{value} (removed)</option>}
          {options[prop].map((o) => <option key={o} value={o} style={shade(o)}>{o}</option>)}
        </select>
        <span className="nav-count">{hex}</span>
      </div>
    )
  }

  // What the layer does when nothing is set. In a box that is stretching what is inside, which no place stands for.
  const control = kind === 'button' || kind === 'input'
  const { flow = control ? 'row' : 'col', align = control ? 'center' : 'stretch', justify = kind === 'button' ? 'center' : 'start' } = style
  const grid = flow.startsWith('grid'), spread = justify === 'between'
  return (
    <>
      <section>
        <h2>Layout</h2>
        {has('flow') && (
          <div className="toggles" role="group" aria-label="Layout">
            {FLOWS.map(([name, Icon]) => {
              const on = name === 'grid' ? grid : flow === name, label = name === 'grid' ? 'Grid' : WORDS.flow![name]
              return <button key={name} aria-pressed={on} aria-label={label} title={label} onClick={() => on || save({ flow: name === 'grid' ? 'grid-2' : name })}><Icon /></button>
            })}
          </div>
        )}
        {grid && <div className="fields">{pick('flow', <LayoutGrid />)}</div>}
        {has('flow') && (
          <div className="auto">
            {/* Nine places like in Figma. Which way is "align" depends on the direction of the layout. */}
            <div className="spots" role="group" aria-label="Align what is inside">
              {SPOTS.flatMap((y) => SPOTS.map((x) => {
                const [main, cross] = flow === 'col' ? [y, x] : [x, y]
                const on = align === cross && (justify === main || (spread && main === 'center'))
                return <button key={x + y} aria-pressed={on} aria-label={`${{ start: 'Top', center: 'Middle', end: 'Bottom' }[y]} ${{ start: 'left', center: 'center', end: 'right' }[x]}`} onClick={() => save(on ? { align: '', ...(!spread && { justify: '' }) } : { ...(align !== cross && { align: cross }), ...(!spread && justify !== main && { justify: main }) })}><i /></button>
              }))}
            </div>
            <div>
              {!spread && pick('gap', <BetweenHorizontalStart />)}
              <button className="wide" aria-pressed={spread} title="Spread out to fill the room" onClick={() => save({ justify: spread ? '' : 'between' })}>Auto gap</button>
            </div>
          </div>
        )}
        <div className="fields">
          {pick('w', 'W')}{pick('h', 'H')}{pick('px', <AlignHorizontalSpaceAround />)}{pick('py', <AlignVerticalSpaceAround />)}{pick('radius', <SquareRoundCorner />)}{kind === 'icon' && pick('align', <AlignCenter />)}{kind === 'box' && pick('place', '', 'In place')}
        </div>
      </section>
      {has('size') && (
        <section>
          <h2>Text</h2>
          <div className="fields">{pick('size', 'Aa')}{pick('weight', <b>B</b>)}</div>
          {color('fg')}
          {has('text') && <div className="toggles" role="group" aria-label="Text align">{TEXTS.map(([value, Icon, label]) => <button key={value} aria-pressed={style.text === value} aria-label={label} title={label} onClick={() => save({ text: style.text === value ? '' : value })}><Icon /></button>)}</div>}
        </section>
      )}
      <section>
        <h2>Fill</h2>
        {color('bg')}
      </section>
      <section>
        <h2>Stroke</h2>
        {color('border')}
        {style.border && <div className="fields">{pick('edge', '', '', 'all')}</div>}
      </section>
    </>
  )
}
