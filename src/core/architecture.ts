// What a project is made of. Some services cover several parts at once, so changing one part can settle others.
export const SERVICES = ['data', 'files', 'email', 'payments', 'accounts'] as const
export type PartId = 'code' | 'hosting' | 'frontend' | 'backend' | (typeof SERVICES)[number]
/** The product each part is done with. '' is not decided yet. */
export type Parts = Record<PartId, string>
/** The part was looked at, and this project doesn't need it. */
export const NONE = 'none'
/** Where every project starts, so there is always a whole architecture to change. */
export const START: Parts = { code: 'GitHub', hosting: 'Vercel', frontend: 'Next.js', backend: 'Supabase', data: 'Supabase', files: 'Supabase', email: 'Resend', payments: NONE, accounts: 'Supabase' }

export const LABELS: Record<PartId, string> = { frontend: 'Frontend', backend: 'Backend', hosting: 'Hosting', code: 'Version control', data: 'Database', files: 'Files', email: 'Emails', payments: 'Payments', accounts: 'Sign-in' }

/** What a backend already has, under the name it has there. */
export const INCLUDED: Record<string, Partial<Record<PartId, string>>> = {
  Shopify: { data: 'Store data', files: 'Shopify Files', email: 'Order emails', payments: 'Shopify Payments', accounts: 'Customer accounts' },
  Supabase: { data: 'Postgres', files: 'Supabase Storage', accounts: 'Supabase Auth' },
  Firebase: { data: 'Firestore', files: 'Cloud Storage', accounts: 'Firebase Auth' },
}
const OFFERS: Record<PartId, string[]> = {
  code: ['GitHub', 'GitLab', 'Bitbucket'],
  hosting: ['Vercel', 'Netlify', 'Cloudflare'],
  frontend: ['React', 'Vue', 'Next.js', 'Shopify', 'Svelte', 'HTML'],
  backend: ['Shopify', 'Supabase', 'Firebase', 'Node.js'],
  data: ['Postgres', 'MySQL', 'MongoDB'],
  files: ['Cloudinary', 'Amazon S3', 'Cloudflare R2'],
  email: ['Resend', 'Postmark', 'Mailgun'],
  payments: ['Stripe', 'PayPal', 'Mollie'],
  accounts: ['Clerk', 'Auth0', 'WorkOS'],
}
const known = new Set(Object.values(OFFERS).flat())

/** Everything that works for a part, next to what is already picked. */
export function offers(parts: Parts, id: PartId): string[] {
  if (id === 'hosting' && parts.frontend === 'Shopify') return [...OFFERS.hosting, 'Shopify']
  if (id === 'backend' && parts.frontend === 'Shopify') return ['Shopify']
  return INCLUDED[parts.backend]?.[id] ? [parts.backend, ...OFFERS[id]] : OFFERS[id]
}

/** Every choice there is for a part, also what doesn't work with the rest right now. Always as many, so no card moves when something else is picked. */
export const slots = (parts: Parts, id: PartId) => [...OFFERS[id], ...offers(parts, id).filter((name) => !OFFERS[id].includes(name))]

/** Every project has code, a page and a place it runs. The rest depends. A Shopify storefront can't do without Shopify. */
export const optional = (parts: Parts, id: PartId) => (id === 'backend' ? parts.frontend !== 'Shopify' : (SERVICES as readonly PartId[]).includes(id))

/** Comes with the backend, so there is nothing else to set up. */
export const covered = (parts: Parts, id: PartId) => !!INCLUDED[parts.backend]?.[id] && parts[id] === parts.backend

/** What a part is done with, in words. */
export const nameOf = (parts: Parts, id: PartId) => (covered(parts, id) ? INCLUDED[parts.backend]![id]! : parts[id] === NONE ? 'Not needed' : parts[id] || 'Not decided')

/** What comes along with each way to make the pages. */
export const WITH: Record<string, string> = { React: 'Vite, TypeScript', Vue: 'Nuxt, TypeScript', 'Next.js': 'React, Tailwind CSS', Shopify: 'Hydrogen, React', Svelte: 'SvelteKit', HTML: 'CSS, JavaScript' }

/** What a part is done with, in full words. */
export const byOf = (parts: Parts, id: PartId) => {
  const more = id === 'frontend' ? WITH[parts.frontend] && ` with ${WITH[parts.frontend]}` : covered(parts, id) && `, part of ${parts.backend}`
  return `${nameOf(parts, id)}${more || ''}`
}

/** The whole architecture in words, for the AI. */
export const partsText = (parts: Parts) => (Object.keys(LABELS) as PartId[]).map((id) => `${LABELS[id]}: ${byOf(parts, id)}`).join('\n')

export function choose(parts: Parts, id: PartId, use: string): Parts {
  let next = { ...parts, [id]: use }
  if (id === 'frontend') {
    const back = offers(next, 'backend')
    // Shopify hosts its own storefronts, and nothing else. Something typed in by hand stays.
    if (known.has(next.hosting) && (use === 'Shopify') !== (next.hosting === 'Shopify')) next.hosting = use === 'Shopify' ? use : OFFERS.hosting[0]!
    if (back.length === 1 && next.backend !== back[0]) next = choose(next, 'backend', back[0]!)
  }
  if (id === 'backend') {
    for (const s of SERVICES) {
      // Going without a backend switched these off, so the next backend brings them back.
      const had = parts.backend === NONE && START[s] === START.backend
      if (parts[s] === NONE && !had) continue
      if (INCLUDED[use]?.[s]) next[s] = use
      // It came with the old backend, so now it needs something of its own. Without a backend nothing is left to need it.
      else if (parts[s] === NONE || covered(parts, s)) next[s] = use === NONE ? NONE : OFFERS[s][0]!
    }
  }
  return next
}

/** One part the AI wants done another way. */
export interface Pick { part: PartId; use: string }

/** The name the app has for a product, however it was written. */
const named = (use: string) => { const name = use.trim(), low = name.toLowerCase(); return low === 'not needed' || low === NONE ? NONE : [...known].find((k) => k.toLowerCase() === low) ?? name }

/** Takes over what the AI wants to change, in the order a person goes through it, so what a backend brings along can still be changed after it. */
export const chooseAll = (parts: Parts, picks: Pick[]) => (Object.keys(LABELS) as PartId[]).reduce((now, id) => {
  const pick = picks.find((p) => p.part === id), use = pick && named(pick.use)
  return use && now[id] !== use ? choose(now, id, use) : now
}, parts)

/** What a person couldn't pick either. */
export function pickProblems(parts: Parts, picks: Pick[]): string[] {
  const next = chooseAll(parts, picks)
  return [
    ...picks.filter((p) => !p.use.trim() || p.use.length > 60 || p.use.includes('\n')).map((p) => `${LABELS[p.part]}: that is not the name of a product.`),
    ...picks.filter((p) => named(p.use) === NONE && !optional(next, p.part)).map((p) => `${LABELS[p.part]} can't be left out.`),
    ...(next.frontend === 'Shopify' && next.backend !== 'Shopify' ? ['A Shopify storefront only works with Shopify as its backend.'] : []),
  ]
}

const OLD: Record<string, string> = { 'Next.js, React and Tailwind CSS': 'Next.js', 'Vite, React and TypeScript': 'React', SvelteKit: 'Svelte', 'Plain HTML, CSS and JavaScript': 'HTML' }
/** Projects saved before had one line for all of it, and nothing about a backend. */
export const startWith = (stack = '') => (stack ? choose({ ...choose(START, 'backend', NONE), email: NONE }, 'frontend', OLD[stack] ?? stack) : START)
