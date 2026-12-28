import { useEffect, useRef, useState } from 'react'
import { Group, Hand, ImagePlus, Link, Maximize, MousePointer2, Pointer, Square, SquareDashed, Type, X } from 'lucide-react'
import { addImages, addSites, linksIn } from '../ai.ts'
import { aside, inPrototype, say, set, use, type Tool } from '../store.ts'
import { centre, fit, showAll, showGroups, zoomBy } from './Canvas.tsx'

const TOOLS: [Tool, string, string, typeof Square][] = [['select', 'Select', 'V', MousePointer2], ['mark', 'Comment', 'M', SquareDashed], ['try', 'Try it', 'T', Pointer], ['pan', 'Move around', 'H', Hand]]

export function Toolbar() {
  const tool = use((s) => s.tool)
  const zoom = use((s) => s.view.z)
  const step = use((s) => s.step)
  const outline = use((s) => s.outline), proto = use(inPrototype), words = use((s) => s.words)
  const file = useRef<HTMLInputElement>(null)
  return (
    <div className="toolbar" data-ui>
      {TOOLS.filter(([id]) => (id === 'try' ? proto || step === 'design' : id !== 'mark' || step !== 'build')).map(([id, name, key, Icon]) => (
        <button key={id} className={id === 'pan' ? 'icon extra' : 'icon'} aria-pressed={tool === id} aria-label={name} title={`${name} (${key})`} onClick={() => set({ tool: id })}><Icon /></button>
      ))}
      {step !== 'mood' && <button className="icon extra" aria-label="Show groups" aria-pressed={outline} title="Show the edges of every group and layer (G)" onClick={showGroups}><Group /></button>}
      {step === 'plan' && <button className="icon" aria-label="Show words" aria-pressed={words} title="Show the words (W)" onClick={() => set({ words: !words })}><Type /></button>}
      {(step === 'mood' || step === 'design') && <button className="icon" aria-label="Add images" title="Add images. You can also drop or paste them." onClick={() => file.current!.click()}><ImagePlus /></button>}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { void addImages([...e.target.files!], centre()).then(showAll); e.target.value = '' }} />
      <span className="divider" />
      <button aria-label="Zoom to 100%" title="Zoom to 100% (Ctrl 0)" className="zoom extra" onClick={() => zoomBy(1 / zoom)}>{Math.round(zoom * 100)}%</button>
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

/** Messages over the canvas. The assistant shows its own progress, so the job only shows up here while the assistant is hidden. */
export function Dock() {
  const covered = use(aside)
  return <div className="dock" data-ui><Notice />{covered && <JobBar />}</div>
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
