import { useMemo, useState } from 'react'
import { ArrowRight, Check, Lock, LockOpen, TriangleAlert } from 'lucide-react'
import { GROUP_LABEL, drawn, evenSpace, lockBlockers, review, spaceJumps, type Group, type ScaleGroup, type Step, type System } from '../core/tokens.ts'
import { typeLimit } from '../core/fonts.ts'
import { byCategory, makeReadable } from '../core/roles.ts'
import { act, start } from '../core/play.ts'
import { sample } from '../core/sample.ts'
import { editSystem, go, set, use } from '../store.ts'
import { ComponentEditor, ComponentPage } from './ComponentPage.tsx'
import { Field, NumberField, Row } from './controls.tsx'
import { FontsEditor, FontsView, typeFix } from './Fonts.tsx'
import { Ladder } from './Ladder.tsx'
import { PaletteEditor, PaletteView, fixPalette } from './Palette.tsx'
import { AddButton, LimitRow, Next, RemoveButton, freeName, rename } from './parts.tsx'
import { RolesEditor, RolesView } from './Roles.tsx'
import { Tree } from './Tree.tsx'

const SECTIONS: Group[] = ['type', 'palette', 'roles', 'space', 'radius', 'size']

export function SystemStep() {
  const system = use((s) => s.project.system)
  const section = use((s) => s.section)
  const component = section.startsWith('component:') && system.components.some((c) => c.name === section.slice(10)) ? section.slice(10) : ''
  // An undo can take away the component whose page is open.
  const group = SECTIONS.find((g) => g === section)
  const open = (to: string) => set({ section: to })
  const blockers = lockBlockers(system)
  const order = [...SECTIONS, 'preview'] as const
  const next = component ? undefined : order[order.indexOf(group ?? 'preview') + 1]
  // The next button is always in the same place, so a double-click on the one before must not lock.
  const lock = <button className={next ? '' : 'primary'} disabled={!!blockers.length} onClick={(e) => { if (e.detail > 1) return; editSystem({ locked: true }); go('prototype') }}><Lock /> Lock and continue</button>

  return (
    <div className="system">
      <nav className="panel left" aria-label="Design system">
        <h2>Design system</h2>
        {SECTIONS.map((g) => {
          const count = review(system, g).length
          return (
            <button key={g} className="nav" aria-current={section === g} onClick={() => open(g)}>
              <span>{GROUP_LABEL[g]}</span>
              <span className="nav-count">{g === 'roles' ? byCategory(system, system.roles).flatMap(([, list]) => list).length : g === 'palette' ? system.palette.length : `${system[g].length} of ${g === 'type' ? typeLimit(system) : system.limits[g]}`}</span>
              {count ? <TriangleAlert className="warn" aria-label={`${count} to look at`} /> : <Check className="good" aria-label="Consistent" />}
            </button>
          )
        })}
        <button className="nav" aria-current={!group && !component} onClick={() => open('preview')}>Preview</button>
        <h2 className="nav-title">Components</h2>
        {system.components.map((c) => <button key={c.name} className="nav" aria-current={component === c.name} onClick={() => open(`component:${c.name}`)}><span className="clip">{c.name}</span>{c.rules.length > 0 && <span className="nav-count">{c.rules.length} rule{c.rules.length > 1 ? 's' : ''}</span>}</button>)}
        {!system.components.length && <p className="hint">Each component gets its own page here as soon as a design uses it.</p>}
        <div className="lock">
          {system.locked ? (
            <>
              <p>Locked. The AI can only use these values.</p>
              <Next><button className="primary" onClick={() => go('prototype')}>Next: prototype <ArrowRight /></button></Next>
              <button onClick={() => editSystem({ locked: false })}><LockOpen /> Unlock to edit</button>
            </>
          ) : (
            <>
              <Next>{next ? <button className="primary" onClick={() => open(next)}>Next: {next === 'preview' ? 'preview' : GROUP_LABEL[next].toLowerCase()} <ArrowRight /></button> : lock}</Next>
              {blockers.length > 0 && <ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
              {next && lock}
            </>
          )}
        </div>
      </nav>

      {component ? (
        <>
          <main key={section} className="stage"><ComponentPage key={component} name={component} system={system} /></main>
          <aside className="panel right"><ComponentEditor key={component} name={component} system={system} /></aside>
        </>
      ) : (
        <>
          <main key={section} className="stage">
            <header className="stage-head">
              <h1>{group ? GROUP_LABEL[group] : 'Preview'}</h1>
              {group ? <Verdict issues={review(system, group)} group={group} system={system} /> : <p className="verdict">A sample screen drawn with your values. Click around in it.</p>}
            </header>
            {group === 'palette' ? <PaletteView system={system} /> : group === 'roles' ? <RolesView system={system} /> : group === 'type' ? <FontsView system={system} /> : <Visual section={group ?? 'preview'} system={system} />}
          </main>
          <aside className="panel right">
            <fieldset disabled={system.locked}>
              {!group ? <p className="hint">Change a value in any section and come back here to see it on a full screen.</p>
                : group === 'palette' ? <PaletteEditor system={system} /> : group === 'roles' ? <RolesEditor system={system} /> : group === 'type' ? <FontsEditor system={system} />
                  : <ScaleEditor key={group} group={group} system={system} />}
            </fieldset>
          </aside>
        </>
      )}
    </div>
  )
}

function Verdict({ issues, group, system }: { issues: string[]; group: Group; system: System }) {
  const missing = group === 'palette' && issues.some((i) => i.startsWith('There is no'))
  const type = group === 'type' && issues.length ? typeFix(system) : null
  const roles = group === 'roles' && issues.length ? makeReadable(system, system.roles) : system.roles
  const fix = type?.run ?? (group === 'space' && system.space.length > 2 ? () => editSystem({ space: evenSpace(system.space, system.grid) })
    : missing ? fixPalette : roles !== system.roles ? () => editSystem({ roles }) : null)
  const good = {
    type: 'No jump is clearly smaller than the one before it.', space: 'Jumps grow steadily and sit on the grid.', palette: 'Covers everything an interface needs.',
    roles: 'Every text stays readable, also on hover and when pressed.', radius: 'Every corner is distinct.', size: 'Every size sits on the grid.',
  }[group]
  if (!issues.length) return <p className="verdict good"><Check /> {good}</p>
  return (
    <div className="verdict warn">
      <TriangleAlert />
      <ul>{issues.map((i) => <li key={i}>{i}</li>)}</ul>
      {fix && !system.locked && <button onClick={fix}>{type?.label ?? (missing ? 'Add missing' : group === 'roles' ? 'Make readable' : 'Even out')}</button>}
    </div>
  )
}

function Visual({ section, system }: { section: ScaleGroup | 'preview'; system: System }) {
  if (section === 'space') {
    return (
      <Ladder steps={system.space} jumps={spaceJumps(system.space)} caption="Compared to the step before">
        {(t) => <span className="gap-demo"><i /><b style={{ width: `${t.px / 16}rem` }} /><i /></span>}
      </Ladder>
    )
  }
  if (section === 'size') {
    // Large sizes don't fit at full scale, so all bars share one smaller scale.
    const widest = Math.max(...system.size.map((t) => t.px))
    return (
      <Ladder steps={system.size} caption="">
        {(t) => <span className="size-demo" style={{ width: `${(t.px / widest) * 100}%` }} />}
      </Ladder>
    )
  }
  if (section === 'radius') {
    return (
      <Ladder steps={system.radius} caption="">
        {(t) => <span className="radius-demo" style={{ borderRadius: `${t.px / 16}rem` }} />}
      </Ladder>
    )
  }
  if (lockBlockers(system).some((b) => /^(Add|Give|Pick)/.test(b))) return <p className="hint">Add at least one font size, spacing step, fill color and text color to see the preview.</p>
  return <Sample system={system} />
}

function Sample({ system }: { system: System }) {
  const { nodes, look } = useMemo(() => {
    const { nodes, components } = sample(drawn(system))
    return { nodes, look: drawn({ ...system, components }) }
  }, [system])
  const [play, setPlay] = useState(() => start(nodes))
  return <div className="preview"><Tree nodes={nodes} system={look} play={play} onUse={(_, does, text) => setPlay((p) => act(does, p, text))} /></div>
}

function ScaleEditor({ group, system }: { group: ScaleGroup; system: System }) {
  const steps = system[group]
  const save = (list: Step[]) => editSystem({ [group]: [...list].sort((a, b) => a.px - b.px) })
  const add = () => {
    const [a, b] = [steps.at(-2)?.px ?? 0, steps.at(-1)?.px ?? 0]
    save([...steps, { name: freeName(steps, { space: 's', radius: 'corner-', size: 'size-' }[group]), px: Math.max(b + system.grid, 2 * b - a) }])
  }

  return (
    <>
      <section>
        <h2>Limits</h2>
        <LimitRow group={group} system={system} />
        {group !== 'radius' && <Row label="Grid"><NumberField label="Grid" value={system.grid} min={1} max={32} commit={(grid) => editSystem({ grid })} /></Row>}
      </section>
      <section>
        <h2>{GROUP_LABEL[group]}</h2>
        <div className="steps">
          <span>Name</span><span>px</span><span />
          {steps.map((t) => (
            <div key={t.name} className="step">
              <Field label="Name" value={t.name} commit={(v) => rename(group, t.name, v)} />
              <NumberField label={`${t.name} in px`} value={t.px} min={1} max={2000} commit={(px) => save(steps.map((x) => (x.name === t.name ? { ...x, px } : x)))} />
              <RemoveButton group={group} name={t.name} />
            </div>
          ))}
        </div>
        <AddButton group={group} system={system} onClick={add}>Add a step</AddButton>
      </section>
    </>
  )
}
