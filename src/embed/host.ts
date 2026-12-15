import { createId } from '../domain/configuration'
import {
  PROTOCOL,
  type CartSubmission,
  type Envelope,
  type FrameMessage,
  type HostMessage,
} from './protocol'

/** Where a finished design goes. The UI does not know which one is active. */
export interface CartGateway {
  /** `host`: the embedding page shows the cart. `demo`: we show the result. */
  kind: 'host' | 'demo'
  add(submission: CartSubmission): Promise<void>
}

export interface HostConnection {
  send(message: FrameMessage): void
  cart: CartGateway
}

const CART_TIMEOUT_MS = 90_000

/** Connects to the embedding page, or returns null when opened directly. */
export function connectToHost(params: URLSearchParams): HostConnection | null {
  if (window.parent === window) return null
  const declared = params.get('parentOrigin') ?? document.referrer
  if (!URL.canParse(declared)) return null
  // Messages carry customer artwork, so they only go to this one origin.
  const { origin } = new URL(declared)

  const send = (message: FrameMessage) =>
    window.parent.postMessage({ ...message, protocol: PROTOCOL }, origin)

  return {
    send,
    cart: {
      kind: 'host',
      add: (submission) =>
        new Promise((resolve, reject) => {
          const requestId = createId(12)
          const finish = (error?: string) => {
            clearTimeout(timer)
            window.removeEventListener('message', onMessage)
            if (error) reject(new Error(error))
            else resolve()
          }
          const onMessage = (event: MessageEvent<Envelope<HostMessage> | undefined>) => {
            if (event.origin !== origin || event.source !== window.parent) return
            const message = event.data
            if (message?.protocol !== PROTOCOL || message.type !== 'cart-result') return
            if (message.requestId !== requestId) return
            finish(message.ok ? undefined : (message.error ?? 'The cart could not be updated.'))
          }
          const timer = setTimeout(() => finish('The store did not respond.'), CART_TIMEOUT_MS)
          window.addEventListener('message', onMessage)
          send({ type: 'add-to-cart', requestId, submission })
        }),
    },
  }
}

/** Used when the configurator is opened on its own. */
export const demoCart: CartGateway = {
  kind: 'demo',
  add: async () => undefined,
}
