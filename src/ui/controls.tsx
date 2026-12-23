import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { rem } from '../core/tokens.ts'

/** A text box that commits on Enter or when you leave it, and goes back if the value is refused. */
export function Field({ value, commit, label, ...rest }: {
  value: string; commit: (v: string) => boolean | void; label: string
} & Omit<ComponentProps<'input'>, 'value'>) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const done = () => {
    if (text !== value && commit(text) === false) setText(value)
  }
  return (
    <input
      {...rest} aria-label={label} title={rest.title ?? label} value={text} spellCheck={false}
      onChange={(e) => setText(e.target.value)} onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') { setText(value); e.stopPropagation() }
      }}
    />
  )
}

export function NumberField({ value, commit, label, min = 0, max = 9999, whole = true, ...rest }: {
  value: number; commit: (v: number) => void; label: string; min?: number; max?: number; whole?: boolean
} & Omit<ComponentProps<'input'>, 'value' | 'min' | 'max'>) {
  return (
    <Field
      {...rest} label={label} inputMode="decimal" className="num" value={String(value)}
      commit={(t) => {
        const n = whole ? Math.round(Number(t)) : Number(t)
        if (!t.trim() || !Number.isFinite(n) || n < min || n > max) return false
        commit(n)
        return n === Number(t)
      }}
    />
  )
}

export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="row"><span className="row-label">{label}</span>{children}</div>
)

export const both = (px: number) => `${px}px, ${rem(px)}`
