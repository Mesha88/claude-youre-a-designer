// One page per component. Always the same sections in the same order, so people know where to look.
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { askForRule } from '../ai.ts'
import { contrast } from '../core/color.ts'
import { exampleOf, flat, instances, lookUp, resolve, type Component, type Look } from '../core/library.ts'
import { drawn, type Drawn, type System } from '../core/tokens.ts'
import { interactive, readable, type Node, type Prop, type Style } from '../core/tree.ts'
import { editComponent, removeComponent, renameComponent } from '../library.ts'
import { go, newId, set, use, type Screen } from '../store.ts'
import { Field, Row } from './controls.tsx'
import { NeedsAi, freeName, useReady } from './parts.tsx'
import { LABEL, SETS, StyleFields, valueOf } from './StyleFields.tsx'
import { Tree } from './Tree.tsx'

const TABS = ['Overview', 'All variants', 'Specs', 'Rules', 'Usage', 'Accessibility'] as const
type Tab = (typeof TABS)[number]
type State = '' | 'hover' | 'pressed'
const STATE_NAME: Record<State, string> = { '': 'Default', hover: 'Hover', pressed: 'Pressed' }
const title = (name: string) => { const t = name.replaceAll('-', ' '); return t[0]!.toUpperCase() + t.slice(1) }
const nothing = () => {}

interface Props { c: Component; system: Drawn; designs: Screen[] }

export function ComponentPage({ name, system }: { name: string; system: System }) {
  const screens = use((s) => s.project.screens)
  const [tab, setTab] = useState<Tab>('Overview')
  const look = useMemo(() => flat(drawn(system)), [system])
  const c = look.components.find((x) => x.name === name)!
  const props: Props = { c, system: look, designs: screens.filter((s) => s.stage === 'styled') }
  const count = props.designs.reduce((n, s) => n + instances(s.nodes, name).length, 0)
  return (
    <article className="page">
      <header>
        <p className="hint">Components / {title(name)}</p>
        <h1>{title(name)}</h1>
        <p className="lead">{c.about || 'No description yet. Write one on the right.'}</p>
        <p className="hint">{count ? `Used ${count} time${count > 1 ? 's' : ''}` : 'Not used on a screen yet'}, {c.variants.length + 1} variant{c.variants.length ? 's' : ''}, {c.rules.length} rule{c.rules.length === 1 ? '' : 's'}</p>
      </header>
      <div className="tabs" role="tablist" aria-label="Sections">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}{t === 'Rules' && c.rules.length > 0 && ` ${c.rules.length}`}</button>)}
      </div>
      <div role="tabpanel" className="page-body" key={tab}>
        {tab === 'Overview' && <Overview {...props} />}
        {tab === 'All variants' && <Variants {...props} />}
        {tab === 'Specs' && <Specs {...props} />}
        {tab === 'Rules' && <Rules {...props} />}
        {tab === 'Usage' && <Usage {...props} />}
        {tab === 'Accessibility' && <Accessibility {...props} />}
      </div>
    </article>
  )
}

const Example = ({ nodes, system, state, live }: { nodes: Node[]; system: Drawn; state?: State; live?: boolean }) => {
  const refs = use((s) => s.project.refs)
  return <div className="example"><Tree nodes={nodes} system={system} refs={refs} state={state || undefined} onUse={live ? nothing : undefined} /></div>
}

function Overview({ c, system, designs }: Props) {
  const [variant, setVariant] = useState('')
  const [state, setState] = useState<State>('')
  const [text, setText] = useState('')
  const [long, setLong] = useState(false)
  const picked = c.variants.some((v) => v.name === variant) ? variant : ''
  const plain = exampleOf(c, designs, picked)
  const own = text || plain[0]!.text
  const nodes = exampleOf(c, designs, picked, long && own ? `${own} with a much longer label than anyone planned for` : text)
  const reacts = resolve(plain, system).some(interactive)
  const reset = () => { setVariant(''); setState(''); setText(''); setLong(false) }
  return (
    <>
      <section className="playground">
        <header><h2>Preview</h2>{plain[0]!.text && <button aria-pressed={long} onClick={() => setLong(!long)}>Long text</button>}<button onClick={reset}>Reset</button></header>
        <Example nodes={nodes} system={system} state={state} live={!state} />
        <table className="doc" hidden={!c.variants.length && !reacts && !plain[0]!.text}>
          <thead><tr><th scope="col">Property</th><th scope="col">Control</th><th scope="col">Default</th><th scope="col">Notes</th></tr></thead>
          <tbody>
            {c.variants.length > 0 && (
              <tr>
                <th scope="row">Variant</th>
                <td><select aria-label="Variant" value={picked} onChange={(e) => setVariant(e.target.value)}><option value="">Base</option>{c.variants.map((v) => <option key={v.name} value={v.name}>{title(v.name)}</option>)}</select></td>
                <td>Base</td><td>{c.variants.find((v) => v.name === picked)?.about || c.about}</td>
              </tr>
            )}
            {reacts && (
              <tr>
                <th scope="row">State</th>
                <td><select aria-label="State" value={state} onChange={(e) => setState(e.target.value as State)}>{(Object.keys(STATE_NAME) as State[]).map((k) => <option key={k} value={k}>{STATE_NAME[k]}</option>)}</select></td>
                <td>Default</td><td>In Default it also reacts to your pointer.</td>
              </tr>
            )}
            {plain[0]!.text && (
              <tr><th scope="row">Text</th><td><input aria-label="Text" value={text} placeholder={plain[0]!.text} onChange={(e) => setText(e.target.value)} /></td><td>{plain[0]!.text}</td><td>Only changes this preview.</td></tr>
            )}
          </tbody>
        </table>
      </section>
      <section>
        <h2>When to use</h2>
        {c.use.length ? <ul className="ticks">{c.use.map((u) => <li key={u}><Check className="good" />{u}</li>)}</ul> : <p className="hint">Nothing written yet.</p>}
      </section>
      <section>
        <h2>When not to use</h2>
        {c.avoid.length ? (
          <table className="doc">
            <thead><tr><th scope="col">Situation</th><th scope="col">Use instead</th></tr></thead>
            <tbody>{c.avoid.map((a, i) => <tr key={i}><td>{a.situation}</td><td>{a.instead}</td></tr>)}</tbody>
          </table>
        ) : <p className="hint">Nothing written yet.</p>}
      </section>
      <Anatomy c={c} system={system} designs={designs} />
    </>
  )
}

/** The example with a number on every part, and what each number is. */
function Anatomy({ c, system, designs }: Props) {
  const nodes = exampleOf(c, designs)
  const box = useRef<HTMLDivElement>(null)
  const [spots, setSpots] = useState<{ x: number; y: number }[]>([])
  const looks = resolve(nodes, system)
  // Parts that repeat, such as three identical buttons, are explained once.
  const parts = looks.filter((n, i) => i === 0 || (n.parent && looks.findIndex((o) => (n.use ? o.use === n.use : o.id === n.id)) === i)).slice(0, 9)
  const key = parts.map((n) => n.id).join('|')
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => {
      const b = el.getBoundingClientRect()
      setSpots(key.split('|').map((id, i) => {
        const r = el.querySelector(`[data-node="${CSS.escape(id)}"]`)?.getBoundingClientRect()
        // The whole thing is marked at its corner, parts at their left edge, so the numbers don't pile up.
        return r ? { x: r.left - b.left, y: r.top - b.top + (i ? r.height / 2 : 0) } : { x: -99, y: -99 }
      }))
    }
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    measure()
    return () => watch.disconnect()
  }, [key, system])
  const says = (n: Node, i: number) => {
    const found = n.use && lookUp(system.components, n.use)
    if (!i) return c.about
    return found ? found.look?.about || found.component.about : n.note || `A ${n.kind} that can differ each time.`
  }
  return (
    <section>
      <h2>Anatomy</h2>
      <div className="anatomy">
        <div ref={box} className="marked">
          <Example nodes={nodes} system={system} />
          {spots.map((s, i) => <b key={i} style={{ left: `${s.x / 16}rem`, top: `${s.y / 16}rem` }}>{i + 1}</b>)}
        </div>
        <ol>{parts.map((n, i) => <li key={n.id}><b>{i + 1}</b><span><strong>{title(i ? n.use.split('.')[1] ?? (n.use || n.name || n.id) : c.name)}</strong> {says(n, i)}</span></li>)}</ol>
      </div>
    </section>
  )
}

function Variants({ c, system, designs }: Props) {
  const states: State[] = resolve(exampleOf(c, designs), system).some(interactive) ? ['', 'hover', 'pressed'] : ['']
  const rows: Pick<Look, 'name' | 'about'>[] = [{ name: '', about: c.about }, ...c.variants]
  return (
    <section>
      <h2>Every variant in every state</h2>
      <table className="doc variants">
        <thead><tr><th scope="col">Variant</th>{states.map((s) => <th key={s} scope="col">{STATE_NAME[s]}</th>)}</tr></thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.name}>
              <th scope="row">{v.name ? title(v.name) : 'Base'}<p className="hint">{v.about}</p></th>
              {states.map((s) => <td key={s}><Example nodes={exampleOf(c, designs, v.name)} system={system} state={s} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Specs({ c, system }: Props) {
  const table = (name: string, style: Style) => (
    <section key={name}>
      <h2>{name}</h2>
      {Object.keys(style).length ? (
        <table className="doc">
          <thead><tr><th scope="col">Property</th><th scope="col">Token</th><th scope="col">Value</th></tr></thead>
          <tbody>
            {SETS.flatMap(([, props]) => props).filter((p) => style[p]).map((p: Prop) => {
              const token = style[p]!
              const color = ['bg', 'fg', 'border'].includes(p) ? system.colors.find((x) => x.name === token) : undefined
              const more = color && [color.hover && `${color.hover} on hover`, color.pressed && `${color.pressed} pressed`].filter(Boolean).join(', ')
              return (
                <tr key={p}>
                  <th scope="row">{LABEL[p]}</th><td><code>{token}</code></td>
                  <td>{color && <i className="swatch" style={{ background: color.hex }} />}{valueOf(p, token, system)}{more && `, ${more}`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : <p className="hint">Nothing set, so it takes the look of what is around it.</p>}
    </section>
  )
  return <>{table('Base', c.style)}{c.variants.map((v) => table(`${title(v.name)}, only what differs`, v.style))}{c.sizes?.map((v) => table(`${title(v.name)} size, only what differs`, v.style))}{c.parts.map((p) => table(`${title(p.name)} (part)`, p.style))}</>
}

function Rules({ c, designs }: Props) {
  const [text, setText] = useState('')
  const ready = useReady()
  const on = designs.find((s) => instances(s.nodes, c.name).length)
  const write = () => { editComponent(c.name, { rules: [...c.rules, { id: newId(), text: text.trim() }] }); setText('') }
  return (
    <section>
      <h2>Rules</h2>
      <p className="hint">Hold on every screen, and the AI follows them from now on. You can also write one straight on a design: comment on something and pick Rule.</p>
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

function Usage({ c, designs }: Props) {
  const on = designs.map((s) => ({ s, n: instances(s.nodes, c.name) })).filter((x) => x.n.length)
  return (
    <>
      {c.variants.length > 0 && (
        <section>
          <h2>Which one to use</h2>
          <table className="doc">
            <thead><tr><th scope="col">Variant</th><th scope="col">Use it for</th></tr></thead>
            <tbody>{[{ name: 'base', about: c.about }, ...c.variants].map((v) => <tr key={v.name}><th scope="row">{title(v.name)}</th><td>{v.about}</td></tr>)}</tbody>
          </table>
        </section>
      )}
      <section>
        <h2>Where it is used</h2>
        {on.length ? (
          <ul className="where">
            {on.map(({ s, n }) => (
              <li key={s.id}><button onClick={() => { go('design'); set({ sel: { type: 'node', screen: s.id, id: n[0]!.id }, target: s.id }) }}>{s.name}</button> {n.length} time{n.length > 1 ? 's' : ''}</li>
            ))}
          </ul>
        ) : <p className="hint">On no design yet.</p>}
      </section>
    </>
  )
}

function Accessibility({ c, system, designs }: Props) {
  const rows = ['', ...c.variants.map((v) => v.name)].flatMap((variant) => {
    const nodes = resolve(exampleOf(c, designs, variant), system)
    const seen = new Set<string>()
    return readable(nodes, system).flatMap(({ node, fg, bg, need }) => {
      const reacts = interactive(node) || interactive(nodes[0]!)
      return (reacts ? (['hex', 'hover', 'pressed'] as const) : (['hex'] as const)).flatMap((k) => {
        const id = `${fg.name} ${bg.name} ${k}`
        if (seen.has(id) || (k !== 'hex' && !fg[k] && !bg[k])) return []
        seen.add(id)
        return [{ id: variant + id, variant, fg, bg, need, state: k === 'hex' ? '' : k, got: contrast(fg[k] || fg.hex, bg[k] || bg.hex) }]
      })
    })
  })
  const root = resolve(exampleOf(c, designs), system)[0]!
  return (
    <>
      <section>
        <h2>Contrast</h2>
        {rows.length ? (
          <table className="doc">
            <thead><tr><th scope="col">Variant</th><th scope="col">Text on fill</th><th scope="col">State</th><th scope="col">Contrast</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.variant ? title(r.variant) : 'Base'}</th><td>{r.fg.name} on {r.bg.name}</td><td>{STATE_NAME[r.state as State]}</td>
                  <td>{r.got >= r.need ? <Check className="good" /> : <TriangleAlert className="warn" />} {r.got.toFixed(1)}, needs {r.need}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="hint">It has no text or icon of its own.</p>}
      </section>
      <section>
        <h2>Keyboard and screen reader</h2>
        <ul className="ticks">
          {interactive(root) ? (
            <>
              <li><Check className="good" />Reached with Tab, and shows a visible ring when it is.</li>
              <li><Check className="good" />{root.kind === 'input' ? 'Has a label that stays visible while typing.' : root.goTo ? 'Works with Enter, and is announced as a link.' : 'Works with Enter and Space, and is announced as a button.'}</li>
              <li><Check className="good" />At least 24px high and wide, so a finger can hit it.</li>
            </>
          ) : <li><Check className="good" />Not a control itself. What is inside keeps its own keyboard behavior.</li>}
          {c.variants.some((v) => v.name === 'on') && <li><Check className="good" />Says which one is picked in words too, not only with color.</li>}
          {(c.style.place === 'center' || c.style.place === 'right') && <li><Check className="good" />Keeps Tab inside while it is open, and closes with Escape.</li>}
        </ul>
        <p className="hint">These are requirements for the build. The coding step gets them with the design.</p>
      </section>
    </>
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
        <p className="hint">Changes show up on every screen right away.</p>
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
