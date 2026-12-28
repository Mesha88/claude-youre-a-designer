import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chartOf } from './choose.ts'

const asks = (types: string[], sizes: string[] = ['']) => chartOf(types, sizes)?.steps.map((x) => x.ask ?? x.type ?? `@${x.size}`)

test('the questions end at types and sizes the system has, and only ask what has two answers', () => {
  assert.deepEqual(asks(['', 'main']), ['The main step?', 'main', ''])
  assert.deepEqual(asks(['', 'link']), ['What does it do?', '', 'link'], 'without a main button the base is the main one')
  assert.deepEqual(asks(['primary', 'secondary', 'tertiary', 'danger'], ['small', '', 'large']), [
    'What does it do?', 'The main step?', 'primary', 'secondary', 'tertiary', 'Can it be undone?', 'tertiary', 'danger', 'Where does it sit?', '@small', '@', '@large',
  ])
  assert.deepEqual([asks(['']), asks(['on', 'off']), asks(['main', 'x'])], [undefined, undefined, undefined], 'nothing to choose between')
  assert.deepEqual(chartOf(['', 'main', 'promo'], ['small', '', 'x-large'])!.left, { types: ['promo'], sizes: ['x-large'] })
  assert.deepEqual(chartOf(['', 'main'], ['', 'x-large'])!.left.sizes, ['', 'x-large'], 'too few sizes to ask about')
})

test('every step has a place of its own on the chart and a way to it', () => {
  const chart = chartOf(['', 'main', 'ghost', 'link', 'danger'], ['small', '', 'large'])!
  for (const [i, a] of chart.steps.entries()) {
    assert.ok(a.x > 3 && a.x < chart.width - 3 && a.y > 3 && a.y < chart.height - 3, `${a.ask ?? a.type}`)
    assert.ok(!i || chart.ways.some((w) => w.to === a && w.from.y < a.y))
    for (const b of chart.steps.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= 7.5 || Math.abs(a.y - b.y) >= 9, `${a.ask ?? a.type} and ${b.ask ?? b.type}`)
  }
  assert.match(chart.says, /^What does it do\? Moves you on The main step\? Yes: main\./)
})
