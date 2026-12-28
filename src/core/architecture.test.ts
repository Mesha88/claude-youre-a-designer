// Run with: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { choose, chooseAll, covered, nameOf, NONE, offers, partsText, pickProblems, slots, START, startWith } from './architecture.ts'

test('a backend brings its own services along, and what it does not have gets something else', () => {
  const shop = choose(START, 'backend', 'Shopify')
  assert.deepEqual([shop.data, shop.files, shop.email, shop.accounts, shop.payments], ['Shopify', 'Shopify', 'Shopify', 'Shopify', NONE])
  assert.equal(nameOf(shop, 'accounts'), 'Customer accounts')
  const own = choose(shop, 'backend', 'Node.js')
  assert.deepEqual([own.data, own.files, own.accounts], ['Postgres', 'Cloudinary', 'Clerk'])
  assert.ok(!covered(own, 'data'))
})
test('without a backend, what came with it is not needed either', () => {
  const none = choose(START, 'backend', NONE)
  assert.deepEqual([none.data, none.accounts, none.email], [NONE, NONE, 'Resend'])
  const back = choose(none, 'backend', 'Firebase'), own = choose(none, 'backend', 'Node.js')
  assert.deepEqual([back.data, back.files, back.accounts, back.payments], ['Firebase', 'Firebase', 'Firebase', NONE], 'a new backend brings them back')
  assert.deepEqual([own.data, own.files, own.accounts], ['Postgres', 'Cloudinary', 'Clerk'])
})
test('a Shopify storefront comes with its backend and hosting, and leaving it gives another host', () => {
  const shop = choose(START, 'frontend', 'Shopify')
  assert.deepEqual([shop.backend, shop.hosting], ['Shopify', 'Shopify'])
  assert.deepEqual(offers(shop, 'backend'), ['Shopify'])
  assert.equal(choose(shop, 'frontend', 'Vue').hosting, 'Vercel')
})
test('something typed in by hand stays', () => {
  assert.equal(choose(choose(START, 'hosting', 'Our own server'), 'frontend', 'Shopify').hosting, 'Our own server')
})
test('the AI changes parts the way a person does', () => {
  const next = chooseAll(START, [{ part: 'data', use: 'postgres' }, { part: 'backend', use: 'node.js' }, { part: 'payments', use: 'Not needed' }])
  assert.deepEqual([next.backend, next.data, next.accounts, next.payments], ['Node.js', 'Postgres', 'Clerk', NONE], 'the backend first, whatever the order')
  assert.equal(chooseAll(START, [{ part: 'code', use: 'github' }]), START, 'nothing to undo when it stays the same')
  assert.deepEqual(pickProblems(START, [{ part: 'backend', use: 'none' }, { part: 'email', use: 'Our own mail server' }]), [])
  assert.equal(pickProblems(START, [{ part: 'frontend', use: 'none' }]).length, 1)
  assert.equal(pickProblems(START, [{ part: 'frontend', use: 'Shopify' }, { part: 'backend', use: 'Firebase' }]).length, 1)
})
test('no card goes away when something else is picked', () => {
  for (const id of ['frontend', 'backend', 'code'] as const) assert.deepEqual(slots(choose(START, 'frontend', 'Shopify'), id), slots(START, id))
})
test('the one line of older projects becomes a whole architecture', () => {
  const old = startWith('Vite, Vue and TypeScript')
  assert.deepEqual([old.frontend, old.backend, old.data, old.email], ['Vite, Vue and TypeScript', NONE, NONE, NONE], 'nothing they never picked')
  assert.equal(startWith('Laravel with Livewire').frontend, 'Laravel with Livewire')
  assert.equal(startWith(''), START)
  assert.match(partsText(startWith('SvelteKit')), /^Frontend: Svelte with SvelteKit$/m)
  assert.match(partsText(START), /^Database: Postgres, part of Supabase$/m)
})
