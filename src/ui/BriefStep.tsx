import { useEffect, useRef } from 'react'
import { ArrowRight, Copy, FileText } from 'lucide-react'
import { askForBrief } from '../ai.ts'
import { controlsIn } from '../html.ts'
import { edit, go, set, use } from '../store.ts'
import { JobBar, Notice } from './Composer.tsx'
import { NeedsAi, Next } from './parts.tsx'

export function BriefStep() {
  const project = use((s) => s.project)
  const job = use((s) => s.job)
  const status = use((s) => s.status)
  const area = useRef<HTMLTextAreaElement>(null)
  const writing = job?.kind === 'brief'
  const wires = project.screens.filter((s) => s.stage === 'wire')

  useEffect(() => { if (writing) area.current!.scrollTop = area.current!.scrollHeight }, [writing, job?.text])

  return (
    <div className="system">
      <nav className="panel left" aria-label="Prototype screens">
        <h2>Written from</h2>
        {wires.map((s) => {
          const controls = controlsIn(s.html)
          const silent = controls.filter((n) => !n.note).length
          return (
            <button key={s.id} className="nav tall" onClick={() => { go('prototype'); set({ target: s.id, sel: { type: 'screen', id: s.id } }) }}>
              <span>{s.name}</span>
              <span className="nav-sub">{controls.length} control{controls.length === 1 ? '' : 's'}{silent > 0 && `, ${silent} without a note`}</span>
            </button>
          )
        })}
      </nav>
      <main className="stage brief">
        <Notice />
        <JobBar />
        <textarea
          ref={area} aria-label="Feature brief" readOnly={writing} value={writing ? job.text : project.brief}
          placeholder="Write the brief yourself, or let the AI draft it from your prototype."
          onChange={(e) => edit((p) => ({ ...p, brief: e.target.value }), 'brief')}
        />
      </main>
      <aside className="panel right">
        <section>
          <h2>Brief</h2>
          <p className="hint">Describes what the feature does. The AI reads it whenever it designs a screen.</p>
          <button className="wide" disabled={!status?.connected || !!job} onClick={askForBrief}><FileText /> {project.brief ? 'Update from prototype' : 'Write from prototype'}</button>
          <NeedsAi wide />
          <button className="wide" disabled={!project.brief} onClick={() => navigator.clipboard.writeText(project.brief).then(() => set({ notice: { text: 'Brief copied.', bad: false } }), () => set({ notice: { text: 'The browser blocked copying. Click into the brief, then press Ctrl A and Ctrl C.', bad: true } }))}><Copy /> Copy brief</button>
        </section>
        <Next><button className="primary" onClick={() => go('design')}>Next: design <ArrowRight /></button></Next>
      </aside>
    </div>
  )
}
