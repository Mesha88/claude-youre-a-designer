// The document another agent builds from. The AI writes what needs words. What has to be exact is put in by the app, so the AI can't get it wrong.
import type { Task } from './protocol.ts'

/** Every chapter in its order. The AI writes the ones the app doesn't have. */
const CHAPTERS = ['Brief', 'Keep in mind', 'Architecture', 'Design system', 'Pages', 'Data', 'Behavior', 'Build steps', 'Done when', 'Open questions']

export interface Exact {
  title: string; idea: string; notes: string[]
  /** What each part of the architecture is done with. */
  parts: [string, string][]
  system: string
  pages: { id: string; name: string }[]
  steps: Task[]
  /** Names of the pictures that come along. */
  files: string[]
}

/** A line that stands for the design of a page. It is shown as a picture, and an agent gets the markup instead. */
export const PICTURE = /^!\[.*\]\(([\w-]+)\)$/
const picture = (p: { id: string; name: string }) => `![${p.name}](${p.id})`

const READ = `- Read it once from start to end before you write any code.
- Build what is written here and nothing else. If something is missing, or two parts disagree, ask before you decide.
- Work through the build steps in order. A step is finished when its check passes.
- The design of every page is in here as HTML. Match its structure, words, spacing and states. Where a text and a design disagree, the design is right.
- Each design is made for the width it names. When that is wider than a phone, the columns of a grid with up to four go below each other on one. A grid with more, such as the days of a week, stays.
- Use only the variables of the design system, never a color or size of your own. Build every component once and reuse it.
- \`data-component\` names a component, as component/variant@size or component.part. \`data-goto\` names the page an element opens, \`data-note\` says what it does.
- \`data-does\` changes the page: "set KEY VALUE", "toggle KEY" or "filter ID". An element with \`data-when\` only shows while that is true. \`data-place\` is where a dialog, menu or message sits. \`data-icon\` names an icon from Lucide.`

/** The whole document out of what the AI wrote so far. done: whether it is finished. Until then it ends with the chapter that is being written. */
export function compose(x: Exact, written: string, done = true): string {
  const said = new Map(written.split(/^## +/m).slice(1).map((c): [string, string] => { const [title, ...body] = c.split('\n'); return [title!.trim(), body.join('\n').trim()] }))
  const last = done ? CHAPTERS.length : Math.max(-1, ...[...said.keys()].map((t) => CHAPTERS.indexOf(t)))
  const text = (title: string) => said.get(title) ?? ''
  const cell = (t: string) => t.replaceAll('|', '/')

  const left = new Set(x.pages)
  const pages = () => {
    const shown = text('Pages').replace(/^### +(.*)$/gm, (line, name: string) => {
      const page = [...left].find((p) => p.name === name.trim())
      return page && left.delete(page) ? `${line}\n\n${picture(page)}` : line
    })
    // A page the AI left out is still in the document.
    return [shown, ...(last > CHAPTERS.indexOf('Pages') ? [...left].map((p) => `### ${p.name}\n\n${picture(p)}`) : [])].join('\n\n')
  }
  const exact: Record<string, () => string> = {
    // A brief from before the document had one of its own is many lines long. The AI works it into the chapters.
    'Keep in mind': () => x.notes.filter((n) => !n.includes('\n')).map((n) => `- ${n}`).join('\n'),
    Architecture: () => `| Part | Done with |\n|---|---|\n${x.parts.map(([part, by]) => `| ${part} | **${cell(by)}** |`).join('\n')}\n\n${text('Architecture')}`,
    'Design system': () => x.system,
    Pages: pages,
    'Build steps': () => x.steps.map((t, i) => `### ${i + 1}. ${t.title}\n\n${t.detail}`).join('\n\n'),
  }
  const chapters = [...CHAPTERS.slice(0, last + 1), ...[...said.keys()].filter((t) => !CHAPTERS.includes(t))]
    .map((title): [string, string] => [title, (exact[title]?.() ?? text(title)).trim()])
  return [`# ${x.title}: build document`, x.idea, `## How to use this\n\n${READ}${x.files.length ? `\n- The pictures come as separate files: ${x.files.map((f) => `\`${f}\``).join(', ')}.` : ''}`, ...chapters.filter(([title, body]) => body || said.has(title)).map(([title, body]) => `## ${title}\n\n${body}`)]
    .filter(Boolean).join('\n\n')
}

/** A short stand-in for a long text, to see later whether it is still the same. */
export function stamp(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return `${text.length}-${h}`
}
