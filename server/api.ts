import Anthropic from '@anthropic-ai/sdk'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { parseEnv } from 'node:util'
import type { Plugin } from 'vite'
import type {
  BriefRequest, BuildEvent, BuildRequest, FeaturePlan, FeatureRequest, Plan, PlanRequest, Proposal, Retry, RolesRequest, RuleRequest, ScreenEvent, ScreenRequest, Status, Taste, TasteRequest, TextEvent, WhyRequest,
} from '../src/core/protocol.ts'
import { addComponents, componentProblems, instances } from '../src/core/library.ts'
import { proposalProblems, withStates } from '../src/core/roles.ts'
import { applyRule, readComponent, ruleProblems, type RuleAnswer, type WireComponent } from '../src/core/rule.ts'
import { tasteProblems, tidyDirection } from '../src/core/taste.ts'
import { drawn } from '../src/core/tokens.ts'
import { applyPatch, check, clean, fromWire, keepFunction, lostFunction, type Upsert, type WireNode } from '../src/core/tree.ts'
import { TOOLS, prepare, runTool } from './build.ts'
import { askClaude, signedIn } from './claude.ts'
import { projects } from './files.ts'
import * as P from './prompt.ts'
import { snapshot } from './snapshot.ts'

const MODEL = 'claude-opus-5-6'
const MAX_BODY = 100 * 1024 * 1024
/** Enough for a large task. Stops a build that goes in circles from spending without end. */
const MAX_TURNS = 80

// Shared by every AI call. If the model declines a request, the API retries it on a fallback model.
const base = {
  model: MODEL,
  max_tokens: 64000,
  thinking: { type: 'adaptive' as const },
  betas: ['server-side-fallback-2026-07-01' as const],
  fallbacks: 'default' as const,
}

/** An API key or sign-in wins. Without one, Claude Code on this computer answers. */
let via: 'api' | 'claude' | null = null

async function status(): Promise<Status> {
  // Read here, not at startup, so adding or fixing a key only needs "Check again".
  if (existsSync('.env')) Object.assign(process.env, parseEnv(await readFile('.env', 'utf8')))
  try {
    await new Anthropic().models.retrieve(MODEL)
    via = 'api'
    return { connected: true, reason: '' }
  } catch (e) {
    via = null
    // A key that is there but doesn't work is said, not quietly replaced by something that bills elsewhere.
    if (e instanceof Anthropic.APIError && !(e instanceof Anthropic.APIConnectionError)) return { connected: false, reason: explain(e) }
    if (!await signedIn()) return { connected: false, reason: explain(e) }
    via = 'claude'
    return { connected: true, reason: 'Answers come from Claude Code on this computer and count toward your Claude plan.' }
  }
}

function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'The AI sign-in was refused. Check the key or sign in again.'
  if (e instanceof Anthropic.PermissionDeniedError) return 'This account is not allowed to use the model.'
  if (e instanceof Anthropic.RateLimitError) return 'The AI is rate limited. Wait a minute, then try again.'
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the AI. Check your internet connection.'
  if (e instanceof Anthropic.APIError) return `The AI returned an error (${e.status}): ${e.message}`
  if (e instanceof Anthropic.AnthropicError) return 'No AI sign-in found. Run claude auth login in a terminal to use your Claude plan, or add a line ANTHROPIC_API_KEY=your key to a file named .env in the project folder. Then check again.'
  return e instanceof Error ? e.message : String(e)
}

function assertFinished(m: Anthropic.Beta.BetaMessage) {
  if (m.stop_reason === 'end_turn') return
  if (m.stop_reason === 'refusal') throw new Error('The AI declined this request. Reword it and try again.')
  if (m.stop_reason === 'max_tokens') throw new Error('The answer got too long to finish. Ask for a smaller part.')
  // schema_enforcement_failed lands here too: the answer didn't fit the format, and asking again can work.
  throw new Error('The AI stopped before the answer was complete. Nothing was changed. Try again.')
}

const textOf = (m: Anthropic.Beta.BetaMessage) => m.content.map((b) => (b.type === 'text' ? b.text : '')).join('')

type Send<E> = (e: E) => void
type Content = string | Anthropic.Beta.BetaContentBlockParam[]

const start = (system: string, messages: Anthropic.Beta.BetaMessageParam[], signal: AbortSignal, extra: { schema?: object; tools?: Anthropic.Beta.BetaTool[]; quick?: boolean } = {}) =>
  new Anthropic().beta.messages.stream({
    ...base,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    // Someone is watching a small edit happen, so it thinks less and starts sooner.
    output_config: { effort: extra.quick ? 'low' : 'medium', ...(extra.schema && { format: { type: 'json_schema', schema: extra.schema as Record<string, unknown> } }) },
    ...(extra.tools && { tools: extra.tools }),
    messages,
  }, { signal })

interface Reply { text: string; /** What to send back when the answer has to be corrected. */ content: Content }

async function answer(system: string, messages: Anthropic.Beta.BetaMessageParam[], signal: AbortSignal, o: { schema?: object; quick?: boolean; onText?: (soFar: string, added: string) => void } = {}): Promise<Reply> {
  if (via === 'claude') {
    const text = await askClaude(system, messages, { model: MODEL, effort: o.quick ? 'low' : 'medium', signal, schema: o.schema, onText: o.onText })
    return { text, content: text }
  }
  const stream = start(system, messages, signal, o)
  if (o.onText) stream.on('text', (added, soFar) => o.onText!(soFar, added))
  const message = await stream.finalMessage()
  assertFinished(message)
  return { text: textOf(message), content: message.content }
}

/** Asks once, checks the answer in code, and asks once more with the reasons when it breaks a rule. */
async function settle<T>(
  ask: { system: string; content: Content; schema?: object; read: (text: string) => T; problems: (value: T) => string[]; onText?: (soFar: string) => void; quick?: boolean },
  send: Send<Retry>, signal: AbortSignal,
): Promise<T> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: ask.content }]
  for (let attempt = 1; ; attempt++) {
    const { text, content } = await answer(ask.system, messages, signal, ask)
    const value = ask.read(text)
    const problems = ask.problems(value)
    if (!problems.length) return value
    if (attempt === 2) throw new Error(`The answer broke the rules twice, so nothing was changed. ${problems[0]}`)
    send({ t: 'retry', problems })
    messages.push(
      { role: 'assistant', content },
      { role: 'user', content: `That answer was not used, because:\n${problems.map((p) => `- ${p}`).join('\n')}\nSend the whole corrected answer to the original request.` },
    )
  }
}

/** The finished layers in a half-written answer, so the screen can draw while the AI is still writing. */
function partial(snapshot: string): { nodes: (WireNode | Upsert)[]; components: WireComponent[]; remove: string[] } {
  const [first, from, to] = [snapshot.indexOf('"components":'), snapshot.indexOf('"nodes":'), snapshot.lastIndexOf('}')]
  const none = { nodes: [], components: [], remove: [] }
  if (first < 0 || from < 0 || to < from) return none
  try {
    const gone = snapshot.indexOf('"remove":')
    const list = (start: number, end: number) => JSON.parse(snapshot.slice(start, snapshot.lastIndexOf(']', end) + 1))
    return {
      nodes: JSON.parse(`${snapshot.slice(from + 8, to + 1)}]`),
      components: list(first + 13, gone < 0 ? from : gone), remove: gone < 0 ? [] : list(gone + 9, from),
    }
  } catch {
    return none // cut inside a string, the next chunk will parse
  }
}

async function design(req: ScreenRequest, send: Send<ScreenEvent>, signal: AbortSignal) {
  const names = [...req.others.map((o) => o.name), ...(req.screen ? [req.screen.name] : [])]
  let seen = 0
  const done = await settle({
    system: P.systemPrompt(req), content: P.userContent(req), schema: P.schemaFor(req.mode, drawn(req.system)), quick: req.mode === 'change',
    onText: (soFar) => {
      const { nodes, components, remove } = partial(soFar)
      if (nodes.length === seen) return
      seen = nodes.length
      if (!seen) return
      // A change shows up on the screen itself, piece by piece. Nothing is kept until the whole answer passes the checks.
      const now = req.mode === 'change' ? applyPatch(req.screen!.nodes, { remove, nodes: nodes as Upsert[] }, req.area).nodes : nodes.map(fromWire)
      send({ t: 'draft', nodes: clean(now), components: components.map(readComponent), at: nodes.at(-1)!.id })
    },
    read: (text) => {
      const answer = JSON.parse(text) as { name?: string; summary: string; components: WireComponent[]; remove?: string[]; nodes: (WireNode | Upsert)[] }
      const onlyAnswered = req.mode === 'change' && !answer.nodes.length && !answer.remove?.length
      if (onlyAnswered) return { name: '', summary: answer.summary, ignored: 0, components: [], nodes: [] }
      const { nodes, ignored } = req.mode === 'change'
        ? applyPatch(req.screen!.nodes, { remove: answer.remove ?? [], nodes: answer.nodes as Upsert[] }, req.area)
        : { nodes: answer.nodes.map(fromWire), ignored: 0 }
      const added = answer.components.map(readComponent).filter((c) => instances(nodes, c.name).length && !req.system.components.some((x) => x.name === c.name))
      return { name: answer.name, summary: answer.summary, ignored, components: added, nodes: clean(keepFunction(req.controls, nodes)) }
    },
    problems: ({ nodes, components, summary }) => (req.mode === 'change' && !nodes.length ? (summary ? [] : ['It changes nothing and says nothing.']) : [
      ...componentProblems(components),
      ...check(nodes, drawn(addComponents(req.system, components)), names, req.refs.map((r) => r.id)).filter((i) => i.hard).map((i) => i.text),
      ...lostFunction(req.controls, nodes).map((c) => `The control "${c.id}" from the prototype is missing.`),
    ]),
  }, send, signal)
  send({ t: 'done', name: req.screen?.name ?? (done.name || 'Screen'), summary: done.summary, nodes: done.nodes, html: '', components: done.components, ignored: done.ignored })
}

const HEAD = /^\s*(?:```\w*\s*)?<!--\s*name:([^|]*)\|\s*did:([\s\S]*?)-->/

async function sketch(req: ScreenRequest, send: Send<ScreenEvent>, signal: AbortSignal) {
  let last = 0
  const done = await settle({
    system: P.SKETCH_PROMPT, content: P.userContent(req), quick: req.mode === 'change',
    onText: (soFar) => {
      if (Date.now() - last < 250) return
      last = Date.now()
      send({ t: 'html', html: soFar.replace(HEAD, '') })
    },
    read: (text) => {
      const [, name = '', did = ''] = text.match(HEAD) ?? []
      return { name: name.trim(), did: did.trim(), html: text.replace(HEAD, '').replace(/```\s*$/, '').trim() }
    },
    problems: ({ name, did, html }) => [
      ...(name ? [] : ['The first line has to be the comment with name and did.']),
      // A question about the page is answered in the first line, without any markup.
      ...(/<\w/.test(html) || (req.mode === 'change' && did && !html) ? [] : ['There is no markup in it.']),
    ],
  }, send, signal)
  send({ t: 'done', name: req.screen?.name ?? done.name, summary: done.did || 'Done.', nodes: [], html: done.html, components: [], ignored: 0 })
}

async function write(system: string, content: Content, send: Send<TextEvent>, signal: AbortSignal) {
  await answer(system, [{ role: 'user', content }], signal, { onText: (_, text) => send({ t: 'text', text }) })
  send({ t: 'done' })
}

/** The part of the user's own extract-taste skill that says what makes a good rule, so changes to the skill count here too. */
async function skillRules() {
  const file = join(homedir(), '.claude/skills/extract-taste/SKILL.md')
  if (!existsSync(file)) return ''
  const part = (await readFile(file, 'utf8')).match(/## 2\. Write the values and the rules[\s\S]*?(?=\n## 3\.)/)
  return part ? `\n\nThe extract-taste skill on this computer says this about writing rules. Follow it, but answer in the fields above and write no files.\n<skill>\n${part[0]}\n</skill>` : ''
}

async function taste(req: TasteRequest, send: Send<Retry>, signal: AbortSignal): Promise<Taste> {
  const done = await settle({
    system: P.TASTE_PROMPT + await skillRules(), content: P.tasteContent(req), schema: P.tasteSchema,
    read: (text) => JSON.parse(text) as Taste, problems: (t) => tasteProblems(t, req.likes.map((l) => l.label)),
  }, send, signal)
  return { ...done, directions: done.directions.map(tidyDirection) }
}

const roles = (req: RolesRequest, send: Send<Retry>, signal: AbortSignal) => settle({
  system: P.ROLES_PROMPT, content: P.rolesContent(req), schema: P.rolesSchema(req.system),
  read: (text) => {
    const answer = JSON.parse(text) as Proposal
    return { ...answer, roles: answer.roles.map((r) => withStates(req.system, { ...r, name: r.job || r.name })) }
  },
  problems: (p) => proposalProblems(req.system, p),
}, send, signal)

const rule = (req: RuleRequest, send: Send<Retry>, signal: AbortSignal) => settle({
  system: P.rulePrompt(drawn(req.system)), content: P.ruleContent(req), schema: P.ruleSchema(drawn(req.system)),
  read: (text) => JSON.parse(text) as RuleAnswer,
  problems: (a) => ruleProblems(req.system, req.screens, a, applyRule(req.system, req.screens, a), req.images),
}, send, signal)

const feature = (req: FeatureRequest, send: Send<Retry>, signal: AbortSignal) => settle({
  system: P.FEATURE_PROMPT, content: P.featureContent(req), schema: P.featureSchema(req), quick: true,
  read: (text): FeaturePlan => { const f = JSON.parse(text) as FeaturePlan; return { ...f, name: f.name.trim() || req.name, pages: [...new Set(f.pages)] } },
  problems: (f) => [...(f.pages.length ? [] : ['The feature has no pages.']), ...f.pages.filter((name) => !req.pages.some((p) => p.name === name)).map((name) => `There is no page called "${name}".`)],
}, send, signal)

const plan = (req: PlanRequest, send: Send<Retry>, signal: AbortSignal) => settle({
  system: P.PLAN_PROMPT, content: P.planContent(req), schema: P.planSchema,
  read: (text): Plan => { const p = JSON.parse(text) as Plan; return { ...p, tasks: p.tasks.map((t) => ({ ...t, done: false })) } },
  problems: (p) => (p.tasks.length ? [] : ['The plan has no tasks.']),
}, send, signal)

async function build(req: BuildRequest, send: Send<BuildEvent>, signal: AbortSignal) {
  const { root, files } = await prepare(req)
  // Only ever added to, never edited: thinking blocks are tied to the conversation they came from.
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: P.buildContent(req, files) }]
  if (via === 'claude') {
    const changed = (path: string) => send({ t: 'file', path: relative(root, path).replaceAll('\\', '/') })
    const summary = await askClaude(P.BUILD_PROMPT, messages, { model: MODEL, effort: 'medium', signal, folder: { path: root, changed } })
    await prepare(req) // whatever happened, the spec is as it was
    return send({ t: 'done', summary: summary.trim() })
  }
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const message = await start(P.BUILD_PROMPT, messages, signal, { tools: TOOLS }).finalMessage()
    if (message.stop_reason !== 'tool_use') {
      assertFinished(message)
      return send({ t: 'done', summary: textOf(message).trim() })
    }
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
    for (const b of message.content) {
      if (b.type !== 'tool_use') continue
      signal.throwIfAborted()
      const { text, bad } = await runTool(root, b.name, b.input as Record<string, unknown>, (path) => send({ t: 'file', path }))
      results.push({ type: 'tool_result', tool_use_id: b.id, content: text, is_error: bad })
    }
    messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: results })
  }
  throw new Error('This task took too many steps, so it was stopped. The files so far are kept. Split it into smaller tasks.')
}

async function body(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    if ((size += c.length) > MAX_BODY) throw new Error('The project is over 100 MB. Remove some pictures.')
    chunks.push(c)
  }
  return Buffer.concat(chunks).toString('utf8')
}

type Work = (input: any, send: (e: any) => void, signal: AbortSignal) => Promise<unknown>
const value = (work: (input: any, send: Send<Retry>, signal: AbortSignal) => Promise<unknown>): Work =>
  async (input, send, signal) => send({ t: 'done', value: await work(input, send, signal) })

const WORK: Record<string, Work> = {
  screen: (input: ScreenRequest, send, signal) => (input.stage === 'wire' ? sketch : design)(input, send, signal),
  brief: (input: BriefRequest, send, signal) => write(P.BRIEF_PROMPT, P.briefContent(input), send, signal),
  why: (input: WhyRequest, send, signal) => write(P.WHY_PROMPT, P.whyContent(input), send, signal),
  build,
  taste: value(taste), roles: value(roles), rule: value(rule), feature: value(feature), plan: value(plan),
  snapshot: value((input: { url: string }, _, signal) => snapshot(input.url, signal)),
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  // Other websites open in the browser must not be able to spend tokens or overwrite projects.
  if (req.headers['sec-fetch-site'] !== 'same-origin') {
    res.statusCode = 403
    return res.end()
  }
  const json = (text: string) => {
    res.setHeader('content-type', 'application/json')
    res.end(text)
  }
  const [, name = '', id = ''] = (req.url ?? '').split('?')[0].split('/')

  if (req.method === 'GET' && name === 'status') return json(JSON.stringify(await status()))
  if (name === 'projects') {
    if (req.method === 'GET') return json(id ? await projects.read(id) : JSON.stringify(await projects.list()))
    if (req.method === 'PUT') await projects.write(id, await body(req))
    else if (req.method === 'DELETE') await projects.remove(id)
    else if (req.method === 'POST') await projects.restore(id)
    return json('{"ok":true}')
  }
  if (req.method === 'POST' && Object.hasOwn(WORK, name)) {
    const input = JSON.parse(await body(req))
    if (!via) await status() // the server restarted while the page stayed open
    const stop = new AbortController()
    res.on('close', () => stop.abort())
    res.setHeader('content-type', 'application/x-ndjson')
    const send = (e: object) => { if (!res.destroyed) res.write(`${JSON.stringify(e)}\n`) }
    try {
      await WORK[name](input, send, stop.signal)
    } catch (e) {
      if (!stop.signal.aborted) send({ t: 'error', message: explain(e) })
    }
    return res.end()
  }
  res.statusCode = 404
  res.end()
}

// shortcut: the API only runs inside `vite dev`, move it to its own server when the app is hosted for others
export const api = (): Plugin => ({
  name: 'design-wizard-api',
  configureServer(server) {
    server.middlewares.use('/api', (req, res) => {
      handle(req, res).catch((e) => {
        res.statusCode = 500
        res.end(explain(e))
      })
    })
  },
})
