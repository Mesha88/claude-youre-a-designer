// Small pieces of an interface that show where a semantic color is used, drawn with whatever system they are given.
import { contrast } from './color.ts'
import { mainFont } from './fonts.ts'
import type { Color } from './roles.ts'
import type { Drawn } from './tokens.ts'
import { byJob, nearest, pickSize, type IconName, type Kind, type Node, type Style } from './tree.ts'

type Status = 'success' | 'warning' | 'danger' | 'info'
const MESSAGE: Record<Status, [icon: IconName, text: string]> = {
  success: ['check', 'Trip booked.'], warning: ['warning', 'Two seats left.'], danger: ['x', 'Payment failed.'], info: ['info', 'Boards at 19:00.'],
}
const status = (x: Status) => ({ [`bg-${x}-weak`]: `message-${x}`, [`text-${x}`]: `note-${x}`, [`bg-${x}`]: `bar-${x}`, [`border-${x}`]: `edge-${x}` })

/** The piece of an interface that shows each job. */
const USED_IN: Record<string, string> = {
  ...status('success'), ...status('warning'), ...status('info'), ...status('danger'),
  page: 'sentence', 'bg-card': 'card', 'bg-weak': 'soft', 'bg-dark': 'dark',
  text: 'title', 'text-weak': 'detail', 'text-disabled': 'off', 'text-brand': 'link',
  'text-on-brand': 'main', 'text-on-danger': 'delete', 'text-on-dark': 'dark',
  'bg-brand': 'main', 'bg-brand-weak': 'picked', 'bg-neutral': 'quiet', 'bg-disabled': 'off', 'bg-danger': 'delete',
  border: 'card', 'border-strong': 'search', 'border-brand': 'typing', 'border-danger': 'wrong',
}

/** One piece of an interface that uses this color. */
export function exampleNodes(color: Pick<Color, 'name' | 'job' | 'group' | 'use' | 'hex'>, s: Drawn): Node[] {
  const sp = (px: number) => nearest(s.space, px).name
  const small = pickSize(s, 'label', 13).name
  const c = (job: string) => byJob(s, job)?.name
  const bold = String(mainFont(s).weights.at(-1))
  const [radius, round] = [8, 999].map((px) => (s.radius.length ? nearest(s.radius, px).name : undefined))
  const out: Node[] = []
  const add = (id: string, parent: string, kind: Kind, style: Record<string, string | undefined>, rest: Partial<Node> = {}) => {
    out.push({
      id, parent, kind, name: id, text: '', icon: '', goTo: '', note: '', image: '', use: '', does: '', when: '', ...rest,
      style: Object.fromEntries(Object.entries(style).filter(([, v]) => v)) as Style,
    })
  }
  const control = { px: sp(16), py: sp(8), gap: sp(8), radius }
  const field = { ...control, w: 'fill', fg: c('text') }
  const item = { ...control, w: 'fill', flow: 'row' }
  /** The label for a fill: the one made for it, or the one that is easiest to read on it. */
  const best = (use: 'fill' | 'text', on: string) => s.colors.filter((x) => x.use.includes(use)).sort((a, b) => contrast(b.hex, on) - contrast(a.hex, on))[0]?.name
  const solid = (job: string, label: string) => { const bg = byJob(s, job); return { bg: bg?.name, fg: c(label) ?? (bg && best('text', bg.hex)), weight: bold } }

  const pieces: Record<string, () => void> = {
    title: () => add('title', 'root', 'text', { fg: c('text'), weight: bold }, { text: 'Split to Ancona' }),
    detail: () => add('detail', 'root', 'text', { fg: c('text-weak') }, { text: 'Friday, cabin for two' }),
    sentence: () => add('sentence', 'root', 'text', { fg: c('text') }, { text: 'The ferry leaves at 19:00.' }),
    main: () => add('main', 'root', 'button', { ...control, ...solid('bg-brand', 'text-on-brand') }, { text: 'Book trip' }),
    quiet: () => add('quiet', 'root', 'button', { ...control, ...solid('bg-neutral', 'text') }, { text: 'Cancel' }),
    off: () => add('off', 'root', 'button', { ...control, bg: c('bg-disabled') ?? c('bg-weak'), fg: c('text-disabled') ?? c('text-weak'), weight: bold }, { text: 'Sold out' }),
    delete: () => add('delete', 'root', 'button', { ...control, ...solid('bg-danger', 'text-on-danger') }, { text: 'Delete trip' }),
    soft: () => add('soft', 'root', 'box', { ...item, bg: c('bg-weak'), fg: c('text') }, { text: 'Free to cancel until Friday.' }),
    dark: () => add('dark', 'root', 'box', { ...item, w: 'hug', ...solid('bg-dark', 'text-on-dark') }, { text: 'Copied to clipboard' }),
    picked: () => add('picked', 'root', 'box', { ...item, align: 'center', bg: c('bg-brand-weak'), fg: c('text-brand') ?? c('text'), weight: bold }, { text: 'Trips', icon: 'calendar', goTo: 'trips' }),
    link: () => add('link', 'root', 'text', { fg: c('text-brand'), weight: bold }, { text: 'Read the rules', goTo: 'rules' }),
    search: () => add('search', 'root', 'input', { ...field, border: c('border-strong'), fg: c('text-weak') }, { text: 'Search trips', icon: 'search' }),
    typing: () => add('typing', 'root', 'input', { ...field, border: c('border-brand') }, { text: 'Split' }),
    wrong: () => add('wrong', 'root', 'input', { ...field, border: c('border-danger') }, { text: '31 February' }),
    card: () => {
      add('card', 'root', 'box', { flow: 'col', w: 'fill', gap: sp(4), px: sp(12), py: sp(12), radius, bg: c('bg-card'), border: c('border') }, { goTo: 'trip' })
      add('card-title', 'card', 'text', { fg: c('text'), weight: bold }, { text: 'Split to Ancona' })
      add('card-detail', 'card', 'text', { fg: c('text-weak'), size: small }, { text: 'Friday' })
    },
  }
  for (const [part, [icon, text]] of Object.entries(MESSAGE)) {
    const look = { bg: c(`bg-${part}-weak`), fg: c(`text-${part}`) ?? c('text') }
    pieces[`message-${part}`] = () => add(`message-${part}`, 'root', 'box', { ...item, align: 'center', ...look }, { text, icon })
    pieces[`edge-${part}`] = () => add(`edge-${part}`, 'root', 'box', { ...item, align: 'center', ...look, border: c(`border-${part}`) }, { text, icon })
    pieces[`note-${part}`] = () => add(`note-${part}`, 'root', 'box', { flow: 'row', w: 'hug', align: 'center', gap: sp(4), fg: look.fg }, { text, icon })
    pieces[`bar-${part}`] = () => {
      add(`bar-${part}`, 'root', 'box', { w: 'fill', flow: 'grid-2', radius: round, bg: c('bg-weak') })
      add(`done-${part}`, `bar-${part}`, 'box', { py: sp(4), radius: round, bg: c(`bg-${part}`) })
    }
  }

  add('root', '', 'box', { flow: 'col', align: 'center', justify: 'center', bg: c('page'), fg: c('text'), px: sp(16), py: sp(16), h: 'fill' })
  if (USED_IN[color.job]) { pieces[USED_IN[color.job]](); return out }

  // The user's own color has no job, so its category and what it is used for decide what it is shown on.
  const button = ['Brand', 'Neutral', 'Danger'].includes(color.group ?? '')
  if (color.use.includes('fill')) add('own-fill', 'root', button ? 'button' : 'box', { ...control, w: button ? 'hug' : 'fill', flow: 'row', bg: color.name, fg: best('text', color.hex), weight: button ? bold : undefined }, { text: button ? 'Button' : 'Text on it' })
  else if (color.use.includes('text')) add('own-text', 'root', 'text', { fg: color.name, bg: best('fill', color.hex), px: sp(8), py: sp(4), radius }, { text: 'Split to Ancona' })
  else if (color.use.includes('line')) add('own-line', 'root', 'box', { ...item, border: color.name }, { text: 'Two adults' })
  return out
}
