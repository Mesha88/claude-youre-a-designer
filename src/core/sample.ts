// A hand-written design that adapts to any system. Shown as a sample, never as AI output.
import { contrast, lch } from './color.ts'
import { closestWeight, fontOf, mainFont, type Job } from './fonts.ts'
import type { Component } from './library.ts'
import type { Drawn, Step } from './tokens.ts'
import { byJob, defaults, nearest, pickSize, type Kind, type Node, type Style } from './tree.ts'

export function sample(s: Drawn): { nodes: Node[]; components: Component[] } {
  /** Text that stands out: a size, in the heaviest weight of its font. */
  const strong = (job: Job, px: number) => { const t = pickSize(s, job, px); return { size: t.name, weight: String(fontOf(s, t.font).weights.at(-1)) } }
  const sp = (px: number) => nearest(s.space, px).name
  const of = (steps: Step[], px: number) => (steps.length ? nearest(steps, px).name : undefined)
  const fills = s.colors.filter((c) => c.use.includes('fill'))
  const texts = s.colors.filter((c) => c.use.includes('text'))
  const { bg, fg } = defaults(s)
  const main = byJob(s, 'bg-brand') ?? [...fills].sort((a, b) => contrast(b.hex, bg!.hex) - contrast(a.hex, bg!.hex))[0]!
  const onMain = [...texts].sort((a, b) => contrast(b.hex, main.hex) - contrast(a.hex, main.hex))[0]!.name
  const soft = (byJob(s, 'bg-weak') ?? fills.find((c) => c !== bg && contrast(c.hex, bg!.hex) < 1.5) ?? bg!).name
  const quietFill = byJob(s, 'bg-neutral')?.name ?? soft
  const line = (byJob(s, 'border') ?? s.colors.find((c) => c.use.includes('line')))?.name
  const outline = byJob(s, 'border-strong')?.name ?? line
  const quiet = (byJob(s, 'text-weak') ?? texts.filter((c) => contrast(c.hex, bg!.hex) >= 4.5 && lch(c.hex)[1] < 0.05)
    .sort((a, b) => contrast(a.hex, bg!.hex) - contrast(b.hex, bg!.hex))[0] ?? fg!).name
  const bold = String(mainFont(s).weights.at(-1))
  const radius = of(s.radius, 8)
  const style = (v: Record<string, string | undefined>): Style => Object.fromEntries(Object.entries(v).filter(([, x]) => x))

  const component = (name: string, kind: Kind, about: string, look: Record<string, string | undefined>, rest: Partial<Component> = {}): Component =>
    ({ name, kind, about, style: style(look), use: [], avoid: [], variants: [], parts: [], rules: [], ...rest })
  const components = [
    component('button', 'button', 'Does something on this screen.', { bg: quietFill, fg: fg!.name, px: sp(16), py: sp(8), gap: sp(8), weight: String(closestWeight(mainFont(s).weights, 500)), radius }, {
      use: ['An action next to the main one, such as Cancel.', 'With the main variant: the one thing this screen is for.'],
      avoid: [{ situation: 'It opens another page and changes nothing.', instead: 'A link' }],
      variants: [{ name: 'main', about: 'The one most important action. One per screen.', style: style({ bg: main.name, fg: onMain }) }],
      sizes: [
        { name: 'small', about: 'In a list or a table row.', style: style({ px: sp(12), py: sp(4), gap: sp(4), size: pickSize(s, 'label', 14).name }) },
        { name: 'large', about: 'On its own under a big title, and on phones.', style: style({ px: sp(24), py: sp(12) }) },
      ],
    }),
    component('button-group', 'box', 'Keeps buttons that belong together side by side.', { flow: 'wrap', gap: sp(8), align: 'center' }, { use: ['Two or three actions about the same thing.'] }),
    component('tab', 'button', 'Switches what the page shows without leaving it.', { fg: quiet, px: sp(12), py: sp(8), radius }, {
      use: ['Two to five views of the same thing.'], avoid: [{ situation: 'The views are different places in the app.', instead: 'Navigation' }],
      variants: [{ name: 'on', about: 'The view you are looking at.', style: style({ bg: soft, fg: fg!.name, weight: bold }) }],
    }),
    component('search-field', 'input', 'Narrows down a list while you type.', { w: 'fill', px: sp(16), py: sp(12), gap: sp(8), fg: quiet, border: outline, radius }, { use: ['Lists with more than about ten entries.'] }),
    component('trip-card', 'box', 'One crossing at a glance.', { flow: 'col', bg: (byJob(s, 'bg-card') ?? bg!).name, border: line, px: sp(16), py: sp(16), gap: sp(12), radius }, {
      use: ['Lists where people compare trips.'],
      parts: [
        { name: 'photo', about: 'The harbour or the ship.', style: style({ w: 'fill', radius }) },
        { name: 'route', about: 'From and to. The first thing people look for.', style: style({ ...strong('heading', 20) }) },
        { name: 'detail', about: 'Cabin, seat or car.', style: style({ fg: quiet, size: pickSize(s, 'label', 13).name }) },
      ],
    }),
    component('dialog', 'box', 'Asks for something before people can go on.', { flow: 'col', place: 'center', bg: bg!.name, px: sp(24), py: sp(24), gap: sp(16), w: of(s.size, 360), radius }, {
      use: ['A short task that has to be finished or cancelled.'], avoid: [{ situation: 'Telling people that something worked.', instead: 'A short message at the bottom' }],
    }),
  ]

  const nodes: Node[] = []
  const add = (id: string, parent: string, kind: Kind, look: Record<string, string | undefined>, rest: Partial<Node> = {}) =>
    nodes.push({ id, parent, kind, name: id, text: '', icon: '', goTo: '', note: '', image: '', use: '', does: '', when: '', style: style(look), ...rest })

  add('screen', '', 'box', { flow: 'col', bg: bg!.name, fg: fg!.name, align: 'center' }, { does: 'set tab upcoming' })
  add('top-bar', 'screen', 'box', { flow: 'row', w: 'fill', px: sp(32), py: sp(16), justify: 'between', align: 'center', border: line, edge: line && 'bottom' })
  add('brand', 'top-bar', 'text', { ...strong('heading', 20) }, { text: 'Harbour' })
  add('new-trip', 'top-bar', 'button', {}, { use: 'button/main', text: 'Plan a trip', icon: 'plus', does: 'set dialog new-trip', note: 'Opens the form for a new trip' })
  add('content', 'screen', 'box', { flow: 'col', w: of(s.size, 1120) ?? 'fill', px: sp(32), py: sp(48), gap: sp(32) })
  add('heading', 'content', 'box', { flow: 'col', gap: sp(8) })
  add('title', 'heading', 'text', { ...strong('title', 40) }, { text: 'Your trips' })
  add('subtitle', 'heading', 'text', { fg: quiet }, { text: 'Three crossings booked before the end of March.' })
  add('tabs', 'content', 'box', { flow: 'row', gap: sp(4) })
  add('tab-upcoming', 'tabs', 'button', {}, { use: 'tab', text: 'Upcoming', does: 'set tab upcoming', note: 'Shows booked trips' })
  add('tab-past', 'tabs', 'button', {}, { use: 'tab', text: 'Past', does: 'set tab past', note: 'Shows trips that are over' })
  add('search', 'content', 'input', {}, { use: 'search-field', when: 'tab=upcoming', text: 'Search by port or date', icon: 'search', does: 'filter trips', note: 'Filters the list as you type' })
  add('trips', 'content', 'box', { flow: 'grid-3', gap: sp(24) }, { when: 'tab=upcoming' })
  const trips = [['Split to Ancona', 'Fri 9 Jan, 20:00', 'Cabin for two'], ['Bar to Bari', 'Sat 14 Feb, 22:00', 'Deck seat'], ['Rijeka to Zadar', 'Sun 22 Mar, 08:30', 'Car and one passenger']]
  trips.forEach(([route, when, detail], i) => {
    const id = `trip-${i + 1}`
    add(id, 'trips', 'box', {}, { use: 'trip-card' })
    add(`${id}-photo`, id, 'image', {}, { use: 'trip-card.photo' })
    add(`${id}-text`, id, 'box', { flow: 'col', gap: sp(4) })
    add(`${id}-route`, `${id}-text`, 'text', {}, { use: 'trip-card.route', text: route })
    add(`${id}-when`, `${id}-text`, 'text', {}, { text: when })
    add(`${id}-detail`, `${id}-text`, 'text', {}, { use: 'trip-card.detail', text: detail })
    add(`${id}-actions`, id, 'box', {}, { use: 'button-group' })
    add(`${id}-change`, `${id}-actions`, 'button', {}, { use: 'button', text: 'Change', does: 'set dialog new-trip', note: 'Opens the trip form' })
    add(`${id}-ticket`, `${id}-actions`, 'button', {}, { use: 'button', text: 'Ticket', icon: 'download', note: 'Downloads the ticket' })
  })
  add('past', 'content', 'text', { fg: quiet }, { when: 'tab=past', text: 'No past trips yet. They show up here the day after you travel.' })
  add('new-trip-form', 'screen', 'box', {}, { use: 'dialog', when: 'dialog=new-trip' })
  add('form-title', 'new-trip-form', 'text', { ...strong('heading', 20) }, { text: 'Plan a trip' })
  add('form-from', 'new-trip-form', 'input', {}, { use: 'search-field', text: 'Leaving from', icon: 'map-pin', note: 'The port the trip starts in' })
  add('form-to', 'new-trip-form', 'input', {}, { use: 'search-field', text: 'Going to', icon: 'map-pin', note: 'The port the trip ends in' })
  add('form-actions', 'new-trip-form', 'box', { justify: 'end' }, { use: 'button-group' })
  add('form-cancel', 'form-actions', 'button', {}, { use: 'button', text: 'Cancel', does: 'set dialog', note: 'Closes the form' })
  add('form-save', 'form-actions', 'button', {}, { use: 'button/main', text: 'Save trip', does: 'set dialog', note: 'Saves the trip and closes the form' })
  return { nodes, components }
}
