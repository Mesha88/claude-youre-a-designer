// The palette: every color with its shades, how much of each a screen gets, and a wheel with recommendations.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Check, Plus, TriangleAlert } from 'lucide-react'
import { contrast, lch, parseHex, toHex, type Lch } from '../core/color.ts'
import { HARMONIES, addMissing, goodFor, ideas, inOrder, newScale, recommend, shades, tonesFor, type Harmony, type Scale } from '../core/palette.ts'
import { suggest, swatches, withPalette } from '../core/roles.ts'
import { withBrand } from '../core/taste.ts'
import type { System } from '../core/tokens.ts'
import { edit, get, say } from '../store.ts'
import { Field, NumberField, Row } from './controls.tsx'
import { AddButton, LimitRow, RemoveButton, ShadesSection, freeName, rename } from './parts.tsx'

/** The strongest color screens can show, which sits on the rim. */
const RIM = 0.3
const GREY = toHex([0.55, 0, 0])
const PAGES: [string, string][] = [['#ffffff', 'White'], ['#f7f7f5', 'Off white'], ['#16181d', 'Dark'], ['#000000', 'Black']]

const change = (patch: Parameters<typeof withPalette>[1], tag = '') => edit((p) => ({ ...p, system: withPalette(p.system, patch) }), tag)

/** The families that follow the brand move with it. One that is changed by hand stops following. */
const setKey = (scale: Scale, key: string, tag = '') => {
  const { palette } = get().project.system
  change({ palette: scale.part === 'brand' ? withBrand(palette, key) : palette.map((s) => (s.name === scale.name ? { ...s, key, auto: false } : s)) }, tag)
}
const addFamily = (scale: Scale) => {
  const { palette, limits } = get().project.system
  if (palette.length >= limits.palette) return say(`All ${limits.palette} color families are used. Raise the maximum to add more.`, true)
  change({ palette: [...palette, scale] })
}
const taken = () => get().project.system.palette.map((s) => s.name)

const spot = ([, c, h]: Lch) => {
  const [r, a] = [Math.min(1, c / RIM) * 50, (h * Math.PI) / 180]
  return { left: `${50 + r * Math.cos(a)}%`, top: `${50 + r * Math.sin(a)}%` }
}
export const onTop = (hex: string) => (contrast(hex, '#ffffff') >= 4.5 ? '#ffffff' : '#000000')

export function PaletteView({ system }: { system: System }) {
  const [picked, setPicked] = useState('brand')
  const [harmony, setHarmony] = useState<Harmony>('split')
  const scale = system.palette.find((s) => s.name === picked) ?? system.palette[0]
  const offers = system.locked ? [] : ideas(system, harmony)
  const uses = system.tones.map((t) => goodFor(t.ratio))
  return (
    <div className="palette">
      <div className="ramps" style={{ '--shades': system.tones.length } as CSSProperties}>
        <div className="ramp head">
          <span />
          {system.tones.map((t) => <span key={t.name}>{t.name}</span>)}
          <span />
          {[...new Set(uses)].map((use) => <small key={use} style={{ gridColumn: `span ${uses.filter((u) => u === use).length}` }}>{use}</small>)}
        </div>
        {inOrder(system.palette).map((s) => (
          <div key={s.name} className="ramp">
            <button className="ramp-name" aria-pressed={s.name === scale?.name} onClick={() => setPicked(s.name)}>{s.name}</button>
            {shades(system, s).map((x) => (
              <span key={x.ref} className="shade" style={{ background: x.hex, color: onTop(x.hex) }} title={`${x.ref}, ${x.hex}${x.exact ? ', your exact color' : ''}`}>
                {system.tones.length < 7 && <span>{x.hex}</span>}
                <span>{contrast(x.hex, system.base).toFixed(1)}{x.exact && <Check aria-label="Your exact color" />}</span>
              </span>
            ))}
          </div>
        ))}
        <p className="hint">The number is the contrast with the page. It is about the same down each column, so shades with the same name can swap. The check marks your exact color, which keeps its own contrast.</p>
      </div>
      <Mix system={system} />
      <div className="palette-pick">
        <Wheel system={system} scale={scale} pick={setPicked} offers={offers.map((o) => o.key)} />
        <div className="recommend">
          <h2>Colors that go with your brand</h2>
          <div className="toggles" role="group" aria-label="Kind of match">
            {(Object.keys(HARMONIES) as Harmony[]).map((h) => <button key={h} aria-pressed={h === harmony} onClick={() => setHarmony(h)}>{HARMONIES[h].label}</button>)}
          </div>
          <p className="hint">{HARMONIES[harmony].about}</p>
          {offers.map((o) => (
            <div key={o.key} className="offer">
              <i style={{ background: o.key }} />
              <div>
                <strong>{o.key}</strong>
                {o.near && <p className="warn"><TriangleAlert /> Close to {o.near}, so people may mix them up.</p>}
              </div>
              <button onClick={() => addFamily({ ...newScale('accent', o.key, taken()), auto: false })}><Plus /> Add as accent</button>
            </div>
          ))}
          <p className="hint">Success, warning, danger and info are matched to the brand for you, and kept far enough from it to be told apart.</p>
        </div>
      </div>
    </div>
  )
}

/** The 60-30-10 rule, in the colors of this system. */
function Mix({ system }: { system: System }) {
  const all = swatches(system)
  const quiet = all.get(suggest(system).find((r) => r.job === 'bg-weak')?.ref ?? '')
  const brand = system.palette.find((s) => s.part === 'brand')?.key
  if (!quiet || !brand) return null
  return (
    <div className="mix">
      <h2>How much of each</h2>
      <div>
        {([[60, 'page', system.base], [30, 'neutral', quiet], [10, 'brand', brand]] as const).map(([share, name, hex]) => <span key={name} style={{ flex: share, background: hex, color: onTop(hex) }}>{share}% {name}</span>)}
      </div>
      <p className="hint">With this mix the brand color always points at something. The AI follows it on every screen.</p>
    </div>
  )
}

function Wheel({ system, scale, pick, offers }: { system: System; scale?: Scale; pick: (name: string) => void; offers: string[] }) {
  const disc = useRef<HTMLDivElement>(null)
  // Hex colors round off small steps, so the exact place is kept while someone is moving a dot.
  const aim = useRef<{ hex: string; at: Lch } | null>(null)
  const placeOf = (s: Scale): Lch => (aim.current?.hex === s.key ? aim.current.at : lch(s.key))
  const put = (s: Scale, at: Lch) => {
    aim.current = { hex: toHex(at), at }
    setKey(s, aim.current.hex, `wheel-${s.name}`)
  }
  const drag = (e: PointerEvent, s: Scale) => {
    pick(s.name)
    if (system.locked) return
    const dot = e.currentTarget as HTMLElement
    const l = lch(s.key)[0]
    dot.setPointerCapture(e.pointerId)
    const move = (m: globalThis.PointerEvent) => {
      const box = disc.current!.getBoundingClientRect()
      const [x, y] = [m.clientX - box.left - box.width / 2, m.clientY - box.top - box.height / 2]
      put(s, [l, Math.min(1, Math.hypot(x, y) / (box.width / 2)) * RIM, ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360])
    }
    const end = () => { dot.removeEventListener('pointermove', move); dot.removeEventListener('pointerup', end); dot.removeEventListener('pointercancel', end) }
    dot.addEventListener('pointermove', move)
    dot.addEventListener('pointerup', end)
    dot.addEventListener('pointercancel', end)
  }
  const nudge = (e: KeyboardEvent, s: Scale) => {
    const by = { ArrowLeft: [0, -2], ArrowRight: [0, 2], ArrowUp: [0.01, 0], ArrowDown: [-0.01, 0] }[e.key]
    if (!by || system.locked) return
    e.preventDefault()
    const [l, c, h] = placeOf(s)
    const far = e.shiftKey ? 5 : 1
    put(s, [l, Math.min(RIM, Math.max(0, c + by[0]! * far)), (h + by[1]! * far + 360) % 360])
  }
  const [l] = scale ? placeOf(scale) : [0.6]
  const brand = system.palette.find((s) => s.part === 'brand')
  const line = (hex: string) => { const { left, top } = spot(lch(hex)); return <line key={hex} x1="50%" y1="50%" x2={left} y2={top} /> }
  return (
    <div className="wheel-box">
      <div ref={disc} className="wheel" style={{ background: `radial-gradient(circle closest-side, oklch(${l} 0 0), transparent), conic-gradient(from 90deg in oklch longer hue, oklch(${l} ${RIM} 0), oklch(${l} ${RIM} 360))` }}>
        <svg aria-hidden>{offers.length > 0 && brand && [brand.key, ...offers].map(line)}</svg>
        {offers.map((o) => <i key={o} className="wheel-offer" style={{ background: o, ...spot(lch(o)) }} />)}
        {system.palette.map((s) => {
          const at = placeOf(s)
          return (
            <button key={s.name} className="wheel-dot" role="slider" aria-label={`${s.name} hue`} aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(at[2])}
              aria-valuetext={`hue ${Math.round(at[2])}, strength ${Math.round((at[1] / RIM) * 100)}%`} title={s.name} data-picked={s.name === scale?.name}
              style={{ background: s.key, ...spot(at) }} onPointerDown={(e) => drag(e, s)} onFocus={() => pick(s.name)} onKeyDown={(e) => nudge(e, s)} />
          )
        })}
      </div>
      {scale && (
        <label className="lightness">
          <span><b>{scale.name}</b> {scale.key}</span>
          <input type="range" min={5} max={98} value={Math.round(l * 100)} disabled={system.locked} aria-label={`${scale.name} lightness`}
            style={{ background: `linear-gradient(to right in oklch, ${toHex([0.05, placeOf(scale)[1], placeOf(scale)[2]])}, ${scale.key}, ${toHex([0.98, placeOf(scale)[1], placeOf(scale)[2]])})` }}
            onChange={(e) => { const [, c, h] = placeOf(scale); put(scale, [Number(e.target.value) / 100, c, h]) }} />
        </label>
      )}
      <p className="hint">Around is the hue, outward is the strength. Drag a dot or use the arrow keys.</p>
    </div>
  )
}

export const fixPalette = () => {
  const { system } = get().project
  const palette = addMissing(system)
  change({ palette })
}

export function PaletteEditor({ system }: { system: System }) {
  const [paste, setPaste] = useState('')
  const found = [...new Set((paste.match(/#?\b[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []).map((h) => parseHex(h)!))]
  const usual = tonesFor(system.tones.length)
  const custom = system.tones.some((t, i) => t.ratio !== usual[i]!.ratio)
  const brand = system.palette.find((s) => s.part === 'brand')?.key
  return (
    <>
      <ShadesSection system={system} />
      <section>
        <h2>Page color</h2>
        <div className="toggles" role="group" aria-label="Page color">
          {PAGES.map(([hex, name]) => <button key={hex} aria-pressed={system.base === hex} title={hex} onClick={() => change({ base: hex })}>{name}</button>)}
        </div>
        {['#ffffff', '#000000'].includes(system.base) && <p className="hint">{system.base === '#ffffff' ? 'Off white is easier on the eyes than pure white.' : 'Dark is easier on the eyes than pure black.'}</p>}
        <Row label="Custom">
          <input type="color" value={system.base} aria-label="Page color" onChange={(e) => change({ base: e.target.value }, 'base')} />
          <Field label="Page color hex" className="hex grow" value={system.base} commit={(v) => { const hex = parseHex(v); if (!hex) return false; change({ base: hex }) }} />
        </Row>
      </section>
      <section>
        <h2>Colors</h2>
        {inOrder(system.palette).map((s) => (
          <div key={s.name} className="color">
            <input type="color" value={s.key} aria-label={`${s.name} color`} onChange={(e) => setKey(s, e.target.value, `color-${s.name}`)} />
            <Field label="Name" value={s.name} commit={(v) => rename('palette', s.name, v)} />
            <Field label={`${s.name} hex`} value={s.key} className="hex" commit={(v) => { const hex = parseHex(v); if (!hex) return false; setKey(s, hex) }} />
            <RemoveButton group="palette" name={s.name} />
            {s.part === 'neutral' && brand ? (
              <div className="toggles" role="group" aria-label="Kind of grey">
                <button aria-pressed={s.auto} onClick={() => change({ palette: system.palette.map((x) => (x === s ? { ...x, key: recommend('neutral', brand), auto: true } : x)) })}>Hint of brand</button>
                <button aria-pressed={s.key === GREY} onClick={() => setKey(s, GREY)}>Pure grey</button>
              </div>
            ) : s.auto && <p className="hint">Follows your brand color</p>}
          </div>
        ))}
        <AddButton group="palette" system={system} onClick={() => addFamily({ ...newScale('accent', ideas(system, 'opposite')[0]?.key ?? '#8a8f98', taken()), auto: false })}>Add a color</AddButton>
        <LimitRow group="palette" system={system} />
      </section>
      <section>
        <h2>Paste colors</h2>
        <textarea rows={2} value={paste} placeholder="#0f172a, #38bdf8" aria-label="Paste hex codes" onChange={(e) => setPaste(e.target.value)} />
        <button className="wide" disabled={!found.length} onClick={() => {
          const room = system.limits.palette - system.palette.length
          const list = [...system.palette]
          for (const key of found.slice(0, room)) list.push({ name: freeName(list, 'color-'), part: 'accent', key, auto: false })
          change({ palette: list })
          setPaste('')
          if (found.length > room) say(`${found.length - room} not added. The maximum is ${system.limits.palette}.`, true)
        }}>
          {found.length ? `Add ${found.length} color${found.length > 1 ? 's' : ''}` : 'Add colors'}
        </button>
      </section>
      <section>
        <h2>Contrast of each shade</h2>
        <div className="targets">
          {system.tones.map((t, i) => (
            <label key={t.name}>{t.name}<NumberField label={`Contrast of shade ${t.name}`} value={t.ratio} min={1} max={21} whole={false} commit={(ratio) => change({ tones: system.tones.with(i, { ...t, ratio }) })} /></label>
          ))}
        </div>
        <p className="hint">Outlines and icons need 3, text needs 4.5.</p>
        {custom && <button className="wide" onClick={() => change({ tones: usual })}>Back to recommended</button>}
      </section>
    </>
  )
}
