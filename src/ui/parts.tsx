// Pieces every page of the design system uses.
import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'
import { COUNTS, familyOf, inOrder, shades } from '../core/palette.ts'
import { FIXED, STATES, swatches, withShades } from '../core/roles.ts'
import { GROUP_LABEL, type Group, type Limited, type System } from '../core/tokens.ts'
import { componentsWith, renameEverywhere, usesOf } from '../core/tree.ts'
import { edit, editSystem, get, go, recheck, use, type StepId } from '../store.ts'
import { NumberField, Row, Stepper } from './controls.tsx'

const RESERVED = ['hug', 'fill', 'page', 'white', 'black']
const count = (n: number, what: string) => (n ? `${n} ${what}${n > 1 ? 's' : ''}` : '')

/** What still points at a token, in words, or '' when it can go. */
function usedBy(group: Group, name: string): string {
  const { system: s, screens } = get().project
  if (group === 'palette') return count(s.roles.filter((r) => STATES.some((k) => familyOf(r[k]) === name)).length, 'semantic color')
  const layers = screens.reduce((n, x) => n + usesOf(x.nodes, group, name), 0)
  return [count(componentsWith(s.components, group, name).length, 'component'), count(layers, 'layer')].filter(Boolean).join(' and ')
}

/** Renames a token and everything that uses it. */
export function rename(group: Group, from: string, raw: string): boolean {
  const to = raw.trim().toLowerCase().replace(/\s+/g, '-')
  const s = get().project.system
  const taken = RESERVED.includes(to) && !(group === 'roles' && to === 'page')
  if (!/^[a-z0-9-]+$/.test(to) || taken || s[group].some((t) => t.name === to)) return false
  edit((p) => {
    const system = { ...p.system, [group]: p.system[group].map((t) => (t.name === from ? { ...t, name: to } : t)) }
    if (group === 'palette') {
      const move = (ref: string) => (familyOf(ref) === from ? to + ref.slice(from.length) : ref)
      return { ...p, system: { ...system, roles: system.roles.map((r) => ({ ...r, ref: move(r.ref), hover: move(r.hover), pressed: move(r.pressed) })) } }
    }
    return renameEverywhere({ ...p, system }, group, from, to)
  })
  return true
}

export const freeName = (list: { name: string }[], prefix: string) => {
  let i = list.length + 1
  while (list.some((t) => t.name === `${prefix}${i}`)) i++
  return `${prefix}${i}`
}

export const LimitRow = ({ group, system }: { group: Limited; system: System }) => (
  <Row label="Maximum">
    <NumberField label={`Maximum ${GROUP_LABEL[group].toLowerCase()}`} value={system.limits[group]} min={1} max={40}
      commit={(n) => editSystem({ limits: { ...system.limits, [group]: n } })} />
  </Row>
)

/** How many shades every color gets. */
export const ShadesSection = ({ system }: { system: System }) => (
  <section>
    <div className="row">
      <h2>Shades per color</h2>
      <Stepper label="Shades per color" value={system.tones.length} min={COUNTS[0]!} max={COUNTS.at(-1)!} commit={(n) => edit((p) => ({ ...p, system: withShades(p.system, n) }))} />
    </div>
  </section>
)

/** A list of every shade in the system. auto: it may also follow the resting color. */
export function ShadePicker({ label, system, value, auto, commit }: { label: string; system: System; value: string; auto?: boolean; commit: (ref: string) => void }) {
  const all = swatches(system)
  const option = (ref: string) => <option key={ref} value={ref} style={{ '--shade': all.get(ref) } as CSSProperties}>{ref}</option>
  return (
    <select className="shade-picker" aria-label={label} title={label} value={value} onChange={(e) => commit(e.target.value)}>
      {auto && <option value="auto">A bit darker</option>}
      {!all.has(value) && !(auto && value === 'auto') && <option value={value} disabled>{value}</option>}
      {inOrder(system.palette).map((s) => <optgroup key={s.name} label={s.name}>{shades(system, s).map((x) => option(x.ref))}</optgroup>)}
      <optgroup label="fixed">{FIXED.map(option)}</optgroup>
    </select>
  )
}

export function AddButton({ group, system, children, onClick }: { group: Limited; system: System; children: string; onClick: () => void }) {
  const full = system[group].length >= system.limits[group]
  return <button className="wide" disabled={full} title={full ? 'Raise the maximum to add more' : undefined} onClick={onClick}><Plus /> {children}</button>
}

export function RemoveButton({ group, name }: { group: Group; name: string }) {
  const by = usedBy(group, name)
  return (
    <button
      className="icon" disabled={!!by} aria-label={`Remove ${name}`} title={by ? `Used by ${by}, so it can't be removed` : `Remove ${name}`}
      onClick={() => edit((p) => ({ ...p, system: { ...p.system, [group]: p.system[group].filter((t) => t.name !== name) } }))}
    >
      <Trash2 />
    </button>
  )
}

/** why: what is missing before the next step can open. */
export const NextStep = ({ to, why = '' }: { to: StepId; why?: string }) => <button className="primary" disabled={!!why} title={why || undefined} onClick={() => go(to)}>Next: {to} <ArrowRight /></button>

/** The place at the end of the top bar that every step puts its next button in. */
export const NextPlace = createContext<HTMLElement | null>(null)
export function Next({ children }: { children: ReactNode }) {
  const place = useContext(NextPlace)
  return place && createPortal(children, place)
}

/** Shown wherever something needs the AI and it isn't there. */
export function NeedsAi({ wide }: { wide?: boolean }) {
  const status = use((s) => s.status)
  if (!status || status.connected) return null
  return <button className={wide ? 'wide warn-text' : 'warn-text'} title={status.reason} onClick={recheck}>AI not connected. Check again</button>
}

/** Scrolls to a part of the page. */
export const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

export const useReady = () => {
  const [connected, job] = [use((s) => !!s.status?.connected), use((s) => !!s.job)]
  return connected && !job
}
