// The chat with the AI. In the plan every page and feature has its own, in the design step there is one for all pages, and in the build step one about the whole project.
import { useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { ArrowUp, MessageSquarePlus, Undo2, X } from 'lucide-react'
import { addImages, addScreen, sendMessage } from '../ai.ts'
import { NONE } from '../core/architecture.ts'
import { sample } from '../core/sample.ts'
import { drawn } from '../core/tokens.ts'
import { SAMPLE_WIRE } from '../core/wire.ts'
import { tidy } from '../html.ts'
import { layersOf, pathTo } from '../layers.ts'
import { chatNow, get, homeTool, onCanvas, set, undo, use, type Project } from '../store.ts'
import { centre, showAll } from './Canvas.tsx'
import { JobBar } from './Composer.tsx'
import { NeedsAi } from './parts.tsx'

/** A hand-written page, so everything can be tried without an AI. */
function addSample() {
  const { project, step } = get()
  const id = step === 'design' ? addScreen('Trips', 'styled', 1440, { ...sample(drawn(project.system)), html: '' }) : addScreen('Trips', 'wire', 1440, { nodes: [], html: tidy(SAMPLE_WIRE) })
  set({ target: id, sel: null })
  showAll()
}

const changed = (a: Project, b: Project) => (Object.keys(b) as (keyof Project)[]).some((k) => k !== 'chat' && a[k] !== b[k])

const withFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')

/** width: how wide a new page gets. */
export function Assistant({ width = 0, hidden = false }: { width?: number; hidden?: boolean }) {
  const { project, step, target, off, job, status, sel, past, tool } = {
    project: use((s) => s.project), step: use((s) => s.step), target: use((s) => s.target), off: use((s) => s.off), job: use((s) => s.job), status: use((s) => s.status), sel: use((s) => s.sel), past: use((s) => s.past), tool: use((s) => s.tool),
  }
  const about = use(chatNow)
  const text = use((s) => s.typed), queue = use((s) => s.line)
  const list = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)

  // The build step is about the whole project, so no page is picked there.
  const styled = step === 'design', building = step === 'build', locked = building || project.system.locked
  const { refs: onBoard, screens, marks: all } = onCanvas(project, step), refs = building ? [] : onBoard
  const screen = building ? undefined : screens.find((s) => s.id === target)
  const designing = styled && screen?.stage === 'wire'
  const rest = styled ? screens.filter((s) => s.stage === 'wire') : []
  const feature = project.features.find((f) => f.id === about)
  const planning = !!feature && !feature.pages.length
  const marks = planning ? [] : all.filter((m) => m.scope === 'once' && m.item === target && m.note.trim())
  // A picked part is what the message is about, unless comments already say so.
  const picked = screen && !styled && sel?.type === 'node' && sel.screen === target && !marks.length && !planning ? pathTo(layersOf(screen), sel.id).at(-1) : undefined
  const busy = job?.kind === 'screen' || job?.kind === 'feature' || job?.kind === 'ask'
  const ready = locked && !!status?.connected && (!job || busy) && (!styled || !!screen || !!job?.draft)
  const enough = !!text.trim() || (!busy && (designing || marks.length > 0))
  const said = project.chat.filter((c) => c.about === about)
  const ideas = !building || busy || said.length ? [] : ['Pick what fits best', [NONE, ''].includes(project.parts.backend) ? 'Is a backend needed?' : `Why ${project.parts.backend}?`, 'What does it cost to run?', 'What is still missing?']
  const asking = job && job.about === about ? job.said : ''
  // Undo sits on the last answer, for as long as that answer is the last thing that happened. An answer that changed nothing has nothing to undo.
  const before = past.at(-1)
  const canUndo = !job && !!before && before.chat.length < project.chat.length && project.chat.at(-1)?.about === about && changed(before, project)

  useLayoutEffect(() => { list.current!.scrollTop = list.current!.scrollHeight }, [said.length, asking, about, hidden])

  const send = (message: string, more: string[] = []) => {
    const about = (target: string | null) => ({ text: '', step, target, feature: '', part: '', width })
    set({ typed: '' })
    // The page that is still being drawn has no id yet, so a message about it waits for one.
    const drawing = !feature && job?.draft && job.draft.from === target
    void sendMessage({ ...about(drawing ? null : target), text: message, feature: feature?.id ?? '', part: picked?.id ?? '' }, more.map(about))
  }

  // Outside the canvas there is no place it was dropped on, so it goes where the view is.
  const add = (files: FileList) => void addImages([...files], building ? { x: 0, y: 0 } : centre())

  const name = screen?.name ?? ''
  const placeholder = building ? 'Ask anything, or say what should change' : !locked ? 'Lock your design system first' : planning ? 'What should people be able to do?' : busy ? 'Write the next message' : styled && !screen ? 'Pick a page first' : !screen ? 'What is this page for?'
    : marks.length ? `Send your ${marks.length > 1 ? `${marks.length} comments` : 'comment'}, or add something` : picked ? `What should change on ${picked.name}?` : designing ? `Any wishes for ${name}?` : `What should change on ${name}?`
  return (
    <section className="assistant" hidden={hidden} aria-label="Assistant" data-over={over}
      onDragOver={(e) => { if (withFiles(e)) { e.preventDefault(); setOver(styled) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setOver(false) }}
      onDrop={(e) => { setOver(false); if (withFiles(e)) { e.preventDefault(); add(e.dataTransfer.files); e.currentTarget.querySelector('textarea')!.focus() } }}>
      <div ref={list} className="said" aria-live="polite">
        {/* The open question is in the same list, so it stays the same element once it is answered and doesn't come in twice. */}
        {(asking ? [...said, { who: 'you', text: asking }] : said).map((c, i) => (
          <p key={`${about} ${i}`} data-who={c.who}>{c.text}{canUndo && i === said.length - 1 && <button className="ghost" onClick={undo}><Undo2 /> Undo</button>}</p>
        ))}
        <JobBar />
      </div>
      <div className="composer">
        {(queue.length > 0 || picked || refs.length > 0 || ideas.length > 0) && (
          <div className="chips">
            {queue.map((q, i) => (
              <span key={i} className="chip"><span className="chip-main clip">Next: {q.text || project.screens.find((s) => s.id === q.target)?.name}</span>
                <button className="chip-x" aria-label="Take this out of the line" onClick={() => set({ line: queue.toSpliced(i, 1) })}><X /></button></span>
            ))}
            {picked && (
              <span className="chip"><span className="chip-main clip">Only {picked.name}</span>
                <button className="chip-x" aria-label="Change the whole page instead" title="Change the whole page instead" onClick={() => set({ sel: null })}><X /></button></span>
            )}
            {ideas.map((x) => <button key={x} className="chip" disabled={!ready} onClick={() => send(x)}>{x}</button>)}
            {refs.map((r) => {
              const on = !off.includes(r.id)
              return (
                <button key={r.id} className="chip ref-chip" aria-pressed={on} title={on ? 'The AI will look at this. Click to leave it out.' : 'Left out. Click to include it.'}
                  onClick={() => set({ off: on ? [...off, r.id] : off.filter((x) => x !== r.id) })}>
                  <img src={r.src} alt="" /><span className="clip">{r.name}</span>
                </button>
              )
            })}
          </div>
        )}
        <textarea rows={2} value={text} disabled={!locked} aria-label="Message to the assistant" placeholder={placeholder} onChange={(e) => set({ typed: e.target.value })}
          /* Some programs put a picture next to copied text. */
          onPaste={(e) => { if (e.clipboardData.files.length && !e.clipboardData.getData('text')) { e.preventDefault(); add(e.clipboardData.files) } }}
          onKeyDown={(e) => { if (e.key === 'Escape') job?.stop(); if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (ready && enough) void send(text.trim()) } }} />
        <div className="composer-foot">
          {screen && !designing && !planning && <button aria-pressed={tool === 'mark'} title="Then click on a part, or draw a box (M)" onClick={() => set({ tool: tool === 'mark' ? homeTool() : 'mark', sel: null })}><MessageSquarePlus /> Comment</button>}
          <span className="grow" />
          {designing && rest.length > 1 && !busy && <button disabled={!ready} onClick={() => void send(text.trim(), rest.filter((s) => s.id !== target).map((s) => s.id))}>Design all {rest.length}</button>}
          {designing && !busy ? <button className="primary" disabled={!ready} onClick={() => void send(text.trim())}>Design it</button>
            : <button className="primary send" aria-label="Send" title="Send (Enter)" disabled={!ready || !enough} onClick={() => void send(text.trim())}><ArrowUp /></button>}
        </div>
        {locked && status && !status.connected && <div className="composer-foot"><NeedsAi /><span className="grow" />{!building && <button onClick={addSample}>Add sample page</button>}</div>}
      </div>
    </section>
  )
}
