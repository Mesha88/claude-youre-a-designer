// The order of features and of the pages inside them, and the numbers they have on the blueprint.
import type { Feature, Project, Screen } from './store.ts'

/** same: the number it had before, when it is in several features. */
export interface Spot { screen: Screen; no: string; same: string }
/** id: a feature, or '' for the pages that are in none. */
export interface Topic { id: string; no: number; name: string; note: string; pages: Spot[] }

/** The features one below the other, with their pages counted 1.0, 1.1, 1.2. */
export function topicsOf({ features, screens }: Pick<Project, 'features' | 'screens'>): Topic[] {
  const pages = screens.filter((s) => s.stage === 'wire'), used = new Set(features.flatMap((f) => f.pages))
  const rest = pages.filter((s) => !used.has(s.id)).map((s) => s.id), seen = new Map<string, string>()
  return [...features, ...(rest.length ? [{ id: '', name: 'Other pages', note: '', pages: rest }] : [])].map((f, i) => ({
    id: f.id, no: i + 1, name: f.name, note: f.note,
    pages: f.pages.flatMap((id) => pages.find((s) => s.id === id) ?? []).map((screen, k) => {
      const no = `${i + 1}.${k}`, same = seen.get(screen.id) ?? ''
      if (!same) seen.set(screen.id, no)
      return { screen, no, same }
    }),
  }))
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
