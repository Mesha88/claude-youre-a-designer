import { useMemo, useState, type ReactNode } from 'react'
import { Blocks, Check, ChevronRight, CircleDashed, ExternalLink, MessageSquarePlus, RotateCw, Trash2, TriangleAlert } from 'lucide-react'
import { openSite, removeSelected } from '../ai.ts'
import { instances, litLook, lookUp, useOf } from '../core/library.ts'
import { actions, condition, isOn } from '../core/play.ts'
import { drawn } from '../core/tokens.ts'
import { ICONS, type Node, type Style } from '../core/tree.ts'
import { changeElement, elementIn, renameGoto, setData } from '../html.ts'
import { issuesOf, layersOf, pathTo, pick, type Layer } from '../layers.ts'
import { makeComponent, openComponent, restyleLayer } from '../library.ts'
import { aside, edit, editNode, editScreen, featureWith, get, onCanvas, openMark, pagesOf, playOf, set, use, worksOn, type Screen } from '../store.ts'
import { Assistant } from './Assistant.tsx'
import { fit, markLayer } from './Canvas.tsx'
import { Field, Row } from './controls.tsx'
import { StyleFields } from './StyleFields.tsx'

export const DEVICES: [number, string][] = [[1440, 'Desktop'], [768, 'Tablet'], [390, 'Phone']]

/** Everything that was pointed at, with the comments in full. */
export function Marks() {
  const project = use((s) => s.project)
  const { sel, step, target } = { sel: use((s) => s.sel), step: use((s) => s.step), target: use((s) => s.target) }
  use((s) => s.feature + s.tab)
  const { marks } = onCanvas(project, step), mood = step === 'mood'
  if (!marks.length && !mood) return null
  return (
    <section className="comments">
      <h2>Comments</h2>
      {!marks.length && <p className="hint">Press <kbd>M</kbd>, then click or draw a box on what you like.</p>}
      {marks.map((m) => {
        const role = m.scope === 'rule' ? 'rule' : step === 'plan' || m.item === target ? 'change' : 'take'
        const open = sel?.type === 'mark' && sel.id === m.id
        return (
          <button key={m.id} className="nav" aria-current={open} onClick={() => { openMark(m.id, m.item); if (mood && !open) fit(m.item) }}>
            <span className="tag" data-role={role}>{m.label}</span>
            <span>{m.note || { rule: 'Rule', change: 'Change this', take: mood ? 'You like this' : 'Take this' }[role]}</span>
          </button>
        )
      })}
    </section>
  )
}

export function LayersPanel() {
  const project = use((s) => s.project)
  const { sel, step, target } = { sel: use((s) => s.sel), step: use((s) => s.step), target: use((s) => s.target) }
  const { refs, screens, sites } = onCanvas(project, step)
  const open = screens.find((s) => s.id === target)
  // A drawing between the designs is only there to be designed.
  const layers = useMemo(() => (open?.stage === 'styled' ? layersOf(open) : []), [open])
  const choose = (id: string) => { set({ sel: { type: 'screen', id }, target: id }); fit(id) }
  // A design stands where its drawing stood, so the order is the same as in the plan.
  const order = (s: Screen) => project.screens.findIndex((x) => x.id === (project.screens.some((w) => w.id === s.from) ? s.from : s.id))
  return (
    <nav className="panel left" aria-label="Screens and layers">
      {step === 'mood' && !refs.length && !sites.length && <p className="hint">Sites and pictures you add show up here.</p>}
      {step !== 'mood' && (
        <section>
          <h2>Pages</h2>
          {screens.toSorted((a, b) => order(a) - order(b)).map((s) => (
            <button key={s.id} className="nav" aria-current={s.id === target} onClick={() => choose(s.id)}>
              {s.stage === 'styled' ? <Check className="good" aria-label="Designed" /> : <CircleDashed aria-label="Not designed yet" />}<span className="clip">{s.name}</span>
            </button>
          ))}
        </section>
      )}
      {sites.length > 0 && (
        <section>
          <h2>Sites</h2>
          {sites.map((s) => <button key={s.id} className="nav" aria-current={sel?.type === 'site' && sel.id === s.id} onClick={() => { set({ sel: { type: 'site', id: s.id } }); fit(s.id) }}><span className="clip">{s.title || new URL(s.url).hostname}</span></button>)}
        </section>
      )}
      {refs.length > 0 && (
        <section>
          <h2>{step === 'mood' ? 'Pictures' : 'References'}</h2>
          {refs.map((r) => (
            <button key={r.id} className="nav" aria-current={sel?.type === 'ref' && sel.id === r.id} onClick={() => { set({ sel: { type: 'ref', id: r.id } }); fit(r.id) }}><span className="clip">{r.name}</span></button>
          ))}
        </section>
      )}
      {open && layers.length > 0 && (
        <section>
          <h2>Layers in {open.name}</h2>
          {layers.map((l) => (
            <button key={l.id} className="nav layer" data-component={!!l.use} aria-current={sel?.type === 'node' && sel.screen === open.id && sel.id === l.id}
              style={{ paddingInlineStart: `${0.5 + l.depth * 0.75}rem` }} onClick={() => pick(open, l.id)}>
              {l.use && <Blocks aria-label="Component" />}<span className="clip">{l.name}</span>{l.use && l.use !== l.name && <small className="clip">{l.use}</small>}
            </button>
          ))}
        </section>
      )}
    </nav>
  )
}

/** Where the picked layer sits. Every step up is a bigger group. */
const Path = ({ path, screen }: { path: Layer[]; screen: Screen }) => (
  <nav className="path" aria-label="Groups around this layer">
    <button onClick={() => set({ sel: { type: 'screen', id: screen.id } })}>{screen.name}</button>
    {path.map((l, i) => <span key={l.id}><ChevronRight aria-hidden /><button aria-current={i === path.length - 1} onClick={() => pick(screen, l.id)}>{l.use || l.name}</button></span>)}
  </nav>
)

export function Selected() {
  const project = use((s) => s.project)
  const sel = use((s) => s.sel)
  const busy = use((s) => (sel?.type === 'site' ? s.opening.includes(sel.id) : false))
  const step = use((s) => s.step)
  const ref = sel?.type === 'ref' ? project.refs.find((r) => r.id === sel.id) : undefined
  const site = sel?.type === 'site' ? project.sites.find((s) => s.id === sel.id) : undefined
  if (ref) {
    return (
      <section>
        <h2>{step === 'mood' ? 'Picture' : 'Reference'}</h2>
        <Row label="Name"><Field label="Picture name" className="grow" value={ref.name} commit={(name) => edit((p) => ({ ...p, refs: p.refs.map((r) => (r.id === ref.id ? { ...r, name } : r)) }))} /></Row>
        {step !== 'mood' && <p className="hint">Press M and draw a box around the part you want.</p>}
        <button className="wide" onClick={removeSelected}><Trash2 /> Remove picture</button>
      </section>
    )
  }
  if (site) {
    return (
      <section>
        <h2>{site.title || 'Site'}</h2>
        <a className="link" href={site.url} target="_blank" rel="noreferrer">{new URL(site.url).hostname} <ExternalLink /></a>
        {site.facts && <p className="facts">{site.facts}</p>}
        <button className="wide" disabled={busy} onClick={() => void openSite(site.id)}><RotateCw /> Take new snapshots</button>
        <button className="wide" onClick={removeSelected}><Trash2 /> Remove site</button>
      </section>
    )
  }
  return null
}

/** Renames a page everywhere: its drawing, its design, and every link that leads to it. */
function renamePage(page: Screen, raw: string) {
  const name = raw.trim(), { screens } = get().project
  const same = new Set(screens.filter((s) => s.name === page.name && [s.id, s.from].some((id) => id && (id === page.id || id === page.from))).map((s) => s.id))
  if (!name || screens.some((s) => !same.has(s.id) && s.name === name)) return false
  edit((p) => ({ ...p, screens: p.screens.map((s) => ({
    ...s, name: same.has(s.id) ? name : s.name, html: s.html && renameGoto(s.html, page.name, name), nodes: s.nodes.map((n) => (n.goTo === page.name ? { ...n, goTo: name } : n)),
  })) }))
}

/** The page the assistant is on. */
function PageRow({ screen }: { screen: Screen }) {
  const busy = use((s) => worksOn(s.job, screen.id)), drawn = use((s) => s.project.screens.some((d) => d.id === screen.from))
  const inFeature = use((s) => !!featureWith(s, screen.id))
  const what = inFeature ? 'Take out of this feature' : screen.stage === 'styled' && drawn ? 'Delete this design. The drawing stays.' : 'Delete page'
  return (
    <section>
      <fieldset disabled={busy} className="row">
        <Field label="Page name" className="grow" value={screen.name} commit={(name) => renamePage(screen, name)} />
        <Devices value={screen.width} onChange={(width) => editScreen(screen.id, { width })} />
        <button className="icon" aria-label={what} title={what} onClick={() => { set({ sel: { type: 'screen', id: screen.id } }); removeSelected() }}><Trash2 /></button>
      </fieldset>
    </section>
  )
}

const Devices = ({ value, onChange }: { value: number; onChange: (width: number) => void }) => (
  <select aria-label="Page width" title="Page width" value={value} onChange={(e) => onChange(Number(e.target.value))}>
    {DEVICES.map(([w, n]) => <option key={w} value={w}>{n}</option>)}
  </select>
)

/** The assistant, or everything about the layer that is picked. top: stands in for the page's name. */
export function Inspector({ top }: { top?: ReactNode }) {
  const { project, sel, target, step, job } = { project: use((s) => s.project), sel: use((s) => s.sel), target: use((s) => s.target), step: use((s) => s.step), job: use((s) => s.job) }
  const hidden = use(aside)
  const [width, setWidth] = useState(0)
  // The build step is about the whole project, until something is picked.
  const screen = project.screens.find((s) => s.id === (sel?.type === 'node' ? sel.screen : sel || step !== 'build' ? target : ''))
  const picked = sel?.type === 'node' ? sel.id : ''
  const node = screen?.nodes.find((n) => n.id === picked)
  const path = useMemo(() => (screen && picked ? pathTo(layersOf(screen), picked) : []), [screen, picked])
  const issues = useMemo(() => (screen ? issuesOf(screen, project) : []), [screen, project])
  // Links lead to the page, whether it is designed already or not.
  const pages = pagesOf(project, step), names = pages.filter((s) => s.id !== screen?.id).map((s) => s.name)
  // A new page is as wide as the others, until something else is picked for it.
  const fresh = width || pages[0]?.width || 1440
  return (
    <aside className="panel right with-chat">
      {path.length > 0 && <Path path={path} screen={screen!} />}
      {node && screen ? <fieldset disabled={worksOn(job, screen.id)}><NodeEditor key={node.id} screen={screen} node={node} names={names} /></fieldset>
        : sel?.type === 'ref' ? <Selected /> : (
          <>
            {(!picked && top) || (screen ? <PageRow screen={screen} /> : step === 'plan' && <section className="row"><h2 className="grow">New page</h2><Devices value={fresh} onChange={setWidth} /></section>)}
            {screen?.stage === 'wire' && picked && <fieldset disabled={worksOn(job, screen.id)}><ElementEditor key={picked} screen={screen} id={picked} names={names} /></fieldset>}
            {issues.length > 0 && (
              <section>
                <h2>To look at</h2>
                {issues.slice(0, 5).map((i, k) => <button key={k} className="issue" onClick={() => i.node && pick(screen!, i.node)}><TriangleAlert className={i.hard ? 'bad' : 'warn'} />{i.text}</button>)}
                {issues.length > 5 && <p className="hint">And {issues.length - 5} more.</p>}
              </section>
            )}
          </>
        )}
      <Marks />
      <Assistant hidden={hidden} width={fresh} />
    </aside>
  )
}

const Opens = ({ value, names, onChange }: { value: string; names: string[]; onChange: (name: string) => void }) => (
  <Row label="Opens">
    <select aria-label="Opens screen" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Nothing</option>
      {[...new Set([...names, value].filter(Boolean))].map((n) => <option key={n}>{n}</option>)}
    </select>
  </Row>
)

/** One part of a drawing. */
function ElementEditor({ screen, id, names }: { screen: Screen; id: string; names: string[] }) {
  const el = elementIn(screen.html, id), step = use((s) => s.step)
  if (!el) return null
  const save = (html: string, tag = '') => editScreen(screen.id, { html }, tag && `${id}-${tag}`)
  return (
    <section>
      <h2>{el.name}</h2>
      {el.text !== null && <Field label="Text" value={el.text} commit={(v) => save(changeElement(screen.html, id, (x) => { x.textContent = v }))} />}
      <Opens value={el.goTo} names={names} onChange={(v) => save(setData(screen.html, id, 'goto', v))} />
      <textarea rows={3} aria-label="What it does" placeholder="What does it do?" value={el.note} onChange={(e) => save(setData(screen.html, id, 'note', e.target.value), 'note')} />
      {step !== 'build' && <button className="wide" onClick={() => markLayer(screen.id, id)}><MessageSquarePlus /> Comment on this</button>}
      <button className="wide" onClick={removeSelected}><Trash2 /> Delete</button>
    </section>
  )
}

function NodeEditor({ screen, node, names }: { screen: Screen; node: Node; names: string[] }) {
  const project = use((s) => s.project), step = use((s) => s.step)
  const system = useMemo(() => drawn(project.system), [project.system])
  const setNode = (patch: Partial<Node>, tag = '') => editNode(screen.id, node.id, patch, tag && `${node.id}-${tag}`)
  const found = node.use ? lookUp(system.components, node.use) : null
  // A tab that is picked shows its look for that moment, and that is the one to change.
  const on = use((s) => isOn(node, playOf(screen, s.play))), lit = litLook(found, on)
  const shown: Style = found ? { ...node.style, ...(found.part ? found.look!.style : { ...found.component.style, ...found.size?.style, ...found.look?.style, ...lit?.style }) } : node.style
  const uses = found ? project.screens.reduce((n, s) => n + instances(s.nodes, found.component.name).length, 0) : 0
  return (
    <>
      <section>
        <div className="row layer-head"><h2 className="clip">{node.name || node.id}</h2>
          {step !== 'build' && <button className="icon" aria-label="Comment on this layer" title="Comment (M)" onClick={() => markLayer(screen.id, node.id)}><MessageSquarePlus /></button>}
          {node.parent !== '' && <button className="icon" aria-label="Delete layer" title="Delete layer" onClick={removeSelected}><Trash2 /></button>}
        </div>
        {found ? (
          <div className="row component-box">
            <button className="component-link grow" title="Open its page in the design system" onClick={() => openComponent(found.component.name)}><Blocks /><span className="clip">{found.component.name}{found.part && `, ${found.look!.name}`}</span></button>
            {!found.part && found.component.variants.length > 0 && (
              <select aria-label="Variant" title="Variant" value={found.look?.name ?? ''} onChange={(e) => setNode({ use: useOf(found.component.name, e.target.value, found.size?.name) })}>
                <option value="">Base</option>{found.component.variants.map((v) => <option key={v.name}>{v.name}</option>)}
              </select>
            )}
            {!found.part && !!found.component.sizes?.length && (
              <select aria-label="Size" title="Size" value={found.size?.name ?? ''} onChange={(e) => setNode({ use: useOf(found.component.name, found.look?.name, e.target.value) })}>
                <option value="">medium</option>{found.component.sizes.map((v) => <option key={v.name}>{v.name}</option>)}
              </select>
            )}
          </div>
        ) : node.parent !== '' && <button className="ghost" title="Layers that look exactly like this one join it" onClick={() => makeComponent(node)}><Blocks /> Make it a component</button>}
        {uses > 1 && <p className="hint">Changes the look of all {uses}.</p>}
      </section>
      <StyleFields kind={found && !found.part ? found.component.kind : node.kind} style={shown} system={system} over={found && !found.part ? { ...found.size?.style, ...found.look?.style, ...lit?.style } : undefined} onChange={(style) => restyleLayer(screen.id, node, style, on)} />
      <section>
        <h2>Content</h2>
        {(node.text || ['text', 'button', 'input'].includes(node.kind)) && <textarea rows={2} aria-label="Text" placeholder="Text" value={node.text} onChange={(e) => setNode({ text: e.target.value }, 'text')} />}
        {node.kind === 'image' ? (
          <Row label="Picture">
            <select aria-label="Picture" value={node.image} onChange={(e) => setNode({ image: e.target.value })}>
              <option value="">Placeholder</option>{project.refs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Row>
        ) : (
          <Row label="Icon">
            <select aria-label="Icon" value={node.icon} onChange={(e) => setNode({ icon: e.target.value })}>
              <option value="">None</option>{ICONS.map((i) => <option key={i}>{i}</option>)}
            </select>
          </Row>
        )}
      </section>
      <section>
        <h2>Prototype</h2>
        <Opens value={node.goTo} names={names} onChange={(goTo) => setNode({ goTo })} />
        <Row label="When used"><Field label="What using it changes" className="grow" placeholder="set tab past" value={node.does} commit={(v) => { if (!actions(v)) return false; setNode({ does: v.trim() }) }} /></Row>
        {node.parent !== '' && <Row label="Only shown if"><Field label="When it is shown" className="grow" placeholder="tab=past" value={node.when} commit={(v) => { if (v.trim() && !condition(v.trim())) return false; setNode({ when: v.trim() }) }} /></Row>}
        <textarea rows={2} aria-label="What it does" placeholder="What does it do?" value={node.note} onChange={(e) => setNode({ note: e.target.value }, 'note')} />
      </section>
    </>
  )
}
