import type { CartLine, Quote } from '../domain/api'
import type { Configuration } from '../domain/configuration'

/**
 * Messages between the configurator iframe and the page that embeds it.
 * public/embed.js implements the other side.
 */
export const PROTOCOL = 'product-configurator/1'

/** A file to attach to the order as a Shopify line item property. */
export interface OrderFile {
  property: string
  filename: string
  blob: Blob
}

export interface CartSubmission {
  designId: string
  lines: CartLine[]
  quote: Quote
  configuration: Configuration
  files: OrderFile[]
}

export type FrameMessage =
  | { type: 'ready'; productId: string }
  | { type: 'price'; quote: Quote }
  | { type: 'add-to-cart'; requestId: string; submission: CartSubmission }
  | { type: 'close' }

export type HostMessage = { type: 'cart-result'; requestId: string; ok: boolean; error?: string }

export type Envelope<T> = T & { protocol: typeof PROTOCOL }
