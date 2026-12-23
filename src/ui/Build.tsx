// The last step: pick a stack, agree on a plan, and let the AI write the code.
import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Copy, Hammer, Plus, Sparkles, Trash2 } from 'lucide-react'
import { askForPlan, buildAll } from '../ai.ts'
import type { Plan, Task } from '../core/protocol.ts'
import { edit, go, say, use } from '../store.ts'
import { JobBar, Notice } from './Composer.tsx'
import { NeedsAi, useReady } from './parts.tsx'

const STACKS: [string, string][] = [
  ['Next.js, React and Tailwind CSS', 'Websites and web apps that need to be found by search engines.'],
  ['Vite, React and TypeScript', 'Web apps behind a login. Small and quick to change.'],
  ['Vite, Vue and TypeScript', 'The same, when your team knows Vue.'],
  ['SvelteKit', 'Fast pages with little code.'],
  ['Plain HTML, CSS and JavaScript', 'A few pages without anything to install.'],
  ['SwiftUI', 'An app for iPhone and iPad.'],
]

export function BuildStep() {
  const project = use((s) => s.project)
  const job = use((s) => s.job)
  const ready = useReady()
  const [wish, setWish] = useState('')
  const { stack, plan, folder } = project
  const styled = project.screens.filter((s) => s.stage === 'styled')
  const building = job?.kind === 'build'
  const left = plan?.tasks.filter((t) => !t.done).length ?? 0
  const pickStack = (to: string) => edit((p) => ({ ...p, stack: to }), 'stack')
  if (!styled.length) {
    return <main className="stage"><div className="empty"><h2>Design a screen first</h2><p>The code is written from your finished designs, so there has to be at least one.</p><button className="primary" onClick={() => go('design')}>Go to design</button></div></main>
  }
  const custom = stack && !STACKS.some(([s]) => s === stack)
  return (
    <div className="system build">
      <nav className="panel left" aria-label="What gets built">
        <h2>Goes into the code</h2>
        {styled.map((s) => <p key={s.id} className="built-from"><Check className="good" />{s.name}</p>)}
        <p className="built-from"><Check className="good" />Design tokens</p>
        {project.system.components.length > 0 && <p className="built-from"><Check className="good" />{project.system.components.length} components with their rules</p>}
        <p className="built-from">{project.brief ? <Check className="good" /> : <span className="warn">No</span>} brief</p>
      </nav>
      <main className="stage">
        <Notice />
        <JobBar />
        <section className="build-part">
          <h1>What should it be built with?</h1>
          <fieldset disabled={!!job} className="stacks">
            {STACKS.map(([s, about]) => <button key={s} aria-pressed={s === stack} onClick={() => pickStack(s)}><strong>{s}</strong><span>{about}</span></button>)}
          </fieldset>
          <input aria-label="Another stack" placeholder="Or type your own, such as Laravel with Livewire" value={custom ? stack : ''} disabled={!!job} onChange={(e) => pickStack(e.target.value)} />
        </section>
        {plan && <PlanEditor plan={plan} disabled={!!job} />}
        {building && job.text && <pre className="log" aria-label="Files written">{job.text}</pre>}
      </main>
      <aside className="panel right">
        <section>
          <h2>1. Plan</h2>
          <textarea rows={3} aria-label="Wishes for the plan" placeholder="Anything to keep in mind? (optional)" value={wish} onChange={(e) => setWish(e.target.value)} />
          <button className={plan ? 'wide' : 'wide primary'} disabled={!ready || !stack} onClick={() => void askForPlan(wish)}><Sparkles /> {plan ? 'Plan again' : 'Propose a plan'}</button>
          {!stack && <p className="hint">Pick what to build with first.</p>}
          {plan?.tasks.some((t) => t.done) && <p className="hint">A new plan starts a new folder. The old code stays where it is.</p>}
          <NeedsAi wide />
        </section>
        {plan && (
          <section>
            <h2>2. Code</h2>
            {building ? <button className="wide" onClick={job.stop}>Stop</button>
              : <button className="wide primary" disabled={!ready || !left} onClick={() => void buildAll()}><Hammer /> {!left ? 'Everything is built' : left < plan.tasks.length ? `Continue, ${left} left` : 'Start building'}</button>}
            <p className="hint">The AI only writes files inside its own folder. It does not run anything on your computer.</p>
            {folder && <CopyRow label="Folder" text={`builds/${folder}`} />}
            {folder && plan.run && <CopyRow label="Start it with" text={plan.run} />}
          </section>
        )}
      </aside>
    </div>
  )
}

const CopyRow = ({ label, text }: { label: string; text: string }) => (
  <div className="copy"><span>{label}</span><code>{text}</code>
    <button className="icon" aria-label={`Copy ${label.toLowerCase()}`} title="Copy" onClick={() => navigator.clipboard.writeText(text).then(() => say('Copied.'), () => say('The browser blocked copying. Select the text instead.', true))}><Copy /></button></div>
)

function PlanEditor({ plan, disabled }: { plan: Plan; disabled: boolean }) {
  const save = (change: Partial<Plan>, tag = '') => edit((p) => ({ ...p, plan: { ...p.plan!, ...change } }), tag)
  const task = (i: number, change: Partial<Task>, tag: string) => save({ tasks: plan.tasks.with(i, { ...plan.tasks[i]!, ...change }) }, `${tag}-${i}`)
  const move = (i: number, by: number) => save({ tasks: plan.tasks.toSpliced(i, 1).toSpliced(i + by, 0, plan.tasks[i]!) })
  return (
    <section className="build-part">
      <h1>Plan</h1>
      <p className="lead">{plan.summary}</p>
      <fieldset disabled={disabled}>
        <ol className="tasks">
          {plan.tasks.map((t, i) => (
            <li key={i} data-done={t.done}>
              <b>{t.done ? <Check aria-label="Done" /> : i + 1}</b>
              <div>
                <input aria-label={`Step ${i + 1}`} value={t.title} onChange={(e) => task(i, { title: e.target.value }, 'title')} />
                <textarea aria-label={`Details of step ${i + 1}`} rows={2} value={t.detail} onChange={(e) => task(i, { detail: e.target.value }, 'detail')} />
              </div>
              <span>
                <button className="icon" aria-label={`Move step ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></button>
                <button className="icon" aria-label={`Move step ${i + 1} down`} disabled={i === plan.tasks.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
                <button className="icon" aria-label={`Remove step ${i + 1}`} onClick={() => save({ tasks: plan.tasks.toSpliced(i, 1) })}><Trash2 /></button>
              </span>
            </li>
          ))}
        </ol>
        <button onClick={() => save({ tasks: [...plan.tasks, { title: 'New step', detail: '', done: false }] })}><Plus /> Add a step</button>
      </fieldset>
    </section>
  )
}
