// The finished document. It is plain Markdown, so another agent can read it, and here it is shown as a page.
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight, Copy, Download } from 'lucide-react'
import { askForHandoff, askForPlan, handoffOf, planFits } from '../ai.ts'
import { PICTURE } from '../core/handoff.ts'
import { drawn } from '../core/tokens.ts'
import { documentOf, forAgent, picturesOf } from '../spec.tsx'
import { get, say, set, use, type Screen, type State } from '../store.ts'
import { JobBar } from './Composer.tsx'
import { goTo, NeedsAi, Next, useReady } from './parts.tsx'
import { Tree } from './Tree.tsx'

const slug = (title: string) => `doc-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

function Words({ text }: { text: string }) {
  return <>{text.split(/(\*\*.+?\*\*|`.+?`)/).map((part, i) => {
    if (/^\*\*.+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (!/^`.+`$/.test(part)) return part
    return <code key={i}>{part.slice(1, -1)}</code>
  })}</>
}

function Picture({ screen }: { screen: Screen }) {
  const raw = use((s) => s.project.system), refs = use((s) => s.project.refs), system = useMemo(() => drawn(raw), [raw])
  return <div className="paper-page" style={{ '--w': screen.width } as CSSProperties} inert><div><Tree nodes={screen.nodes} system={system} refs={refs} /></div></div>
}

/** Headings, lists, tables, code and pages: exactly what the document uses. */
function Markdown({ text, screens }: { text: string; screens: Screen[] }) {
  const lines = text.split('\n'), out: ReactNode[] = []
  const take = (test: (l: string) => boolean, from: number) => { let to = from; while (to < lines.length && test(lines[to]!)) to++; return lines.slice(from, to) }
  const cells = (line: string) => line.replace(/^\|/, '').replace(/\|\s*$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'))
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!, key = i, page = screens.find((s) => s.id === line.match(PICTURE)?.[1]), head = line.match(/^(#+) (.*)/)
    if (!line.trim()) continue
    if (head) { const Tag = `h${Math.min(head[1]!.length, 4)}` as 'h1'; out.push(<Tag key={key} id={head[1] === '##' ? slug(head[2]!) : undefined}><Words text={head[2]!} /></Tag>) }
    else if (page) out.push(<Picture key={key} screen={page} />)
    else if (line.startsWith('```')) { const code = take((l) => !l.startsWith('```'), i + 1); i += code.length + 1; out.push(<pre key={key}>{code.join('\n')}</pre>) }
    else if (line.startsWith('|')) {
      const [top = [], , ...rows] = take((l) => l.startsWith('|'), i).map(cells); i += rows.length + 1
      out.push(<div key={key} className="paper-table"><table><thead><tr>{top.map((c, n) => <th key={n}><Words text={c} /></th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m}><Words text={c} /></td>)}</tr>)}</tbody></table></div>)
    } else if (/^(-|\d+\.) /.test(line)) {
      const List = line.startsWith('-') ? 'ul' : 'ol', items = take((l) => (List === 'ul' ? /^- / : /^\d+\. /).test(l), i); i += items.length - 1
      out.push(<List key={key} start={parseInt(line) || undefined}>{items.map((l, n) => <li key={n}><Words text={l.replace(/^\S+ /, '')} /></li>)}</List>)
    } else out.push(<p key={key}><Words text={line} /></p>)
  }
  return <>{out}</>
}

/** The way on from the build step: write the document, then hand it over. */
export function NextDocument() {
  const project = use((s) => s.project), open = use((s) => s.tab === 'document'), writing = use((s) => s.job?.kind === 'handoff'), ready = useReady()
  const { handoff } = project, current = useMemo(() => !!handoff && handoff.of === handoffOf(project), [project])
  const copy = () => navigator.clipboard.writeText(forAgent(project, documentOf(project, handoff!.text))).then(() => say(picturesOf(project).length ? 'Copied. The agent also needs the pictures, which come with Download.' : 'Copied. Paste it to the agent that builds it.'), () => say('The browser blocked copying. Download it instead.', true))
  const write = async () => {
    // The document lists the build steps, so they are made first. Meanwhile the person may have gone to another step.
    if (!planFits(get().project) && !await askForPlan(true)) return
    if (get().step === 'build') set({ tab: 'document' })
    void askForHandoff()
  }
  return (
    <Next>
      {open && (current || writing) ? <button className="primary" disabled={writing} onClick={() => void copy()}><Copy /> Copy for an agent</button>
        : current ? <button className="primary" onClick={() => set({ tab: 'document' })}>Next: the document <ArrowRight /></button>
          : <button className="primary" disabled={!ready} onClick={() => void write()}>Next: {handoff ? 'update' : 'write'} document <ArrowRight /></button>}
    </Next>
  )
}

const save = (href: string, name: string) => Object.assign(document.createElement('a'), { href, download: name }).click()

function download() {
  const { project } = get(), url = URL.createObjectURL(new Blob([forAgent(project, documentOf(project, project.handoff!.text))], { type: 'text/markdown' }))
  save(url, `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'}.md`)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  for (const file of picturesOf(project)) save(file.src, file.name)
}

/** The document as far as it is written. */
export function textNow({ project, job }: Pick<State, 'project' | 'job'>) {
  return job?.kind === 'handoff' ? documentOf(project, job.text, false) : project.handoff ? documentOf(project, project.handoff.text) : ''
}

const partsOf = (text: string) => [...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]!)

export const Contents = ({ text }: { text: string }) => <ol className="contents">{partsOf(text).map((title) => <li key={title}><button className="nav" onClick={() => goTo(slug(title))}>{title}</button></li>)}</ol>

export function Paper({ text }: { text: string }) {
  const project = use((s) => s.project), job = use((s) => s.job), { handoff } = project
  const pictures = picturesOf(project).length
  return (
    <>
      <main className="stage">
        {text ? <article className="paper"><Markdown text={text} screens={project.screens} /></article>
          : <div className="empty"><h2>No document yet</h2><p>It holds everything another agent needs to build this.</p></div>}
      </main>
      <aside className="panel right">
        {text && <section>
          <p className="pair"><span>Parts</span><span>{partsOf(text).length}</span></p>
          <p className="pair"><span>Words</span><span>{text.split(/\s+/).filter((w) => /\w/.test(w)).length.toLocaleString('en')}</span></p>
          {pictures > 0 && <p className="pair"><span>Pictures</span><span>{pictures}</span></p>}
          <button className="wide" disabled={!!job || !handoff} onClick={download}><Download /> Download</button>
        </section>}
        <JobBar />
        <section><NeedsAi wide /></section>
      </aside>
    </>
  )
}
