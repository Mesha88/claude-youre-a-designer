// Prototypes are small web pages. On the canvas they are pictures of themselves, in the player they run.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { deviceHeight } from '../ai.ts'
import type { System } from '../core/tokens.ts'
import { wirePage, wrapLoose } from '../core/wire.ts'
import { get, inBars, inPrototype, move, say, set, use, type Rect } from '../store.ts'
import { reach } from './Canvas.tsx'

/** Drawn over everything on the canvas: the edges of each group. --z keeps them one pixel wide at any zoom.
    A filter makes body the frame for what is fixed, so it has to be as high as the window. */
const EDGES = '<style>html[data-outline] body [id] { outline: calc(1px / var(--z)) dashed #0c8ce9; } html { filter: none !important; } body { min-height: 100vh; filter: grayscale(1); } html[data-outline] body { filter: none; } dialog[data-modal] { position: fixed; inset-block: 0; box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.1); }</style>'

export const WireFrame = memo(function WireFrame({ html, system, width, selected = '', outline = false, zoom, drawn }: {
  html: string; system: System; width: number; selected?: string; outline?: boolean; zoom: number
  /** Called whenever its parts may have moved. */
  drawn?: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(0)
  const [box, setBox] = useState<Rect | null>(null)
  const bars = use(inBars)
  const { type, space, radius } = system
  // The empty page loads once and content is swapped in, so it doesn't flash while the AI is drawing.
  const page = useMemo(() => wirePage(system, '').replace('</head>', `${EDGES}</head>`), [type, space, radius])

  useLayoutEffect(() => {
    const [el, body] = [frame.current!, frame.current!.contentDocument?.body]
    if (!body || !ready) return
    body.innerHTML = html
    wrapLoose(body)
    // A form or picture called "body" would hide the page's own from here. For an object the id does that too.
    body.querySelectorAll('[name]:is(form, img, iframe, embed, object), object[id]').forEach((el) => { el.removeAttribute('name'); if (el.localName === 'object') el.removeAttribute('id') })
    const least = deviceHeight(width)
    el.style.height = `${least}px`
    el.style.height = `${Math.max(least, body.ownerDocument.documentElement.scrollHeight)}px`
    body.querySelectorAll<HTMLElement>('[data-scroll]').forEach((el) => { const [x, y] = el.dataset.scroll!.split(' '); el.scrollTo(Number(x), Number(y)) })
    drawn?.()
  }, [html, width, ready])
  useLayoutEffect(() => {
    const doc = frame.current!.contentDocument
    if (!doc || !ready) return
    doc.documentElement.toggleAttribute('data-outline', outline)
    doc.documentElement.toggleAttribute('data-bars', bars)
    doc.documentElement.style.setProperty('--z', String(zoom))
  }, [outline, bars, zoom, ready])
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
const { parent } = window; // a script in the page can have a name like that too
(${wrapLoose})(document.body)
// Whether a person clicked. A script in the page can click too, on a timer for example.
let byKey = false
const byHand = (e) => e.isTrusted || byKey
addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); const el = e.target.closest('[data-goto]'); if (el) parent.postMessage({ goto: el.dataset.goto, byHand: byHand(e) }, '*') })
addEventListener('submit', (e) => e.preventDefault())
// Where the page stops a press, for dragging, it wouldn't get the focus.
addEventListener('pointerdown', (e) => { if (e.isTrusted) window.focus() }, true)
addEventListener('message', (e) => { if (e.source === parent) document.documentElement.toggleAttribute('data-bars', e.data.bars === true) })
addEventListener('keydown', (e) => { if (e.key === 'Escape') parent.postMessage({ close: true }, '*'); if (e.key === 'Enter' && !e.target.closest('a, button, input, textarea, select')) { byKey = e.isTrusted; e.target.closest('[data-goto]')?.click(); byKey = false } })
for (const el of document.body.querySelectorAll('[data-goto]:not(a, button)')) { el.tabIndex = 0; el.setAttribute('role', 'link') }`

/** Keys of the app that also work after a click in the running page. Not undo: a script could press that by itself for as long as a click counts. */
const KEYS = /^[vmhtgw0+=-]$/i

/** On the canvas the page tells what it shows. The wheel moves the view there, unless something in the page can scroll. */
const ON_CANVAS = `
let later
const tell = () => {
  later = 0
  const copy = document.body.cloneNode(true), its = copy.querySelectorAll('*')
  // What was typed, ticked, scrolled or opened on top isn't in the HTML by itself.
  document.body.querySelectorAll('*').forEach((el, i) => {
    if (el instanceof HTMLInputElement) { its[i].toggleAttribute('checked', el.checked); if (el.type !== 'file') its[i].setAttribute('value', el.value) }
    if (el instanceof HTMLTextAreaElement) its[i].textContent = el.value
    if (el instanceof HTMLOptionElement) its[i].toggleAttribute('selected', el.selected)
    if (el instanceof HTMLDialogElement) its[i].toggleAttribute('data-modal', el.matches(':modal'))
    if (el.scrollTop || el.scrollLeft) its[i].dataset.scroll = el.scrollLeft + ' ' + el.scrollTop
  })
  parent.postMessage({ shows: copy.innerHTML }, '*')
}
const soon = () => { later ||= setTimeout(tell, 50) }; tell()
new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
for (const what of ['input', 'change', 'scroll']) addEventListener(what, soon, true)
addEventListener('click', (e) => byHand(e) && parent.postMessage({ used: true }, '*'))
addEventListener('keyup', (e) => {
  // Ctrl+Tab and Alt+Tab only bring someone back to this window.
  if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return
  const { left, right, top, bottom } = e.target.getBoundingClientRect()
  parent.postMessage({ reached: { left, right, top, bottom } }, '*')
})
addEventListener('wheel', (e) => {
  const { deltaX, deltaY, ctrlKey, metaKey, shiftKey, clientX, clientY } = e, root = document.documentElement
  for (let el = e.target; el && !ctrlKey && !metaKey; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && (el === root || /auto|scroll/.test(getComputedStyle(el).overflowY))) return
  e.preventDefault(); parent.postMessage({ wheel: { deltaX, deltaY, ctrlKey, metaKey, shiftKey, clientX, clientY } }, '*')
}, { passive: false })
addEventListener('keydown', (e) => {
  const { key, code, ctrlKey, metaKey, shiftKey } = e
  if (e.target.closest?.('input, textarea, select') || !(${KEYS}.test(key) || (shiftKey && code === 'Digit1'))) return
  if (ctrlKey || metaKey) e.preventDefault()
  parent.postMessage({ key: { key, code, ctrlKey, metaKey, shiftKey } }, '*')
})`

/** The prototype running for real, shut off from this app and from the internet. hear: gets everything else the page reports, and is only there on the canvas. */
export function WirePlayer({ html, system, open, close, hear: more }: { html: string; system: System; open: (screen: string, byHand: boolean) => void; close: () => void; hear?: (frame: HTMLIFrameElement, message: Record<string, any>) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const bars = use(inBars)
  // Words or bars is not a reason to start the page again, so it only gets what is right when it starts.
  const page = useMemo(() => wirePage(system, html, more ? BRIDGE + ON_CANVAS : BRIDGE, bars), [system, html])
  useEffect(() => frame.current!.contentWindow!.postMessage({ bars }, '*'), [bars])
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data) return
      // The page could make up a click or a key. A real one leaves the focus in the page.
      const byHand = document.activeElement === frame.current
      if (typeof e.data.goto === 'string') open(e.data.goto, byHand && e.data.byHand === true)
      if (byHand && e.data.close === true) close()
      more?.(frame.current!, e.data)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  })
  return <iframe ref={frame} className={more ? 'wire running' : 'wire'} title="Prototype" sandbox="allow-scripts" srcDoc={page} />
}

/** A click on a part that opens another page. A page that goes on by itself only does so while nothing on it is picked. */
function follow(name: string, byHand: boolean) {
  if (!inPrototype(get()) || (!byHand && get().sel)) return
  const { project, target, run } = get()
  const next = project.screens.find((s) => s.stage === 'wire' && s.name === name)
  if (!next) return say(`There is no page called ${name} yet.`, true)
  if (next.id !== target) move(next.id, [...run.trail, target])
}

const press = (on: HTMLElement, init: KeyboardEventInit) => on.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }))

/** The page running right where it is drawn. An AI wrote it, so what it reports can only move the view, press the keys above and change its own drawing. */
export const WireRun = memo(function WireRun({ html, system, shows }: { html: string; system: System; shows: (html: string) => void }) {
  return <WirePlayer html={html} system={system} open={follow} close={() => set({ sel: null })} hear={(frame, { used, wheel, key, reached, shows: now }) => {
    const box = frame.getBoundingClientRect(), { z } = get().view
    if (typeof now === 'string') shows(now)
    if (used && get().sel && document.activeElement === frame) set({ sel: null })
    if (reached && document.activeElement === frame) reach({ left: box.x + reached.left * z, right: box.x + reached.right * z, top: box.y + reached.top * z, bottom: box.y + reached.bottom * z })
    // Only what a person pressed just now, and only these keys. The page could make up any other.
    if (key && document.activeElement === frame && navigator.userActivation.isActive) {
      const { ctrlKey, metaKey, shiftKey } = key
      if (KEYS.test(key.key)) press(frame, { key: String(key.key), ctrlKey, metaKey, shiftKey })
      else if (key.code === 'Digit1') press(frame, { code: 'Digit1', shiftKey: true })
    }
    if (wheel) frame.dispatchEvent(new WheelEvent('wheel', { ...wheel, clientX: box.x + wheel.clientX * z, clientY: box.y + wheel.clientY * z, bubbles: true, cancelable: true }))
  }} />
})
