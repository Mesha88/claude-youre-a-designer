// Run with: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrowsOf, type Stop } from './flow.ts'

const page = (i: number, name: string, ...exits: [id: string, goTo: string, menu?: boolean][]): Stop => ({
  id: name, name, x: i * 600, y: 0, w: 400, h: 800,
  exits: exits.map(([id, goTo, menu = false], k) => ({ id, name: id, goTo, menu, box: { x: i * 600 + 20, y: 100 + k * 100, w: 100, h: 40 } })),
})
const short = (pages: Stop[]) => arrowsOf(pages).map((a) => `${a.from} ${a.way} ${a.to} ${a.el}`.trim())

test('arrows follow the links between the pages of a feature', () => {
  assert.deepEqual(short([page(0, 'A', ['go', 'B'], ['skip', 'C']), page(1, 'B', ['back', 'A'], ['on', 'C']), page(2, 'C', ['close', 'A'], ['out', 'Elsewhere'])]),
    ['A next B go', 'A over C skip', 'B back A back', 'B next C on', 'C over A close'])
})
test('a menu only counts when nothing else leads on', () => {
  assert.deepEqual(short([page(0, 'A', ['go', 'B'], ['tab', 'B', true]), page(1, 'B', ['tab', 'C', true], ['home', 'A', true]), page(2, 'C')]), ['A next B go', 'B next C tab'])
})
test('the picked part always shows its arrow', () => {
  const pages = [page(0, 'A', ['now', 'B'], ['later', 'B'], ['tab', 'C', true]), page(1, 'B'), page(2, 'C')]
  pages[0]!.exits[1]!.twin = true
  const from = (id?: string) => arrowsOf(pages, id ? { screen: 'A', id } : undefined).filter((a) => a.from === 'A').map((a) => a.el)
  assert.deepEqual([from(), from('later'), from('tab')], [['now'], ['now', 'later'], ['now', 'tab']])
})
test('a page nothing leads on from says so', () => {
  assert.deepEqual(short([page(0, 'A'), page(1, 'B', ['self', 'B'])]), ['A missing B'])
})
test('labels sit between the pages', () => {
  const [a] = arrowsOf([page(0, 'A', ['go', 'B']), page(1, 'B')])
  assert.equal(a!.label![0], 500)
  assert.ok(a!.label![1] > 100 && a!.label![1] < 500)
  assert.deepEqual(arrowsOf([page(0, 'A', ['go', 'B'], ['too', 'B']), page(1, 'B')]).map((x) => !!x.label), [true, false])
})
