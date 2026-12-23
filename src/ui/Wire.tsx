// Prototypes are small web pages. On the canvas they are pictures of themselves, in the player they run.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { deviceHeight } from '../ai.ts'
import type { System } from '../core/tokens.ts'
import { wirePage } from '../core/wire.ts'
import type { Rect } from '../store.ts'

/** Drawn over everything on the canvas: the edges of each group. --z keeps them one pixel wide at any zoom. */
const EDGES = '<style>html[data-outline] body [id] { outline: calc(1px / var(--z)) dashed #0c8ce9; } html { filter: none !important; } body { filter: grayscale(1); } html[data-outline] body { filter: none; }</style>'

export const WireFrame = memo(function WireFrame({ html, system, width, selected = '', outline = false, zoom }: {
  html: string; system: System; width: number; selected?: string; outline?: boolean; zoom: number
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(0)
  const [box, setBox] = useState<Rect | null>(null)
  const { type, space, radius, fonts } = system
  // The empty page loads once and content is swapped in, so it doesn't flash while the AI is drawing.
  const page = useMemo(() => wirePage({ type, space, radius, fonts } as System, '').replace('</head>', `${EDGES}</head>`), [type, space, radius, fonts])

  useLayoutEffect(() => {
    const [el, body] = [frame.current!, frame.current!.contentDocument?.body]
    if (!body || !ready) return
    body.innerHTML = html
    const least = deviceHeight(width)
    el.style.height = `${least}px`
    el.style.height = `${Math.max(least, body.ownerDocument.documentElement.scrollHeight)}px`
  }, [html, width, ready])
  useLayoutEffect(() => {
    const doc = frame.current!.contentDocument
    if (!doc || !ready) return
    doc.documentElement.toggleAttribute('data-outline', outline)
    doc.documentElement.style.setProperty('--z', String(zoom))
  }, [outline, zoom, ready])
  useLayoutEffect(() => {
    const r = selected ? frame.current!.contentDocument?.getElementById(selected)?.getBoundingClientRect() : undefined
    setBox(r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null)
  }, [selected, html, width, ready])

  return (
    <>
      {/* No scripts here. The page is only shown, and read to find out what was clicked. */}
      <iframe ref={frame} className="wire" title="Prototype" tabIndex={-1} sandbox="allow-same-origin" srcDoc={page} onLoad={() => setReady((n) => n + 1)} />
      {box && <div className="picked" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
    </>
  )
})

const BRIDGE = `
addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); const el = e.target.closest('[data-goto]'); if (el) parent.postMessage({ goto: el.dataset.goto }, '*') })
addEventListener('submit', (e) => e.preventDefault())
addEventListener('keydown', (e) => { if (e.key === 'Escape') parent.postMessage({ close: true }, '*'); if (e.key === 'Enter' && !e.target.closest('a, button, input, textarea, select')) e.target.closest('[data-goto]')?.click() })
for (const el of document.querySelectorAll('[data-goto]:not(a, button)')) { el.tabIndex = 0; el.setAttribute('role', 'link') }`

/** The prototype running for real, shut off from this app and from the internet. */
export function WirePlayer({ html, system, open, close }: { html: string; system: System; open: (screen: string) => void; close: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      if (typeof e.data?.goto === 'string') open(e.data.goto)
      if (e.data?.close === true) close()
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  })
  return <iframe ref={frame} className="wire" title="Prototype" sandbox="allow-scripts" srcDoc={wirePage(system, html, BRIDGE)} />
}
