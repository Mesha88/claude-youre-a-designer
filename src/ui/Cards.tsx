// What the project gets built with, as cards. Four parts to pick, and the services it needs. What a service is done with follows from the backend.
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { AppWindow, Check, CircleSlash, Cloud, CreditCard, Database, GitBranch, Image, KeyRound, Mail, PenLine, Server, type LucideIcon } from 'lucide-react'
import { choose, INCLUDED, LABELS, nameOf, NONE, offers, optional, SERVICES, slots, START, WITH, type PartId, type Parts } from '../core/architecture.ts'
import { drawn, type System } from '../core/tokens.ts'
import { edit, use, type Screen } from '../store.ts'
import { Field } from './controls.tsx'
import { goTo } from './parts.tsx'
import { Colored, Logo, STACKS, type Words } from './stacks.tsx'
import { Tree } from './Tree.tsx'

const ICONS: Record<PartId, LucideIcon> = { code: GitBranch, hosting: Cloud, frontend: AppWindow, backend: Server, data: Database, files: Image, email: Mail, payments: CreditCard, accounts: KeyRound }
const ALWAYS: PartId[] = ['frontend', 'backend', 'hosting', 'code']
const pick = (id: PartId, name: string) => edit((p) => ({ ...p, parts: choose(p.parts, id, name) }))

export const Cards = ({ parts, page }: { parts: Parts; page: Screen }) => (
  <>
    {ALWAYS.map((id) => <Kind key={id} id={id} parts={parts}>{id === 'frontend' && <InCode name={parts.frontend} page={page} />}</Kind>)}
    <section id="part-services" className="kind">
      <h2>Services</h2>
      <div className="stacks five">
        {SERVICES.map((id) => { const Icon = ICONS[id], on = parts[id] !== NONE; return <button key={id} aria-pressed={on} onClick={() => pick(id, on ? NONE : offers(parts, id)[0]!)}><Icon /><strong>{LABELS[id]}</strong>{on && <><span>{nameOf(parts, id)}</span><Check className="on" /></>}</button> })}
      </div>
    </section>
  </>
)

function Kind({ id, parts, children }: { id: PartId; parts: Parts; children?: ReactNode }) {
  const now = parts[id], list = offers(parts, id), all = slots(parts, id)
  const typed = now !== NONE && !list.includes(now) ? now : ''
  /** A name that has a card picks that card, and the field gets empty again. */
  const own = (text: string) => {
    const words = text.trim(), name = list.find((n) => n.toLowerCase() === words.toLowerCase()) ?? words
    if (!name || name === now || [NONE, 'not needed'].includes(name.toLowerCase())) return false
    pick(id, name)
    return !list.includes(name)
  }
  return (
    <section id={`part-${id}`} className="kind">
      <h2>{LABELS[id]}</h2>
      <div className="stacks">
        {all.map((name) => {
          const has = INCLUDED[name]
          return (
            <button key={name} aria-pressed={name === now} disabled={!list.includes(name)} onClick={() => pick(id, name)}>
              <Logo name={name} /><strong>{name}</strong>
              {id === 'frontend' ? <span>{WITH[name]}</span>
                : id === 'backend' && has && <span>{SERVICES.filter((s) => has[s]).map((s) => { const Has = ICONS[s]; return <Has key={s} aria-label={LABELS[s]} /> })}</span>}
            </button>
          )
        })}
        {id === 'backend' && <button className="without" aria-pressed={now === NONE} disabled={!optional(parts, id)} onClick={() => pick(id, NONE)}><CircleSlash /><strong>Not needed</strong></button>}
        {/* The extra card a part gets with Shopify takes this place, so the row stays as long as it was. */}
        {(all.length === slots(START, id).length || typed) && <label data-on={!!typed}><PenLine /><Field disabled={list.length === 1} label={`Another choice for ${LABELS[id].toLowerCase()}`} placeholder="Something else" value={typed} commit={own} /></label>}
      </div>
      {children}
    </section>
  )
}

/** Everything that is picked, in one short list. A click goes to its cards. */
export const Picked = ({ parts }: { parts: Parts }) => (
  <div className="picked-parts">
    {[...ALWAYS, ...SERVICES.filter((id) => parts[id] !== NONE)].map((id) => {
      const Icon = parts[id] === NONE ? CircleSlash : ICONS[id]
      return <button key={id} className="nav" onClick={() => goTo(`part-${ALWAYS.includes(id) ? id : 'services'}`)}>{parts[id] && parts[id] !== NONE ? <Logo name={parts[id]} /> : <Icon />}<span className="clip">{nameOf(parts, id)}</span><small>{LABELS[id]}</small></button>
    })}
  </div>
)

const short = (t: string) => (t.length > 36 ? `${t.slice(0, 35).trimEnd()}…` : t)

/** The biggest text on the page, the first line of running text and the first button. */
function wordsOf(page: Screen, system: System): Words {
  const texts = page.nodes.filter((n) => n.kind === 'text' && n.text && !n.use), px = new Map(system.type.map((t) => [t.name, t.px]))
  const size = (n: (typeof texts)[number]) => px.get(n.style.size ?? '') ?? 0
  const title = texts.reduce((a, b) => (size(b) > size(a) ? b : a), texts[0]!)
  return {
    title: short(title?.text ?? page.name), text: short(texts.find((n) => n !== title && n.text.length > 24)?.text ?? ''),
    button: short(page.nodes.find((n) => /^button\b/.test(n.use) && n.text)?.text ?? 'Go on'),
  }
}

/** The first page next to its code. Always the same size: code that isn't known yet is drawn as bars. */
function InCode({ name, page }: { name: string; page: Screen }) {
  const raw = use((s) => s.project.system), refs = use((s) => s.project.refs), system = useMemo(() => drawn(raw), [raw])
  const stack = STACKS.find((s) => s.name === name)
  const lines = (stack ?? STACKS[0]!).code(wordsOf(page, raw)).split('\n')
  return (
    <div className="in-code">
      <div className="in-code-page" inert><div style={{ '--w': page.width, background: system.base } as CSSProperties}><div><Tree nodes={page.nodes} system={system} refs={refs} /></div></div></div>
      <figure>
        <figcaption>{stack?.file ?? (name || '\u00a0')}</figcaption>
        <pre key={stack?.name}><code>{lines.map((line, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{stack ? <Colored line={line} /> : line && <b style={{ marginLeft: `${line.search(/\S/)}ch`, width: `${line.trim().length}ch` }} />}{'\n'}</span>)}</code></pre>
      </figure>
    </div>
  )
}
