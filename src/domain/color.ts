import type { SectionColor } from './configuration.ts'

/** Approximate screen equivalents. A production system would query a licensed library. */
const PANTONE: Record<string, string> = {
  '100 C': '#f6eb61',
  '116 C': '#ffcd00',
  '143 C': '#f1b434',
  '151 C': '#ff8200',
  '165 C': '#ff671f',
  '185 C': '#e4002b',
  '186 C': '#c8102e',
  '200 C': '#ba0c2f',
  '219 C': '#da1884',
  '267 C': '#5f249f',
  '280 C': '#012169',
  '286 C': '#0033a0',
  '299 C': '#00a3e0',
  '300 C': '#005eb8',
  '320 C': '#009ca6',
  '347 C': '#009a44',
  '348 C': '#00843d',
  '368 C': '#78be20',
  '425 C': '#54585a',
  '877 C': '#8a8d8f',
}

export function normalizeHex(input: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
  if (!match) return null
  const digits = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1]
  return `#${digits.toLowerCase()}`
}

/** Accepts "185 C", "Pantone 185 C", "pms 185" or a hex colour. */
export function parseColor(input: string): SectionColor | null {
  const code = /^(?:pantone|pms)?\s*(\d{3})\s*c?$/i.exec(input.trim())
  if (code) {
    const key = `${code[1]} C`
    if (PANTONE[key]) return { hex: PANTONE[key], name: `Pantone ${key}`, source: 'pantone' }
  }
  const hex = normalizeHex(input)
  return hex ? { hex, name: hex.toUpperCase(), source: 'custom' } : null
}

/** Blends towards white, for the unprinted side of the fabric. */
export function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * amount)
  const rgb = (mix(n >> 16) << 16) | (mix((n >> 8) & 255) << 8) | mix(n & 255)
  return `#${rgb.toString(16).padStart(6, '0')}`
}

/** Near-black or white, whichever is easier to read on the given colour. */
export function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const luminance = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
  return luminance > 130 ? '#18181b' : '#ffffff'
}
