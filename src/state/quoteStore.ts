import { createStore } from 'zustand/vanilla'
import type { Quote } from '../domain/api'
import type { Configuration } from '../domain/configuration'
import { measureDesign } from '../domain/metrics'
import type { ProductDefinition } from '../domain/product'
import type { ConfiguratorApi } from '../services/api'

export interface QuoteState {
  quote: Quote | null
  status: 'loading' | 'ready' | 'error'
  error: string | null
}

const DEBOUNCE_MS = 200

/** Keeps the price in step with the design. All amounts come from the API. */
export function createQuoteStore(product: ProductDefinition, api: ConfiguratorApi) {
  const store = createStore<QuoteState>(() => ({ quote: null, status: 'loading', error: null }))
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: AbortController | undefined
  let currentKey = ''
  let current: Configuration | undefined

  async function load(doc: Configuration) {
    pending = new AbortController()
    const { signal } = pending
    try {
      const quote = await api.quote(doc, signal)
      if (!signal.aborted) store.setState({ quote, status: 'ready', error: null })
    } catch (error) {
      if (signal.aborted) return
      const message = error instanceof Error ? error.message : 'The price could not be loaded.'
      store.setState({ status: 'error', error: message })
    }
  }

  function schedule(doc: Configuration, delay: number) {
    clearTimeout(timer)
    pending?.abort()
    store.setState({ status: 'loading' })
    timer = setTimeout(() => void load(doc), delay)
  }

  return {
    ...store,
    update(doc: Configuration) {
      current = doc
      // Moving a logo does not change the price, so it does not cause a request.
      const key = JSON.stringify([doc.options, doc.quantity, measureDesign(product, doc)])
      if (key === currentKey) return
      const first = currentKey === ''
      currentKey = key
      schedule(doc, first ? 0 : DEBOUNCE_MS)
    },
    refresh() {
      if (current) schedule(current, 0)
    },
    dispose() {
      clearTimeout(timer)
      pending?.abort()
    },
  }
}

export type QuoteStore = ReturnType<typeof createQuoteStore>
