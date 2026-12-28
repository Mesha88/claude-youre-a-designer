// Run with: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose, PICTURE, stamp, type Exact } from './handoff.ts'

const X: Exact = {
  title: 'Ferry', idea: 'Book a crossing.', notes: ['No account needed.', '# Old brief\n\nPeople book ferries.'], parts: [['Frontend', 'Vue'], ['Hosting', 'Ours | theirs']],
  system: '### Tokens', pages: [{ id: 'p1', name: 'Home' }, { id: 'p2', name: 'Trips [old]' }], steps: [{ title: 'Set up', detail: 'An empty page opens.' }], files: [],
}
const WRITTEN = `# Ferry

## Brief

People book.

## Architecture

### Keys

None.

## Pages

### Home

What it does.

## Done when

- It works.

## Extra

More.`
const titles = (text: string) => [...text.matchAll(/^## (.*)$/gm)].map((m) => m[1])

test('the exact chapters go in between what the AI wrote', () => {
  const text = compose(X, WRITTEN)
  assert.deepEqual(titles(text), ['How to use this', 'Brief', 'Keep in mind', 'Architecture', 'Design system', 'Pages', 'Build steps', 'Done when', 'Extra'])
  assert.match(text, /\| Hosting \| \*\*Ours \/ theirs\*\* \|\n\n### Keys/)
  assert.match(text, /### 1\. Set up\n\nAn empty page opens\./)
  assert.ok(!text.includes('Old brief'))
})
test('every design is in it, also when the AI forgot the page', () => {
  const lines = compose(X, WRITTEN).split('\n')
  assert.deepEqual(lines.flatMap((l) => l.match(PICTURE)?.[1] ?? []), ['p1', 'p2'])
  assert.equal(lines[lines.indexOf('![Home](p1)') - 2], '### Home')
  assert.ok(compose(X, '').includes('![Home](p1)'))
})
test('while it is written, it ends with the chapter that is being written', () => {
  assert.deepEqual(titles(compose(X, '', false)), ['How to use this'])
  assert.deepEqual(titles(compose(X, '## Brief\n\nPeop', false)), ['How to use this', 'Brief'])
  const half = compose(X, '## Brief\n\nPeople.\n\n## Pages\n\n### Ho', false)
  assert.deepEqual(titles(half), ['How to use this', 'Brief', 'Keep in mind', 'Architecture', 'Design system', 'Pages'])
  assert.ok(!half.includes('![')) // the page may still come
})
test('a changed text has another stamp', () => {
  assert.equal(stamp('a long text'), stamp('a long text'))
  assert.notEqual(stamp('a long text'), stamp('a lung text'))
})
