import { useEffect, useState } from 'react'
import { resizeConfiguration } from './domain/configuration'
import type { ProductDefinition } from './domain/product'
import { findProduct } from './products/registry'
import { createRuntime, type Services } from './runtime'
import { Configurator } from './ui/Configurator'

interface Props {
  initialProduct: ProductDefinition
  variantId: string | null
  lockProduct: boolean
  services: Services
}

/** Owns the current product. Everything below works on a single runtime. */
export function App({ initialProduct, variantId, lockProduct, services }: Props) {
  const [runtime, setRuntime] = useState(() =>
    createRuntime(initialProduct, services, { variantId }),
  )
  const { product } = runtime

  useEffect(() => {
    document.title = `Customize: ${product.name}`
    services.notifyHost?.({ type: 'ready', productId: product.id })
  }, [product, services])

  function switchProduct(id: string) {
    const next = findProduct(id)
    if (!next || next === product) return
    const { doc } = runtime.editor.getState()
    const sameFamily = next.family.id === product.family.id
    const initial = sameFamily ? resizeConfiguration(product, next, doc) : undefined
    setRuntime(createRuntime(next, services, { initial }))
    runtime.dispose()
    const url = new URL(window.location.href)
    url.searchParams.set('product', id)
    url.searchParams.delete('variantId')
    window.history.replaceState(null, '', url)
  }

  return (
    <Configurator
      key={product.id}
      runtime={runtime}
      onSwitchProduct={lockProduct ? undefined : switchProduct}
    />
  )
}
