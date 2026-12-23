import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Group, Hand, ImagePlus, Link, Maximize, MousePointer2, Pointer, Square, SquareDashed, X } from 'lucide-react'
import { addImages, addScreen, addSites, askForScreen, linksIn } from '../ai.ts'
import { sample } from '../core/sample.ts'
import { drawn } from '../core/tokens.ts'
import { SAMPLE_WIRE } from '../core/wire.ts'
import { tidy } from '../html.ts'
import { layersOf, pathTo } from '../layers.ts'
import { edit, get, onCanvas, say, set, use, type Tool } from '../store.ts'
import { centre, fit, showAll, zoomBy } from './Canvas.tsx'
import { NeedsAi } from './parts.tsx'
import { DEVICES } from './Side.tsx'

const TOOLS: [Tool, string, string, typeof Square][] = [['select', 'Select', 'V', MousePointer2], ['mark', 'Highlight and comment', 'M', SquareDashed], ['try', 'Try it', 'T', Pointer], ['pan', 'Move around', 'H', Hand]]

export function Toolbar() {
  const tool = use((s) => s.tool)
  const zoom = use((s) => s.view.z)
  const step = use((s) => s.step)
  const outline = use((s) => s.outline)
  const file = useRef<HTMLInputElement>(null)
  return (
    <div className="toolbar" data-ui>
      {TOOLS.filter(([id]) => id !== 'try' || step === 'design').map(([id, name, key, Icon]) => (
        <button key={id} className="icon" aria-pressed={tool === id} aria-label={name} title={`${name} (${key})`} onClick={() => set({ tool: id })}><Icon /></button>
      ))}
      {step !== 'mood' && <button className="icon" aria-label="Show groups" aria-pressed={outline} title="Show the edges of every group and layer (G)" onClick={() => set({ outline: !outline })}><Group /></button>}
      <button className="icon" aria-label="Add images" title="Add images. You can also drop or paste them." onClick={() => file.current!.click()}><ImagePlus /></button>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { void addImages([...e.target.files!], centre()).then(showAll); e.target.value = '' }} />
      <span className="divider" />
      <button aria-label="Zoom to 100%" title="Zoom to 100% (Ctrl 0)" className="zoom" onClick={() => zoomBy(1 / zoom)}>{Math.round(zoom * 100)}%</button>
      <button className="icon" aria-label="Fit everything" title="Fit everything (Shift 1)" onClick={() => fit()}><Maximize /></button>
    </div>
  )
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((now - since) / 1000))
  return <span className="clock">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
}

export function JobBar() {
  const job = use((s) => s.job)
  if (!job) return null
  return (
    <div className="job" role="status">
      <span className="spinner" aria-hidden />
      <span className="clip">{job.label}{job.layers > 0 && `, ${job.layers} layers so far`}</span>
      <Clock since={job.started} />
      <button onClick={job.stop}>Stop</button>
    </div>
  )
}

export function Notice() {
  const notice = use((s) => s.notice)
  if (!notice) return null
  return (
    <div className="notice" data-bad={notice.bad} role={notice.bad ? 'alert' : 'status'}>
      <span>{notice.text}</span>
      {notice.undo && <button onClick={notice.undo}>Undo</button>}
      <button className="icon" aria-label="Dismiss" onClick={() => set({ notice: null })}><X /></button>
    </div>
  )
}

/** A hand-written screen, so everything can be tried without an AI. */
function addSample() {
  const { project, step } = get()
  if (step === 'prototype') return addScreen('Trips', 'wire', 1440, { nodes: [], html: tidy(SAMPLE_WIRE) })
  addScreen('Trips', 'styled', 1440, { ...sample(drawn(project.system)), html: '' })
}

/** The moodboard has no prompt. It takes links. */
export function LinkBox() {
  const [text, setText] = useState('')
  const links = linksIn(text)
  return (
    <div className="dock" data-ui>
      <Notice />
      <JobBar />
      <form className="composer link-box" onSubmit={(e) => {
        e.preventDefault()
        if (!links.length) return say('That is not a web address.', true)
        void addSites(links, { x: 0, y: 0 })
        setText('')
        showAll()
      }}>
        <Link />
        <input aria-label="Paste a link" placeholder="Paste a link to a site you like, or drop pictures anywhere" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="primary" disabled={!text.trim()}>Add site</button>
      </form>
    </div>
  )
}

export function Composer() {
  const { project, step, target, off, job, status } = {
    project: use((s) => s.project), step: use((s) => s.step), target: use((s) => s.target), off: use((s) => s.off), job: use((s) => s.job), status: use((s) => s.status),
  }
  const [text, setText] = useState('')
  const [width, setWidth] = useState(1440)
  // Messages sent while the AI is still working. They run one after the other.
  const waiting = useRef<{ text: string; target: string | null }[]>([])
  const [queue, setQueue] = useState(waiting.current)
  const styled = step === 'design'
  const { refs, screens, marks: all } = onCanvas(project, step)
  const screen = screens.find((s) => s.id === target)
  const designing = styled && screen?.stage === 'wire'
  const marks = all.filter((m) => m.scope === 'once')
  const rules = all.filter((m) => m.scope === 'rule')
  const locked = project.system.locked
  const sel = use((s) => s.sel)
  // A selected layer is what the message is about, unless comments already say so.
  const picked = screen && !designing && sel?.type === 'node' && sel.screen === target && !marks.some((m) => m.item === target && m.nodes.length) ? pathTo(layersOf(screen), sel.id).at(-1) : undefined
  const busy = job?.kind === 'screen'
  const ready = locked && status?.connected && (!job || busy)
  const enough = text.trim() || designing || (screen && marks.some((m) => m.item === target && m.note.trim()))

  // Bring a new screen into view while it is being drawn.
  const drawing = job?.draft ? job.started : 0
  useEffect(() => { if (drawing) fit('draft') }, [drawing])

  const line = (list: typeof queue) => { waiting.current = list; setQueue(list) }
  const send = async () => {
    if (!ready || !(busy ? text.trim() : enough)) return
    // A screen that is still being drawn has no id yet. It is the target once it's done.
    let next = { text: text.trim(), target: job?.draft ? null : target }
    setText('')
    if (busy) return line([...waiting.current, next])
    for (;;) {
      if (!await askForScreen(next.text, width)) {
        // Nothing typed gets lost when it fails or is stopped.
        const back = [next, ...waiting.current].map((x) => x.text)
        line([])
        setText((now) => [...back, now].filter(Boolean).join('\n'))
        if (!screen || designing) showAll() // the view was on a drawing that is gone now
        return
      }
      if (!waiting.current.length) return
      next = waiting.current[0]!
      line(waiting.current.slice(1))
      if (next.target !== null && next.target !== get().target) set({ target: next.target, sel: null })
    }
  }

  return (
    <div className="dock" data-ui>
      <Notice />
      <JobBar />
      <div className="composer">
        {(all.length > 0 || refs.length > 0 || queue.length > 0 || picked) && (
          <div className="chips">
            {queue.map((q, i) => (
              <span key={i} className="chip"><span className="chip-main clip">Next: {q.text}</span>
                <button className="chip-x" aria-label={`Don't send "${q.text}"`} onClick={() => line(queue.toSpliced(i, 1))}><X /></button></span>
            ))}
            {picked && (
              <span className="chip">
                <span className="chip-main">Only {picked.use || picked.name}</span>
                <button className="chip-x" aria-label="Change the whole screen instead" title="Change the whole screen instead" onClick={() => set({ sel: { type: 'screen', id: target } })}><X /></button>
              </span>
            )}
            {marks.map((m) => {
              const role = m.item === target ? 'change' : 'take'
              const from = project.screens.find((s) => s.id === m.item)?.name ?? project.refs.find((r) => r.id === m.item)?.name
              return (
                <span key={m.id} className="chip">
                  <button className="chip-main" onClick={() => set({ sel: { type: 'mark', id: m.id } })}>
                    <span className="tag" data-role={role}>{m.label}</span>{role === 'change' ? 'Change' : `Take from ${from}`}
                  </button>
                  <button className="chip-x" aria-label={`Remove highlight ${m.label}`} onClick={() => edit((p) => ({ ...p, marks: p.marks.filter((x) => x.id !== m.id) }))}><X /></button>
                </span>
              )
            })}
            {rules.map((m) => (
              <span key={m.id} className="chip">
                <button className="chip-main" title="Rules are added from their own note" onClick={() => set({ sel: { type: 'mark', id: m.id } })}><span className="tag" data-role="rule">{m.label}</span>Rule, not added yet</button>
              </span>
            ))}
            {refs.map((r) => {
              const on = !off.includes(r.id)
              return (
                <button key={r.id} className="chip ref-chip" aria-pressed={on} title={on ? 'The AI will look at this. Click to leave it out.' : 'Left out. Click to include it.'}
                  onClick={() => set({ off: on ? [...off, r.id] : off.filter((x) => x !== r.id) })}>
                  <img src={r.src} alt="" />{r.name}
                </button>
              )
            })}
          </div>
        )}
        <textarea
          rows={2} value={text} aria-label="Tell the AI what to do" disabled={!locked}
          placeholder={!locked ? 'Lock your design system first' : busy ? 'Keep typing. The next message runs right after this one.' : picked ? `What should change on ${picked.use || picked.name}?` : designing ? `Any direction for ${screen!.name}? (optional)` : screen ? `What should change on ${screen.name}?` : 'Describe a screen: who uses it and what they need to get done'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') job?.stop(); if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }}
        />
        <div className="composer-foot">
          <select aria-label="What to change" value={screen?.id ?? ''} onChange={(e) => set({ target: e.target.value, sel: e.target.value ? { type: 'screen', id: e.target.value } : null })}>
            <option value="">New screen</option>
            {screens.map((s) => <option key={s.id} value={s.id}>{styled && s.stage === 'wire' ? `Design ${s.name}` : `Change ${s.name}`}</option>)}
          </select>
          {!screen && (
            <select aria-label="Screen width" value={width} onChange={(e) => setWidth(Number(e.target.value))}>
              {DEVICES.map(([w, n]) => <option key={w} value={w}>{n}, {w}</option>)}
            </select>
          )}
          <span className="grow" />
          {locked && status && !status.connected && (
            <>
              <button onClick={() => { addSample(); showAll() }}>Add sample screen</button>
              <NeedsAi />
            </>
          )}
          <button className="primary" disabled={!ready || !(busy ? text.trim() : enough)} onClick={send}><ArrowUp />{busy ? 'Send next' : designing ? 'Design it' : screen ? 'Change it' : 'Draw it'}</button>
        </div>
      </div>
    </div>
  )
}
