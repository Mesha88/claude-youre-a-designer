import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runTool } from '../../server/build.ts'
import { flatten, readAnswer } from '../../server/claude.ts'
import { userContent } from '../../server/prompt.ts'
import { contrast, fromHsl, fromHsv, hsl, hsv, lch, toHex } from './color.ts'
import { BASICS, COUNTS, USUAL, accentFor, addMissing, recommend, reviewPalette, shades, tonesFor, type Palette } from './palette.ts'
import {
  JOBS, PRESETS, RATIO_NAMES, SCALE_NAMES, THREADS, addFont, allWeights, applyPreset, buildType, closestScale, countPerFont, isPreset, limitOf, linePx, madeBy, makeSizes, removeFont, setFont,
  setsFor, sizesOf, textStep, typeScale, withMax,
} from './fonts.ts'
import { addComponents, componentFrom, detach, exampleOf, flat, lookUp, resolve, restyle, twins, type Component } from './library.ts'
import { act, isOn, reveal, shown, start } from './play.ts'
import type { Direction } from './protocol.ts'
import { COLOR_JOBS, PER_CATEGORY, accept, behind, byCategory, colorsOf, countOf, makeReadable, missingJobs, nameFor, ownRole, proposalProblems, reviewRoles, standard, suggest, withPalette, withShades, withStates } from './roles.ts'
import { applyRule, ruleProblems, type RuleAnswer } from './rule.ts'
import { sample } from './sample.ts'
import { applyDirection, approved, directionProblems, directionText, tasteProblems, tokensCss, withScale } from './taste.ts'
import { DEFAULT_SYSTEM, drawn, evenSpace, lockBlockers, review, spaceJumps } from './tokens.ts'
import { applyPatch, check, clean, fromWire, keepFunction, lostFunction, renameEverywhere, subtree, toWire, topmost, upgrade, withSystem, type Node, type Style, type Upsert } from './tree.ts'

const SAMPLE = sample(drawn(DEFAULT_SYSTEM))
const SYSTEM = addComponents(DEFAULT_SYSTEM, SAMPLE.components)
const S = drawn(SYSTEM)
const steps = (...px: number[]) => px.map((p, i) => ({ name: `t${i}`, px: p, line: 1.5 }))
const S_NODE = SAMPLE.nodes[0]!
const hard = (nodes: Node[], s = S) => check(nodes, s).filter((i) => i.hard).map((i) => i.text)
const up = (id: string, parent: string, over: Partial<Upsert> = {}): Upsert =>
  ({ id, parent, kind: 'text', name: id, text: id, icon: '', goTo: '', note: '', image: '', use: '', does: '', when: '', style: [], after: 'keep', ...over })

test('starting system is consistent and can be locked', () => {
  for (const g of ['type', 'space', 'radius', 'size', 'palette', 'roles'] as const) assert.deepEqual(review(S, g), [], g)
  assert.deepEqual(lockBlockers(S), [])
})

test('font sizes follow the rules real design systems use', () => {
  const sizes = (...px: number[]) => review({ ...S, type: px.map((p, i) => textStep(`t${i}`, p)) }, 'type')
  assert.deepEqual(S.type.map((t) => [t.name, t.px, linePx(t)]), [['xs', 12, 16], ['sm', 14, 20], ['base', 16, 24], ['lg', 20, 28], ['xl', 24, 32], ['2xl', 32, 40], ['3xl', 48, 56]])
  // Apple, IBM Carbon, Atlassian and Tailwind all pass.
  assert.deepEqual(sizes(11, 12, 13, 15, 16, 17, 20, 22, 28, 34), [])
  assert.deepEqual(typeScale('apple', 16, 7).map((t) => [t.name, t.px, linePx(t)]), [['2xs', 11, 16], ['xs', 13, 20], ['sm', 15, 20], ['base', 17, 24], ['lg', 22, 32], ['xl', 28, 36], ['2xl', 34, 44]])
  assert.deepEqual(sizes(12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48, 54, 60, 68, 76, 84, 92), [])
  assert.deepEqual(sizes(12, 14, 16, 20, 24, 28, 32), [])
  assert.deepEqual(sizes(12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72, 96, 128), [])
  assert.deepEqual(sizes(16, 24, 28), ['24 to 28 is a smaller jump than the one before it.'])
  assert.deepEqual(review({ ...S, type: [{ name: 'sm', px: 13, line: 1.5, font: 'body' }] }, 'type'), ['The line height of sm is not a whole number.'])
  for (const name of SCALE_NAMES) for (const body of [14, 16]) for (let max = 1; max <= 9; max++) {
    const type = typeScale(name, body, max)
    assert.deepEqual([type.length, type.filter((t) => t.name === 'base').length, review({ ...S, type }, 'type')], [Math.min(7, max), 1, []], `${name} ${body} ${max}`)
  }
  assert.deepEqual([closestScale(steps(13, 16, 40)), closestScale(steps(12, 25)), closestScale(steps(12, 67)), closestScale(steps(13, 17, 48))], ['balanced', 'compact', 'large', 'apple'])
})

test('a ratio and a golden thread give sizes a designer would pick', () => {
  const px = (t: { px: number }[]) => t.map((x) => x.px)
  const ratio = (ratio: number, even = true, body = 16) => ({ by: 'ratio' as const, ratio, body, even })
  assert.deepEqual(px(buildType(ratio(1.2), 7)), [14, 16, 20, 24, 28, 32, 40])
  assert.deepEqual(px(buildType(ratio(1.25), 7)), [12, 16, 20, 24, 32, 40, 48])
  assert.deepEqual(px(buildType(ratio(1.25, false), 7)), [13, 16, 20, 25, 31, 39, 49])
  // The article's own example: 12, 16, 24, 36, 52.
  assert.deepEqual(px(buildType({ by: 'thread', thread: 4, start: 12 }, 5)), [12, 16, 24, 36, 52])
  const all = [
    ...RATIO_NAMES.flatMap(([r]) => [true, false].flatMap((even) => [12, 14, 15, 16, 17, 18, 24].map((body) => ratio(r, even, body)))),
    ...THREADS.flatMap((thread) => [11, 12, 14, 16, 20, 24].map((start) => ({ by: 'thread' as const, thread, start }))),
  ]
  for (const made of all) for (const max of [1, 2, 5, 7, 12]) {
    const type = buildType(made, max)
    const [label, names] = [`${JSON.stringify(made)} ${max}`, type.map((t) => t.name)]
    assert.deepEqual(review({ ...S, type }, 'type'), [], label)
    assert.ok(type.length <= max && type.length >= Math.min(max, 4) && names.includes('base') && !names.includes(undefined as never) && new Set(names).size === names.length, `${label}: ${px(type)} ${names}`)
  }
  const s = makeSizes(DEFAULT_SYSTEM, 'body', all[0]!)
  assert.equal(madeBy(s, 'body'), all[0])
  assert.equal(madeBy({ ...s, type: s.type.slice(1) }, 'body'), null)
})

test('new font sizes keep every layer on a size that exists', () => {
  const old = { ...S, type: [textStep('sm', 13), textStep('base', 16), textStep('4xl', 49)] }
  const nodes = ['sm', 'base', '4xl'].map((size) => ({ ...sample(drawn(S)).nodes[0]!, style: { size } }))
  const p = withSystem({ system: { ...old, components: [] }, screens: [{ nodes }] }, S)
  assert.deepEqual(p.screens[0]!.nodes.map((n) => n.style.size), ['sm', 'base', '3xl'])
})

test('a second font takes over the sizes that are its job, and gives them back', () => {
  const list = (s = DEFAULT_SYSTEM) => s.fonts.map((f) => `${f.for}: ${sizesOf(s, f.for).map((t) => `${t.name} ${t.px}`).join(', ')}`)
  const two = addFont(DEFAULT_SYSTEM, 'heading')
  assert.deepEqual(list(two), ['heading: heading 20, heading-lg 24, heading-xl 32, heading-2xl 48', 'body: xs 12, sm 14, base 16'])
  assert.deepEqual(list(removeFont(two, 'heading')), list())
  assert.equal(removeFont(two, 'body'), two)
  // Text on the screens keeps its size, even when the names shift.
  const three = applyPreset(DEFAULT_SYSTEM, PRESETS.find((p) => p.name === 'Portfolio')!)
  const px = (p: { system: typeof three; screens: { nodes: Node[] }[] }) => p.screens[0]!.nodes.map((n) => p.system.type.find((t) => t.name === n.style.size)!.px)
  let p = { system: three, screens: [{ nodes: three.type.map((t) => ({ ...SAMPLE.nodes[0]!, style: { size: t.name } })) }] }
  const before = px(p)
  for (const job of ['title', 'heading'] as const) { p = withSystem(p, removeFont(p.system, job), true); assert.deepEqual(px(p), before, job) }
  assert.deepEqual(list(p.system), ['body: sm 12, base 16, lg 20, xl 24, 2xl 32, 3xl 64, 4xl 96'])
  // Whatever order fonts are added and removed in, each keeps a size, names stay unique and nothing breaks a rule.
  const orders = JOBS.filter((j) => j !== 'body').flatMap((a, _, l) => l.filter((b) => b !== a).map((b) => [a, b, l.find((c) => c !== a && c !== b)!]))
  for (const order of orders) for (const scale of SCALE_NAMES) {
    let s = makeSizes(DEFAULT_SYSTEM, 'body', { by: 'hand', scale, body: 16 })
    const px = s.type.map((t) => t.px)
    const sound = (label: string) => {
      const names = s.type.map((t) => t.name)
      assert.ok(new Set(names).size === names.length && s.fonts.every((f) => sizesOf(s, f.for).length) && names.includes('base'), `${label}: ${list(s)}`)
      assert.deepEqual(review(s, 'type').filter((t) => /line height/.test(t)), [], label)
      assert.ok(px.every((p) => s.type.some((t) => t.px === p)), `${label}: ${list(s)}`)
    }
    for (const j of order) { s = addFont(s, j); sound(`${scale} + ${j}`) }
    for (const j of order) { s = removeFont(s, j); sound(`${scale} - ${j}`) }
    const at = s.type.map((t) => ['4xs', '3xs', '2xs', 'xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'].indexOf(t.name))
    assert.ok(s.fonts.length === 1 && at.every((n, i) => n >= 0 && (!i || n > at[i - 1]!)), `${order} ${list(s)}`)
  }
})

test('the maximum counts per font or for all together', () => {
  const two = addFont(DEFAULT_SYSTEM, 'heading')
  assert.deepEqual([limitOf(two, 'heading'), limitOf(two, 'body'), lockBlockers(two)], [4, 3, []])
  assert.match(lockBlockers(withMax({ ...two, type: two.type.map((t) => ({ ...t, px: t.px + 1 })) }, 5))[0]!, /Font sizes: 7 used, limit is 5/)
  const each = countPerFont(two, true)
  assert.deepEqual(each.fonts.map((f) => f.max), [4, 3])
  assert.match(lockBlockers(withMax(each, 2, 'heading'))[0]!, /Headings: 4 sizes used, limit is 2/)
  // A scale nobody changed by hand follows its maximum down and up again.
  const made = makeSizes(each, 'heading', { by: 'ratio', ratio: 1.25, body: 20, even: true })
  assert.deepEqual([2, 4].map((n) => sizesOf(withMax(made, n, 'heading'), 'heading').length), [2, 4])
  assert.equal(withMax(DEFAULT_SYSTEM, 5).type.length, 5)
  assert.equal(countPerFont(each, false).limits.type, 7)
})

test('every preset passes its own check and can be drawn', () => {
  for (const p of PRESETS) {
    const s = applyPreset(DEFAULT_SYSTEM, p)
    assert.deepEqual([review(s, 'type'), lockBlockers(s), isPreset(s, p)], [[], [], true], p.name)
    assert.ok(s.fonts.every((f) => madeBy(s, f.for)), p.name)
    const { nodes, components } = sample(drawn(s))
    assert.deepEqual(hard(nodes, drawn(addComponents(s, components))), [], p.name)
  }
  const [product, , portfolio, editorial] = PRESETS
  const px = (s = DEFAULT_SYSTEM) => s.fonts.map((f) => [f.for, f.family, sizesOf(s, f.for).map((t) => t.px).join(' ')].join(' '))
  assert.deepEqual(px(applyPreset(DEFAULT_SYSTEM, portfolio!)), ['title Newsreader 64 96', 'heading Instrument Sans 20 24 32', 'body Instrument Sans 12 16 20'])
  assert.deepEqual(px(applyPreset(applyPreset(DEFAULT_SYSTEM, editorial!), product!)), ['body Inter 12 14 16 20 24 32 48'])
  // Their own typeface stays.
  const own = setFont(DEFAULT_SYSTEM, 'body', { family: 'Figtree' })
  assert.deepEqual(applyPreset(own, portfolio!).fonts.map((f) => f.family), ['Newsreader', 'Figtree', 'Figtree'])
  const old = applyPreset(DEFAULT_SYSTEM, portfolio!)
  old.fonts[0]!.family = 'Instrument Serif'
  assert.equal(applyPreset(old, portfolio!).fonts[0]!.family, 'Newsreader', 'the title an earlier preset set was not picked by hand')
})

test('every way to build sizes works for every font', () => {
  for (const job of JOBS.filter((j) => j !== 'body')) for (const max of [1, 2, 4]) {
    const s = { ...countPerFont(addFont(DEFAULT_SYSTEM, job), true) }
    const base = { ...s, fonts: s.fonts.map((f) => ({ ...f, max })) }
    const start = { title: 48, heading: 20, label: 12 }[job]
    for (const made of [
      ...setsFor(job).map((scale) => ({ by: 'hand' as const, scale, body: 16 })),
      ...RATIO_NAMES.map(([ratio]) => ({ by: 'ratio' as const, ratio, body: start, even: true })), ...THREADS.map((thread) => ({ by: 'thread' as const, thread, start })),
    ]) {
      const t = makeSizes(base, job, made)
      assert.ok(sizesOf(t, job).length >= 1 && sizesOf(t, job).length <= max && new Set(t.type.map((x) => x.name)).size === t.type.length, `${job} ${JSON.stringify(made)} ${t.type.map((x) => x.name)}`)
      assert.deepEqual(review(t, 'type'), [], `${job} ${max} ${JSON.stringify(made)}`)
    }
  }
})

test('projects from before fonts had jobs open with the same look', () => {
  const { fonts: _, ...rest } = DEFAULT_SYSTEM
  const old = (heading: string, body: string) => {
    const screen = { nodes: SAMPLE.nodes.map((n) => ({ ...n, style: n.style.size ? { ...n.style, font: 'heading' } : n.style })) }
    return { system: { ...rest, fonts: { heading, body }, weights: [400, 600], type: rest.type.map(({ font: __, ...t }) => t) }, screens: [screen] } as unknown as Parameters<typeof upgrade>[0]
  }
  const one = upgrade(old('Inter', 'Inter'))
  assert.deepEqual([one.system.fonts.map((f) => [f.for, f.family, f.weights.join()]), one.system.type], [[['body', 'Inter', '400,600']], DEFAULT_SYSTEM.type])
  assert.ok(one.screens[0]!.nodes.every((n) => !('font' in n.style)))
  assert.equal(upgrade(one), one)
  const two = upgrade(old('Manrope', 'Inter'))
  assert.deepEqual(two.system.fonts.map((f) => `${f.for} ${f.family}`), ['heading Manrope', 'body Inter'])
  const px = (p: typeof one) => p.screens[0]!.nodes.map((n) => p.system.type.find((t) => t.name === n.style.size)?.px)
  assert.deepEqual(px(two), px(one))
  assert.deepEqual(allWeights(two.system), [400, 600])
})

test('uneven jumps are flagged and evening out fixes them', () => {
  assert.deepEqual(spaceJumps(steps(4, 8, 12, 30, 36)).map((j) => j.ok), [true, true, false, true])
  assert.deepEqual(evenSpace(steps(1, 2, 3, 4, 5, 6, 7, 8), 4).map((s) => s.px), [4, 8, 12, 16, 24, 32, 48, 64])
  assert.ok(spaceJumps(evenSpace(steps(1, 2, 3, 4, 5, 6, 7, 8), 4)).every((j) => j.ok))
})

test('going over a limit blocks locking', () => {
  assert.match(lockBlockers({ ...S, limits: { ...S.limits, type: 5 } })[0], /7 used, limit is 5/)
})

test('contrast matches WCAG', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21)
  assert.ok(Math.abs(contrast('#777777', '#ffffff') - 4.48) < 0.01)
})

test('any value outside the system is rejected', () => {
  assert.deepEqual(check(SAMPLE.nodes, S), [])
  const bad = (style: object) => hard(SAMPLE.nodes.map((n) => (n.id === 'title' ? { ...n, style } : n)))
  assert.match(bad({ size: '17px' })[0], /size "17px" is not in the system/)
  assert.match(bad({ fg: '#ff0000' })[0], /not in the system/)
  assert.match(bad({ fg: 'bg-weak' })[0], /not in the system/, 'a fill-only color is not a text color')
  assert.match(bad({ bg: 'brand-500' })[0], /not in the system/, 'a palette step is not a semantic color')
  assert.match(bad({ margin: 's1' })[0], /no style called "margin"/)
})

test('broken trees are rejected', () => {
  const nodes = SAMPLE.nodes
  assert.match(hard([...nodes, { ...nodes[1], parent: '' }])[0], /exactly one root/)
  assert.match(hard([...nodes, nodes[2]])[0], /used twice/)
  const loop = nodes.map((n) => (n.id === 'tabs' ? { ...n, parent: 'tab-past' } : n))
  assert.ok(hard(loop).some((t) => t.includes('does not lead back')))
})

test('unreadable text is reported', () => {
  const nodes = SAMPLE.nodes.map((n) => (n.id === 'title' ? { ...n, style: { ...n.style, fg: 'text-on-brand' } } : n))
  assert.match(check(nodes, S)[0].text, /text-on-brand on page has contrast 1\.0/)
})

test('controls lose typed heights', () => {
  const nodes = clean(SAMPLE.nodes.map((n) => ({ ...n, style: { ...n.style, h: 'avatar' } })))
  assert.equal(nodes.find((n) => n.id === 'new-trip')!.style.h, undefined)
  assert.equal(nodes.find((n) => n.id === 'trip-1')!.style.h, 'avatar')
})

test('AI format round-trips', () => {
  const nodes = SAMPLE.nodes
  assert.deepEqual(nodes.map(toWire).map(fromWire), nodes)
})

test('a change inside a highlighted area cannot touch anything outside it', () => {
  const before = SAMPLE.nodes
  const { nodes, ignored } = applyPatch(before, {
    remove: ['trips', 'trip-1-when'],
    nodes: [
      up('title', 'heading', { text: 'Hacked' }),
      up('stray', 'content'),
      up('trip-1-route', 'tabs', { text: 'New route', after: '' }),
      up('trip-1-badge', 'trip-1', { after: '' }),
      up('trip-1-badge-dot', 'trip-1-badge'),
      up('trip-1', 'screen', { kind: 'box', text: '' }),
    ],
  }, ['trip-1'])
  assert.equal(ignored, 3)
  const outside = (l: typeof before) => l.filter((n) => !n.id.startsWith('trip-1'))
  assert.deepEqual(outside(nodes), outside(before))
  assert.equal(nodes.find((n) => n.id === 'trip-1')!.parent, 'trips')
  assert.equal(nodes.find((n) => n.id === 'trip-1-route')!.parent, 'trip-1-text')
  assert.equal(nodes.some((n) => n.id === 'trip-1-when'), false)
  assert.equal(nodes.filter((n) => n.parent === 'trip-1')[0].id, 'trip-1-badge')
  assert.deepEqual(nodes.filter((n) => n.parent === 'trips').map((n) => n.id), ['trip-1', 'trip-2', 'trip-3'])
  assert.deepEqual(hard(nodes), [])
})

test('placement: first, after a sibling, and moving', () => {
  const before = SAMPLE.nodes
  const order = (l: typeof before, p: string) => l.filter((n) => n.parent === p).map((n) => n.id)
  const { nodes } = applyPatch(before, { remove: [], nodes: [up('a', 'tabs', { after: '' }), up('b', 'tabs', { after: 'tab-upcoming' }), up('tab-past', 'tabs', { after: '' })] }, null)
  assert.deepEqual(order(nodes, 'tabs'), ['tab-past', 'a', 'tab-upcoming', 'b'])
})

test('helpers', () => {
  const nodes = SAMPLE.nodes
  const control = { id: 'search', name: 'Search', goTo: '', note: '' }
  assert.deepEqual(topmost(nodes, ['trip-1-route', 'trip-1', 'title']), ['trip-1', 'title'])
  assert.deepEqual(lostFunction([control], nodes.filter((n) => n.id !== 'search')).map((n) => n.id), ['search'])
  assert.equal(keepFunction([{ ...control, id: 'trip-1', goTo: 'Details' }], nodes).find((n) => n.id === 'trip-1')!.goTo, 'Details')
  const colors = S.colors.map((c) => (['page', 'bg-brand'].includes(c.name) ? { ...c, name: `my-${c.name}` } : c))
  const renamed = ['bg-brand', 'page'].reduce((p, name) => renameEverywhere(p, 'roles', name, `my-${name}`), { system: SYSTEM, screens: [{ nodes }] })
  assert.deepEqual(hard(renamed.screens[0]!.nodes, { ...S, colors, components: renamed.system.components }), [])
})

test('a component always wins, and changing it changes every layer that uses it', () => {
  const gap = (nodes: Node[], s = S) => [...new Set(resolve(nodes, s).filter((n) => n.use === 'button-group').map((n) => n.style.gap))]
  const own = SAMPLE.nodes.map((n) => (n.id === 'trip-1-actions' ? { ...n, style: { gap: 's7' } } : n))
  assert.deepEqual(gap(own), ['s2'])
  assert.deepEqual(gap(own, { ...S, components: S.components.map((c) => (c.name === 'button-group' ? { ...c, style: { ...c.style, gap: 's5' } } : c)) }), ['s5'])
  assert.match(hard(SAMPLE.nodes.map((n) => (n.id === 'new-trip' ? { ...n, use: 'button/huge' } : n)))[0]!, /uses "button\/huge", which is not a component/)
  const loose = detach(SAMPLE.nodes, S, 'button')
  assert.deepEqual(hard(loose, { ...S, components: S.components.filter((c) => c.name !== 'button') }), [])
  assert.equal(loose.find((n) => n.id === 'new-trip')!.style.bg, 'bg-brand')
  assert.equal(twins(loose, loose.find((n) => n.id === 'trip-1-change')!).length, 7)
  assert.equal(componentFrom({ ...loose[0]!, name: 'Trip 12' }, ['trip']).name, 'trip-2')
})

test('every component has an example that is a whole screen of its own', () => {
  for (const screens of [[], [SAMPLE]]) for (const c of S.components) for (const v of ['', ...c.variants.map((x) => x.name)]) for (const size of ['', ...(c.sizes ?? []).map((x) => x.name)]) {
    assert.deepEqual(check(exampleOf(c, screens, v, '', size), flat(S)).filter((i) => i.hard), [], `${c.name} ${v} ${size}`)
  }
  const button = S.components.find((c) => c.name === 'button')!, found = SAMPLE.nodes.find((n) => n.use === 'button')!, icon = { ...found, id: 'search-icon', text: '', icon: 'search' }
  assert.equal(exampleOf(button, [{ nodes: [icon] }, { nodes: [found] }])[0]!.text, found.text, 'words before an icon alone')
  assert.equal(exampleOf(button, [{ nodes: [icon] }])[0]!.icon, 'search')
})

test('a rule changes the component, links loose layers, and shows up on its page', () => {
  const loose = SAMPLE.nodes.map((n) => (n.id === 'trip-2-actions' ? { ...n, use: '', style: { flow: 'row', gap: 's1' } } : n))
  const screens = [{ name: 'Trips', nodes: loose }, { name: 'Saved', nodes: SAMPLE.nodes }]
  const answer: RuleAnswer = {
    summary: 'Buttons are 12px apart.', rule: 'Buttons next to each other are 12px apart.', changes: [],
    component: { name: 'button-group', about: 'Buttons side by side', use: [], avoid: [], kind: 'box', style: ['flow:row', 'gap:s3', 'align:center'], variants: [], sizes: [], parts: [] },
    uses: [{ screen: 'Trips', layer: 'trip-2-actions', use: 'button-group' }],
  }
  const done = applyRule(SYSTEM, screens, answer)
  assert.deepEqual(ruleProblems(SYSTEM, screens, answer, done, []), [])
  const gaps = done.screens.flatMap((s) => resolve(s.nodes, done.system).filter((n) => /-actions$/.test(n.id)).map((n) => n.style.gap))
  assert.deepEqual([gaps.length, new Set(gaps)], [8, new Set(['s3'])])
  assert.deepEqual(done.system.components.find((c) => c.name === 'button-group')!.rules.map((r) => r.text), [answer.rule])
  const wrong = (a: Partial<RuleAnswer>) => { const x = { ...answer, ...a }; return ruleProblems(SYSTEM, screens, x, applyRule(SYSTEM, screens, x), []) }
  assert.match(wrong({ component: { ...answer.component, name: 'toolbar' }, uses: [] })[0]!, /No layer uses "toolbar"/)
  assert.match(wrong({ component: { ...answer.component, name: 'trip-card', style: [] }, uses: [] })[0]!, /uses "trip-card.photo", which is not a component/)
  assert.match(wrong({ uses: [{ screen: 'Trips', layer: 'nope', use: 'button-group' }] })[0]!, /no layer "nope"/)
})

test('a design reacts: tabs, dialogs, filters and toggles', () => {
  const nodes = SAMPLE.nodes
  const by = (id: string) => nodes.find((n) => n.id === id)!
  const sees = (id: string, play: Record<string, string>) => [...subtree(nodes, 'screen')].includes(id) && shown(by(id), nodes, play)
  const first = start(nodes)
  assert.deepEqual([sees('trips', first), sees('past', first), sees('new-trip-form', first), isOn(by('tab-upcoming'), first), isOn(by('tab-past'), first)], [true, false, false, true, false])
  const past = act(by('tab-past').does, first)
  assert.deepEqual([sees('trips', past), sees('past', past), isOn(by('tab-past'), past)], [false, true, true])
  assert.equal(sees('new-trip-form', act(by('form-cancel').does, act(by('new-trip').does, first))), false)
  const typed = act(by('search').does, first, ' BARI ')
  assert.deepEqual(['trip-1', 'trip-2', 'trip-3'].map((id) => sees(id, typed)), [false, true, false])
  assert.equal(sees('form-title', reveal(nodes, 'form-title', first)) && sees('new-trip-form', reveal(nodes, 'form-title', first)), true)
  assert.deepEqual([act('toggle more', {}), act('toggle more', { more: 'on' })], [{ more: 'on' }, { more: '' }])
  assert.equal(resolve(nodes, S, (n) => isOn(n, first)).find((n) => n.id === 'tab-upcoming')!.style.bg, 'bg-weak')
  assert.match(hard(nodes.map((n) => (n.id === 'search' ? { ...n, does: 'filter nothing-here' } : n)))[0]!, /does not exist/)
  assert.match(hard(nodes.map((n) => (n.id === 'search' ? { ...n, does: 'explode' } : n)))[0]!, /can't be read/)
  assert.match(check(nodes.map((n) => (n.id === 'past' ? { ...n, when: 'tab=old' } : n)), S)[0]!.text, /nothing sets that/)
})

test('a borrowed part of another screen and of a picture both reach the AI, before the screen to change', () => {
  const nodes = SAMPLE.nodes
  const content = userContent({
    mode: 'change', stage: 'styled', system: S, brief: '', direction: '', controls: [], width: 1440, instruction: 'Use B and C on A', earlier: [{ who: 'you', text: 'Bigger title' }, { who: 'ai', text: 'The title is 32px now.' }], refs: [], others: [],
    screen: { name: 'Trips', nodes, html: '' }, area: ['trip-1'],
    highlights: [
      { label: 'A', role: 'change', note: '', from: 'the screen "Trips"', nodes: nodes.filter((n) => n.id === 'trip-1') },
      { label: 'B', role: 'take', note: 'this layout', from: 'the screen "Details"', nodes: nodes.filter((n) => n.id === 'trip-2') },
      { label: 'C', role: 'take', note: '', from: 'the reference picture "ferry"', jpeg: 'QUJD' },
    ],
  })
  const find = (part: string) => content.findIndex((c) => c.type === 'text' && c.text.includes(part))
  const [b, c, screen] = [find('Highlight B: borrow this, from the screen "Details". Note: this layout'), find('Highlight C: borrow this'), find('<screen name="Trips">')]
  assert.ok(b >= 0 && c > b && screen > c)
  assert.match((content[b + 1] as { text: string }).text, /^\{"id":"trip-2"/)
  assert.deepEqual(content[c + 1], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } })
  assert.ok(find('Only layers inside trip-1 can change') > screen)
  assert.ok(find('They: Bigger title\nYou: The title is 32px now.') > screen, 'a chat goes on where it was')
})

const paletteOf = (key: string, base = '#ffffff', count = USUAL): Palette => {
  const p: Palette = { base, tones: tonesFor(count), palette: [{ name: 'brand', part: 'brand', key, auto: false }] }
  return { ...p, palette: addMissing(p) }
}
const BRANDS = ['#2b57e0', '#e11d48', '#16a34a', '#facc15', '#d9ff43', '#111111', '#a855f7', '#00e5ff', '#ffffff']
const PAGES = ['#ffffff', '#faf7f0', '#dbd7ca', '#101216']

test('changing how a layer looks changes its component, but not where one layer sits', () => {
  const card: Component = { name: 'card', about: '', use: [], avoid: [], kind: 'box', style: { bg: 'bg-card', radius: 'md' }, variants: [{ name: 'dark', about: '', style: { bg: 'bg-dark' } }], parts: [{ name: 'title', about: '', style: { size: 'lg' } }], rules: [] }
  const layer = (use: string, style: Style): Node => ({ ...S_NODE, use, style })
  const go = (use: string, style: Style, next: Style) => { const r = restyle([card], layer(use, style), next); return [r.style, r.components[0]!.style, r.components[0]!.variants[0]!.style, r.components[0]!.parts[0]!.style] }
  const [base, dark, title] = [card.style, { bg: 'bg-dark' }, { size: 'lg' }]
  assert.deepEqual(go('card', {}, { ...base, w: 'fill' }), [{ w: 'fill' }, base, dark, title], 'the width is its own')
  assert.deepEqual(go('card', { w: 'fill' }, { ...base, w: 'fill', gap: '4' }), [{ w: 'fill' }, { ...base, gap: '4' }, dark, title])
  assert.deepEqual(go('card', { bg: 'bg-weak' }, { radius: 'md' }), [{}, { radius: 'md' }, dark, title], 'an old fill on the layer does not come back')
  assert.deepEqual(go('card/dark', {}, { bg: 'bg-brand', radius: 'lg' }), [{}, { bg: 'bg-card', radius: 'lg' }, { bg: 'bg-brand' }, title], 'only what the variant sets changes on the variant')
  assert.deepEqual(go('card/dark', {}, { bg: 'bg-dark', radius: 'md', fg: 'text-weak' }), [{}, base, { bg: 'bg-dark', fg: 'text-weak' }, title], 'and its colors, also ones it did not set before')
  assert.deepEqual(go('card.title', {}, { size: 'xl', fg: 'text-weak' }), [{}, base, dark, { size: 'xl', fg: 'text-weak' }])
  const tab: Component = { ...card, variants: [{ name: 'on', about: '', style: { bg: 'bg-brand' } }] }
  const picked = restyle([tab], layer('card', {}), { bg: 'bg-dark', radius: 'md' }, true).components[0]!
  assert.deepEqual([picked.style, picked.variants[0]!.style], [base, { bg: 'bg-dark' }], 'a picked tab changes its look for that moment, not the other tabs')
  const plain = restyle([{ ...tab, variants: [{ ...tab.variants[0]!, style: {} }] }], layer('card', {}), { bg: 'bg-dark', radius: 'md' }, true).components[0]!
  assert.deepEqual([plain.style, plain.variants[0]!.style], [base, { bg: 'bg-dark' }], 'also when it had no color of its own yet')
  const button: Component = { ...card, variants: [{ name: 'main', about: '', style: { bg: 'bg-brand' } }], sizes: [{ name: 'large', about: '', style: { px: 's6' } }] }
  assert.deepEqual(resolve([layer('card/main@large', { px: 's1' })], { components: [button] })[0]!.style, { radius: 'md', bg: 'bg-brand', px: 's6' }, 'a size and a variant go together')
  const larger = restyle([button], layer('card/main@large', {}), { bg: 'bg-brand', radius: 'lg', px: 's8' }).components[0]!
  assert.deepEqual([larger.style, larger.sizes![0]!.style], [{ bg: 'bg-card', radius: 'lg' }, { px: 's8' }], 'what the size sets changes on the size')
  const text = restyle([button], layer('card/main@large', {}), { bg: 'bg-brand', radius: 'md', px: 's6', size: 'lg' }).components[0]!
  assert.deepEqual([text.style, text.sizes![0]!.style], [base, { px: 's6', size: 'lg' }], 'and so does what a size is there for')
  assert.deepEqual(['card@huge', 'card.title@large', 'card/none@large'].map((use) => lookUp([button], use)), [null, null, null])
  assert.deepEqual(restyle([card], layer('', { bg: 'bg-card' }), { bg: 'bg-dark' }), { style: { bg: 'bg-dark' }, components: [card] })
})

test('colors survive the trip through OKLCH', () => {
  for (const hex of ['#000000', '#ffffff', '#2b57e0', '#facc15', '#7f7f7f', '#ff0000']) assert.equal(toHex(lch(hex)), hex)
})

test('every shade meets its contrast target, and your exact color is one of them', () => {
  for (const base of PAGES) for (const brand of BRANDS) for (const count of [3, 4, 10]) {
    const p = paletteOf(brand, base, count)
    for (const scale of p.palette) {
      const list = shades(p, scale)
      assert.equal(list.length, count)
      for (const s of list) assert.ok(s.exact || contrast(s.hex, base) >= s.ratio, `${brand} on ${base}: ${s.ref} is ${contrast(s.hex, base)}`)
      if (scale.part !== 'neutral' && contrast(scale.key, base) >= 1.03) assert.equal(list.find((s) => s.exact)?.hex, scale.key)
    }
  }
})

test('darker shades are richer and lighter ones paler, like shadow and light', () => {
  const saturation = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 1 - Math.min(...c) / Math.max(...c) }
  for (const key of ['#2b57e0', '#e11d48', '#16a34a', '#a855f7']) {
    const list = shades(paletteOf(key, '#ffffff', 10), { name: 'brand', part: 'brand', key, auto: false })
    const at = list.findIndex((s) => s.exact)
    list.forEach((s, i) => assert.ok(i < at ? saturation(s.hex) < saturation(key) : saturation(s.hex) >= saturation(key) - 0.05, `${key}: ${s.ref} ${s.hex}`))
  }
})

test('changing the number of shades keeps every color working and undoes cleanly', () => {
  assert.deepEqual([DEFAULT_SYSTEM.tones.map((t) => t.name), tonesFor(9).map((t) => t.name).join(), tonesFor(11).length], [['100', '300', '600', '900'], '100,200,300,400,500,600,700,800,900', 11])
  const mine = { ...DEFAULT_SYSTEM, roles: DEFAULT_SYSTEM.roles.map((r) => (r.job === 'border' ? { ...r, ref: 'neutral-600' } : r)) }
  for (const count of COUNTS) {
    const s = withShades(mine, count)
    assert.deepEqual([s.tones.length, review(s, 'roles'), review(s, 'palette')], [count, [], []], `${count} shades`)
    assert.equal(s.roles.find((r) => r.job === 'border')!.ref, 'neutral-600', 'picked by hand')
    assert.deepEqual(withShades(s, USUAL).roles, mine.roles)
  }
  const ten = { ...withShades(DEFAULT_SYSTEM, 10), roles: [{ ...DEFAULT_SYSTEM.roles[0]!, name: 'own', job: '', ref: 'brand-700' }] }
  assert.equal(withShades(ten, 4).roles[0]!.ref, 'brand-600', 'the closest shade that is left')
})

test('a project saved with ten fixed shades still opens and looks the same where it can', () => {
  const role = (job: string, ref: string, hover = '', pressed = '') => ({ name: job, job, use: ['fill' as const], ref, hover, pressed })
  const { tones: _, ...rest } = DEFAULT_SYSTEM
  const old = (ratios: number[]) => upgrade({ system: { ...rest, ratios, roles: [role('page', 'page', 'neutral-100', 'neutral-200'), role('bg-weak', 'neutral-100', 'neutral-200', 'neutral-300'), role('text-weak', 'neutral-700'), role('bg-brand', 'brand-600', 'brand-700', 'brand-900')] } as unknown as typeof DEFAULT_SYSTEM, screens: [] }).system
  const s = old([1.06, 1.14, 1.3, 1.5, 2.1, 3.1, 4.9, 7, 10, 14])
  assert.deepEqual([s.tones.length, 'ratios' in s, s.roles.map((r) => [r.ref, r.hover, r.pressed].join())], [4, false, ['page,auto,auto', 'neutral-100,auto,auto', 'neutral-600,,', 'brand-600,brand-600,brand-900']])
  const lime = upgrade({ system: { ...rest, base: '#dbd7ca', palette: [{ name: 'brand', part: 'brand', key: '#d9ff43', auto: false }], ratios: [1.06, 1.14, 1.3, 1.5, 2.1, 3.1, 4.9, 7, 10, 14], roles: [role('bg-brand', 'brand-100', 'brand-200', 'brand-300')] } as unknown as typeof DEFAULT_SYSTEM, screens: [] }).system
  assert.equal(drawn(lime).colors[0]!.hex, '#d9ff43', 'a button in the exact brand color keeps it')
  const custom = old([1.06, 1.14, 1.3, 1.5, 2.1, 3.1, 4.5, 7, 10, 14])
  assert.deepEqual([custom.tones.length, custom.tones[6]!.ratio, custom.roles[2]!.ref], [10, 4.5, 'neutral-700'])
})

test('recommended status colors keep their distance from the brand and from each other', () => {
  assert.deepEqual(reviewPalette(paletteOf('#2b57e0')), [])
  assert.notEqual(recommend('danger', '#e11d48'), recommend('danger', '#2b57e0'), 'a red brand moves danger')
  assert.deepEqual(BASICS.filter((b) => !paletteOf('#2b57e0').palette.some((s) => s.part === b)), [])
})

test('a new color is far from every hue that is there', () => {
  for (const brand of BRANDS) {
    const p = paletteOf(brand)
    const hues = p.palette.map((s) => lch(s.key)).filter(([, c]) => c > 0.04).map(([, , h]) => h)
    const hue = lch(accentFor(p))[2]
    assert.ok(hues.every((h) => Math.abs(((hue - h + 540) % 360) - 180) > 20), `${accentFor(p)} next to ${brand}`)
  }
})

test('the color box shows the color it was given', () => {
  for (const hex of [...BRANDS, '#000000', '#ffffff', '#808080', '#ff0000']) assert.equal(fromHsv(hsv(hex)), hex)
  assert.deepEqual([hsl(hsv('#ff0000')), hsl(hsv('#000000')), hsl(hsv('#336699')), fromHsv(fromHsl([210, 50, 40]))], [[0, 100, 50], [0, 0, 0], [210, 50, 40], '#336699'])
})

test('a shade changed by hand stays, and only that one', () => {
  const p = paletteOf('#2b57e0')
  const brand = p.palette[0]!
  const [before, after] = [shades(p, brand), shades(p, { ...brand, own: { [p.tones[0]!.name]: '#ffeeaa' } })]
  assert.deepEqual(after.map((s) => s.hex), ['#ffeeaa', ...before.slice(1).map((s) => s.hex)])
})

test('suggested semantic colors are readable in every state, for any brand and page', () => {
  for (const base of PAGES) for (const brand of BRANDS) for (const count of COUNTS) {
    const p = paletteOf(brand, base, count)
    const roles = accept([], suggest(p))
    assert.deepEqual([roles.map((r) => r.job), reviewRoles(p, roles)], [Object.keys(COLOR_JOBS), []], `${brand} on ${base}, ${count} shades`)
    for (const n of PER_CATEGORY) assert.deepEqual(reviewRoles(p, accept([], standard(p, n))), [], `${brand} on ${base}, ${count} shades, ${n} in each category`)
    const [off, fill] = ['text-disabled', 'bg-disabled'].map((x) => colorsOf(p, roles).find((c) => c.job === x)!.hex)
    assert.ok(contrast(off!, fill!) > 1.2 && contrast(off!, base) > contrast(fill!, base), `disabled text shows on its button, ${brand} on ${base}, ${count} shades: ${off} on ${fill}`)
  }
})

test('hover and pressed follow the color they belong to', () => {
  const dark = standard({ ...DEFAULT_SYSTEM, base: '#101216' }, 4)
  assert.deepEqual(['text', 'text-weak'].map((x) => dark.find((r) => r.job === x)!.ref), ['neutral-900', 'neutral-600'], 'quiet text stays quieter than normal text')
  const p = paletteOf('#2b57e0')
  const of = (ref: string, base = p.base) => colorsOf({ ...p, base }, [{ name: 'x', job: '', use: ['fill'], ref, hover: 'auto', pressed: 'auto' }])[0]!
  const light = (hex: string) => lch(hex)[0]
  for (const ref of ['brand-100', 'brand-600', 'neutral-100', 'white']) assert.ok(light(of(ref).hex) > light(of(ref).hover) && light(of(ref).hover) > light(of(ref).pressed), ref)
  assert.ok(light(of('black').hover) > 0, 'black has no darker, so it gets lighter')
  assert.ok(light(of('neutral-100', '#101216').hover) > light(of('neutral-100', '#101216').hex), 'soft fills on a dark page get lighter')
  const lime = colorsOf(paletteOf('#d9ff43', '#101216'), [{ name: 'x', job: '', use: ['fill'], ref: 'brand-900', hover: 'auto', pressed: 'auto' }])[0]!
  assert.ok(light(lime.hover) < light(lime.hex) && lch(lime.hover)[1] > 0.15, `a bright button stays colorful: ${lime.hover}`)
})

test('the number decides how many colors every category has', () => {
  const sizes = (roles: typeof DEFAULT_SYSTEM.roles) => Object.fromEntries(byCategory(DEFAULT_SYSTEM, roles).map(([group, list]) => [group, list.length]))
  assert.equal(countOf(DEFAULT_SYSTEM.roles), 4)
  assert.deepEqual(sizes(DEFAULT_SYSTEM.roles), { Background: 4, Text: 4, 'Text on color': 3, Brand: 4, Neutral: 4, Border: 4, Success: 4, Warning: 4, Danger: 4, Info: 4 })
  const brand = byCategory(DEFAULT_SYSTEM, DEFAULT_SYSTEM.roles).find(([group]) => group === 'Brand')![1]
  assert.deepEqual(brand.map((e) => e.label), ['Default', 'Hover', 'Pressed', 'Light'])
  assert.equal(new Set(brand.map((e) => e.hex)).size, 4, 'four different colors')
  for (const n of PER_CATEGORY) {
    const roles = accept([], standard(DEFAULT_SYSTEM, n))
    assert.deepEqual([countOf(roles), sizes(roles).Background, sizes(roles).Brand, sizes(roles).Border], [n, n, n, n])
    assert.ok(Object.values(sizes(roles)).every((x) => x <= n))
  }
})

test('colors of your own get a name that fits their category, and come right after the brand', () => {
  const label = { ...ownRole(DEFAULT_SYSTEM, 'Text on color'), ref: 'white' }
  assert.equal(behind(DEFAULT_SYSTEM, [...DEFAULT_SYSTEM.roles, label], label), '#000000', 'white text without a fill of its own still shows')
  const own = ownRole(DEFAULT_SYSTEM, 'Side bar')
  assert.deepEqual([own.name, own.use], ['side-bar-default', ['fill']])
  const s = { ...DEFAULT_SYSTEM, roles: [...DEFAULT_SYSTEM.roles, own] }
  assert.equal(ownRole(s, 'Side bar').name, 'side-bar-new')
  const main = s.roles.find((r) => r.job === 'bg-brand')!
  assert.deepEqual([nameFor(own, 'Very strong'), nameFor(own, 'side-bar-dark'), nameFor(own, ' ! '), nameFor(main, 'Main'), nameFor({ ...main, name: 'brand-main' }, 'default')], ['side-bar-very-strong', 'side-bar-dark', '', 'brand-main', 'bg-brand'])
  assert.deepEqual(byCategory(s, s.roles).slice(0, 3).map(([group]) => group), ['Brand', 'Side bar', 'Background'])
})

test('a project from before categories keeps the hover colors people see and drops the rest', () => {
  const role = (job: string, ref: string, state = '') => ({ name: job, job, use: ['fill' as const], ref, hover: state, pressed: state })
  const roles = [role('page', 'page', 'auto'), role('border', 'neutral-300', 'brand-600'), role('bg-weak', 'neutral-100', 'auto'), role('bg-brand', 'brand-600', 'auto'), role('text-on-brand', 'white', 'auto')]
  const old = { system: { ...DEFAULT_SYSTEM, roles, limits: { ...DEFAULT_SYSTEM.limits, roles: 28 } }, screens: [] }
  const { system } = upgrade(old)
  assert.deepEqual(system.roles.map((r) => r.hover), ['', 'brand-600', 'auto', 'auto', ''])
  assert.equal('roles' in system.limits, false)
  assert.equal(drawn(system).colors[0]!.hover, drawn(system).colors[2]!.hex, 'rows on the page turn light under the pointer')
  const again = { ...system, roles: system.roles.map((r) => (r.job === 'page' ? { ...r, hover: 'auto' } : r)) }
  assert.equal(upgrade({ system: again, screens: [] }).system.roles[0]!.hover, 'auto', 'one that was added later stays')
})

test('text that got hard to read moves to the closest shade that works', () => {
  const bright = DEFAULT_SYSTEM.roles.map((r) => (r.job === 'bg-brand' ? { ...r, ref: 'warning-300' } : r.job === 'text-info' ? { ...r, ref: 'info-300' } : r))
  assert.match(reviewRoles(DEFAULT_SYSTEM, bright).join(), /text-on-brand on bg-brand.*text-info on page/)
  const fixed = makeReadable(DEFAULT_SYSTEM, bright)
  assert.deepEqual([reviewRoles(DEFAULT_SYSTEM, fixed), fixed.find((r) => r.job === 'text-info')!.ref, fixed.find((r) => r.job === 'bg-brand')!.ref], [[], 'info-600', 'warning-300'])
  assert.equal(makeReadable(DEFAULT_SYSTEM, DEFAULT_SYSTEM.roles), DEFAULT_SYSTEM.roles)
  assert.match(reviewRoles(DEFAULT_SYSTEM, [...DEFAULT_SYSTEM.roles, { ...DEFAULT_SYSTEM.roles[0]!, name: 'bg-green', job: '' }])[0]!, /has "green" in its name/)
})

test('changing the brand moves suggested roles and leaves hand-picked ones alone', () => {
  const mine = { ...DEFAULT_SYSTEM, roles: DEFAULT_SYSTEM.roles.map((r) => (r.job === 'border' ? { ...r, ref: 'neutral-600' } : r)) }
  const own = withPalette({ ...mine, base: '#ffffff' }, { palette: mine.palette.map((x) => ({ ...x, own: { 500: '#123456' } })) })
  const kept = (base: string) => withPalette(own, { base }).palette.every((x) => x.own)
  assert.deepEqual([kept('#fafafa'), kept('#16181d')], [true, false], 'shades made for a light page go on a dark one')
  const next = withPalette(mine, paletteOf('#facc15'))
  const ref = (job: string) => next.roles.find((r) => r.job === job)!.ref
  assert.equal(ref('border'), 'neutral-600')
  assert.equal(ref('text-on-brand'), 'neutral-900', 'white on yellow is unreadable')
  assert.deepEqual(reviewRoles(next, next.roles), [])
})

test('an AI color proposal is refused when a job has no color or text stops being readable', () => {
  const few = { ...DEFAULT_SYSTEM, roles: DEFAULT_SYSTEM.roles.filter((r) => !/on-danger|bg-danger$/.test(r.name)) }
  const picks = missingJobs(few)
  assert.deepEqual(picks.map((r) => r.job), ['text-on-danger', 'bg-danger'])
  assert.deepEqual(proposalProblems(few, { roles: picks }), [])
  assert.deepEqual([withStates(DEFAULT_SYSTEM, { ...picks[1]!, hover: '', pressed: 'auto' })].map((r) => [r.hover, r.pressed]), [['auto', '']], 'the app decides about hover')
  assert.match(proposalProblems(few, { roles: picks.slice(0, 1) })[0], /Add a color for bg-danger/)
  assert.match(proposalProblems(few, { roles: picks.map((r) => ({ ...r, ref: 'danger-600', hover: '', pressed: '' })) })[0], /contrast 1\.0/)
})

const NIGHT: Direction = {
  name: 'Night desk', feels: 'dense', why: '', rules: ['Body at 14px', 'One accent on 5% of the screen', 'Lines at 1px'], avoid: 'Shadows',
  page: '#101216', brand: '#facc15', accents: ['#22d3ee'], heading: 'Manrope', body: 'Inter', base: 14, scale: 'compact', radius: 6,
}

test('a direction becomes a complete, readable design system', () => {
  const s = applyDirection({ ...DEFAULT_SYSTEM, locked: true }, NIGHT)
  for (const g of ['type', 'space', 'palette', 'roles'] as const) assert.deepEqual(review(s, g).filter((t) => !/nearly the same hue|hard to read/.test(t)), [], g)
  assert.deepEqual([s.locked, s.base, s.fonts.map((f) => `${f.for} ${f.family}`).join(), s.type.find((t) => t.name === 'base')!.px, s.radius.find((r) => r.name === 'full')!.px], [false, '#101216', 'heading Manrope,body Inter', 14, 999])
  assert.equal(s.palette.find((p) => p.part === 'accent')!.key, '#22d3ee')
  const { scale, ...rest } = NIGHT
  assert.deepEqual(withScale({ ...rest, ratio: 1.333 } as unknown as Direction), { ...rest, scale: 'balanced' })
  assert.deepEqual(directionProblems([NIGHT, NIGHT]), [])
  assert.match(directionProblems([NIGHT, { ...NIGHT, rules: ['Be bold', 'Use 2 sizes', 'Use 3 greys'] }])[0], /no number/)
  assert.match(tokensCss(s), /--color-bg-brand: #facc15;\n {2}--color-bg-brand-hover: #/)
})

test('a summary keeps every comment, and approving keeps what was liked', () => {
  const taste = { summary: '', likes: [{ point: 'Photos with bits of the app on top', from: ['A', 'B'] }, { point: 'Calm', from: [] }], directions: [NIGHT, NIGHT] }
  assert.deepEqual(tasteProblems(taste, ['A', 'B']), [])
  assert.deepEqual(tasteProblems(taste, ['A', 'C']), ['Comment C is missing from "likes".', 'There is no comment B.'])
  assert.match(directionText(approved(taste, NIGHT)), /They like:\n- Photos with bits of the app on top\n- Calm\nRules:\n- Body at 14px/)
})

test('the coding tools stay inside the build folder and never touch the design', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wizard-test-'))
  const changed: string[] = []
  const run = (name: string, input: object) => runTool(root, name, input as Record<string, unknown>, (p) => changed.push(p))
  for (const path of ['../out.txt', 'C:/out.txt', '/out.txt', 'src/../../out.txt', 'design/tokens.css', 'Design/x.css', './design/x.css', 'src/../design/x.css']) {
    assert.equal((await run('write_file', { path, text: 'x' })).bad, true, path)
  }
  assert.equal((await run('write_file', { path: 'src/a.ts', text: 'const a = 1\nconst b = 1\n' })).bad, false)
  assert.match((await run('edit_file', { path: 'src/a.ts', find: '1', replace: '$&' })).text, /appears 2 times/)
  assert.equal((await run('edit_file', { path: 'src/a.ts', find: 'a = 1', replace: 'a = "$&"' })).bad, false)
  assert.equal(readFileSync(join(root, 'src/a.ts'), 'utf8'), 'const a = "$&"\nconst b = 1\n')
  writeFileSync(join(root, 'package.json'), '{}')
  assert.equal((await run('list_files', {})).text, 'package.json\nsrc/a.ts')
  assert.equal((await run('write_file', { path: 'x' })).bad, true)
  assert.deepEqual(changed, ['src/a.ts', 'src/a.ts'])
})

test('Claude Code answers are read while they are written', async () => {
  const read = async (lines: object[], o: Parameters<typeof readAnswer>[1]) => {
    const text = lines.map((l) => `${JSON.stringify(l)}\n`).join('')
    return readAnswer((async function* () { for (let i = 0; i < text.length; i += 7) yield text.slice(i, i + 7) })(), o)
  }
  const event = (event: object) => ({ type: 'stream_event', event })
  const seen: string[] = []
  const json = (partial_json: string) => event({ type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json } })
  const begin = event({ type: 'content_block_start', content_block: { type: 'tool_use' } })
  const answer = await read([begin, json('{"a":'), begin, json('{"a"'), json(':1}'), { type: 'result', is_error: false, result: '', structured_output: { a: 1 } }], { schema: {}, onText: (soFar) => seen.push(soFar) })
  assert.equal(answer, '{"a":1}')
  assert.deepEqual(seen, ['{"a":', '{"a"', '{"a":1}'])

  const files: string[] = []
  const write = (id: string, file_path: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Write', input: { file_path } }] } })
  const done = (tool_use_id: string, is_error: boolean) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id, is_error }] } })
  await read([write('1', 'a.ts'), done('1', false), write('2', 'design/x.css'), done('2', true), { type: 'result', result: 'ok' }], { folder: { path: '', changed: (p) => files.push(p) } })
  assert.deepEqual(files, ['a.ts'])

  await assert.rejects(read([{ type: 'result', is_error: true, result: 'Failed to authenticate: OAuth session expired' }], {}), /claude auth login/)
  await assert.rejects(read([], {}), /without an answer/)
  await assert.rejects(read([{ type: 'result', result: 'hi' }], { schema: {} }), /wrong form/)
  assert.deepEqual(flatten([{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }]).map((b) => 'text' in b && b.text), ['q', '<your_earlier_answer>', 'a', '</your_earlier_answer>'])
})
