// The page for fonts: which ones there are, what each is for, and the sizes it comes in.
import { useEffect, useState, type ReactNode } from 'react'
import { Lock, LockOpen, Plus, Trash2 } from 'lucide-react'
import {
  JOB, JOBS, PRESETS, RATIO_NAMES, THREADS, addFont, applyPreset, closestScale, countPerFont, fontOf, heirOf, isPerFont, isPreset, limitOf, linePx, madeBy,
  makeSizes, removeFont, setFont, setsFor, sizesOf, textStep, useOf, withMax, withSizes, type Font, type Job, type Recipe, type ScaleName, type TypeStep,
} from '../core/fonts.ts'
import { review, typeJumps, type Step, type System } from '../core/tokens.ts'
import { pickSize, withSystem } from '../core/tree.ts'
import { edit } from '../store.ts'
import { Field, NumberField, Row } from './controls.tsx'
import { Ladder } from './Ladder.tsx'
import { RemoveButton, freeName, rename } from './parts.tsx'
import { fontStack } from './Tree.tsx'

const SCALE_LABEL: Record<ScaleName, string> = { compact: 'Compact', balanced: 'Balanced', large: 'Large', apple: 'Apple' }
/** What typescale.org suggests each ratio for. */
const RATIO_USE: Record<number, string> = { 1.2: 'for apps', 1.25: 'for portfolios', 1.5: 'for articles' }
const WEIGHTS: [number, string][] = [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold']]
const FAMILIES: [string, string[]][] = [
  ['Sans', ['DM Sans', 'Figtree', 'IBM Plex Sans', 'Instrument Sans', 'Inter', 'Manrope', 'Source Sans 3', 'Space Grotesk', 'Work Sans']],
  ['Serif', ['Fraunces', 'Instrument Serif', 'Newsreader', 'Playfair Display', 'Source Serif 4']],
  ['Mono', ['IBM Plex Mono', 'JetBrains Mono']],
]

const sizes = (steps: Step[]) => steps.map((t) => t.px).join(' ')
/** Changes the fonts, and keeps everything on the screens on a size and weight that exists. */
const change = (to: (s: System) => System) => edit((p) => withSystem(p, to(p.system)))

/** One click that solves what the check found, or null. */
export function typeFix(s: System): { label: string; run: () => void } | null {
  // When only line heights are off, the sizes the person chose stay.
  const lined = { ...s, type: s.type.map((t) => textStep(t.name, t.px, t.font)) }
  if (!review(lined, 'type').length) return { label: 'Fix line heights', run: () => change(() => lined) }
  const font = s.fonts.find((f) => review({ ...lined, fonts: [f], type: sizesOf(lined, f.for) }, 'type').length)
  if (!font) return null
  // A scale built with a ratio or a thread is offered again, not swapped for a hand-picked one.
  const use = useOf(s, font.for)
  const made: Recipe = font.made && font.made.by !== 'hand' ? font.made : { by: 'hand', scale: closestScale(sizesOf(s, font.for), use), body: textPx(s, font.for) }
  return { label: `Use ${sizes(sizesOf(makeSizes(s, font.for, made), font.for))}`, run: () => change((x) => makeSizes(x, font.for, made)) }
}

/** Where a font's sizes start from: running text for the body font, the smallest size for the others. */
const textPx = (s: System, job: Job) => (sizesOf(s, job).find((t) => job !== 'body' || t.name === 'base') ?? { px: 16 }).px

// ---------- the panel ----------

export function FontsEditor({ system: s }: { system: System }) {
  const [adding, setAdding] = useState(false)
  const [shown, setShown] = useState<Job>('body')
  const many = s.fonts.length > 1
  const job = fontOf(s, shown).for
  const free = JOBS.filter((j) => !s.fonts.some((f) => f.for === j))
  const add = (j: Job) => { change((x) => addFont(x, j)); setShown(j); setAdding(false) }

  return (
    <>
      <Presets system={s} />
      <section>
        <h2>{many ? 'Fonts' : 'Font'}</h2>
        {s.fonts.map((f) => <FontCard key={f.for} system={s} font={f} titled={many} />)}
        {adding ? (
          <div className="jobs" role="group" aria-label="What is the new font for?">
            <p>What is it for?</p>
            {free.map((j) => <button key={j} onClick={() => add(j)}><b>{JOB[j].label}</b>{JOB[j].about}</button>)}
            <button className="wide" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        ) : free.length > 0 && <button className="wide" onClick={() => setAdding(true)}><Plus /> Add a font</button>}
      </section>
      <Maximum system={s} />
      <section>
        <h2>Sizes</h2>
        {many && (
          <div className="toggles" role="group" aria-label="Font to show the sizes of">
            {s.fonts.map((f) => <button key={f.for} aria-pressed={f.for === job} onClick={() => setShown(f.for)}>{JOB[f.for].label}</button>)}
          </div>
        )}
        <ScaleBuilder key={`${job} ${many}`} system={s} job={job} />
        <Sizes key={job} system={s} job={job} />
      </section>
    </>
  )
}

function FontCard({ system, font: f, titled }: { system: System; font: Font; titled: boolean }) {
  const has = useWeights(f.family)
  const set = (patch: Partial<Font>) => change((s) => setFont(s, f.for, patch))
  const faked = has?.length ? f.weights.filter((w) => !has.includes(w)) : []
  return (
    <div className="font-card">
      {titled && (
        <header>
          <b>{JOB[f.for].label}</b>
          {f.for !== 'body' && <button className="icon" aria-label={`Remove the font for ${JOB[f.for].label}`} title={`Remove. Its sizes move to ${JOB[heirOf(system, f.for)].label}.`} onClick={() => edit((p) => withSystem(p, removeFont(p.system, f.for), true))}><Trash2 /></button>}
        </header>
      )}
      <FamilyPick label={`Font for ${JOB[f.for].label}`} value={f.family} commit={(family) => set({ family })} />
      <div className="toggles" role="group" aria-label={`Weights for ${JOB[f.for].label}`}>
        {WEIGHTS.map(([w, name]) => {
          const [on, exists] = [f.weights.includes(w), !has?.length || has.includes(w)]
          const last = on && f.weights.length === 1
          return (
            <button key={w} aria-pressed={on} disabled={last || (!on && !exists)} style={{ fontWeight: w }}
              title={!exists ? `${f.family} has no ${name}` : last ? 'A font needs at least one weight' : `${name}, ${w}`}
              onClick={() => set({ weights: on ? f.weights.filter((x) => x !== w) : [...f.weights, w].sort((a, b) => a - b) })}>
              {w}
            </button>
          )
        })}
      </div>
      {has?.length === 0 && <p className="hint warn">{f.family} isn't on Google Fonts. It only shows if it's installed on this computer.</p>}
      {faked.length > 0 && <p className="hint warn">{f.family} has no {faked.join(' or ')}, so the browser fakes it.</p>}
    </div>
  )
}

const OTHER = 'other'
/** A list of good fonts, and a way to type any other one. */
function FamilyPick({ value, label, commit }: { value: string; label: string; commit: (family: string) => void }) {
  const [typing, setTyping] = useState(false)
  if (typing) {
    return (
      <span className="row" onBlur={() => setTyping(false)}>
        <Field autoFocus label={label} placeholder="Name on Google Fonts" value="" className="grow"
          commit={(v) => { const name = v.trim(); if (!/^[\w ]{2,40}$/.test(name)) return false; commit(name) }} />
      </span>
    )
  }
  return (
    <select className="wide" aria-label={label} value={value} onChange={(e) => (e.target.value === OTHER ? setTyping(true) : commit(e.target.value))}>
      {!FAMILIES.some(([, l]) => l.includes(value)) && <option>{value}</option>}
      {FAMILIES.map(([kind, list]) => <optgroup key={kind} label={kind}>{list.map((f) => <option key={f}>{f}</option>)}</optgroup>)}
      <option value={OTHER}>Another Google font…</option>
    </select>
  )
}

function Presets({ system: s }: { system: System }) {
  const now = PRESETS.find((p) => isPreset(s, p))
  return (
    <section>
      <h2>Presets</h2>
      <div className="presets">
        {PRESETS.map((p) => <button key={p.name} aria-pressed={p === now} title={p.about} onClick={() => change((x) => applyPreset(x, p))}>{p.name}</button>)}
      </div>
      <p className="hint">{now?.about ?? 'Sets fonts, weights and sizes in one go. You can change everything after.'}</p>
    </section>
  )
}

function Maximum({ system: s }: { system: System }) {
  const each = isPerFont(s)
  return (
    <section>
      <h2>Maximum sizes</h2>
      {s.fonts.length > 1 && (
        <div className="toggles" role="group" aria-label="What the maximum counts for">
          <button aria-pressed={!each} onClick={() => each && change((x) => countPerFont(x, false))}>In total</button>
          <button aria-pressed={each} onClick={() => !each && change((x) => countPerFont(x, true))}>Per font</button>
        </div>
      )}
      {each
        ? s.fonts.map((f) => <Row key={f.for} label={JOB[f.for].label}><NumberField label={`Maximum sizes for ${JOB[f.for].label}`} value={f.max} min={1} max={20} commit={(n) => change((x) => withMax(x, n, f.for))} /></Row>)
        : <Row label={s.fonts.length > 1 ? 'All fonts' : 'Maximum'}><NumberField label="Maximum font sizes" value={s.limits.type} min={1} max={40} commit={(n) => change((x) => withMax(x, n))} /></Row>}
    </section>
  )
}

function ScaleBuilder({ system: s, job }: { system: System; job: Job }) {
  const made = madeBy(s, job)
  const text = job === 'body'
  const [by, setBy] = useState<Recipe['by']>(made?.by ?? 'hand')
  // What is filled in while no ratio or thread has been picked yet.
  const [ratioDraft, setRatioDraft] = useState({ by: 'ratio' as const, ratio: 0, body: textPx(s, job), even: true })
  const [threadDraft, setThreadDraft] = useState({ by: 'thread' as const, thread: 0, start: text ? 12 : textPx(s, job) })
  const ratio = made?.by === 'ratio' ? made : ratioDraft
  const thread = made?.by === 'thread' ? made : threadDraft
  const make = (next: Recipe) => change((x) => makeSizes(x, job, next))
  const setRatio = (patch: Partial<typeof ratioDraft>) => { const next = { ...ratio, ...patch }; setRatioDraft({ ...next, ratio: 0 }); if (next.ratio) make(next) }
  const setThread = (patch: Partial<typeof threadDraft>) => { const next = { ...thread, ...patch }; setThreadDraft({ ...next, thread: 0 }); if (next.thread) make(next) }
  // With a low maximum two sets can end up as the same sizes, one of them is enough then.
  const sets = setsFor(useOf(s, job)).map((scale) => {
    const recipe = { by: 'hand' as const, scale, body: textPx(s, job) }
    return { recipe, steps: sizes(sizesOf(makeSizes(s, job, recipe), job)) }
  })
  const [least, most] = [text ? 12 : 8, { title: 128, heading: 64, body: 24, label: 24 }[job]]

  return (
    <>
      <div className="toggles" role="group" aria-label="Way to build the sizes">
        {([['hand', 'Sets'], ['ratio', 'Ratio'], ['thread', 'Thread']] as const).map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}
      </div>
      {by === 'hand' && (
        <>
          <p className="hint">Picked by hand: close together for text, further apart for headings.</p>
          <div className="scales">
            {sets.filter((x, i) => sets.findIndex((y) => y.steps === x.steps) === i).map(({ recipe, steps }) => (
              <button key={recipe.scale} aria-pressed={steps === sizes(sizesOf(s, job))} onClick={() => make(recipe)}><b>{SCALE_LABEL[recipe.scale]}</b>{steps}</button>
            ))}
          </div>
        </>
      )}
      {by === 'ratio' && (
        <>
          <p className="hint">Each size is the last one times the ratio. Small ratios suit apps, large ones suit articles and landing pages.</p>
          <Row label={text ? 'Text size' : 'Smallest size'}><NumberField label={text ? 'Text size' : 'Smallest size'} value={ratio.body} min={least} max={most} commit={(body) => setRatio({ body })} /></Row>
          <select className="wide" aria-label="Ratio" value={ratio.ratio || ''} onChange={(e) => setRatio({ ratio: Number(e.target.value) })}>
            {!ratio.ratio && <option value="">Pick a ratio</option>}
            {RATIO_NAMES.map(([n, name]) => <option key={n} value={n}>{n} {name}{RATIO_USE[n] ? `, ${RATIO_USE[n]}` : ''}</option>)}
          </select>
          <div className="toggles" role="group" aria-label="Rounding">
            <button aria-pressed={ratio.even} title="To 2 for text, to 4 from 20px up" onClick={() => setRatio({ even: true })}>Even numbers</button>
            <button aria-pressed={!ratio.even} onClick={() => setRatio({ even: false })}>Whole numbers</button>
          </div>
        </>
      )}
      {by === 'thread' && (
        <>
          <p className="hint">Golden thread: the first jump is the number you pick, and every next one grows by it. A bigger number gives bigger headings.</p>
          <div className="toggles" role="group" aria-label="Golden thread">
            {THREADS.map((n) => <button key={n} aria-pressed={thread.thread === n} onClick={() => setThread({ thread: n })}>{n}</button>)}
          </div>
          <Row label="Smallest size"><NumberField label="Smallest size" value={thread.start} min={8} max={most} commit={(start) => setThread({ start })} /></Row>
        </>
      )}
    </>
  )
}

function Sizes({ system: s, job }: { system: System; job: Job }) {
  const steps = sizesOf(s, job)
  // Setting the line heights first and then trying sizes keeps everything on the page in place.
  const [keepLines, setKeepLines] = useState(false)
  const save = (list: TypeStep[]) => edit((p) => ({ ...p, system: withSizes(p.system, job, [...list].sort((a, b) => a.px - b.px)) }))
  const patch = (name: string, to: Partial<TypeStep>) => save(steps.map((t) => (t.name === name ? { ...t, ...to } : t)))
  const add = () => {
    const [a, b] = [steps.at(-2)?.px ?? 0, steps.at(-1)?.px ?? 0]
    save([...steps, textStep(freeName(s.type, job === 'body' ? 'size-' : `${job}-`), b ? Math.ceil((2 * b - a) / 4) * 4 : 16, job)])
  }
  const full = steps.length >= limitOf(s, job)
  return (
    <>
      <div className="steps typed">
        <span>Name</span><span>px</span><span title="Line height in px">Line</span><span />
        {steps.map((t) => (
          <div key={t.name} className="step">
            <Field label="Name" value={t.name} commit={(v) => rename('type', t.name, v)} />
            <NumberField label={`${t.name} in px`} value={t.px} min={1} max={2000} commit={(px) => patch(t.name, keepLines ? { px, line: linePx(t) / px } : textStep(t.name, px, job))} />
            <NumberField label={`${t.name} line height`} value={linePx(t)} min={1} max={2000} commit={(v) => patch(t.name, { line: v / t.px })} />
            <RemoveButton group="type" name={t.name} />
          </div>
        ))}
      </div>
      <button className="wide" disabled={full} onClick={add}><Plus /> Add a size</button>
      {full && <p className="hint">{isPerFont(s) || s.fonts.length === 1 ? `The maximum is ${limitOf(s, job)}.` : `The maximum for all fonts is ${s.limits.type}.`} Raise it to add more.</p>}
      <button className="wide" aria-pressed={keepLines} title="When you change a size, its line height stays. Set the line heights first, then try sizes." onClick={() => setKeepLines(!keepLines)}>{keepLines ? <Lock /> : <LockOpen />} Keep line heights</button>
    </>
  )
}

// ---------- the page ----------

const look = (s: System, t: TypeStep, weight = fontOf(s, t.font).weights[0]) =>
  ({ fontSize: `${t.px / 16}rem`, lineHeight: t.line, fontFamily: fontStack(fontOf(s, t.font).family), fontWeight: weight })

export function FontsView({ system: s }: { system: System }) {
  const ladder = (job: Job): ReactNode => {
    const steps = sizesOf(s, job)
    return <Ladder steps={steps} jumps={typeJumps(steps, madeBy(s, job)?.by === 'ratio')} caption="Compared to the size before">{(t) => <span className="specimen" style={look(s, t)}>Aa</span>}</Ladder>
  }
  return (
    <>
      {s.fonts.length === 1 ? ladder('body') : s.fonts.map((f) => (
        <section key={f.for} className="font-block">
          <h2>{JOB[f.for].label}</h2>
          <p className="hint">{f.family}. {JOB[f.for].about}.</p>
          {ladder(f.for)}
        </section>
      ))}
      {s.type.length > 0 && <TextSample system={s} />}
    </>
  )
}

/** Numbers don't show whether a scale works. A title, a paragraph and a caption next to each other do. */
function TextSample({ system: s }: { system: System }) {
  const text = pickSize(s, 'body', textPx(s, 'body'))
  const intro = sizesOf(s, 'body').find((t) => t.px > text.px) ?? text
  const heavy = (t: TypeStep) => fontOf(s, t.font).weights.at(-1)
  const title = pickSize(s, 'title', 999)
  // In a small scale the title itself is close to 32, and the heading has to stay below it.
  const heading = pickSize(s, 'heading', Math.min(32, title.px * 0.8))
  const lines: [TypeStep, string, number?][] = [
    [title, 'Dinner is on its way', heavy(title)],
    [intro, 'Your table is ready, and the kitchen already knows what you want.'],
    [heading, 'Split the bill', heavy(heading)],
    [text, 'Everyone pays for what they had. Pick your dishes, add a tip and you are done. Nobody has to wait for the waiter, and nobody has to do the math at the end of a long evening.'],
    [pickSize(s, 'label', 0), 'Prices include tax. Changed your mind? You can edit your order for two minutes.'],
  ]
  return (
    <section className="text-sample">
      <h2>On real text</h2>
      {lines.sort(([a], [b]) => b.px - a.px).map(([t, words, weight]) => <div key={words}><span className="hint">{t.name} {t.px}/{linePx(t)}</span><p style={look(s, t, weight)}>{words}</p></div>)}
    </section>
  )
}

// ---------- loading ----------

const loaded = new Map<string, Promise<number[]>>()

/** Loads a family from Google Fonts. Gives back the weights it has, or none when it isn't there. */
export function loadFont(name: string): Promise<number[]> {
  const all = WEIGHTS.map(([w]) => w)
  if (name === 'Inter') return Promise.resolve(all)
  const load = async () => {
    // Google leaves out the weights a family doesn't have, and refuses a family it doesn't know.
    const res = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name)}:wght@${all.join(';')}&display=swap`)
    if (!res.ok) return []
    const css = await res.text()
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }))
    return all.filter((w) => css.includes(`font-weight: ${w};`))
  }
  if (!loaded.has(name)) loaded.set(name, load().catch(() => []))
  return loaded.get(name)!
}

export const useFonts = (families: string[]) => {
  const key = families.join('|')
  useEffect(() => { key.split('|').forEach((f) => void loadFont(f)) }, [key])
}

/** The weights a family has. null while it is loading. */
function useWeights(family: string) {
  const [found, setFound] = useState<{ family: string; weights: number[] } | null>(null)
  useEffect(() => {
    let live = true
    void loadFont(family).then((weights) => { if (live) setFound({ family, weights }) })
    return () => { live = false }
  }, [family])
  return found?.family === family ? found.weights : null
}
