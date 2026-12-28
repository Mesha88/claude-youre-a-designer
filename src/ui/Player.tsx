import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, Monitor, RotateCcw, Smartphone, Tablet, X } from 'lucide-react'
import { deviceHeight } from '../ai.ts'
import { act, start as opening, type Play } from '../core/play.ts'
import { drawn, rem } from '../core/tokens.ts'
import { get, pagesOf, set, use, type Screen } from '../store.ts'
import { DEVICES } from './Side.tsx'
import { Tree } from './Tree.tsx'
import { WirePlayer } from './Wire.tsx'

const PICTURES = [Monitor, Tablet, Smartphone]

/** Click through the screens the way a user would. */
export function Player({ start, close }: { start: Screen; close: () => void }) {
  const project = use((s) => s.project)
  const [trail, setTrail] = useState([start.id])
  const [play, setPlay] = useState<Play>(() => opening(start.nodes))
  const [run, setRun] = useState(0)
  const [missing, setMissing] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  /** The device that was picked, or 0 for the width each page is made for. */
  const [device, setDevice] = useState(0)
  const screen = project.screens.find((s) => s.id === trail.at(-1)) ?? start
  const system = useMemo(() => drawn(project.system), [project.system])
  // Shrinks a screen that is wider than the window, never enlarges one.
  const [room, setRoom] = useState({ w: 0, h: 0 })
  useEffect(() => {
    dialog.current!.showModal()
    dialog.current!.focus() // or the first button would look picked
    const measure = () => { const el = dialog.current!.querySelector('.player-scroll')!; setRoom({ w: el.clientWidth, h: el.clientHeight }) }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  const show = (next: Screen, way: string[]) => { setTrail(way); setPlay(opening(next.nodes)); setMissing('') }
  const open = (name: string) => {
    // A page without a design yet still opens, as its drawing.
    const next = pagesOf(project, get().step).find((s) => s.name === name)
    if (next) show(next, [...trail, next.id])
    else setMissing(name)
  }
  const back = () => { const way = trail.slice(0, -1); show(project.screens.find((s) => s.id === way.at(-1)) ?? start, way) }
  /** Goes down off the screen, back to where it was opened. */
  const leave = () => {
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400
    dialog.current!.animate({ translate: ['0 0', '0 100%'] }, { duration, easing: 'cubic-bezier(0.6, 0, 0.3, 1)', fill: 'forwards' }).onfinish = () => dialog.current?.close()
  }
  const width = device || screen.width, zoom = room.w ? Math.min(1, room.w / width) : 1
  const height = room.h / zoom
  const gone = missing && `"${missing}" does not exist yet`
  return (
    <dialog ref={dialog} tabIndex={-1} className="player" onClose={close} aria-label={`Playing ${screen.name}`}
      // Escape closes what is open on the screen first, then the player.
      onCancel={(e) => { const over = [...dialog.current!.querySelectorAll<HTMLElement>('.over')].at(-1); e.preventDefault(); if (over) over.click(); else leave() }}>
      <header>
        <span className="row">
          <button disabled={trail.length < 2} onClick={back}><ArrowLeft /> Back</button>
          <button onClick={() => { setPlay(opening(screen.nodes)); setRun((n) => n + 1) }}><RotateCcw /> Start over</button>
          <strong>{screen.name}</strong>
          {gone && <span className="warn" title={gone}>{gone}</span>}
        </span>
        <span className="toggles" role="group" aria-label="Device">
          {DEVICES.map(([w, name], i) => { const Icon = PICTURES[i]!; return <button key={w} className="icon" aria-pressed={width === w} aria-label={name} title={name} onClick={() => setDevice(w)}><Icon /></button> })}
        </span>
        <span className="row">
          <button onClick={() => { set({ target: screen.id, sel: { type: 'screen', id: screen.id } }); leave() }}>Edit this screen</button>
          <button onClick={leave}><X /> Close</button>
        </span>
      </header>
      <div className="player-scroll" key={`${trail.length} ${run}`}>
        {screen.stage === 'wire' ? (
          <div className="shrunk" style={{ width: rem(width * zoom), height: rem(room.h) }}>
            <div style={{ width: rem(width), height: rem(height), transform: `scale(${zoom})` }}>
              {room.h > 0 && <WirePlayer html={screen.html} system={project.system} open={open} close={leave} />}
            </div>
          </div>
        ) : (
          <div className={width < 600 && screen.width >= 600 ? 'frame folded' : 'frame'} style={{ width: rem(width), minHeight: rem(Math.max(height, deviceHeight(width))), zoom, '--device': rem(height) } as CSSProperties}>
            <Tree nodes={screen.nodes} system={system} refs={project.refs} play={play} onUse={(n, does, text) => {
              if (does) setPlay((p) => act(does, p, text))
              if (n?.goTo) open(n.goTo)
            }} />
          </div>
        )}
      </div>
    </dialog>
  )
}
