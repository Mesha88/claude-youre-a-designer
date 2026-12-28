// The order of features and of the pages inside them.
import type { Feature } from './store.ts'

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
