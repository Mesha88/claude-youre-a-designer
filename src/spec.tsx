// The finished design as files the coding step works from.
import { renderToStaticMarkup } from 'react-dom/server'
import type { Look } from './core/library.ts'
import type { SpecFile } from './core/protocol.ts'
import { directionText, tokensCss } from './core/taste.ts'
import { drawn, rem, type Drawn } from './core/tokens.ts'
import { byJob, styleList } from './core/tree.ts'
import { wirePage } from './core/wire.ts'
import type { Project } from './store.ts'
import { Tree } from './ui/Tree.tsx'

const fileName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'screen'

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

/** What gets made, in words: the brief, and every feature with its pages. */
export const briefOf = (p: Project) => [
  p.brief || p.idea,
  ...p.features.filter((f) => f.pages.length || f.note).map((f) => {
    const pages = f.pages.flatMap((id) => p.screens.find((s) => s.id === id)?.name ?? [])
    return [`${f.name}${pages.length ? `: ${pages.join(', then ')}` : ''}.`, f.note].filter(Boolean).join(' ')
  }),
].filter(Boolean).join('\n')

export function makeSpec(p: Project): SpecFile[] {
  const system = drawn(p.system)
  const styled = p.screens.filter((s) => s.stage === 'styled')
  const used = p.refs.filter((r) => styled.some((s) => s.nodes.some((n) => n.image === r.id)))
  const pictures = p.refs.map((r) => ({ ...r, src: `../images/${r.id}.jpg` }))
  const seen = new Set<string>()
  const free = (folder: string, name: string) => {
    let file = `design/${folder}/${fileName(name)}.html`
    for (let i = 2; seen.has(file); i++) file = `design/${folder}/${fileName(name)}-${i}.html`
    seen.add(file)
    return file
  }
  return [
    { path: 'design/tokens.css', text: tokensCss(p.system) },
    ...(p.system.components.length ? [{ path: 'design/components.md', text: componentsText(system) }] : []),
    ...(p.brief ? [{ path: 'design/brief.md', text: p.brief }] : []),
    ...(p.direction ? [{ path: 'design/taste.md', text: directionText(p.direction) }] : []),
    ...styled.map((s) => ({
      path: free('screens', s.name),
      text: `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${s.name.replace(/[<&]/g, '')}</title><link rel="stylesheet" href="../tokens.css"><style>body { margin: 0; } *, ::before, ::after { box-sizing: border-box; }</style></head>\n<body style="width: ${rem(s.width)}; margin-inline: auto">\n${
        renderToStaticMarkup(<Tree nodes={s.nodes} system={system} refs={pictures} spec />)}\n</body>\n</html>\n`,
    })),
    ...p.screens.filter((s) => s.stage === 'wire').map((s) => ({ path: free('prototype', s.name), text: wirePage(p.system, s.html) })),
    ...used.map((r) => ({ path: `design/images/${r.id}.jpg`, text: r.src.slice(r.src.indexOf(',') + 1), binary: true })),
  ]
}
