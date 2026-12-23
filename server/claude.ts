// Answers through Claude Code on this computer, with the login it already has, so the app works without an API key.
// shortcut: starts a new process for every answer, use an API key when the extra seconds matter or others use the app
import type Anthropic from '@anthropic-ai/sdk'
import { execFile, spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

type Message = Anthropic.Beta.BetaMessageParam
type Block = Anthropic.Beta.BetaContentBlockParam

export async function signedIn(): Promise<boolean> {
  try {
    const { stdout } = await promisify(execFile)('claude', ['auth', 'status'], { timeout: 20_000, windowsHide: true })
    return (JSON.parse(stdout) as { loggedIn: boolean }).loggedIn === true
  } catch {
    return false // not installed, or signed out: it exits with an error then
  }
}

/** Claude Code takes one message, so an answer that has to be corrected goes back as part of it. */
export function flatten(messages: Message[]): Block[] {
  return messages.flatMap(({ role, content }): Block[] => {
    const blocks: Block[] = typeof content === 'string' ? [{ type: 'text', text: content }] : content ?? []
    return role === 'user' ? blocks : [{ type: 'text', text: '<your_earlier_answer>' }, ...blocks, { type: 'text', text: '</your_earlier_answer>' }]
  })
}

interface Line {
  type: string
  event?: { type: string; content_block?: { type: string }; delta?: { type: string; text?: string; partial_json?: string } }
  message?: { content?: string | { type: string; id?: string; name?: string; input?: Record<string, unknown>; tool_use_id?: string; is_error?: boolean }[] }
  is_error?: boolean
  result?: string
  structured_output?: unknown
}

interface Options {
  model: string
  effort: string
  signal: AbortSignal
  schema?: object
  onText?: (soFar: string, added: string) => void
  /** The coding step: work on the files in this folder. Without it there are no tools at all. */
  folder?: { path: string; changed: (path: string) => void }
}

const FILE_TOOLS = 'Read,Glob,Grep,Write,Edit'

export async function askClaude(system: string, messages: Message[], o: Options): Promise<string> {
  // An empty folder of its own, so no project files or instructions leak into the answer.
  const temp = await mkdtemp(join(tmpdir(), 'design-wizard-'))
  try {
    await writeFile(join(temp, 'system.md'), system)
    const args = [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--model', o.model, '--effort', o.effort, '--system-prompt-file', join(temp, 'system.md'),
      // Only answers: none of the person's own setup, no saved session, and files only inside the build folder.
      '--safe-mode', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
      '--tools', o.folder ? FILE_TOOLS : '',
      ...(o.folder ? ['--allowedTools', FILE_TOOLS, '--disallowedTools', 'Edit(./design/**)'] : []),
      ...(o.schema ? ['--json-schema', JSON.stringify(o.schema)] : []),
    ]
    const child = spawn('claude', args, { cwd: o.folder?.path ?? temp, signal: o.signal, windowsHide: true })
    const failed = new Promise<never>((_, no) => child.once('error', no))
    failed.catch(() => {}) // also raced below
    child.stdin.on('error', () => {}) // it stopped before reading everything, the exit says why
    child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content: flatten(messages) } })}\n`)
    let errors = ''
    child.stderr.setEncoding('utf8').on('data', (t: string) => { errors += t })

    return await Promise.race([readAnswer(child.stdout.setEncoding('utf8'), o, () => errors), failed])
  } finally {
    // A stopped process can hold on to the folder for a moment.
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
  }
}

/** Reads Claude Code's output, one JSON object per line, while it is being written. */
export async function readAnswer(output: AsyncIterable<string>, o: Pick<Options, 'schema' | 'onText' | 'folder'>, errors = () => ''): Promise<string> {
  const wanted = o.schema ? 'tool_use' : 'text'
  let [rest, soFar] = ['', '']
  let last: Line | undefined
  const writes = new Map<string, string>()
  for await (const chunk of output) {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()!
    for (const text of lines) {
      if (!text.trim()) continue
      const line = JSON.parse(text) as Line
      if (line.type === 'result') last = line
      // A file counts once the write went through, not when it was asked for.
      if (o.folder && typeof line.message?.content === 'object') for (const b of line.message.content) {
        if (b.type === 'tool_use' && (b.name === 'Write' || b.name === 'Edit')) writes.set(b.id!, String(b.input?.file_path))
        const path = b.type === 'tool_result' && !b.is_error && writes.get(b.tool_use_id!)
        if (path) o.folder.changed(path)
      }
      const { event } = line
      // A second try inside Claude Code starts the answer over.
      if (event?.type === 'content_block_start' && event.content_block?.type === wanted) soFar = ''
      const added = (o.schema ? event?.delta?.partial_json : event?.delta?.text) ?? ''
      if (added) o.onText?.((soFar += added), added)
    }
  }
  if (!last) throw new Error(`Claude Code stopped without an answer. ${errors().trim().split('\n').at(-1) ?? ''}`.trim())
  if (last.is_error && /authenticat|log ?in/i.test(last.result ?? '')) throw new Error('Your Claude Code login has ended. Run claude auth login in a terminal, then try again.')
  if (last.is_error) throw new Error(`Claude Code: ${last.result || 'the answer could not be finished.'}`)
  if (!o.schema) return last.result ?? ''
  if (last.structured_output === undefined) throw new Error('The answer came back in the wrong form. Nothing was changed. Try again.')
  return JSON.stringify(last.structured_output)
}
