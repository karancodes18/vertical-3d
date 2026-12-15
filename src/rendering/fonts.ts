import '@fontsource/anton/latin-400.css'
import '@fontsource/oswald/latin-400.css'
import '@fontsource/oswald/latin-700.css'
import '@fontsource/outfit/latin-400.css'
import '@fontsource/outfit/latin-700.css'
import '@fontsource/pacifico/latin-400.css'
import '@fontsource/playfair-display/latin-400.css'
import '@fontsource/playfair-display/latin-700.css'
import '@fontsource/roboto-slab/latin-400.css'
import '@fontsource/roboto-slab/latin-700.css'
import type { TextLayer } from '../domain/configuration'

export const fonts = [
  { id: 'outfit', label: 'Outfit', family: 'Outfit' },
  { id: 'anton', label: 'Anton', family: 'Anton' },
  { id: 'oswald', label: 'Oswald', family: 'Oswald' },
  { id: 'roboto-slab', label: 'Roboto Slab', family: 'Roboto Slab' },
  { id: 'playfair', label: 'Playfair Display', family: 'Playfair Display' },
  { id: 'pacifico', label: 'Pacifico', family: 'Pacifico' },
] as const

type FontStyle = Pick<TextLayer, 'fontId' | 'bold' | 'italic'>

export function fontLabel(id: string): string {
  return fonts.find((f) => f.id === id)?.label ?? fonts[0].label
}

export function cssFont({ fontId, bold, italic }: FontStyle, size: number): string {
  const font = fonts.find((f) => f.id === fontId) ?? fonts[0]
  return `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${size}px "${font.family}", sans-serif`
}

const loading = new Map<string, Promise<unknown>>()

/**
 * Canvas silently draws a fallback when a web font is not loaded yet. Returns a
 * promise while the font is loading, or null when it can be used right away.
 */
export function loadFont(style: FontStyle): Promise<unknown> | null {
  const font = cssFont(style, 40)
  if (document.fonts.check(font)) return null
  // Started at most once per font, so a failed download cannot cause a loop.
  if (loading.has(font)) return null
  const promise = document.fonts.load(font).catch(() => undefined)
  loading.set(font, promise)
  return promise
}

/** Resolves when every font in use is available, e.g. before exporting. */
export async function fontsReady(styles: readonly FontStyle[]): Promise<void> {
  await Promise.all(styles.map((s) => document.fonts.load(cssFont(s, 40)).catch(() => undefined)))
}
