// Everything the server keeps on disk: the projects.
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ProjectCard } from '../src/core/protocol.ts'

const HOME = 'data/projects'
const BIN = 'data/deleted'

const fileOf = (dir: string, id: string) => {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('That is not a project id.')
  return `${dir}/${id}.json`
}

/** Writes beside the file first, so a crash halfway never damages the old one. */
async function save(path: string, text: string) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(`${path}.tmp`, text)
  await rename(`${path}.tmp`, path)
}

const move = async (id: string, from: string, to: string) => {
  await mkdir(to, { recursive: true })
  await rename(fileOf(from, id), fileOf(to, id))
}

export const projects = {
  read: async (id: string) => (existsSync(fileOf(HOME, id)) ? readFile(fileOf(HOME, id), 'utf8') : 'null'),
  write: async (id: string, text: string) => { JSON.parse(text); await save(fileOf(HOME, id), text) },
  /** Deleted projects are kept in data/deleted, so Undo works and nothing is lost by a wrong click. */
  remove: (id: string) => move(id, HOME, BIN),
  restore: (id: string) => move(id, BIN, HOME),
  // shortcut: reads every project in full, keep a small index file when there are dozens
  list: async (): Promise<ProjectCard[]> => {
    await mkdir(HOME, { recursive: true })
    const cards = (await readdir(HOME)).filter((f) => f.endsWith('.json')).map(async (f): Promise<ProjectCard | null> => {
      try {
        const [p, { mtimeMs }] = [JSON.parse(await readFile(join(HOME, f), 'utf8')), await stat(join(HOME, f))]
        const screen = p.screens.find((s: { stage: string }) => s.stage === 'styled')
        return {
          id: f.slice(0, -5), name: p.name, edited: mtimeMs, system: p.system, screen: screen ? { nodes: screen.nodes, width: screen.width } : null,
          image: p.refs.find((r: { src: string }) => r.src)?.src ?? '',
        }
      } catch {
        return null // one damaged file must not hide the others
      }
    })
    return (await Promise.all(cards)).filter((c) => c !== null).sort((a, b) => b.edited - a.edited)
  },
}
