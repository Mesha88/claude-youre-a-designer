// Where the arrows of a flow run. Everything is in canvas units, with the pages in a row from left to right.
import type { Rect } from './store.ts'

export interface Exit { id: string; name: string; goTo: string; menu: boolean; /** Another part like it opens the same page. */ twin?: boolean; box: Rect }
export interface Stop extends Rect { id: string; name: string; exits: Exit[] }
/** label: only on the first of several arrows to the same page, so they don't cover each other. next: to the page beside it. back: to the page before it. over: past other pages. missing: nothing opens the next page yet. */
export interface Arrow { from: string; el: string; name: string; to: string; way: 'next' | 'back' | 'over' | 'missing'; d: string; start: [number, number]; label: [number, number] | null }

const curve = ([x, y]: [number, number], [tx, ty]: [number, number]) => {
  const bend = Math.sign(tx - x || 1) * Math.max(80, Math.abs(tx - x) / 2)
  return `M${x} ${y}C${x + bend} ${y} ${tx - bend} ${ty} ${tx} ${ty}`
}

/** Straight lines with round corners. */
function bent(points: [number, number][], round = 32) {
  const near = ([x, y]: [number, number], [tx, ty]: [number, number]) => {
    const long = Math.hypot(tx - x, ty - y) || 1, by = Math.min(round, long / 2)
    return `${x + ((tx - x) * by) / long} ${y + ((ty - y) * by) / long}`
  }
  return points.map((p, i) => (!i ? `M${p[0]} ${p[1]}` : i === points.length - 1 ? `L${p[0]} ${p[1]}` : `L${near(p, points[i - 1]!)}Q${p[0]} ${p[1]} ${near(p, points[i + 1]!)}`)).join('')
}

/** picked: a part that always shows its arrow. */
export function arrowsOf(pages: Stop[], picked?: { screen: string; id: string }): Arrow[] {
  let lane = 0
  return pages.flatMap((page, i) => {
    const next = pages[i + 1]
    // The menu links every page to every other one. It only counts when nothing else leads on.
    const own = page.exits.filter((e) => (!e.menu && !e.twin) || (page.id === picked?.screen && e.id === picked.id))
    const exits = next && !own.some((e) => e.goTo === next.name) ? [...own, ...page.exits.filter((e) => e.menu && e.goTo === next.name).slice(0, 1)] : own
    const out = exits.flatMap((e): Arrow[] => {
      const j = pages.findIndex((p) => p.name === e.goTo), to = pages[j]
      if (!to || j === i) return []
      const { x, y, w, h } = e.box, mid = y + h / 2
      const base = { from: page.id, el: e.id, name: e.name, to: to.id, label: null }
      if (j === i + 1) {
        const start: [number, number] = [x + w, mid], end: [number, number] = [to.x, Math.min(to.y + to.h * 0.6, Math.max(to.y + to.h * 0.25, mid))]
        const middle = (page.x + page.w + to.x) / 2
        return [{ ...base, way: 'next', d: curve(start, end), start, label: exits.find((x) => x.goTo === e.goTo) === e ? [middle, onCurve(start, end, middle)] : null }]
      }
      if (j === i - 1) {
        // Straight back, unless that would end where an arrow to this page starts.
        const near = to.exits.find((o) => o.goTo === page.name && Math.abs(o.box.y + o.box.h / 2 - mid) < 60)
        const end: [number, number] = [to.x + to.w, near ? near.box.y + near.box.h / 2 + 90 : mid]
        return [{ ...base, way: 'back', d: near ? curve([x, mid], end) : `M${x} ${mid}L${end[0]} ${mid}`, start: [x, mid] }]
      }
      const right = x + w / 2 > page.x + page.w / 2, side = right ? x + w : x, turn = right ? page.x + page.w + 48 : page.x - 48
      // Below the pages, because above them are their names. There is room for four, more than that share them.
      const low = Math.max(...pages.map((p) => p.y + p.h)) + 130 + 24 * (lane++ % 4)
      return [{ ...base, way: 'over', d: bent([[side, mid], [turn, mid], [turn, low], [to.x + to.w / 2, low], [to.x + to.w / 2, to.y + to.h]]), start: [side, mid] }]
    })
    if (!next || out.some((a) => a.way === 'next')) return out
    const y = page.y + page.h * 0.42
    return [...out, { from: page.id, el: '', name: 'Not linked yet', to: next.id, way: 'missing', d: `M${page.x + page.w} ${y}L${next.x} ${y}`, start: [page.x + page.w, y], label: [(page.x + page.w + next.x) / 2, y] }]
  })
}

/** How high the curve is at this x. */
function onCurve([x, y]: [number, number], [tx, ty]: [number, number], at: number) {
  const bend = Math.max(80, (tx - x) / 2)
  const point = (t: number, a: number, b: number, c: number, d: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d
  let [low, high] = [0, 1]
  for (let i = 0; i < 20; i++) { const t = (low + high) / 2; if (point(t, x, x + bend, tx - bend, tx) < at) low = t; else high = t }
  return point(low, y, y, ty, ty)
}
