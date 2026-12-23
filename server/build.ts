// The coding step: the AI works on one task at a time with tools that only reach the project's own build folder.
import type Anthropic from '@anthropic-ai/sdk'
import { relative } from 'node:path'
import type { BuildRequest } from '../src/core/protocol.ts'
import { buildRoot, inside, listFiles, put, take } from './files.ts'

const string = { type: 'string' }
const tool = (name: string, description: string, properties: Record<string, object>): Anthropic.Beta.BetaTool =>
  ({ name, description, strict: true, input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } })

export const TOOLS = [
  tool('list_files', 'Lists every file in the project folder.', {}),
  tool('read_file', 'Reads one file. Path is relative to the project folder.', { path: string }),
  tool('write_file', 'Creates a file or replaces all of it. Path is relative to the project folder.', { path: string, text: string }),
  tool('edit_file', 'Replaces one piece of a file. "find" has to appear exactly once in it.', { path: string, find: string, replace: string }),
]

/** Runs one tool call. Mistakes go back to the AI as text, so it can correct itself. */
export async function runTool(root: string, name: string, input: Record<string, unknown>, changed: (path: string) => void): Promise<{ text: string; bad: boolean }> {
  const field = (key: string) => {
    if (typeof input[key] !== 'string') throw new Error(`"${key}" is missing.`)
    return input[key]
  }
  try {
    if (name === 'list_files') return { text: (await listFiles(root)).join('\n') || '(empty)', bad: false }
    const path = field('path').replaceAll('\\', '/').replace(/^\.\//, '')
    if (name === 'read_file') return { text: (await take(root, path)).slice(0, 200_000), bad: false }
    // Checked on the final path, so src/../design doesn't get around it.
    if (/^design[. ]*(\/|$)/i.test(relative(root, inside(root, path)).replaceAll('\\', '/'))) throw new Error('The design folder is the spec and can\'t be changed.')
    if (name === 'write_file') await put(root, path, field('text'))
    else if (name === 'edit_file') {
      const [old, find] = [await take(root, path), field('find')]
      const count = find ? old.split(find).length - 1 : 0
      if (count !== 1) throw new Error(`"find" appears ${count} times in ${path}. It has to appear once.`)
      const at = old.indexOf(find)
      await put(root, path, old.slice(0, at) + field('replace') + old.slice(at + find.length))
    } else throw new Error(`There is no tool called ${name}.`)
    changed(path)
    return { text: 'Done.', bad: false }
  } catch (e) {
    return { text: e instanceof Error ? e.message.replaceAll(root, '') : String(e), bad: true }
  }
}

/** Writes the spec the AI codes from, then returns what is in the folder. */
export async function prepare(req: BuildRequest) {
  const root = buildRoot(req.folder)
  for (const f of req.spec) {
    if (!f.path.startsWith('design/')) throw new Error(`${f.path} is not part of the design folder.`)
    await put(root, f.path, f.binary ? Buffer.from(f.text, 'base64') : f.text)
  }
  return { root, files: await listFiles(root) }
}
