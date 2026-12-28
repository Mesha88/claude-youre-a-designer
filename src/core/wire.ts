// The look of low fidelity prototypes: one grey stylesheet, sized by the design system, so the AI only writes markup.
import type { Job } from './fonts.ts'
import { rem, type System } from './tokens.ts'
import { nearest, pickSize } from './tree.ts'

/** A field someone wrote in. What is around it would draw its bar over those words, so it stops. */
const TYPED = ':is(input, textarea):read-write:not(:placeholder-shown)'
/** Loose words beside a field get an element of their own, so they keep their bar. It also runs inside the page, so it can't use anything from here. */
export function wrapLoose(body: HTMLElement) {
  for (const el of body.querySelectorAll(':has(input, textarea)')) {
    for (const n of [...el.childNodes]) if (n.nodeType === 3 && n.textContent!.trim()) { const span = document.createElement('span'); n.replaceWith(span); span.append(n) }
  }
}

export function wireCss(s: System): string {
  const t = (job: Job, px: number) => rem(pickSize(s, job, px).px)
  const sp = (px: number) => rem(nearest(s.space, px).px)
  const r = s.radius.length ? rem(nearest(s.radius, 6).px) : '0'
  return `
html { filter: grayscale(1); background: #fff; }
*, ::before, ::after { box-sizing: border-box; }
body { margin: 0; color: #1c1c1c; font: 400 ${t('body', 16)}/1.5 Arial, sans-serif; }
h1, h2, h3, p, ul, ol, figure { margin: 0; padding: 0; }
h1 { font-size: ${t('title', 34)}; line-height: 1.2; } h2 { font-size: ${t('heading', 22)}; line-height: 1.3; } h3 { font-size: ${t('heading', 17)}; }
small, .small { font-size: ${t('label', 13)}; } .muted { color: #595959; } a { color: inherit; }
ul, ol { list-style: none; } table { width: 100%; border-collapse: collapse; } th, td { padding: ${sp(8)}; border-bottom: 1px solid #c4c4c4; text-align: left; }
button, .button { display: inline-flex; align-items: center; justify-content: center; gap: ${sp(8)}; padding: ${sp(8)} ${sp(16)}; border: 1px solid #767676; border-radius: ${r}; background: #fff; color: inherit; font: inherit; text-decoration: none; cursor: pointer; }
button.primary, .button.primary { background: #333; border-color: #333; color: #fff; } button.plain { border-color: transparent; }
button:hover, .button:hover { background: #ececec; } button.primary:hover, .button.primary:hover { background: #111; }
[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current] { background: #dcdcdc; }
label { display: grid; gap: ${sp(4)}; } input, select, textarea { width: 100%; padding: ${sp(8)} ${sp(12)}; border: 1px solid #767676; border-radius: ${r}; background: #fff; color: inherit; font: inherit; }
input[type="checkbox"], input[type="radio"] { width: auto; }
.page { max-width: ${rem(1120)}; margin-inline: auto; padding: ${sp(32)}; display: grid; gap: ${sp(32)}; }
.bar { display: flex; align-items: center; justify-content: space-between; gap: ${sp(16)}; padding: ${sp(12)} ${sp(32)}; border-bottom: 1px solid #c4c4c4; }
.row { display: flex; align-items: center; gap: ${sp(12)}; } .col { display: grid; gap: ${sp(12)}; align-content: start; } .between { justify-content: space-between; } .wrap { flex-wrap: wrap; } .grow { flex: 1; min-width: 0; }
.grid2, .grid3, .grid4 { display: grid; gap: ${sp(16)}; grid-template-columns: repeat(2, minmax(0, 1fr)); } .grid3 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .grid4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.split { display: grid; gap: ${sp(32)}; grid-template-columns: ${rem(240)} minmax(0, 1fr); }
.card { display: grid; gap: ${sp(8)}; align-content: start; padding: ${sp(16)}; border: 1px solid #c4c4c4; border-radius: ${r}; background: #f6f6f6; color: inherit; text-decoration: none; text-align: left; }
.card:is([aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current]) { border-color: #333; background: #dcdcdc; } .card .badge { background: #fff; }
.badge { padding: 0 ${sp(8)}; border-radius: 99rem; background: #dcdcdc; font-size: ${t('label', 13)}; }
.image { aspect-ratio: 16 / 10; border: 1px solid #c4c4c4; background: linear-gradient(to top right, transparent 49.8%, #c4c4c4 49.8% 50.2%, transparent 50.2%), linear-gradient(to bottom right, #ececec 49.8%, #c4c4c4 49.8% 50.2%, #ececec 50.2%); }
[data-goto] { cursor: pointer; }
@media (max-width: 700px) { .split, .grid3, .grid4 { grid-template-columns: minmax(0, 1fr); } .page { padding: ${sp(16)}; } }
/* A line through the text, as thick as the letters are high, is a bar that breaks where the words do. */
html[data-bars] { *, ::placeholder { -webkit-text-fill-color: transparent; text-decoration: line-through 0.62em var(--bar, #c9c9c9); text-decoration-skip-ink: none; }
  h1, h2, h3, strong, b, th { --bar: #a3a3a3; } .primary { --bar: #cfcfcf; } [aria-current], [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], .badge { --bar: #8f8f8f; }
  ${TYPED} { -webkit-text-fill-color: currentColor; } ${TYPED}, :has(${TYPED}) { text-decoration: none; } }`
}

/** Prototypes can't load anything from the internet, whatever the AI writes. */
const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">`
/** The policy says nothing about video calls, which can also send data. */
const NO_CALLS = '<script>delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection</script>'

/** script: runs last, in a block of its own, so a name in it can't clash with one in the page. bars: shows bars instead of words, which are still there to read out. */
export const wirePage = (s: System, body: string, script = '', bars = false) =>
  `<!doctype html><html${bars ? ' data-bars' : ''}><head>${POLICY}<meta name="viewport" content="width=device-width">${script && NO_CALLS}<style>${wireCss(s)}</style></head><body>${body}${script && `<script>{${script}}</script>`}</body></html>`

/** Shown when no AI is connected, so the canvas can still be tried. */
export const SAMPLE_WIRE = `<header id="top-bar" class="bar"><strong id="brand">Harbour</strong><nav id="nav" class="row"><a id="nav-trips" href="#" aria-current="page" data-note="Shows booked trips">Trips</a><a id="nav-saved" href="#" data-note="Shows saved routes">Saved</a><button id="new-trip" class="primary" data-note="Starts a new trip">Plan a trip</button></nav></header>
<main id="content" class="page">
<div id="heading" class="col"><h1 id="title">Upcoming trips</h1><p id="subtitle" class="muted">Three crossings booked before the end of March.</p></div>
<input id="search" type="search" placeholder="Search by port or date" data-note="Filters the list as you type">
<section id="trips" class="grid3">
<article id="trip-1" class="card" data-note="Opens the trip"><div class="image"></div><h3>Split to Ancona</h3><p>Fri 9 Jan, 20:00</p><small class="muted">Cabin for two</small></article>
<article id="trip-2" class="card" data-note="Opens the trip"><div class="image"></div><h3>Bar to Bari</h3><p>Sat 14 Feb, 22:00</p><small class="muted">Deck seat</small></article>
<article id="trip-3" class="card" data-note="Opens the trip"><div class="image"></div><h3>Rijeka to Zadar</h3><p>Sun 22 Mar, 08:30</p><small class="muted">Car and one passenger</small></article>
</section>
<p id="help" class="muted">You can change a crossing for free until 24 hours before it leaves.</p>
</main>
<script>document.getElementById('search').oninput = (e) => document.querySelectorAll('.card').forEach((c) => { c.style.display = c.textContent.toLowerCase().includes(e.target.value.toLowerCase()) ? '' : 'none' })</script>`
