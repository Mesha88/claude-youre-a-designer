// The moodboard step: collect, say what you like, then approve the direction the AI sums up from it.
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowRight, Check } from 'lucide-react'
import { MOST_PICTURES, askForTaste, boardKey } from '../ai.ts'
import { TYPE_SCALES, bodyOf } from '../core/fonts.ts'
import type { Direction } from '../core/protocol.ts'
import { applyDirection, approved } from '../core/taste.ts'
import { rem } from '../core/tokens.ts'
import { withSystem } from '../core/tree.ts'
import { edit, get, go, onCanvas, say, set, undo, use, type Project } from '../store.ts'
import { Canvas } from './Canvas.tsx'
import { JobBar, LinkBox, Notice, Toolbar } from './Composer.tsx'
import { onTop } from './Palette.tsx'
import { NeedsAi, useReady } from './parts.tsx'
import { LayersPanel, Selected } from './Side.tsx'
import { useFonts } from './Fonts.tsx'
import { fontStack } from './Tree.tsx'

export function MoodStep() {
  const project = use((s) => s.project)
  const { refs, sites, marks } = onCanvas(project, 'mood')
  const [reviewing, setReviewing] = useState(false)
  const ready = useReady()
  const { taste } = project
  // A board that didn't change since keeps its summary, so going back and forth costs nothing.
  const fresh = !!taste && taste.of === boardKey(project)
  const next = async () => { if (fresh || await askForTaste()) setReviewing(true) }
  return (
    <div className="workspace">
      {/* Picking something from the list while reviewing brings the board back first, so it can be shown. */}
      <div style={{ display: 'contents' }} onClickCapture={() => flushSync(() => setReviewing(false))}><LayersPanel /></div>
      {reviewing && taste ? <Review taste={taste} picked={project.direction} back={() => setReviewing(false)} /> : (
        <>
          <Canvas><Toolbar />{!refs.length && !sites.length && <Start />}<LinkBox /></Canvas>
          <aside className="panel right">
            <Selected />
            <section>
              <h2>What do you have in mind?</h2>
              <textarea rows={4} aria-label="What do you have in mind?" placeholder="What are you making, who is it for, and how should it feel?" value={project.idea} onChange={(e) => edit((p) => ({ ...p, idea: e.target.value }), 'idea')} />
            </section>
            <div className="next">
              <p className="hint">{!refs.length ? 'Add at least one picture or site first.'
                : !marks.length ? 'Tip: comment on two or three things you like first. It makes the summary sharper.'
                  : fresh ? 'Nothing changed since the last summary.' : 'Done commenting? The AI sums up what you like, and you approve the direction.'}</p>
              {refs.length > MOST_PICTURES && <p className="hint">Only the first {MOST_PICTURES} pictures are looked at.</p>}
              <button className="wide primary" disabled={!refs.length || !(ready || fresh)} onClick={() => void next()}>Next: see the summary <ArrowRight /></button>
              <NeedsAi wide />
              <button className="wide" onClick={() => go('system')}>{project.direction ? 'Go to design system' : 'Skip to design system'}</button>
            </div>
          </aside>
        </>
      )}
    </div>
  )
}

const Start = () => (
  <div className="canvas-empty">
    <h1>Collect what you like</h1>
    <p>Drop pictures here, paste them, or paste a link below. A link brings in the three main pages of that site.</p>
    <p>Then press <kbd>M</kbd> and click on anything to say what you like, or to ask the AI why it looks good.</p>
  </div>
)

function Review({ taste, picked, back }: { taste: NonNullable<Project['taste']>; picked: Direction | null; back: () => void }) {
  const isPicked = (d: Direction) => JSON.stringify(approved(taste, d)) === JSON.stringify(picked)
  const [at, setAt] = useState(() => Math.max(0, taste.directions.findIndex(isPicked)))
  const [wish, setWish] = useState('')
  const [ready, busy] = [useReady(), use((s) => !!s.job)]
  const d = taste.directions[at] ?? taste.directions[0]!
  const update = async () => { if (await askForTaste(wish.trim())) { setWish(''); setAt(0) } }
  const approve = () => {
    // Approving the same one again would throw away what was changed in the design system since.
    if (isPicked(d)) return go('system')
    edit((p) => withSystem({ ...p, direction: approved(taste, d) }, applyDirection(p.system, d)))
    set({ section: 'type' })
    go('system')
    say(`${d.name} set your fonts, sizes, colors and corners. Go through them one by one with Next.`, false, undo)
  }
  return (
    <>
      <main className="stage review">
        <header className="stage-head"><h1>This is what your board says</h1><p className="lead">{taste.summary}</p></header>
        <Notice />
        <JobBar />
        <section>
          <h2>What you like</h2>
          <ul className="likes">
            {taste.likes.map((l) => <li key={l.point}><span>{l.from.length ? l.from.map((f) => <b key={f} className="tag" data-role="take" title={get().project.marks.find((m) => m.label === f)?.note}>{f}</b>) : <Check className="good" />}</span>{l.point}</li>)}
          </ul>
        </section>
        <section>
          <h2>The direction</h2>
          <div className="picks" role="group" aria-label="Directions">
            {taste.directions.map((x, i) => <button key={x.name} aria-pressed={x === d} onClick={() => setAt(i)}>{isPicked(x) && <Check />}{x.name}{i === 0 && <span className="hint">Best fit</span>}</button>)}
          </div>
          <article className="direction">
            <Specimen d={d} />
            <div className="direction-text">
              <p className="lead">{d.feels}</p>
              <p>{d.why}</p>
              <ul className="ticks">{d.rules.map((r) => <li key={r}><Check className="good" />{r}</li>)}</ul>
              <p><b>Avoid:</b> {d.avoid}</p>
              <p className="hint">{d.heading === d.body ? d.heading : `${d.heading} and ${d.body}`}. Font sizes {TYPE_SCALES[d.scale].join(', ')}, text at {bodyOf(d.scale, d.base)}. Corners {d.radius}.</p>
            </div>
          </article>
        </section>
      </main>
      <aside className="panel right">
        <section>
          <h2>Not quite right?</h2>
          <textarea rows={4} aria-label="What should be different?" placeholder="Say what should be different, such as: calmer, and the green only on buttons" value={wish} onChange={(e) => setWish(e.target.value)} />
          <button className="wide" disabled={!ready || !wish.trim()} onClick={() => void update()}>Update the summary</button>
          <NeedsAi wide />
        </section>
        <div className="next">
          <p className="hint">{isPicked(d) ? 'You approved this one.' : 'Approving sets your fonts, sizes, colors and corners. Next you go through each of them, and you can change everything.'}</p>
          <button className="wide primary" disabled={busy} onClick={approve}>{isPicked(d) ? 'Go to design system' : `Approve ${d.name}`} <ArrowRight /></button>
          <button className="wide" onClick={back}>Back to the board</button>
        </div>
      </aside>
    </>
  )
}

function Specimen({ d }: { d: Direction }) {
  useFonts([d.heading, d.body])
  const ink = onTop(d.page)
  return (
    <div className="taste" style={{ background: d.page, color: ink, fontFamily: fontStack(d.body), fontSize: rem(bodyOf(d.scale, d.base)) }}>
      <p style={{ fontFamily: fontStack(d.heading), fontSize: rem(TYPE_SCALES[d.scale].at(-1)!) }}>Made to be used every day</p>
      <p>Good tools disappear while you work. This is what a paragraph looks like in this direction.</p>
      <span style={{ background: d.brand, color: onTop(d.brand), borderRadius: rem(d.radius) }}>Get started</span>
      <div>{[d.brand, ...d.accents].map((c) => <i key={c} style={{ background: c, borderRadius: rem(d.radius) }} title={c} />)}</div>
    </div>
  )
}
