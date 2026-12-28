// Semantic colors. The middle shows each category as a row of boxes, every color doing its job: a fill, a text or a line. The side says which shade each one is.
import { useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { askForRoles } from '../ai.ts'
import { onTop } from '../core/color.ts'
import { BASICS, isStatus, type Part } from '../core/palette.ts'
import {
  COLOR_JOBS, accept, behind, byCategory, labelOf, nameFor, ownRole, suggest, type Entry, type Role, type State, type Suggestion, type Use,
} from '../core/roles.ts'
import { drawn, type System } from '../core/tokens.ts'
import { edit, editSystem, get, say, set, use } from '../store.ts'
import { Field } from './controls.tsx'
import { fixPalette } from './Palette.tsx'
import { NeedsAi, RemoveButton, ShadePicker, rename, useReady } from './parts.tsx'

const USES: [Use, string][] = [['fill', 'Fill'], ['text', 'Text'], ['line', 'Line']]
const SEE = { normal: 'Normal', blind: 'Red-green blind', grey: 'Gray' }

const take = (picks: Suggestion[]) => { editSystem({ roles: accept(get().project.system.roles, picks) }); set({ proposal: null }) }
const patch = (name: string, change: Partial<Role>) => editSystem({ roles: get().project.system.roles.map((r) => (r.name === name ? { ...r, ...change } : r)) })
const idOf = (name: string, state: State) => `use-${name}${state === 'ref' ? '' : `-${state}`}`

export function RolesView({ system }: { system: System }) {
  const proposal = use((s) => s.proposal)
  const [see, setSee] = useState<keyof typeof SEE>('normal')
  const look = useMemo(() => drawn(proposal ? { ...system, roles: accept(system.roles, proposal.roles) } : system), [system, proposal])
  const missing = BASICS.filter((b) => !system.palette.some((s) => s.part === b))
  if (missing.length) {
    return (
      <div className="empty">
        <h2>Finish the palette first</h2>
        <p>There is no {missing.join(', ')} color yet. Semantic colors point at the shades of your colors, so those have to exist.</p>
        <div className="row"><button className="primary" onClick={fixPalette}>Add the missing colors</button><button onClick={() => set({ section: 'palette' })}>Open Colors</button></div>
      </div>
    )
  }
  const groups = byCategory(look, look.roles).map(([group, list]) => [group, list.filter((e) => e.hex)] as const).filter(([, list]) => list.length)
  return (
    <div className="roles" data-see={see} style={{ '--cols': Math.max(4, ...groups.map(([, list]) => list.length)) } as CSSProperties}>
      <div className="row">
        <span className="hint">See it as</span>
        <div className="toggles" role="group" aria-label="See it as">
          {(Object.keys(SEE) as (keyof typeof SEE)[]).map((k) => <button key={k} aria-pressed={see === k} onClick={() => setSee(k)}>{SEE[k]}</button>)}
        </div>
      </div>
      <svg width="0" height="0" aria-hidden><filter id="red-green"><feColorMatrix values="0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0" /></filter></svg>
      {([['Interface', false], ['System', true]] as const).map(([title, status]) => [title, groups.filter(([group]) => isStatus(group.toLowerCase() as Part) === status)] as const).map(([title, its]) => its.length > 0 && (
        <div key={title} className="role-side">
          <h2>{title}</h2>
          {its.map(([group, list]) => (
            <section key={group}>
              <h3>{group}</h3>
              <div className="uses">
                {list.map((e) => <Shown key={idOf(e.role.name, e.state)} entry={e} on={behind(look, look.roles, e.role)} why={proposal?.roles.find((r) => (r.job ? r.job === e.role.job : r.name === e.role.name))?.why} />)}
              </div>
            </section>
          ))}
        </div>
      ))}
    </div>
  )
}

/** on: what a text or a line sits on. */
function Shown({ entry: { role, state, label, hex }, on, why }: { entry: Entry; on: string; why?: string }) {
  const id = idOf(role.name, state)
  const kind = role.use[0] ?? 'fill'
  const look = kind === 'text' ? { background: on, color: hex } : kind === 'line' ? { background: on, color: onTop(on), '--edge': hex } : { background: hex, color: onTop(hex) }
  return (
    <figure id={id} className="use">
      <div className="shade" data-kind={kind} style={look as CSSProperties} title={[id.slice(4), hex, why].filter(Boolean).join(', ')}><strong>{label}</strong></div>
      <figcaption>
        <span>{role[state] === 'auto' ? 'A bit darker' : role[state]}</span>
        <span>{hex}</span>
      </figcaption>
    </figure>
  )
}

/** Brings a color into view in the middle and lights it up for a moment. */
function point(name: string, state: State = 'ref') {
  const el = document.getElementById(idOf(name, state))
  el?.scrollIntoView({ block: 'nearest' })
  el?.animate([{ outlineColor: '#0c8ce9' }, { outlineColor: 'transparent' }], { duration: 1200, easing: 'ease-in' })
}
const pointSoon = (name: string, state?: State) => setTimeout(() => point(name, state)) // once it is on the page

export function RolesEditor({ system }: { system: System }) {
  const [idea, proposal] = [use((s) => s.project.idea), use((s) => s.proposal)]
  const [open, setOpen] = useState('')
  const [category, setCategory] = useState('')
  const ready = useReady()
  if (proposal) {
    return (
      <section>
        <h2>Picked by the AI for your product</h2>
        <button className="wide primary" onClick={() => take(proposal.roles)}>Use these colors</button>
        <button className="wide" onClick={() => set({ proposal: null })}>Keep mine</button>
      </section>
    )
  }
  const groups = byCategory(system, system.roles)
  const offers = suggest(system)
  const addOwn = (group: string) => {
    const role = ownRole(system, group)
    editSystem({ roles: [...system.roles, role] })
    setOpen(role.name)
    pointSoon(role.name)
  }
  const addCategory = (e: FormEvent) => {
    e.preventDefault()
    const name = category.trim()
    if (!name) return
    if (groups.some(([g, list]) => g.toLowerCase() === name.toLowerCase() && list.length)) return say(`There is already a category called ${name}.`, true)
    addOwn(groups.find(([g]) => g.toLowerCase() === name.toLowerCase())?.[0] ?? name)
    setCategory('')
  }
  return (
    <>
      <section className="categories">
        {groups.map(([group, list]) => (
          <details key={group} open={list.length > 0}>
            <summary>{group}<span className="nav-count">{list.length}</span></summary>
            {list.map((e) => <RoleRow key={idOf(e.role.name, e.state)} entry={e} system={system} standard={offers.find((r) => r.job === e.role.job)} open={open === e.role.name} toggle={() => { setOpen(open === e.role.name ? '' : e.role.name); point(e.role.name) }} renamed={setOpen} />)}
            <AddColor group={group} list={list} offers={offers.filter((x) => !system.roles.some((r) => r.job === x.job))} own={() => addOwn(group)} />
          </details>
        ))}
        <form className="row" onSubmit={addCategory}>
          <input className="grow" aria-label="Name of the new category" placeholder="New category, such as Sidebar" value={category} onChange={(e) => setCategory(e.target.value)} />
          <button disabled={!category.trim()}><Plus /> Add</button>
        </form>
      </section>
      <section>
        <h2>Let the AI pick</h2>
        <textarea rows={3} aria-label="What are you making?" placeholder="What are you making, and for whom?" value={idea} onChange={(e) => edit((p) => ({ ...p, idea: e.target.value }), 'idea')} />
        <button className="wide" disabled={!ready} onClick={() => void askForRoles()}><Sparkles /> Ask the AI</button>
        <NeedsAi wide />
      </section>
    </>
  )
}

/** What a category can still get: standard colors it doesn't have, hover and pressed for the ones it has, or one of the user's own. */
function AddColor({ group, list, offers, own }: { group: string; list: Entry[]; offers: Suggestion[]; own: () => void }) {
  const missing = offers.filter((x) => COLOR_JOBS[x.job]!.group === group)
  const states = list.filter((e) => e.state === 'ref').flatMap(({ role }) => (['hover', 'pressed'] as const).filter((k) => !role[k]).map((state) => ({ role, state })))
  const add = (value: string) => {
    if (value === 'own') return own()
    const [name, state] = value.split(':') as [string, 'hover' | 'pressed' | undefined]
    const pick = missing.find((x) => x.job === name)
    if (state) patch(name, { [state]: 'auto' })
    else if (pick) take([{ ...pick, hover: '', pressed: '' }])
    pointSoon(name, state)
  }
  return (
    <label className="add-pick"><Plus /><select aria-label={`Add a color to ${group}`} value="" onChange={(e) => add(e.target.value)}>
      <option value="" disabled hidden>Add a color</option>
      <option value="own">Your own</option>
      {missing.length > 0 && <optgroup label="Standard">{missing.map((x) => <option key={x.job} value={x.job}>{labelOf(x)}</option>)}</optgroup>}
      {states.length > 0 && <optgroup label="Hover and pressed">{states.map(({ role, state }) => <option key={role.name + state} value={`${role.name}:${state}`}>{labelOf(role, state)}</option>)}</optgroup>}
    </select></label>
  )
}

function RoleRow({ entry: { role, state, label, hex }, system, standard, open, toggle, renamed }: { entry: Entry; system: System; standard?: Suggestion; open: boolean; toggle: () => void; renamed: (name: string) => void }) {
  const inside = <><i className="swatch" style={{ background: hex }} /><span className="clip">{label}</span></>
  const pick = <ShadePicker label={`Color for ${label}`} system={system} auto={state !== 'ref'} value={role[state]} commit={(ref) => { patch(role.name, { [state]: ref }); point(role.name, state) }} />
  if (state !== 'ref') {
    return (
      <div className="role">
        <button className="role-name" title={`Show ${label}`} onClick={() => point(role.name, state)}>{inside}</button>
        {pick}
        <button className="icon" aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={() => patch(role.name, { [state]: '' })}><Trash2 /></button>
      </div>
    )
  }
  return (
    <div className="role">
      <button className="role-name" aria-expanded={open} title={`${role.name}: name and more`} onClick={toggle}>{inside}</button>
      {pick}
      <RemoveButton group="roles" name={role.name} />
      {open && (
        <div className="role-body">
          <Field label="Name" value={label} autoFocus={!role.job} onFocus={(e) => e.target.select()} commit={(v) => { const name = nameFor(role, v); const ok = rename('roles', role.name, name); if (ok) renamed(name); return ok }} />
          <div className="toggles" role="group" aria-label="Can be used for">
            {USES.map(([u, name]) => <button key={u} aria-pressed={role.use.includes(u)} onClick={() => patch(role.name, { use: role.use.includes(u) ? role.use.filter((x) => x !== u) : [...role.use, u] })}>{name}</button>)}
          </div>
          {standard && standard.ref !== role.ref && <button className="wide" onClick={() => patch(role.name, { ref: standard.ref })}>Back to recommended ({standard.ref})</button>}
        </div>
      )}
    </div>
  )
}
