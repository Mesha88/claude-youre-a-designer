// Opens a website in the Chrome or Edge on this computer and takes pictures of its main pages.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Snapshot } from '../src/core/protocol.ts'

const WIDTH = 1440
const TALLEST = 2700

const browserPath = () => [
  process.env.CHROME_PATH,
  ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].flatMap((d) => d ? [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')] : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((p) => p && existsSync(p))

type Send = (method: string, params?: object) => Promise<any>

/** A private browser with an empty profile, so the user's own sign-ins are never used. */
async function withBrowser<T>(signal: AbortSignal, work: (open: () => Promise<{ send: Send; loaded: () => Promise<unknown> }>) => Promise<T>): Promise<T> {
  const path = browserPath()
  if (!path) throw new Error('Taking snapshots needs Chrome or Edge on this computer. You can still drop in your own screenshots.')
  const profile = await mkdtemp(join(tmpdir(), 'wizard-'))
  const child = spawn(path, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--no-first-run', '--disable-extensions', '--disable-sync', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const closed = new Promise<void>((ok) => child.once('close', () => ok()))
  const [input, output] = [child.stdio[3] as Writable, child.stdio[4] as Readable]
  const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>()
  const onLoad = new Map<string, () => void>()
  const giveUp = (why: string) => { for (const w of waiting.values()) w.no(new Error(why)); waiting.clear() }
  const stop = () => { giveUp('Stopped.'); child.kill() }
  signal.addEventListener('abort', stop)
  child.once('error', (e) => giveUp(e.message))
  child.once('close', () => giveUp('The browser closed before the snapshot was ready.'))
  input.on('error', () => {})

  let id = 0
  let rest = Buffer.alloc(0)
  output.on('data', (chunk: Buffer) => {
    rest = Buffer.concat([rest, chunk])
    for (let end = rest.indexOf(0); end >= 0; end = rest.indexOf(0)) {
      const msg = JSON.parse(rest.subarray(0, end).toString('utf8'))
      rest = rest.subarray(end + 1)
      if (msg.method === 'Page.loadEventFired') onLoad.get(msg.sessionId)?.()
      const w = waiting.get(msg.id)
      if (!w) continue
      waiting.delete(msg.id)
      if (msg.error) w.no(new Error(msg.error.message))
      else w.ok(msg.result)
    }
  })
  const call = (method: string, params: object, sessionId?: string) => new Promise<any>((ok, no) => {
    waiting.set(++id, { ok, no })
    input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`)
  })
  try {
    return await work(async () => {
      const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
      const send: Send = (method, params = {}) => call(method, params, sessionId)
      await send('Page.enable')
      await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: false })
      return { send, loaded: () => new Promise<void>((ok) => onLoad.set(sessionId, ok)) }
    })
  } finally {
    signal.removeEventListener('abort', stop)
    child.kill()
    await Promise.race([closed, sleep(3000)])
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
  }
}

// Closes a cookie banner by refusing where that is offered, then scrolls once so late images load.
const SETTLE = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const buttons = [...document.querySelectorAll('button, [role=button]')].filter((b) => b.offsetWidth && b.textContent.trim().length < 40)
  buttons.find((b) => /^(reject|decline|deny|only necessary|necessary only|essential only|use necessary)/i.test(b.textContent.trim()))?.click()
  for (const el of document.querySelectorAll('body *')) {
    const c = getComputedStyle(el)
    if ((c.position === 'fixed' || c.position === 'sticky') && el.offsetHeight > 40 && el.getBoundingClientRect().top > 60 && /cookie|consent|gdpr/i.test(el.textContent)) el.style.setProperty('display', 'none', 'important')
  }
  for (let y = 0; y < ${TALLEST}; y += 700) { scrollTo(0, y); await wait(120) }
  scrollTo(0, 0)
  await wait(400)
  return Math.min(${TALLEST}, Math.max(900, document.documentElement.scrollHeight))
})()`

// Main pages are what the site itself puts first in its navigation.
const LINKS = `(() => {
  const skip = /log-?in|sign-?(in|up)|register|legal|privacy|terms|cookie|cart|checkout|account|search|download|contact|status|\\.(pdf|zip|xml)$|^\\/(home|homepage|index)\\b|^\\/[a-z]{2}(-[a-z]{2})?\\/?$/i
  const host = (h) => h.replace(/^www\\./, '')
  const seen = new Set([location.pathname.replace(/\\/$/, '')])
  const out = []
  for (const a of [...document.querySelectorAll('header a[href], nav a[href]'), ...document.querySelectorAll('main a[href]')]) {
    const u = new URL(a.href, location.href)
    const path = u.pathname.replace(/\\/$/, '')
    if (!/^https?:$/.test(u.protocol) || host(u.hostname) !== host(location.hostname) || seen.has(path) || skip.test(u.pathname)) continue
    seen.add(path)
    out.push({ url: u.origin + u.pathname, depth: path.split('/').length })
  }
  return out.sort((a, b) => a.depth - b.depth).map((l) => l.url).slice(0, 6)
})()`

// What the page is really set in, so taste is read from numbers and not guessed from pixels.
const FACTS = `(() => {
  const count = {}
  const add = (kind, value, n) => { (count[kind] ??= {})[value] = (count[kind][value] ?? 0) + n }
  for (const el of [...document.querySelectorAll('body *')].slice(0, 4000)) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const c = getComputedStyle(el)
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('')
    if (text) { add('Type', c.fontFamily.split(',')[0].replace(/"/g, '') + ' ' + c.fontSize + '/' + c.lineHeight + ' weight ' + c.fontWeight + ' tracking ' + c.letterSpacing, text.length); add('Text colors', c.color, text.length) }
    if (!/rgba\\(0, 0, 0, 0\\)|transparent/.test(c.backgroundColor)) add('Fills', c.backgroundColor, Math.round(r.width * r.height / 1000))
    if (parseFloat(c.borderTopWidth)) add('Lines', c.borderTopWidth + ' ' + c.borderTopColor, 1)
    if (parseFloat(c.borderTopLeftRadius)) add('Corners', c.borderTopLeftRadius, 1)
    if (c.boxShadow !== 'none') add('Shadows', c.boxShadow.slice(0, 90), 1)
  }
  return Object.entries(count).map(([k, v]) => k + ': ' + Object.entries(v).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([x, n]) => x + ' (' + n + ')').join('; ')).join('\\n')
})()`

export async function snapshot(address: string, signal: AbortSignal): Promise<Snapshot> {
  const url = new URL(/^\w+:\/\//.test(address) ? address : `https://${address}`)
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only web links can be opened.')
  const time = AbortSignal.any([signal, AbortSignal.timeout(60_000)])

  return withBrowser(time, async (open) => {
    const run = async (send: Send, expression: string) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
    const visit = async (link: string) => {
      const { send, loaded } = await open()
      const ready = loaded()
      const { errorText } = await send('Page.navigate', { url: link })
      if (errorText) throw new Error(`${new URL(link).hostname} could not be opened (${errorText}).`)
      await Promise.race([ready, sleep(12_000)])
      await sleep(1000)
      const height = (await run(send, SETTLE)) ?? 900
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78, captureBeyondViewport: true, clip: { x: 0, y: 0, width: WIDTH, height, scale: 1 } })
      return { send, page: { url: link, jpeg: data as string } }
    }
    const first = await visit(url.href)
    const [title, facts, links] = await Promise.all([run(first.send, 'document.title'), run(first.send, FACTS), run(first.send, LINKS)])
    const home = url.pathname === '/' ? [] : [`${url.origin}/`]
    const more = await Promise.allSettled([...home, ...((links as string[] | undefined) ?? [])].slice(0, 2).map(visit))
    return {
      title: (title as string) || url.hostname, facts: (facts as string) ?? '',
      pages: [first.page, ...more.flatMap((m) => (m.status === 'fulfilled' ? [m.value.page] : []))],
    }
  })
}
