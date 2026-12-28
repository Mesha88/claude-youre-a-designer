// The palette: every color with its shades. The side has the color box.
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Check, Plus, RotateCcw } from 'lucide-react'
import { contrast, parseHex, toHex } from '../core/color.ts'
import { accentFor, addMissing, familyOf, goodFor, inOrder, isDark, isStatus, newScale, recommend, shades, tonesFor, type Scale } from '../core/palette.ts'
import { withPalette } from '../core/roles.ts'
import type { System } from '../core/tokens.ts'
import { edit, get, set, use } from '../store.ts'
import { ColorBox } from './ColorBox.tsx'
import { Field, NumberField, Row } from './controls.tsx'
import { RemoveButton, ShadesSection, rename } from './parts.tsx'

const GREY = toHex([0.55, 0, 0])
const PAGES: [string, string][] = [['#ffffff', 'Light mode'], ['#16181d', 'Dark mode']]

const change = (patch: Parameters<typeof withPalette>[1], tag = '') => edit((p) => ({ ...p, system: withPalette(p.system, patch) }), tag)

/** Changes this color and no other. Only a grey that is set to a hint of the brand goes along with the brand. Shades changed by hand were made for the old color. */
const setKey = (scale: Scale, key: string, tag = '') => {
  change({ palette: get().project.system.palette.map((s) => (s.name === scale.name ? { ...s, key, auto: false, own: undefined }
    : scale.part === 'brand' && s.part === 'neutral' && s.auto ? { ...s, key: recommend('neutral', key), own: undefined } : s)) }, tag)
}
const setShade = (scale: Scale, own: Scale['own'], tag = '') => change({ palette: get().project.system.palette.map((s) => (s.name === scale.name ? { ...s, own } : s)) }, tag)
const resetShade = (scale: Scale, tone: string) => { const { [tone]: _, ...own } = scale.own ?? {}; setShade(scale, own) }
const addFamily = (scale: Scale) => {
  change({ palette: [...get().project.system.palette, scale] })
  pick(scale.name)
}
/** Opens a color, or one shade of it, in the color box. */
const pick = (color: string) => {
  set({ color })
  setTimeout(() => document.getElementById('color-box')?.scrollIntoView({ block: 'nearest' })) // once it shows the new color
}
/** The color in the color box, and the name of the shade when it is only one of its shades. */
const inBox = ({ palette, tones }: System, color: string): [scale: Scale | undefined, tone: string] => {
  const whole = palette.find((s) => s.name === color)
  const [scale, tone] = [palette.find((s) => s.name === familyOf(color)), color.slice(color.lastIndexOf('-') + 1)]
  return !whole && scale && tones.some((t) => t.name === tone) ? [scale, tone] : [whole ?? scale ?? palette.find((s) => s.part === 'brand') ?? palette[0], '']
}
const taken = () => get().project.system.palette.map((s) => s.name)

export const onTop = (hex: string) => (contrast(hex, '#ffffff') >= 4.5 ? '#ffffff' : '#000000')

export function PaletteView({ system }: { system: System }) {
  const [scale, tone] = inBox(system, use((s) => s.color))
  const uses = system.tones.map((t) => goodFor(t.ratio))
  const all = inOrder(system.palette)
  const box = useRef<HTMLDivElement>(null)
  // Only what gets added later grows in. Measuring first makes the page count what is there already as old.
  useLayoutEffect(() => { void box.current!.offsetWidth; box.current!.dataset.grow = '' }, [])
  const row = (s: Scale) => (
    // By place, not by name: a new name saves on the way to a click on a shade, which has to land.
    <div key={system.palette.indexOf(s)} className="ramp">
      <button className="ramp-name" aria-pressed={s === scale && !tone} onClick={() => pick(s.name)}>{s.name}</button>
      <div className="ramp-shades">
        {shades(system, s).map((x, i) => (
          <button key={i} className="shade" aria-label={`${x.ref}, ${x.hex}`} aria-pressed={x.ref === `${scale?.name}-${tone}`} onClick={() => pick(x.ref)}
            style={{ background: x.hex, color: onTop(x.hex) }} title={`${x.ref}, ${x.hex}, contrast ${contrast(x.hex, system.base).toFixed(1)}${x.hex === s.key ? ', your exact color' : ''}`}>
            <span>{x.hex}</span>
            {x.hex === s.key && <Check aria-label="Your exact color" />}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div ref={box} className="ramps">
      <div className="ramp head">
        <span />
        <div className="ramp-shades">{system.tones.map((t) => <span key={t.name}>{t.name}</span>)}</div>
        <span />
        <div className="ramp-shades">
          {[...new Set(uses)].map((use) => <small key={use} style={{ '--n': uses.filter((u) => u === use).length } as CSSProperties}>{use}</small>)}
        </div>
      </div>
      <h2>Brand</h2>
      {all.filter((s) => !isStatus(s.part)).map(row)}
      <button className="ghost" disabled={system.locked} onClick={() => addFamily({ ...newScale('accent', accentFor(system), taken()), auto: false })}><Plus /> Add a color</button>
      <h2>System</h2>
      {all.filter((s) => isStatus(s.part)).map(row)}
    </div>
  )
}

export const fixPalette = () => {
  const { system } = get().project
  const palette = addMissing(system)
  change({ palette })
}

/** Where a contrast sits between 1 and 21. On this scale every doubling takes the same room, so good steps look evenly spread. */
const along = (ratio: number) => Math.log(ratio) / Math.log(21)

/** Every shade as a step you can drag. The two lines are what icons and text need to be readable. */
function ContrastSteps({ system }: { system: System }) {
  const { tones } = system
  const brand = system.palette.find((s) => s.part === 'brand') ?? system.palette[0]
  const colors = brand ? shades(system, brand) : []
  const put = (i: number, ratio: number, tag = '') => change({ tones: tones.with(i, { ...tones[i]!, ratio }) }, tag)
  const slide = (i: number, at: number) => {
    // A shade stops at its neighbors, so the steps stay in order.
    const [least, most] = [i ? tones[i - 1]!.ratio + 0.01 : 1, i < tones.length - 1 ? tones[i + 1]!.ratio - 0.01 : 21]
    put(i, +Math.min(most, Math.max(least, 21 ** at)).toFixed(2), `tone-${tones[i]!.name}`)
  }
  return (
    <div className="contrast" style={{ '--icons': along(3), '--text': along(4.5) } as CSSProperties}>
      <div className="contrast-head" aria-hidden><span>Icons 3</span><span>4.5 Text</span></div>
      {tones.map((t, i) => (
        <div key={t.name} className="contrast-step" style={{ '--shade': colors[i]?.hex } as CSSProperties}>
          <span>{t.name}</span>
          <input type="range" min={0} max={1} step={0.005} value={along(t.ratio)} aria-label={`Contrast of shade ${t.name}`} aria-valuetext={`${t.ratio} to 1`} onChange={(e) => slide(i, Number(e.target.value))} />
          <NumberField label={`Contrast of shade ${t.name} as a number`} value={t.ratio} min={1} max={21} whole={false} commit={(ratio) => put(i, ratio)} />
        </div>
      ))}
    </div>
  )
}

export function PaletteEditor({ system }: { system: System }) {
  const usual = tonesFor(system.tones.length)
  const custom = system.tones.some((t, i) => t.ratio !== usual[i]!.ratio)
  const brand = system.palette.find((s) => s.part === 'brand')?.key
  const color = use((s) => s.color)
  const [scale, tone] = inBox(system, color)
  const shade = scale && shades(system, scale).find((x) => x.ref === `${scale.name}-${tone}`)
  return (
    <>
      <ShadesSection system={system} />
      <section>
        <h2>Page</h2>
        <div className="toggles" role="group" aria-label="Page">
          {PAGES.map(([hex, name]) => { const on = isDark(system.base) === isDark(hex); return <button key={hex} aria-pressed={on} onClick={() => { if (!on) change({ base: hex }) }}>{name}</button> })}
        </div>
        <Row label="Page color">
          <input type="color" value={system.base} aria-label="Page color" onChange={(e) => change({ base: e.target.value }, 'base')} />
          <Field label="Page color hex" className="hex grow" value={system.base} commit={(v) => { const hex = parseHex(v); if (!hex) return false; change({ base: hex }) }} />
        </Row>
      </section>
      {scale && (
        <section>
          <h2>Color</h2>
          <div className="color">
            <button className="pick" style={{ background: scale.key }} aria-label={`Change all of ${scale.name}`} title={`Change all of ${scale.name}`} aria-pressed={!tone} onClick={() => pick(scale.name)} />
            <Field key={scale.name} label="Name" value={scale.name} commit={(v) => {
              const at = system.palette.indexOf(scale)
              if (!rename('palette', scale.name, v)) return false
              set({ color: get().project.system.palette[at]!.name + (tone && `-${tone}`) })
            }} />
            <Field label={`${scale.name} hex`} value={scale.key} className="hex" commit={(v) => { const hex = parseHex(v); if (!hex) return false; setKey(scale, hex) }} />
            <RemoveButton group="palette" name={scale.name} />
            {scale.part === 'neutral' && brand ? (
              <div className="toggles" role="group" aria-label="Kind of grey">
                <button aria-pressed={scale.auto} onClick={() => change({ palette: system.palette.map((x) => (x === scale ? { ...x, key: recommend('neutral', brand), auto: true, own: undefined } : x)) })}>Hint of brand</button>
                <button aria-pressed={scale.key === GREY} onClick={() => setKey(scale, GREY)}>Pure gray</button>
              </div>
            ) : null}
          </div>
        </section>
      )}
      {scale && (
        <ColorBox key={shade?.ref ?? scale.name} name={shade?.ref ?? scale.name} hex={shade?.hex ?? scale.key} disabled={system.locked}
          commit={(hex, tag) => (tone ? setShade(scale, { ...scale.own, [tone]: hex }, tag) : setKey(scale, hex, tag))}
          reset={tone && scale.own?.[tone] ? () => resetShade(scale, tone) : undefined} />
      )}
      {scale && (
        <section>
          <h2>Shades</h2>
          <div>
            {shades(system, scale).map((x, i) => {
              const name = x.ref.slice(scale.name.length + 1)
              return (
                <div key={i} className="color">
                  <button className="pick" style={{ background: x.hex }} aria-label={`Change ${x.ref}`} title={`Change ${x.ref}`} aria-pressed={name === tone} onClick={() => pick(x.ref)} />
                  <span className="clip">{x.ref}</span>
                  <Field label={`${x.ref} hex`} value={x.hex} className="hex" commit={(v) => { const hex = parseHex(v); if (!hex) return false; setShade(scale, { ...scale.own, [name]: hex }) }} />
                  {scale.own?.[name] && <button className="icon" aria-label={`Reset ${x.ref}`} title="Back to the calculated shade" onClick={() => resetShade(scale, name)}><RotateCcw /></button>}
                </div>
              )
            })}
          </div>
        </section>
      )}
      <section>
        <h2>Contrast steps</h2>
        <ContrastSteps system={system} />
        {custom && <button className="wide" onClick={() => change({ tones: usual })}>Back to recommended</button>}
      </section>
    </>
  )
}
