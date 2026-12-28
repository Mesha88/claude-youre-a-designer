// The last step: decide on the architecture, agree on the build steps, and get one document someone else can build from.
import { useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUp, Check, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { askForPlan } from '../ai.ts'
import type { Plan, Task } from '../core/protocol.ts'
import { edit, go, set, use, type State } from '../store.ts'
import { Assistant } from './Assistant.tsx'
import { Outline } from './Blueprint.tsx'
import { Canvas } from './Canvas.tsx'
import { Cards, Picked } from './Cards.tsx'
import { Dock, Notice, Toolbar } from './Composer.tsx'
import { Contents, NextDocument, Paper, textNow } from './Paper.tsx'
import { useReady } from './parts.tsx'
import { Inspector } from './Side.tsx'

const TABS: [State['tab'], string][] = [['parts', 'Architecture'], ['blueprint', 'Blueprint'], ['document', 'Document']]

export function BuildStep() {
  const project = use((s) => s.project), job = use((s) => s.job), tab = use((s) => s.tab)
  const { parts, plan, features, system } = project
  const styled = project.screens.filter((s) => s.stage === 'styled')
  if (!styled.length) {
    return <main className="stage"><div className="empty"><h2>Design a screen first</h2><p>The document describes your finished designs, so there has to be at least one.</p><button className="primary" onClick={() => go('design')}>Go to design</button></div></main>
  }
  const text = tab === 'document' ? textNow({ project, job }) : '', board = tab === 'blueprint'
  return (
    <div className={board ? 'workspace' : 'system build'}>
      <NextDocument />
      {/* The tabs stay the same elements on every tab, so they keep the focus. */}
      <nav className="panel left" aria-label="Build">
        <div className="tabs three" role="tablist" aria-label="What to show">
          {TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => set({ tab: id, sel: null, feature: '', tool: 'select' })}>{name}</button>)}
        </div>
        {board ? <Outline /> : tab === 'document' ? <Contents text={text} /> : (
          <>
            <h2>Goes into the document</h2>
            {styled.map((s) => <p key={s.id} className="built-from"><Check className="good" />{s.name}</p>)}
            <p className="built-from"><Check className="good" />Design tokens</p>
            {system.components.length > 0 && <p className="built-from"><Check className="good" />{system.components.length} component{system.components.length === 1 ? ' with its' : 's with their'} rules</p>}
            {features.map((f) => <p key={f.id} className="built-from"><Check className="good" />{f.name}</p>)}
            <Notes notes={project.notes} />
          </>
        )}
      </nav>
      {board ? <><div className="feature"><Canvas><Toolbar /><Dock /></Canvas></div><Inspector /></> : tab === 'document' ? <Paper text={text} /> : (
        <>
          <main className="stage">
            <section className="build-part">
              <h1>What should it be built with?</h1>
              <fieldset disabled={!!job}><Cards parts={parts} page={styled.find((s) => s.width > 600) ?? styled[0]!} /></fieldset>
            </section>
            {plan && <PlanEditor plan={plan} disabled={!!job} />}
          </main>
          <aside className="panel right with-chat">
            <section>
              <h2>Architecture</h2>
              <Picked parts={parts} />
            </section>
            <Assistant />
          </aside>
        </>
      )}
      {!board && <div className="dock over-page"><Notice /></div>}
    </div>
  )
}

/** What whoever builds it has to keep in mind. It goes into the document as it is. */
function Notes({ notes }: { notes: string[] }) {
  const [text, setText] = useState('')
  const add = () => { const note = text.trim(); if (note && !notes.includes(note)) edit((p) => ({ ...p, notes: [...p.notes, note] })); setText('') }
  return (
    <>
      <h2 className="nav-title">Keep in mind</h2>
      {notes.map((n, i) => (
        <p key={n} className="built-from note"><span title={n}>{n}</span>
          <button className="icon" aria-label={`Remove "${n.slice(0, 40)}"`} title="Remove" onClick={() => edit((p) => ({ ...p, notes: p.notes.toSpliced(i, 1) }))}><X /></button></p>
      ))}
      <form onSubmit={(e) => { e.preventDefault(); add() }}>
        <input aria-label="Something to keep in mind" placeholder="Add something" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => document.hasFocus() && add()} />
      </form>
    </>
  )
}

function PlanEditor({ plan, disabled }: { plan: Plan; disabled: boolean }) {
  const ready = useReady()
  const save = (tasks: Task[], tag = '') => edit((p) => ({ ...p, plan: { ...p.plan!, tasks } }), tag)
  const task = (i: number, change: Partial<Task>, tag: string) => save(plan.tasks.with(i, { ...plan.tasks[i]!, ...change }), `${tag}-${i}`)
  const move = (i: number, by: number) => save(plan.tasks.toSpliced(i, 1).toSpliced(i + by, 0, plan.tasks[i]!))
  return (
    <section className="build-part">
      <h1>Build steps</h1>
      <fieldset disabled={disabled}>
        <ol className="tasks">
          {plan.tasks.map((t, i) => (
            <li key={i} style={{ '--i': i } as CSSProperties}>
              <b>{i + 1}</b>
              <div>
                <input aria-label={`Step ${i + 1}`} value={t.title} onChange={(e) => task(i, { title: e.target.value }, 'title')} />
                <textarea aria-label={`Details of step ${i + 1}`} rows={2} value={t.detail} onChange={(e) => task(i, { detail: e.target.value }, 'detail')} />
              </div>
              <span>
                <button className="icon" aria-label={`Move step ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></button>
                <button className="icon" aria-label={`Move step ${i + 1} down`} disabled={i === plan.tasks.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
                <button className="icon" aria-label={`Remove step ${i + 1}`} onClick={() => save(plan.tasks.toSpliced(i, 1))}><Trash2 /></button>
              </span>
            </li>
          ))}
        </ol>
        <div className="row"><button onClick={() => save([...plan.tasks, { title: 'New step', detail: '' }])}><Plus /> Add a step</button><button disabled={!ready} onClick={() => void askForPlan()}><Sparkles /> Plan again</button></div>
      </fieldset>
    </section>
  )
}
