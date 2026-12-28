// Which button to use: a few questions that end at a type and a size the system really has.

/** A step asks something or is the button to use. Places are in the chart's own units, one is as wide as the text is high. */
export interface Step { x: number; y: number; ask?: string; type?: string; size?: string; label?: string }
interface Way { from: Step; to: Step; say?: string }
export interface Chart { width: number; height: number; steps: Step[]; ways: Way[]; says: string; left: { types: string[]; sizes: string[] } }

const JOBS = {
  primary: /^(primary|main|brand|cta|solid)$/, secondary: /^(secondary|default|neutral|outline|outlined)$/, tertiary: /^(tertiary|ghost|text|quiet|plain|subtle)$/,
  link: /^link$/, danger: /^(danger|delete|destructive)$/,
}
type Job = keyof typeof JOBS
type Tree = { ask: string; answers: [string, Tree][] } | { type: string; label: string }

const COLUMN = 10.5, SIZE_COLUMN = 14, NEXT = 12.25
/** Half of a question's height, and of a button's. */
export const HALF = { ask: 3.75, button: 1.9 }

/** With the names of the types and sizes, '' for the base. Nothing comes back when there is nothing to choose between. */
export function chartOf(types: string[], sizes: string[]): Chart | null {
  const found: Partial<Record<Job, string>> = {}
  for (const job of Object.keys(JOBS) as Job[]) { const name = types.find((t) => JOBS[job].test(t)); if (name) found[job] = name }
  // The base is the plain one beside a main button. Without a main button it is the main one.
  if (types.includes('')) { if (!found.primary) found.primary = ''; else found.secondary ??= '' }

  const use = (job: Job, label: string): Tree | undefined => (found[job] === undefined ? undefined : { type: found[job], label })
  const ask = (question: string, answers: [string, Tree | undefined][]): Tree | undefined => {
    const real = answers.filter((a): a is [string, Tree] => !!a[1])
    return real.length > 1 ? { ask: question, answers: real } : real[0]?.[1]
  }
  const undone = use('danger', 'Delete') && ask('Can it be undone?', [['Yes', use('tertiary', 'Remove') ?? use('secondary', 'Remove')], ['No', use('danger', 'Delete')]])
  const tree = ask('What does it do?', [
    ['Moves you on', ask('The main step?', [['Yes', use('primary', 'Continue')], ['No', use('secondary', 'Cancel')]])],
    ['Changes the view', use('tertiary', 'Filter')], ['Opens a page', use('link', 'View all')], ['Removes something', undone],
  ])
  if (!tree || !('ask' in tree)) return null

  const deep = (t: Tree): number => ('ask' in t ? 1 + Math.max(...t.answers.map(([, a]) => deep(a))) : 0)
  const wide = (t: Tree): number => ('ask' in t ? t.answers.reduce((n, [, a]) => n + wide(a), 0) : 1)
  const known = ([['small', 'In a list', 'Edit'], ['', 'In a form', 'Save'], ['large', 'On its own', 'Get started']] as const).filter(([name]) => sizes.includes(name))
  const bySize = known.length > 1 ? known : []
  const width = Math.max(wide(tree) * COLUMN, bySize.length * SIZE_COLUMN, 30), buttons = HALF.ask + NEXT * deep(tree) - 2.25
  const steps: Step[] = [], ways: Way[] = [], says: string[] = []
  let at = (width - wide(tree) * COLUMN) / 2
  const place = (t: Tree, level: number, path: string): Step => {
    if (!('ask' in t)) {
      const step: Step = { x: at + COLUMN / 2, y: buttons, type: t.type, label: t.label }
      at += COLUMN
      steps.push(step); says.push(`${path}: ${t.type || 'base'}.`)
      return step
    }
    const step: Step = { x: 0, y: HALF.ask + NEXT * level, ask: t.ask }
    steps.push(step)
    const under = t.answers.map(([say, a]) => { const to = place(a, level + 1, `${path}${path && ' '}${t.ask} ${say}`); ways.push({ from: step, to, say }); return to })
    step.x = (under[0]!.x + under.at(-1)!.x) / 2
    return step
  }
  place(tree, 0, '')
  if (bySize.length) {
    const where: Step = { x: width / 2, y: buttons + 10.5, ask: 'Where does it sit?' }
    ways.push(...steps.filter((x) => !x.ask).map((from) => ({ from, to: where })))
    steps.push(where)
    bySize.forEach(([size, say, label], i) => {
      const to: Step = { x: width / 2 + (i - (bySize.length - 1) / 2) * SIZE_COLUMN, y: where.y + 10.25, size, label }
      steps.push(to); ways.push({ from: where, to, say }); says.push(`${where.ask} ${say}: ${size || (sizes.includes('medium') ? 'normal' : 'medium')}.`)
    })
  }
  const placed = Object.values(found)
  return {
    width, height: steps.at(-1)!.y + 3.25, steps, ways, says: says.join(' '),
    left: { types: types.filter((t) => !placed.includes(t)), sizes: sizes.filter((z) => !bySize.some(([name]) => name === z)) },
  }
}
