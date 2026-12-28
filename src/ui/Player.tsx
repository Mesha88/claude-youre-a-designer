import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, RotateCcw, X } from 'lucide-react'
import { deviceHeight } from '../ai.ts'
import { act, start as opening, type Play } from '../core/play.ts'
import { drawn, rem } from '../core/tokens.ts'
import { get, pagesOf, set, use, type Screen } from '../store.ts'
import { Tree } from './Tree.tsx'
import { WirePlayer } from './Wire.tsx'

/** Click through the screens the way a user would. */
export function Player({ start, close }: { start: Screen; close: () => void }) {
  const project = use((s) => s.project)
  const [trail, setTrail] = useState([start.id])
  const [play, setPlay] = useState<Play>(() => opening(start.nodes))
  const [run, setRun] = useState(0)
  const [missing, setMissing] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const screen = project.screens.find((s) => s.id === trail.at(-1)) ?? start
  const system = useMemo(() => drawn(project.system), [project.system])
  // Shrinks a screen that is wider than the window, never enlarges one.
  const [room, setRoom] = useState({ w: 0, h: 0 })
  useEffect(() => {
    dialog.current!.showModal()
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
  const zoom = room.w ? Math.min(1, room.w / screen.width) : 1
  const height = room.h / zoom
  return (
    <dialog ref={dialog} className="player" onClose={close} aria-label={`Playing ${screen.name}`}
      // Escape closes what is open on the screen first, then the player.
      onCancel={(e) => { const over = [...dialog.current!.querySelectorAll<HTMLElement>('.over')].at(-1); if (over) { e.preventDefault(); over.click() } }}>
      <header>
        <span className="row">
          <button disabled={trail.length < 2} onClick={back}><ArrowLeft /> Back</button>
          <button onClick={() => { setPlay(opening(screen.nodes)); setRun((n) => n + 1) }}><RotateCcw /> Start over</button>
        </span>
        <strong>{screen.name}{missing && <span className="warn"> {`"${missing}" does not exist yet`}</span>}</strong>
        <span className="row">
          <button onClick={() => { set({ target: screen.id, sel: { type: 'screen', id: screen.id } }); dialog.current!.close() }}>Edit this screen</button>
          <button onClick={() => dialog.current!.close()}><X /> Close</button>
        </span>
      </header>
      <div className="player-scroll" key={`${trail.length} ${run}`}>
        {screen.stage === 'wire' ? (
          <div className="shrunk" style={{ width: rem(screen.width * zoom), height: rem(room.h) }}>
            <div style={{ width: rem(screen.width), height: rem(height), transform: `scale(${zoom})` }}>
              {room.h > 0 && <WirePlayer html={screen.html} system={project.system} open={open} close={() => dialog.current!.close()} />}
            </div>
          </div>
        ) : (
          <div className="frame" style={{ width: rem(screen.width), minHeight: rem(Math.max(height, deviceHeight(screen.width))), zoom, '--device': rem(height) } as CSSProperties}>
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
