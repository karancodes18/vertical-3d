import { parseConfiguration, type Configuration } from '../domain/configuration'
import type { ProductDefinition } from '../domain/product'

const key = (productId: string) => `configurator:draft:${productId}`

export function loadDraft(product: ProductDefinition): Configuration | null {
  try {
    const raw = localStorage.getItem(key(product.id))
    return raw ? parseConfiguration(product, JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function saveDraft(doc: Configuration) {
  try {
    localStorage.setItem(key(doc.productId), JSON.stringify(doc))
  } catch {
    // Storage can be blocked inside third-party iframes. Editing still works.
  }
}
