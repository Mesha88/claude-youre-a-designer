// The planning step. The prototype runs right on the canvas, for the whole app or for one feature, and the same pages can be seen as a flow or on a blueprint.
import { useEffect, useRef } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, File, Plus, RotateCcw, Route, Trash2, X } from 'lucide-react'
import { placeFeature, placePage } from '../features.ts'
import { edit, get, homeTool, inPrototype, move, pagesOf, newId, set, use, type Feature, type Screen, type State } from '../store.ts'
import { Outline } from './Blueprint.tsx'
import { Canvas } from './Canvas.tsx'
import { Dock, Toolbar } from './Composer.tsx'
import { Field } from './controls.tsx'
import { Next, NextStep } from './parts.tsx'
import { Inspector } from './Side.tsx'

const change = (id: string, patch: (f: Feature) => Partial<Feature>, tag = '') =>
  edit((p) => ({ ...p, features: p.features.map((f) => (f.id === id ? { ...f, ...patch(f) } : f)) }), tag)

const openPage = (id: string, tab: State['tab'] = 'prototype') => {
  set({ feature: '', tab })
  move(id, [])
  set({ tool: homeTool() })
}
const openFeature = (f: Feature) => {
  set({ feature: f.id })
  move(f.pages[0] ?? '', [])
  set({ tool: homeTool() })
}
const addFeature = () => {
  const feature: Feature = { id: newId(), name: 'New feature', pages: [], note: '' }
  edit((p) => ({ ...p, features: [...p.features, feature] }))
  openFeature(feature)
}

export function PlanStep() {
  const { project, target, open, run, sel } = { project: use((s) => s.project), target: use((s) => s.target), open: use((s) => s.feature), run: use((s) => s.run), sel: use((s) => s.sel) }
  const feature = project.features.find((f) => f.id === open)
  const wires = pagesOf(project, 'plan')
  const drawing = use((s) => !!s.job?.draft), proto = use(inPrototype), tab = use((s) => s.tab), board = tab === 'blueprint'
  // The flow only shows the pages of its feature, so no other page can be the open one there.
  const page = wires.find((s) => s.id === target && !(tab === 'flow' && feature && !feature.pages.includes(s.id)))
  // A page that was deleted on the way can't be gone back to.
  const way = run.trail.filter((id) => wires.some((s) => s.id === id))
  // An undo can take away the feature that is open, or the page the prototype is on.
  const gone = !feature && !!open
  useEffect(() => { if (gone) openPage(page?.id ?? wires[0]?.id ?? '', get().tab) }, [gone])
  const lost = !page && !drawing ? (feature ? feature.pages[0] : target && wires[0]?.id) || '' : ''
  useEffect(() => { if (lost) move(lost, []) }, [lost])

  return (
    <div className="workspace">
      <nav className="panel left" aria-label="Pages and features">
        {board ? <Outline add={addFeature} /> : (
          <>
            <h2>Pages</h2>
            {wires.map((s) => <button key={s.id} className="nav" aria-current={!feature && s.id === target} onClick={() => openPage(s.id)}><File /><span className="clip">{s.name}</span></button>)}
            <button className="nav ghost" aria-current={!feature && !page} onClick={() => openPage('')}><Plus /> New page</button>
            <h2 className="nav-title">Features</h2>
            {project.features.map((f) => <button key={f.id} className="nav" aria-current={f === feature} onClick={() => openFeature(f)}><Route /><span className="clip">{f.name}</span></button>)}
            <button className="nav ghost" disabled={!wires.length} onClick={addFeature}><Plus /> New feature</button>
          </>
        )}
        <Next><NextStep to="design" why={wires.length ? '' : 'Draw a page first'} /></Next>
      </nav>
      <div className="feature" data-way={run.way}>
        <PlanHead first={feature?.pages[0] ?? wires[0]?.id} way={page ? way : []} open={!!page} />
        {proto && feature && page && <Steps feature={feature} wires={wires} screen={page} way={way} />}
        <Canvas>
          <Toolbar />
          <Dock />
          {(proto ? !page && !drawing : feature && !board ? !feature.pages.length : !wires.length && !(board && project.features.length)) && <div className="canvas-empty"><h1>{feature?.name ?? 'New page'}</h1></div>}
        </Canvas>
      </div>
      <Inspector top={feature && !(board && sel) && <FeatureEditor feature={feature} wires={wires} target={target} />} />
    </div>
  )
}

const TABS = [['prototype', 'Prototype'], ['flow', 'Flow'], ['blueprint', 'Blueprint']] as const

/** What the plan shows, with the way back through the prototype beside it. */
function PlanHead({ first, way, open }: { first?: string; way: string[]; open: boolean }) {
  const tab = use((s) => s.tab), proto = tab === 'prototype'
  const show = (tab: State['tab']) => {
    set({ tab, sel: null })
    set({ tool: homeTool() })
  }
  return (
    <div className="plan-head">
      <div className="tabs" role="tablist" aria-label="What to show">
        {TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => show(id)}>{name}</button>)}
      </div>
      {proto && open && (
        <div className="row">
          <button className="icon" aria-label="Back" title="Back to the page before" disabled={!way.length} onClick={() => move(way.at(-1)!, way.slice(0, -1), 'back')}><ArrowLeft /></button>
          <button className="icon" aria-label="Start over" title="Start over" onClick={() => move(first!, [], 'back')}><RotateCcw /></button>
        </div>
      )}
    </div>
  )
}

/** The way through a feature, over its prototype. */
function Steps({ feature, wires, screen, way }: { feature: Feature; wires: Screen[]; screen: Screen; way: string[] }) {
  const pages = feature.pages.flatMap((id) => wires.find((w) => w.id === id) ?? [])
  const at = pages.indexOf(screen)
  const steps = useRef<HTMLOListElement>(null)
  useEffect(() => { steps.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [at, feature.id])
  return (
    <div className="run-bar">
      {at < 0 ? <button onClick={() => change(feature.id, (f) => ({ pages: [...f.pages, screen.id] }))}><Plus /> <span className="clip">Add {screen.name} to this feature</span></button>
        : <ol ref={steps}>{pages.map((s, i) => <li key={s.id}><button aria-current={i === at ? 'step' : undefined} data-done={i < at} onClick={() => i !== at && move(s.id, [...way, screen.id], i < at ? 'back' : 'on')}><b>{i + 1}</b><span className="clip">{s.name}</span></button></li>)}</ol>}
    </div>
  )
}

function FeatureEditor({ feature, wires, target }: { feature: Feature; wires: Screen[]; target: string }) {
  const left = wires.filter((s) => !feature.pages.includes(s.id))
  const at = use((s) => s.project.features.indexOf(feature)), count = use((s) => s.project.features.length)
  // The AI is choosing the pages, so its answer would undo what is changed here meanwhile.
  const busy = use((s) => s.job?.kind === 'feature' && s.job.about === feature.id)
  const remove = () => {
    edit((p) => ({ ...p, features: p.features.filter((f) => f.id !== feature.id), chat: p.chat.filter((c) => c.about !== feature.id) }))
    openPage(target || (wires[0]?.id ?? ''), get().tab)
  }
  const place = (to: number) => edit((p) => ({ ...p, features: placeFeature(p.features, feature.id, to) }))
  const put = (id: string, to: number) => edit((p) => ({ ...p, features: placePage(p.features, id, feature.id, feature.id, to) }))
  return (
    <section>
      <fieldset className="feature-pages" disabled={busy}>
        <div className="row">
          <Field label="Feature name" className="grow" value={feature.name} commit={(v) => !!v.trim() && (change(feature.id, () => ({ name: v.trim() })), true)} />
          <button className="icon" aria-label="Move feature up" title="Move up" disabled={at < 1} onClick={() => place(at - 1)}><ArrowUp /></button>
          <button className="icon" aria-label="Move feature down" title="Move down" disabled={at === count - 1} onClick={() => place(at + 1)}><ArrowDown /></button>
          <button className="icon" aria-label="Delete feature" title="Delete feature. Its pages stay." onClick={remove}><Trash2 /></button>
        </div>
        {feature.pages.length > 0 && (
          <ol>
            {feature.pages.map((id, i) => {
              const s = wires.find((w) => w.id === id)
              return s && (
                <li key={id}>
                  <button className="nav" aria-current={id === target} onClick={() => move(id, [])}><b>{i + 1}</b><span className="clip">{s.name}</span></button>
                  <button className="icon" aria-label={`Move ${s.name} up`} title="Move up" disabled={!i} onClick={() => put(id, i - 1)}><ArrowUp /></button>
                  <button className="icon" aria-label={`Move ${s.name} down`} title="Move down" disabled={i === feature.pages.length - 1} onClick={() => put(id, i + 1)}><ArrowDown /></button>
                  <button className="icon" aria-label={`Take ${s.name} out of this feature`} title="Take out of this feature" onClick={() => change(feature.id, (f) => ({ pages: f.pages.filter((x) => x !== id) }))}><X /></button>
                </li>
              )
            })}
          </ol>
        )}
        {left.length > 0 && (
          <select aria-label="Add a page to this feature" value="" onChange={(e) => { change(feature.id, (f) => ({ pages: [...f.pages, e.target.value] })); move(e.target.value, []) }}>
            <option value="" disabled hidden>Add a page</option>
            {left.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <textarea rows={2} aria-label="What this feature has to do" placeholder="What does this feature have to do?" value={feature.note} onChange={(e) => change(feature.id, () => ({ note: e.target.value }), `note-${feature.id}`)} />
      </fieldset>
    </section>
  )
}
