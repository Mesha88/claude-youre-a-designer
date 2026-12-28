import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Component } from './library.ts'
import { resolve } from './library.ts'
import { paint, sizesFor, statesOf, typesOf } from './looks.ts'
import { DEFAULT_SYSTEM, drawn } from './tokens.ts'
import type { Node, Style } from './tree.ts'

const look = (name: string, style: Style) => ({ name, about: '', style })
const button: Component = {
  name: 'button', about: '', use: [], avoid: [], kind: 'button', style: { px: 's4', py: 's2' }, parts: [], rules: [],
  variants: [look('main', { bg: 'bg-brand', fg: 'text-on-brand' }), look('quiet', { fg: 'text' }), look('link', { fg: 'text' })],
  sizes: [look('large', { py: 's3' }), look('small', { py: 's1', size: 'sm' })],
}
const s = drawn({ ...DEFAULT_SYSTEM, components: [button] })
const layer = (use: string, kind: Node['kind'] = 'button') => resolve([{ id: 'a', parent: '', kind, name: '', text: 'Pay', icon: '', goTo: '', note: '', image: '', use, does: '', when: '', style: {} }], s)[0]!

test('a component lists its types and sizes the way people choose them', () => {
  assert.deepEqual(typesOf(button).map((t) => t.name), ['main', 'quiet', 'link'], 'nobody uses a base without colors')
  assert.deepEqual(typesOf({ ...button, style: { bg: 'bg-neutral' } }).map((t) => t.name), ['', 'main', 'quiet', 'link'])
  assert.deepEqual(typesOf({ ...button, variants: [] }).map((t) => t.name), [''])
  assert.deepEqual(typesOf({ ...button, variants: [{ name: 'on', about: '', style: { bg: 'bg-brand' } }] }).map((t) => t.name), ['', 'on'], 'the tabs beside the picked one are the base')
  assert.deepEqual(sizesFor(button, s).map((z) => [z.name, z.label]), [['small', 'small'], ['', 'medium'], ['large', 'large']])
})

test('every state brings its own colors', () => {
  const tokens = (use: string) => (['default', 'hover', 'pressed', 'disabled', 'loading'] as const).map((x) => `${paint(layer(use), s, 'bg', x)?.token ?? '-'} ${paint(layer(use), s, 'fg', x)?.token}`)
  assert.deepEqual(tokens('button/main'), ['bg-brand text-on-brand', 'bg-brand-hover text-on-brand', 'bg-brand-pressed text-on-brand', 'bg-disabled text-disabled', 'bg-brand text-on-brand'])
  assert.deepEqual(tokens('button/quiet'), ['- text', 'bg-neutral text', 'bg-neutral-hover text', '- text-disabled', '- text'], 'without a fill it gets one on hover')
  assert.deepEqual(tokens('button/link@small'), ['- text', '- text', '- text', '- text-disabled', '- text'], 'a link never gets a box')
  assert.deepEqual([layer('button'), layer('', 'input'), layer('', 'box')].map((n) => statesOf(n).length), [5, 3, 1])
})
