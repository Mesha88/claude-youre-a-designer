// Everything about a project in words and markup, for the AI and for whoever builds it.
import { renderToStaticMarkup } from 'react-dom/server'
import { byOf, LABELS, type PartId } from './core/architecture.ts'
import { compose, PICTURE } from './core/handoff.ts'
import type { Look } from './core/library.ts'
import { directionText, tokensCss } from './core/taste.ts'
import { drawn, type Drawn } from './core/tokens.ts'
import { byJob, styleList } from './core/tree.ts'
import type { Project, Screen } from './store.ts'
import { Tree } from './ui/Tree.tsx'

/** How every control looks in its states. The design files only show the first one. */
function statesText(s: Drawn) {
  const color = (job: string, words: string) => { const name = byJob(s, job)?.name; return name ? `--color-${name}` : words }
  return `\n## States\n\n${[
    'Hover and pressed: a color with a -hover or -pressed version turns into it. A button without a fill gets --color-FILL on hover, except when its variant is called link.'.replace('--color-FILL', color('bg-neutral', 'a light fill')),
    `Disabled: the text turns ${color('text-disabled', 'faint')} and a fill turns ${color('bg-disabled', 'faint')}. No hover.`,
    'Loading, for buttons: keeps its width, a turning circle takes the place of the icon and the text, and aria-busy is set.',
    `Focus: a 2px ring in ${color('border-brand', 'the brand color')}, 2px away, in any state, for keyboard users only.`,
    'Fingers get at least 44px in height, however small a control looks. A button with only an icon says its label out loud.',
  ].map((x) => `- ${x}`).join('\n')}\n`
}

/** The component pages as text. */
export function componentsText(s: Drawn) {
  const list = s.components
  const looks = (title: string, items: Look[]) => (items.length ? `\n${title}:\n${items.map((l) => `- ${l.name}: ${l.about} ${styleList(l.style).join(', ')}`).join('\n')}\n` : '')
  const lines = (title: string, items: string[]) => (items.length ? `\n${title}:\n${items.map((t) => `- ${t}`).join('\n')}\n` : '')
  return `# Components\n\nTokens are written as property:token. bg, fg and border are colors, px and py are padding.\n${statesText(s)}${list.map((c) =>
    `\n## ${c.name}\n\n${c.about}\n\nLook (${c.kind}): ${styleList(c.style).join(', ') || 'none'}\n${looks('Variants', c.variants)}${looks('Sizes, each for every variant', c.sizes ?? [])}${looks('Parts', c.parts)}${
      lines('Rules', c.rules.map((r) => r.text))}${lines('When to use', c.use)}${lines('When not to use', c.avoid.map((a) => `${a.situation} Use instead: ${a.instead}`))}`).join('')}`
}

/** What gets made, in words: the idea, what to keep in mind, and every feature with its pages. */
export const briefOf = (p: Project) => [
  p.idea, ...p.notes,
  ...p.features.filter((f) => f.pages.length || f.note).map((f) => {
    const pages = f.pages.flatMap((id) => p.screens.find((s) => s.id === id)?.name ?? [])
    return [`${f.name}${pages.length ? `: ${pages.join(', then ')}` : ''}.`, f.note].filter(Boolean).join(' ')
  }),
].filter(Boolean).join('\n')

const designs = (p: Project) => p.screens.filter((s) => s.stage === 'styled')

/** The whole document. written: what the AI wrote. The designs and tokens in it are always the current ones. */
export const documentOf = (p: Project, written: string, done = true) => compose({
  title: p.name, idea: p.idea, notes: p.notes, pages: designs(p), steps: p.plan?.tasks ?? [], files: picturesOf(p).map((f) => f.name),
  parts: (Object.keys(LABELS) as PartId[]).map((id) => [LABELS[id], byOf(p.parts, id)]),
  system: [
    p.direction && `### Direction\n\n${directionText(p.direction)}`,
    `### Tokens\n\n\`\`\`css\n${tokensCss(p.system)}\`\`\``,
    componentsText(drawn(p.system)).replace(/^#/gm, '###'),
  ].filter(Boolean).join('\n\n'),
}, written, done)

/** The pictures the designs use. They go along as files, named like in the document. */
export const picturesOf = (p: Project) => p.refs.filter((r) => designs(p).some((s) => s.nodes.some((n) => n.image === r.id))).map((r) => ({ name: `${r.id}.jpg`, src: r.src }))

/** An agent can't see the pictures of the pages, so it gets the markup of each design. */
export function forAgent(p: Project, text: string): string {
  const system = drawn(p.system), refs = p.refs.map((r) => ({ ...r, src: `${r.id}.jpg` }))
  const markup = (s: Screen) => renderToStaticMarkup(<Tree nodes={s.nodes} system={system} refs={refs} spec />)
    // The shapes of an icon say less than its name, and take up most of the page.
    .replace(/<svg[^>]*class="lucide lucide-([a-z0-9-]+)[^"]*"[^>]*>.*?<\/svg>/g, '<svg data-icon="$1"></svg>').replaceAll('><div', '>\n<div')
  return text.split('\n').map((line) => {
    const id = line.match(PICTURE)?.[1], page = id && designs(p).find((s) => s.id === id)
    return page ? `The design, ${page.width}px wide:\n\n\`\`\`html\n${markup(page)}\n\`\`\`` : line
  }).join('\n')
}
