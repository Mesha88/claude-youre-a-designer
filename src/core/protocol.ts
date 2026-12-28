// What the page and the local server send each other.
import type { Parts, Pick } from './architecture.ts'
import type { Component } from './library.ts'
import type { Proposal } from './roles.ts'
import type { ScaleName } from './fonts.ts'
import type { Stage, System } from './tokens.ts'
import type { Control, Node } from './tree.ts'

export interface Picture { id: string; name: string; /** JPEG, base64 without the data: prefix */ jpeg: string }

/** A screen as the AI sees it: prototypes are HTML, designs are layers. */
export interface Sheet { name: string; nodes: Node[]; html: string }

/** A highlight. "change" sits on the target screen, "take" points at something to borrow. */
export interface Highlight {
  label: string
  role: 'change' | 'take'
  note: string
  from: string
  /** What it covers, when it sits on a design. */
  nodes?: Node[]
  /** What it covers, when it sits on a prototype. */
  html?: string
  /** The cropped part, when it sits on a reference image. */
  jpeg?: string
}

/** What was said in a chat before, oldest first. */
export interface Line { who: 'you' | 'ai'; text: string }

export interface ScreenRequest {
  /** new: from a description. design: final look for a prototype screen. change: edit a screen. */
  mode: 'new' | 'design' | 'change'
  stage: Stage
  system: System
  brief: string
  /** The taste picked from the moodboard, in words. */
  direction: string
  width: number
  instruction: string
  earlier: Line[]
  screen: Sheet | null
  /** What people can use on the prototype. The design has to keep all of it. */
  controls: Control[]
  /** Ids a change is limited to. null means the whole screen. */
  area: string[] | null
  highlights: Highlight[]
  refs: Picture[]
  others: Sheet[]
}

export type Failure = { t: 'error'; message: string }
export type Retry = { t: 'retry'; problems: string[] }

export type ScreenEvent =
  /** The whole screen as far as it is known. at: the layer that was just written. */
  | { t: 'draft'; nodes: Node[]; components: Component[]; at: string }
  | { t: 'html'; html: string }
  | Retry
  /** A change without layers and without HTML is only an answer to a question. */
  | { t: 'done'; name: string; summary: string; nodes: Node[]; html: string; /** New ones this screen brought along. */ components: Component[]; ignored: number }
  | Failure

export interface RuleRequest {
  system: System
  /** The rule as the person wrote it. */
  text: string
  /** The screen it was written on, and the layers it was pinned to. */
  from: string
  area: string[]
  screens: { name: string; nodes: Node[] }[]
  images: string[]
}

/** Plain writing: the document, and answers about the moodboard. */
export type TextEvent = { t: 'text'; text: string } | { t: 'done' } | Failure
/** One finished answer. */
export type ValueEvent<T> = { t: 'done'; value: T } | Retry | Failure

export interface FeatureRequest { brief: string; name: string; wish: string; pages: Sheet[] }
/** pages: names, in the order people go through them. */
export interface FeaturePlan { name: string; pages: string[]; summary: string }

export interface WhyRequest { question: string; note: string; from: string; whole: string; part: string }

export interface Snapshot { title: string; /** Fonts, colors and corners measured on the page. */ facts: string; pages: { url: string; jpeg: string }[] }

export interface TasteRequest {
  idea: string
  pictures: Picture[]
  /** Measured values of the linked sites. */
  sites: { name: string; facts: string }[]
  likes: { label: string; from: string; note: string; answer: string; jpeg: string }[]
  /** The answer they saw before, and everything they said should be different about it. */
  earlier: Taste | null
  said: string[]
}

/** What the AI read out of the moodboard. The person approves one of the directions, the best fit comes first. */
export interface Taste {
  summary: string
  /** What they like, each with the letters of the comments it comes from. */
  likes: { point: string; from: string[] }[]
  directions: Direction[]
}

/** One way the product could look, in the form the extract-taste skill uses: a feel, rules with numbers, and values. */
export interface Direction {
  name: string
  feels: string
  why: string
  rules: string[]
  avoid: string
  page: string
  brand: string
  accents: string[]
  heading: string
  body: string
  /** Size of running text, 14 or 16. */
  base: number
  scale: ScaleName
  radius: number
  /** The points of the summary it was approved with. */
  likes?: string[]
}

export interface RolesRequest { about: string; direction: string; system: System }
export type { Proposal }

export interface Task { title: string; detail: string }
/** for: a stamp of what the steps were made for. */
export interface Plan { tasks: Task[]; for?: string }
/** steps: the ones there are, when they only need to be brought up to date. */
export interface PlanRequest { project: string; stack: string; brief: string; direction: string; screens: string[]; steps: Task[] }

/** drawings: the low fidelity pages, which show how things behave. open: pages that are drawn but not designed. */
export interface HandoffRequest { project: string; stack: string; brief: string; steps: Task[]; designs: Sheet[]; drawings: Sheet[]; open: string[] }

/** A message in the build step: a question, or a change to what it is built with. document: what the AI wrote of it so far. */
export interface AskRequest { project: string; message: string; earlier: Line[]; parts: Parts; brief: string; steps: Task[]; designs: string[]; document: string }
/** parts: only what changes. note: what whoever builds it has to keep in mind, '' for nothing. */
export interface Answer { text: string; parts: Pick[]; note: string }

export interface Status { connected: boolean; reason: string }

export interface ProjectCard { id: string; name: string; edited: number; system: System; screen: { nodes: Node[]; width: number } | null; image: string }
