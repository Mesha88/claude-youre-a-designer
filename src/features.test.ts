import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeFeature, placePage } from './features.ts'
import type { Feature } from './store.ts'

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
