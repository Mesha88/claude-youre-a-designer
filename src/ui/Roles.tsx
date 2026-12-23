// Semantic colors, category by category. The middle shows each one big with a piece of interface under it, the side says which shade it is.
import { useMemo, useState, type FormEvent } from 'react'
import { Check, Plus, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import { askForRoles } from '../ai.ts'
import { exampleNodes } from '../core/components.ts'
import { BASICS } from '../core/palette.ts'
import {
  COLOR_JOBS, PER_CATEGORY, accept, byCategory, contrasts, countOf, labelOf, nameFor, ownRole, suggest, withCount, type Entry, type Role, type State, type Suggestion, type Use,
} from '../core/roles.ts'
import { drawn, type Drawn, type System } from '../core/tokens.ts'
import { edit, editSystem, get, say, set, use } from '../store.ts'
import { Field } from './controls.tsx'
import { fixPalette, onTop } from './Palette.tsx'
import { NeedsAi, RemoveButton, ShadePicker, rename, usedBy, useReady } from './parts.tsx'
import { Tree } from './Tree.tsx'

const USES: [Use, string][] = [['fill', 'Fill'], ['text', 'Text'], ['line', 'Line']]
const SEE = { normal: 'Normal', blind: 'Red-green blind', grey: 'Grey' }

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
  return (
    <div className="roles" data-see={see}>
      <div className="row">
        <span className="hint">See it as</span>
        <div className="toggles" role="group" aria-label="See it as">
          {(Object.keys(SEE) as (keyof typeof SEE)[]).map((k) => <button key={k} aria-pressed={see === k} onClick={() => setSee(k)}>{SEE[k]}</button>)}
        </div>
      </div>
      <svg width="0" height="0" aria-hidden><filter id="red-green"><feColorMatrix values="0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0" /></filter></svg>
      {byCategory(look, look.roles).map(([group, list]) => list.length > 0 && (
        <section key={group}>
          <h2>{group}</h2>
          <div className="uses">
            {list.map((e) => e.hex && <Shown key={idOf(e.role.name, e.state)} entry={e} look={look} why={proposal?.roles.find((r) => (r.job ? r.job === e.role.job : r.name === e.role.name))?.why ?? COLOR_JOBS[e.role.job]?.why} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

function Shown({ entry: { role, state, label, hex }, look, why }: { entry: Entry; look: Drawn; why?: string }) {
  const color = look.colors.find((c) => c.name === role.name)!
  // Hover and pressed are drawn as if that were the resting color, so the example has exactly the color above it.
  const as = state === 'ref' ? look : { ...look, colors: look.colors.map((c) => (c === color ? { ...c, hex, hover: '', pressed: '' } : c)) }
  const seen = state === 'ref' ? contrasts(look.colors, color) : []
  return (
    <article id={idOf(role.name, state)} className="use">
      <div className="swatched">
        <div className="box" style={{ background: hex, color: onTop(hex) }}><h3>{label}</h3><span>{hex}</span></div>
        <Tree nodes={exampleNodes(color, as)} system={as} onUse={() => {}} />
      </div>
      <p className="hint">{[...new Set([idOf(role.name, state).slice(4), role[state] === 'auto' ? 'a bit darker' : role[state]])].join(', ')}</p>
      {state === 'ref' && why && <p>{why}</p>}
      {seen.length > 0 && (
        <ul className="sees" aria-label="Contrast">
          {seen.map((x) => <li key={x.on} className={x.bad ? 'warn' : undefined}>{x.bad ? <TriangleAlert /> : <Check />}{(x.bad?.got ?? x.rest).toFixed(1)} on {x.on}{x.bad?.when}</li>)}
        </ul>
      )}
    </article>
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
        <p className="hint">The preview shows these picks. Your own colors stay as they are until you use them.</p>
        <button className="wide primary" onClick={() => take(proposal.roles)}>Use these colors</button>
        <button className="wide" onClick={() => set({ proposal: null })}>Keep mine</button>
      </section>
    )
  }
  const groups = byCategory(system, system.roles)
  const offers = suggest(system)
  const count = countOf(system.roles)
  const setCount = (n: number) => {
    const next = withCount(system, n, (name) => !!usedBy('roles', name))
    editSystem({ roles: next.roles })
    if (countOf(next.roles) !== n) say('Colors that your designs use have stayed.')
  }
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
      <section>
        <h2>Colors per category</h2>
        <div className="toggles" role="group" aria-label="Colors per category">
          {PER_CATEGORY.map((n) => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}
        </div>
        <p className="hint">Gives every category up to this many standard colors. The ones you made yourself stay.</p>
      </section>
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
    <select className="wide" aria-label={`Add a color to ${group}`} value="" onChange={(e) => add(e.target.value)}>
      <option value="" disabled hidden>Add a color</option>
      <option value="own">Your own</option>
      {missing.length > 0 && <optgroup label="Standard">{missing.map((x) => <option key={x.job} value={x.job}>{labelOf(x)}</option>)}</optgroup>}
      {states.length > 0 && <optgroup label="Hover and pressed">{states.map(({ role, state }) => <option key={role.name + state} value={`${role.name}:${state}`}>{labelOf(role, state)}</option>)}</optgroup>}
    </select>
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
