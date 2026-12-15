import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { connectToHost } from './embed/host'
import { findProduct, products } from './products/registry'
import { AssetStore } from './rendering/assets'
import { createHttpApi } from './services/api'
import './index.css'

const params = new URLSearchParams(window.location.search)
const host = connectToHost(params)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      initialProduct={findProduct(params.get('product')) ?? findProduct('canopy-tent-10x10') ?? products[0]}
      variantId={params.get('variantId')}
      // An embedded configurator belongs to one store page, so it keeps to that product.
      lockProduct={host !== null}
      services={{
        api: createHttpApi(import.meta.env.VITE_API_URL ?? '/api'),
        assets: new AssetStore(),
        cart: host?.cart,
        notifyHost: host?.send,
      }}
    />
  </StrictMode>,
)
