// Color math: contrast, OKLCH (lightness, strength, hue) and back to hex.

type Lch = [l: number, c: number, h: number]

const channels = (hex: string) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })

const luminance = (hex: string) => {
  const [r, g, b] = channels(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export function lch(hex: string): Lch {
  const [r, g, b] = channels(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360]
}

function linear([l, c, h]: Lch) {
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ]
}

const fits = (color: Lch) => linear(color).every((v) => v >= -0.0005 && v <= 1.0005)

/** Screens can't show every strength at every lightness, so strength drops until the color exists. */
export function toHex([l, c, h]: Lch): string {
  let strength = c
  if (!fits([l, c, h])) {
    let [lo, hi] = [0, c]
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2
      if (fits([l, mid, h])) lo = mid
      else hi = mid
    }
    strength = lo
  }
  return `#${linear([l, strength, h]).map((v) => {
    const x = Math.min(1, Math.max(0, v))
    return Math.round((x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0')
  }).join('')}`
}

/** Degrees between two hues, 0 to 180. */
export const hueGap = (a: number, b: number) => 180 - Math.abs((Math.abs(a - b) % 360) - 180)

/** Accepts #abc, abc, #aabbcc or aabbcc. */
export function parseHex(text: string): string | null {
  const m = text.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return `#${h.toLowerCase()}`
}

/** White or black, whichever can be read on it. */
export const onTop = (hex: string) => (contrast(hex, '#ffffff') >= 4.5 ? '#ffffff' : '#000000')

/** Hue 0 to 360, strength and brightness 0 to 1, the way color boxes work. */
export type Hsv = [h: number, s: number, v: number]

export function hsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  const v = Math.max(r, g, b)
  const d = v - Math.min(r, g, b)
  const h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, v && d / v, v]
}

export const fromHsv = ([h, s, v]: Hsv) => `#${[5, 3, 1].map((n) => {
  const k = (n + h / 60) % 6
  return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0')
}).join('')}`

/** Hue, saturation and lightness as whole numbers, the way CSS writes them. */
export function hsl([h, s, v]: Hsv): [h: number, s: number, l: number] {
  const l = v * (1 - s / 2)
  return [Math.round(h) % 360, Math.round(l && l < 1 ? ((v - l) / Math.min(l, 1 - l)) * 100 : 0), Math.round(l * 100)]
}

export function fromHsl([h, s, l]: [number, number, number]): Hsv {
  const v = l / 100 + (s / 100) * Math.min(l / 100, 1 - l / 100)
  return [h, v && 2 * (1 - l / 100 / v), v]
}
