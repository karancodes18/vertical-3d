/**
 * Embeds the product configurator in any website and connects it to a cart.
 *
 *   <script src="https://CONFIGURATOR_HOST/embed.js"></script>
 *   <script>
 *     const designer = ProductConfigurator.create({
 *       product: 'canopy-tent-10x10',
 *       onAddToCart: ProductConfigurator.shopifyCart({ redirect: '/cart' }),
 *     })
 *     button.onclick = () => designer.open()
 *   </script>
 *
 * Options
 *   product      product id from the configurator's registry
 *   variantId    Shopify variant to preselect
 *   container    element to fill. Without it, the designer opens full screen
 *   onAddToCart  async (submission) => void. Throw to show an error to the customer
 *   onPrice      (quote) => void, on every price change
 *
 * The message format is defined in src/embed/protocol.ts.
 */
;(() => {
  'use strict'

  const PROTOCOL = 'product-configurator/1'
  // The configurator is served from wherever this script comes from.
  const ORIGIN = new URL(document.currentScript.src).origin

  function create({ product, variantId, container, onAddToCart, onPrice }) {
    let frame = null
    let overlay = null
    let previousFocus = null

    function buildFrame() {
      const url = new URL('/', ORIGIN)
      url.searchParams.set('product', product)
      url.searchParams.set('parentOrigin', window.location.origin)
      if (variantId) url.searchParams.set('variantId', variantId)
      const element = document.createElement('iframe')
      element.src = url.href
      element.title = 'Product designer'
      element.style.cssText = 'width:100%;height:100%;border:0;display:block'
      return element
    }

    function mount() {
      if (frame) return
      frame = buildFrame()
      if (container) {
        container.append(frame)
        return
      }
      overlay = document.createElement('div')
      overlay.setAttribute('role', 'dialog')
      overlay.setAttribute('aria-modal', 'true')
      overlay.setAttribute('aria-label', 'Product designer')
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#fff'
      overlay.hidden = true
      overlay.append(frame)
      document.body.append(overlay)
    }

    function open() {
      mount()
      if (!overlay) return
      previousFocus = document.activeElement
      overlay.hidden = false
      document.documentElement.style.overflow = 'hidden'
      frame.focus()
    }

    function close() {
      if (!overlay || overlay.hidden) return
      overlay.hidden = true
      document.documentElement.style.overflow = ''
      previousFocus?.focus()
    }

    async function onMessage(event) {
      // Only this iframe, and only while it still shows our own page.
      if (!frame || event.source !== frame.contentWindow || event.origin !== ORIGIN) return
      const message = event.data
      if (message?.protocol !== PROTOCOL) return

      if (message.type === 'close') close()
      if (message.type === 'price') onPrice?.(message.quote)
      if (message.type === 'add-to-cart') {
        const reply = (result) =>
          frame.contentWindow.postMessage(
            { protocol: PROTOCOL, type: 'cart-result', requestId: message.requestId, ...result },
            ORIGIN,
          )
        try {
          if (!onAddToCart) throw new Error('This store has no cart connected.')
          await onAddToCart(message.submission)
          reply({ ok: true })
          close()
        } catch (error) {
          reply({ ok: false, error: error?.message ?? 'The cart could not be updated.' })
        }
      }
    }

    window.addEventListener('message', onMessage)
    if (container) mount()

    return {
      open,
      close,
      destroy() {
        close()
        window.removeEventListener('message', onMessage)
        ;(overlay ?? frame)?.remove()
        frame = overlay = null
      },
    }
  }

  /**
   * Adds a design to the Shopify cart with the Ajax Cart API.
   *
   * Prices are never sent: Shopify charges the price of each variant, and fees
   * are variants too. Files are sent as line item properties, which Shopify
   * stores and shows on the order in the admin.
   */
  function shopifyCart({ redirect, onAdded } = {}) {
    const root = window.Shopify?.routes?.root ?? '/'

    async function request(path, options) {
      const response = await fetch(root + path, {
        ...options,
        headers: { Accept: 'application/json', ...options.headers },
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.description ?? body?.message ?? 'The cart could not be updated.')
      }
      return body
    }
    const json = (path, body) =>
      request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

    return async ({ lines, files }) => {
      const [item, ...fees] = lines
      // File uploads need a multipart form, which takes one item at a time.
      const form = new FormData()
      form.append('id', item.variantId)
      form.append('quantity', String(item.quantity))
      for (const [name, value] of Object.entries(item.properties)) {
        form.append(`properties[${name}]`, value)
      }
      for (const { property, blob, filename } of files) {
        form.append(`properties[${property}]`, blob, filename)
      }
      const added = await request('cart/add.js', { method: 'POST', body: form })

      if (fees.length) {
        try {
          await json('cart/add.js', {
            items: fees.map((fee) => ({
              id: Number(fee.variantId),
              quantity: fee.quantity,
              properties: fee.properties,
              // Nested lines: Shopify removes the fees when the product is removed.
              parent_line_key: added.key,
            })),
          })
        } catch (error) {
          // Never leave the product in the cart without its fees.
          await json('cart/change.js', { id: added.key, quantity: 0 }).catch(() => undefined)
          throw error
        }
      }
      onAdded?.()
      if (redirect) window.location.assign(redirect)
    }
  }

  window.ProductConfigurator = { create, shopifyCart }
})()
