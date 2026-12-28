import assert from 'node:assert/strict'
import { test } from 'node:test'
import { statesOf } from './core/play.ts'
import type { Node } from './core/tree.ts'
import { placeFeature, placePage, pointsOf, topicsOf } from './features.ts'
import type { Feature, Screen } from './store.ts'

const features: Feature[] = [{ id: 'f', name: 'Book', pages: ['a', 'b'], note: '' }, { id: 'g', name: 'Change', pages: ['b'], note: '' }]
const list = (f: Feature[]) => f.map((x) => `${x.id}:${x.pages.join('')}`).join(' ')

test('a page moves inside a feature, to another one, in and out', () => {
  assert.equal(list(placePage(features, 'a', 'f', 'f', 1)), 'f:ba g:b')
  assert.equal(list(placePage(features, 'a', 'f', 'g', 0)), 'f:b g:ab')
  assert.equal(list(placePage(features, 'b', 'f', 'g', 0)), 'f:a g:b')
  assert.equal(list(placePage(features, 'c', '', 'f', 1)), 'f:acb g:b')
  assert.equal(list(placePage(features, 'b', 'g', '', 0)), 'f:ab g:')
})

test('a feature moves up and down', () => {
  assert.equal(list(placeFeature(features, 'g', 0)), 'g:b f:ab')
  assert.equal(list(placeFeature(features, 'f', 1)), 'g:b f:ab')
})

const page = (id: string, stage: Screen['stage'] = 'wire'): Screen => ({ id, name: id, stage, width: 390, x: 0, y: 0, nodes: [], html: '', from: '' })
const short = (f: Feature[]) => topicsOf({ features: f, screens: [page('a'), page('b'), page('c'), page('A', 'styled')] }).map((t) => `${t.no} ${t.name}: ${t.pages.map((p) => `${p.no} ${p.screen.id}${p.same && ` = ${p.same}`}`).join(', ')}`)

test('pages are numbered inside their feature, and the ones in no feature come last', () => {
  assert.deepEqual(short(features), ['1 Book: 1.0 a, 1.1 b', '2 Change: 2.0 b = 1.1', '3 Other pages: 3.0 c'])
})

test('a feature whose pages are gone still has its number', () => {
  assert.deepEqual(short([{ id: 'e', name: 'Empty', pages: ['gone'], note: '' }, features[0]!]), ['1 Empty: ', '2 Book: 2.0 a, 2.1 b', '3 Other pages: 3.0 c'])
})

test('the build step shows the design of a page as soon as there is one', () => {
  const screens = [page('a'), page('b'), { ...page('A', 'styled'), from: 'a' }, page('old', 'styled')]
  assert.deepEqual(topicsOf({ features: [features[0]!], screens }, true).map((t) => t.pages.map((p) => `${p.page}>${p.screen.id}`).join()), ['a>A,b>b', 'old>old'])
})

const node = (id: string, parent: string, more: Partial<Node> = {}): Node => ({ id, parent, kind: 'box', name: id, text: '', icon: '', goTo: '', note: '', image: '', use: '', does: '', when: '', style: {}, ...more })

test('a design lists what is closed when it opens, by what opens it', () => {
  const nodes = [
    node('root', '', { does: 'set tab next' }), node('next', 'root', { text: 'Next', does: 'set tab next' }), node('past', 'root', { does: 'set tab past' }), node('past-text', 'past', { text: 'Past' }),
    node('more', 'root', { does: 'toggle menu' }), node('coming', 'root', { when: 'tab=next' }), node('gone', 'root', { when: 'tab=past' }), node('gone-2', 'root', { when: 'tab=past' }),
    node('menu', 'root', { when: 'menu=on' }), node('closed', 'root', { when: 'menu!=on' }), node('never', 'root', { when: 'toast=yes' }),
  ]
  assert.deepEqual(statesOf(nodes), [{ at: 'gone', name: 'Past' }, { at: 'menu', name: 'more' }])
})

test('parts that do the same are one point, and the menu is left out', () => {
  const nodes = [
    node('root', '', { note: 'The page' }), node('home', 'root', { goTo: 'Home' }), node('list', 'root'), node('row-1', 'list', { goTo: 'Trip' }), node('row-2', 'list', { goTo: 'Trip' }),
    node('save', 'root', { text: 'Save', note: 'Saves the trip' }), node('plain', 'root'), node('save-2', 'plain', { text: 'Save', note: 'Saves the trip' }),
  ]
  assert.deepEqual(pointsOf(nodes, new Set(['home'])).map((p) => `${p.name} +${p.more} ${p.goTo || p.note}`), ['row-1 +1 Trip', 'Save +1 Saves the trip'])
})
