// The color box people know from drawing tools: strength and brightness in the square, the hue under it, the numbers below.
import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { fromHsl, fromHsv, hsl, hsv, parseHex, type Hsv } from '../core/color.ts'
import { Field, NumberField } from './controls.tsx'

const within = (n: number) => Math.min(1, Math.max(0, n))

export function ColorBox({ name, hex, disabled, commit, reset }: { name: string; hex: string; disabled?: boolean; commit: (hex: string, tag?: string) => void; reset?: () => void }) {
  // Black, white and greys have no hue of their own, so the exact place, or what was typed, is kept while someone moves through them.
  const [aim, setAim] = useState<{ hex: string; at: Hsv; typed?: [number, number, number] }>()
  const [h, s, v] = aim?.hex === hex ? aim.at : hsv(hex)
  const put = (at: Hsv, typed?: [number, number, number]) => {
    const next = fromHsv(at)
    setAim({ hex: next, at, typed })
    if (next !== hex) commit(next, typed ? '' : `box-${name}`)
  }
  const follow = (e: PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    put([h, within((e.clientX - box.left) / box.width), 1 - within((e.clientY - box.top) / box.height)])
  }
  const nudge = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] }[e.key]
    if (!by) return
    e.preventDefault()
    const far = e.shiftKey ? 10 : 1
    put([h, within(s + by[0]! * far), within(v + by[1]! * far)])
  }
  const numbers = (aim?.hex === hex && aim.typed) || hsl([h, s, v])
  return (
    <section id="color-box" className="color-box">
      <div className="row">
        <h2>{name}</h2>
        {reset && <button className="icon" aria-label={`Undo the change to ${name}`} title="Back to the automatic shade" onClick={reset}><RotateCcw /></button>}
      </div>
      <div className="sv" style={{ backgroundColor: `hsl(${h} 100% 50%)` }}
        onPointerDown={(e) => { if (!disabled) { e.currentTarget.setPointerCapture(e.pointerId); follow(e) } }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) follow(e) }}>
        <button role="slider" aria-label={`Strength and brightness of ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s * 100)}
          aria-valuetext={`strength ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`} style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: hex }} onKeyDown={nudge} />
      </div>
      <div className="row">
        <i className="swatch" style={{ background: hex }} />
        <input type="range" className="hue" min={0} max={359} value={Math.round(h) % 360} aria-label={`Hue of ${name}`} onChange={(e) => put([Number(e.target.value), s, v])} />
      </div>
      <div className="box-fields">
        <div><Field label={`${name} hex`} value={hex} commit={(t) => { const next = parseHex(t); if (!next) return false; commit(next) }} /><span aria-hidden>Hex</span></div>
        {(['H', 'S', 'L'] as const).map((k, i) => (
          <div key={k}><NumberField label={`${name} ${['hue', 'saturation', 'lightness'][i]}`} value={numbers[i]!} max={i ? 100 : 360} commit={(n) => { const next = numbers.with(i, n) as Hsv; put(fromHsl(next), next) }} /><span aria-hidden>{k}</span></div>
        ))}
      </div>
    </section>
  )
}
