import { useEffect, useState } from 'react'
import { ArrowRight, LayoutGrid, Play, Redo2, Undo2 } from 'lucide-react'
import { checkStatus, edit, go, openProject, redo, route, undo, use, type StepId } from '../store.ts'
import { BriefStep } from './BriefStep.tsx'
import { BuildStep } from './Build.tsx'
import { Canvas, useHistoryKeys } from './Canvas.tsx'
import { Composer, Notice, Toolbar } from './Composer.tsx'
import { Field } from './controls.tsx'
import { MoodStep } from './Mood.tsx'
import { Next, NextPlace } from './parts.tsx'
import { Player } from './Player.tsx'
import { Projects } from './Projects.tsx'
import { Inspector, LayersPanel } from './Side.tsx'
import { useFonts } from './Fonts.tsx'
import { SystemStep } from './SystemStep.tsx'

const STEPS: [StepId, string][] = [['mood', 'Moodboard'], ['system', 'Design system'], ['prototype', 'Prototype'], ['brief', 'Brief'], ['design', 'Design'], ['build', 'Build']]

export function App() {
  const [id, error, save] = [use((s) => s.id), use((s) => s.error), use((s) => s.save)]
  useHistoryKeys()
  useEffect(() => {
    void route()
    void checkStatus()
    const change = () => void route()
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  if (error) {
    return (
      <div className="fatal">
        <h1>{id ? 'This project could not be opened' : 'Your projects could not be loaded'}</h1>
        <p>{error}</p>
        <p>Nothing was changed. Projects are saved in data/projects in the app's folder.</p>
        <button onClick={() => (id ? openProject('') : location.reload())}>{id ? 'All projects' : 'Try again'}</button>
      </div>
    )
  }
  if (!id) return <Projects />
  return save === 'loading' ? null : <Editor />
}

function Editor() {
  const [playing, setPlaying] = useState(false)
  const [place, setPlace] = useState<HTMLElement | null>(null)
  const { project, step, save, status, target } = {
    project: use((s) => s.project), step: use((s) => s.step), save: use((s) => s.save), status: use((s) => s.status), target: use((s) => s.target),
  }
  const canUndo = use((s) => s.past.length > 0)
  const canRedo = use((s) => s.future.length > 0)
  useFonts(project.system.fonts.map((f) => f.family))
  useEffect(() => { document.title = `${project.name}, Design Wizard`; return () => { document.title = 'Design Wizard' } }, [project.name])

  const wires = project.screens.some((s) => s.stage === 'wire')
  const why: Record<StepId, string> = {
    mood: '', system: '', prototype: project.system.locked || wires ? '' : 'Lock the design system first',
    brief: wires ? '' : 'Make a prototype screen first', design: wires ? '' : 'Make a prototype screen first',
    build: project.screens.some((s) => s.stage === 'styled') ? '' : 'Design a screen first',
  }
  const canvas = step === 'prototype' || step === 'design'
  const stage = step === 'design' ? 'styled' : 'wire'
  const start = project.screens.find((s) => s.id === target) ?? project.screens.find((s) => s.stage === stage) ?? project.screens[0]

  return (
    <NextPlace value={place}><div className="app">
      <header className="topbar">
        <div className="topbar-start">
          <a className="icon" href="#" aria-label="All projects" title="All projects"><LayoutGrid /></a>
          <Field label="Project name" className="project" value={project.name} commit={(name) => !!name.trim() && (edit((p) => ({ ...p, name: name.trim() })), true)} />
        </div>
        <ol className="stepper">
          {STEPS.map(([key, name], i) => (
            <li key={key}>
              <button aria-current={step === key ? 'step' : undefined} disabled={!!why[key]} title={why[key] || undefined} onClick={() => go(key)}><b>{i + 1}</b>{name}</button>
            </li>
          ))}
        </ol>
        <div className="topbar-end">
          <span className="save" data-bad={save === 'failed'} title={save === 'failed' ? 'Is the server running?' : undefined}>{save === 'failed' ? 'Not saved' : save === 'saving' ? 'Saving' : 'Saved'}</span>
          <span className="ai" data-on={!!status?.connected} title={status?.reason || undefined}>{!status ? 'Checking AI' : status.connected ? 'AI connected' : 'AI not connected'}</span>
          <button className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!canUndo} onClick={undo}><Undo2 /></button>
          <button className="icon" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!canRedo} onClick={redo}><Redo2 /></button>
          {canvas && <button disabled={!start} onClick={() => setPlaying(true)}><Play /> Play</button>}
          <div ref={setPlace} className="topbar-next" />
        </div>
      </header>
      {step === 'mood' && <MoodStep />}
      {step === 'system' && <><SystemStep /><div className="dock over-page"><Notice /></div></>}
      {step === 'brief' && <BriefStep />}
      {step === 'build' && <BuildStep />}
      {canvas && (
        <div className="workspace">
          <LayersPanel />
          <Next>{step === 'prototype' ? <NextStep to="brief" name="brief" why={why.brief} /> : <NextStep to="build" name="build" why={why.build} />}</Next>
          <Canvas><Toolbar /><Composer /></Canvas>
          <Inspector />
        </div>
      )}
      {playing && start && <Player start={start} close={() => setPlaying(false)} />}
    </div></NextPlace>
  )
}

const NextStep = ({ to, name, why }: { to: StepId; name: string; why: string }) => <button className="primary" disabled={!!why} title={why || undefined} onClick={() => go(to)}>Next: {name} <ArrowRight /></button>
