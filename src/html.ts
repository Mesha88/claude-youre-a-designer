// Prototypes are HTML text. These helpers read and change that text through the browser's own parser.
import type { Control } from './core/tree.ts'

/** A form hands out its fields by name before anything else, so a field called "children" hides the children of its form. */
const TAKEN = /^(id|children|parentElement|closest|matches|contains|remove|dataset|classList|textContent)$/

const parse = (html: string) => {
  // The body tag keeps a script that comes first out of the head.
  const { body } = new DOMParser().parseFromString(`<body>${html}`, 'text/html')
  for (const el of body.querySelectorAll('form *')) for (const key of ['name', 'id', 'for']) if (TAKEN.test(el.getAttribute(key) ?? '')) el.setAttribute(key, `${el.getAttribute(key)}-field`)
  return body
}
const USABLE = 'a, button, input, select, textarea, [data-goto], [data-note], [onclick]'

const freeId = (body: HTMLElement, base: string) => {
  let i = 1
  while (body.querySelector(`#${base}-${i}`)) i++
  return `${base}-${i}`
}

/** Everything on the canvas can be clicked and highlighted by its id, groups as much as controls, so every element gets one. */
export function tidy(html: string): string {
  const body = parse(html)
  const seen = new Set<string>()
  for (const el of body.querySelectorAll('[id]')) {
    if (seen.has(el.id)) el.id = freeId(body, el.localName)
    seen.add(el.id)
  }
  for (const el of body.querySelectorAll('*:not(style, option, br, svg *)')) {
    if (!el.id) el.id = freeId(body, /^[a-z][\w-]*$/i.test(el.classList[0] ?? '') ? el.classList[0]! : el.localName)
  }
  return body.innerHTML
}

/** What a person would call it. A card with several lines goes by its first one. */
export const labelOf = (el: Element) =>
  (el.getAttribute('aria-label') || (el.querySelector('h1, h2, h3, h4, p, strong') ?? el).textContent?.replace(/\s+/g, ' ').trim() || el.getAttribute('placeholder') || el.id).slice(0, 60)

export const controlsIn = (html: string): Control[] =>
  [...parse(html).querySelectorAll<HTMLElement>(USABLE)].filter((el) => el.id)
    .map((el) => ({ id: el.id, name: labelOf(el), goTo: el.dataset.goto ?? '', note: el.dataset.note ?? '' }))

/** Everything in the menu of a drawing. Its design has the same parts under the same ids. */
export const menuIn = (html: string) => new Set([...parse(html).querySelectorAll('nav [id]')].map((el) => el.id))

/** Every element that can be picked, in order, with how deep it sits. */
export const layersIn = (html: string) => {
  const depths = new Map<Element, number>()
  return [...parse(html).querySelectorAll('[id]:not(script)')].map((el) => {
    const depth = (depths.get(el.parentElement?.closest('[id]') ?? el) ?? -1) + 1
    depths.set(el, depth)
    return { id: el.id, depth, name: el.childElementCount ? el.id : labelOf(el) }
  })
}

/** One element, for the panel that edits it. */
export function elementIn(html: string, id: string) {
  const el = parse(html).querySelector<HTMLElement>(`#${CSS.escape(id)}`)
  return el && {
    name: el.childElementCount && !el.matches(USABLE) ? el.id : labelOf(el), goTo: el.dataset.goto ?? '', note: el.dataset.note ?? '',
    /** null when it holds other elements, so there is no single text to edit. */
    text: el.childElementCount || el.matches('input, select, textarea') ? null : el.textContent ?? '',
  }
}

export function changeElement(html: string, id: string, change: (el: HTMLElement) => void): string {
  const body = parse(html)
  const el = body.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
  if (el) change(el)
  return body.innerHTML
}

export const setData = (html: string, id: string, key: 'goto' | 'note', value: string) =>
  changeElement(html, id, (el) => { if (value) el.dataset[key] = value; else delete el.dataset[key] })

export const renameGoto = (html: string, from: string, to: string) => {
  const body = parse(html)
  for (const el of body.querySelectorAll<HTMLElement>('[data-goto]')) if (el.dataset.goto === from) el.dataset.goto = to
  return body.innerHTML
}

/** What a running page shows, as a drawing. Only parts the page itself has keep their id, because only those can be picked and changed. */
export function shownAs(now: string, html: string) {
  const [body, source] = [parse(now), parse(html)]
  body.querySelectorAll('script').forEach((el) => el.remove())
  for (const el of body.querySelectorAll('[id]')) if (!source.querySelector(`#${CSS.escape(el.id)}`)) el.removeAttribute('id')
  return body.innerHTML
}

/** The outer HTML of these elements, leaving out any that sit inside another one of them. */
export function outer(html: string, ids: string[]) {
  const body = parse(html)
  const found = ids.map((id) => body.querySelector(`#${CSS.escape(id)}`)).filter((el) => el !== null)
  const top = found.filter((el) => !found.some((o) => o !== el && o.contains(el)))
  return { ids: top.map((el) => el.id), html: top.map((el) => el.outerHTML).join('\n') }
}

/** Completes an element that is still being written with what was there before, so nothing below it disappears meanwhile. */
function blend(old: Element, next: Element) {
  const last = next.lastElementChild
  if (!last) { if (!next.textContent?.trim()) next.append(...old.childNodes); return }
  const was = [...next.children].reverse().map((el) => el.id && [...old.children].find((o) => o.id === el.id)).find((o) => !!o)
  const rest = was ? [...old.children].slice([...old.children].indexOf(was) + 1) : [...old.children]
  if (was && was.id === last.id) blend(was, last)
  next.append(...rest.filter((el) => !el.id || !next.querySelector(`#${CSS.escape(el.id)}`)))
}

/**
 * Puts changed elements in the place of the old ones with the same id. With an area, only what is inside it can change.
 * writing: the answer isn't finished, so its last element is completed from the page. at: what was written last.
 */
export function swap(html: string, answer: string, area: string[] | null, writing = false) {
  const [body, sent] = [parse(html), parse(answer)]
  let last: Element | null = sent.lastElementChild
  while (last?.lastElementChild) last = last.lastElementChild
  const at = last?.closest('[id]')?.id ?? ''
  let [swapped, ignored] = [0, 0]
  let before: Element | null = null
  for (const el of [...sent.children] as HTMLElement[]) {
    const old = el.id ? body.querySelector(`#${CSS.escape(el.id)}`) : null
    const may = !area || el.matches('script') || !!old && area.some((id) => old.closest(`#${CSS.escape(id)}`))
    if (!may) { ignored++; continue }
    swapped++
    if ('remove' in el.dataset) { old?.remove(); continue }
    if (writing && old && !el.nextElementSibling) blend(old, el)
    if (old) old.replaceWith(el)
    else if (before) before.after(el)
    else body.append(el)
    before = el
  }
  return { html: writing ? body.innerHTML : tidy(body.innerHTML), swapped, ignored, at }
}
