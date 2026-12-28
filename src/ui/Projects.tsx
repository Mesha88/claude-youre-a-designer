// All projects, like the file browser of a design tool.
import { useMemo } from 'react'
import { Copy, Plus, Trash2 } from 'lucide-react'
import { shades } from '../core/palette.ts'
import type { ProjectCard } from '../core/protocol.ts'
import { drawn } from '../core/tokens.ts'
import { copyProject, createProject, deleteProject, renameProject, use } from '../store.ts'
import { Notice } from './Composer.tsx'
import { Field } from './controls.tsx'
import { useFonts } from './Fonts.tsx'
import { Tree } from './Tree.tsx'

const CARD = 17.5
const ago = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
function edited(at: number) {
  const s = (at - Date.now()) / 1000
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]] as const) if (-s >= size) return `Edited ${ago.format(Math.round(s / size), unit)}`
  return 'Edited just now'
}

export function Projects() {
  const cards = use((s) => s.cards)
  if (!cards) return null
  return (
    <main className="projects">
      <header><h1>Projects</h1>{cards.length > 0 && <button className="primary" onClick={() => void createProject()}><Plus /> New project</button>}</header>
      {cards.length ? <ul>{cards.map((c) => <Card key={c.id} card={c} />)}</ul> : (
        <div className="empty">
          <h2>No projects yet</h2>
          <p>A project goes from a moodboard to a design system, a plan, a design and a document to build it from.</p>
          <button className="primary" onClick={() => void createProject()}><Plus /> Start the first one</button>
        </div>
      )}
      <div className="dock"><Notice /></div>
    </main>
  )
}

function Card({ card }: { card: ProjectCard }) {
  useFonts(card.system.fonts.map((f) => f.family))
  return (
    <li className="project-card">
      <a href={`#/p/${card.id}`} aria-label={`Open ${card.name}`}><Thumb card={card} /></a>
      <div className="row">
        <Field label={`Name of ${card.name}`} className="grow" value={card.name} commit={(v) => { if (!v.trim()) return false; void renameProject(card.id, v.trim()) }} />
        <button className="icon" aria-label={`Copy ${card.name}`} title="Make a copy" onClick={() => void copyProject(card.id)}><Copy /></button>
        <button className="icon" aria-label={`Delete ${card.name}`} title="Delete" onClick={() => void deleteProject(card.id, card.name)}><Trash2 /></button>
      </div>
      <p className="hint">{edited(card.edited)}</p>
    </li>
  )
}

/** The first design, or else a picture from the moodboard, or else its colors. */
function Thumb({ card }: { card: ProjectCard }) {
  const system = useMemo(() => drawn(card.system), [card.system])
  if (card.screen) {
    const scale = CARD / (card.screen.width / 16)
    return <div className="thumb" inert><div style={{ width: `${card.screen.width / 16}rem`, transform: `scale(${scale})` }}><Tree nodes={card.screen.nodes} system={system} /></div></div>
  }
  if (card.image) return <div className="thumb"><img src={card.image} alt="" /></div>
  return <div className="thumb colors">{card.system.palette.map((s) => <span key={s.name}>{shades(card.system, s).filter((_, i) => i % 2).map((x) => <i key={x.ref} style={{ background: x.hex }} />)}</span>)}</div>
}
