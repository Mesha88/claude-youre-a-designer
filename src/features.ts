// The order of features and of the pages inside them, and the numbers they have on the blueprint.
import type { Node } from './core/tree.ts'
import type { Feature, Project, Screen } from './store.ts'

/** page: its id in the plan. screen: what is shown for it. same: the number it had before, when it is in several features. */
export interface Spot { page: string; screen: Screen; no: string; same: string }
/** id: a feature, or '' for the pages that are in none. */
export interface Topic { id: string; no: number; name: string; note: string; pages: Spot[] }

/** The features one below the other, with their pages counted 1.0, 1.1, 1.2. finished: a page is shown as its design as soon as it has one. */
export function topicsOf({ features, screens }: Pick<Project, 'features' | 'screens'>, finished = false): Topic[] {
  const pages = screens.filter((s) => s.stage === 'wire' || (finished && !screens.some((w) => w.id === s.from))), used = new Set(features.flatMap((f) => f.pages))
  const rest = pages.filter((s) => !used.has(s.id)).map((s) => s.id), seen = new Map<string, string>()
  return [...features, ...(rest.length ? [{ id: '', name: 'Other pages', note: '', pages: rest }] : [])].map((f, i) => ({
    id: f.id, no: i + 1, name: f.name, note: f.note,
    pages: f.pages.flatMap((id) => pages.find((s) => s.id === id) ?? []).map((s, k) => {
      const no = `${i + 1}.${k}`, same = seen.get(s.id) ?? ''
      if (!same) seen.set(s.id, no)
      return { page: s.id, screen: (finished && screens.find((d) => d.stage === 'styled' && d.from === s.id)) || s, no, same }
    }),
  }))
}

/** One thing a part of a page does. more: how many other parts do the same. padded: a button or field, with room around its words. */
export interface Point { id: string; name: string; padded: boolean; more: number; goTo: string; note: string }

/** What the layers of a design do, from top to bottom. menu: the links that are on every page, which are left out. */
export function pointsOf(nodes: Node[], menu: Set<string>): Point[] {
  const out: (Point & { beside: string })[] = []
  for (const { id, parent, kind, text, name, goTo, note } of nodes) {
    if (!parent || !(goTo || note) || menu.has(id)) continue
    // A list has the same button in every row.
    const label = text || name, same = out.find((o) => (o.beside === parent || o.name === label) && o.goTo === goTo && o.note === note)
    if (same) same.more++
    else out.push({ id, name: label, padded: kind === 'button' || kind === 'input', more: 0, goTo, note, beside: parent })
  }
  return out
}

/** Moves a page to a place in the same or another feature. at: counted without the page itself. to '': only takes it out. */
export const placePage = (features: Feature[], page: string, from: string, to: string, at: number): Feature[] =>
  features.map((f) => {
    if (f.id !== from && f.id !== to) return f
    const pages = f.pages.filter((id) => id !== page)
    return { ...f, pages: f.id === to ? pages.toSpliced(at, 0, page) : pages }
  })

/** Moves a feature up or down. at: counted without the feature itself. */
export function placeFeature(features: Feature[], id: string, at: number): Feature[] {
  const one = features.find((f) => f.id === id)
  return one ? features.filter((f) => f !== one).toSpliced(at, 0, one) : features
}
