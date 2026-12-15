# Product configurator

Customers design a canopy tent (or a table cover) in 2D, see it live in 3D, get a price from the
server, and add the result to a Shopify cart with a production PDF attached.

React 19, TypeScript, Vite, three.js on WebGPU, Konva, zustand, zod.

## Run it

```sh
bun install
bun run dev        # app and mock API
bun run test
bun run lint
bun run build
```

| Address                           | What it shows                                          |
| --------------------------------- | ------------------------------------------------------ |
| `/?product=canopy-tent-10x10`     | The configurator. Also `-5x5`, `-6x6` and `-8x8`       |
| `/?product=table-cover-6ft`       | A second product on the same code                      |
| `/store-demo.html`                | A fake product page that embeds it and has a cart      |

## How it fits together

```
Configuration (one JSON document)
  ├─ paintSection() → one canvas per section ─┬─ 2D editor (Konva)
  │                                           ├─ 3D preview (GPU texture)
  │                                           └─ production PDF
  └─ POST /api/quote → price
     POST /api/cart/prepare → Shopify cart lines → postMessage → store page
```

| Folder             | Responsibility                                                  |
| ------------------ | --------------------------------------------------------------- |
| `src/domain`       | Types, validation and geometry. No React, shared with the server |
| `src/products`     | Product definitions and their 3D scenes                         |
| `src/rendering`    | Paints a section to its canvas                                  |
| `src/editor2d`     | 2D editor                                                       |
| `src/preview3d`    | WebGPU renderer, materials, lighting, color transition          |
| `src/state`        | Editor store with undo, drafts, quotes                          |
| `src/export`       | Production PDF and the cart submission                          |
| `server`           | Pricing engine, price book, cart lines                          |
| `public/embed.js`, `shopify` | Integration for a store                               |

## Where to look

| Topic                  | Start here                                                                      |
| ---------------------- | ------------------------------------------------------------------------------- |
| Data structure         | `src/domain/configuration.ts` (the design), `product.ts` (a product)            |
| 2D/3D synchronization  | `src/rendering/surfaces.ts`, tested in `tests/sync.test.ts`                     |
| Pricing                | `server/pricing/engine.ts` (rules), `priceBook.ts` (data), `tests/pricing.test.ts` |
| API                    | `src/domain/api.ts` (contract), `server/app.ts`, `src/state/quoteStore.ts`      |
| Shopify                | `server/shopify`, `public/embed.js`, `shopify/`, `tests/shopify.test.ts`        |
| Wiring                 | `src/runtime.ts`: one configurator instance, without React                      |
| Reuse                  | `src/products/tableCover`: a second product in two files                        |

## Key decisions

**One document is the source of truth.** Colors, artwork, positions, options and quantity live in
one immutable, versioned JSON document (`src/domain/configuration.ts`). Undo, drafts, pricing, the
PDF and the order all use it. All lengths are inches.

**2D and 3D cannot drift apart.** Both show the same canvas. A change repaints only the sections it
affects, at most once per frame, and 3D frames are only drawn when something changed.

**Products are data.** A `ProductDefinition` lists options, printable sections and where they are.
The editor, preview, PDF and pricing engine contain no tent-specific code.

**Prices come from the server.** The browser sends the document and shows the answer. On add to cart
the server prices it again and rejects it with `PRICE_CHANGED` if the customer saw another total.
Amounts are integer cents.

**Extra costs are Shopify variants.** Shopify's cart ignores prices sent by a browser, so each fee
is its own line with a "fee" variant. Fees are nested under the product, so Shopify removes them
with it. A shared design ID ties the lines, the PDF and the JSON together.

**Only what is needed is computed.** Moving a logo sends no price request. Bursts of changes become
one request, and late answers are dropped. The 2D editor, 3D preview and PDF writer are separate
downloads. Switching products releases the canvases of the old one.

**WebGPU with a fallback.** three.js falls back to WebGL 2 by itself. Ambient occlusion is skipped
there, because it is too slow on the devices that need the fallback. The color change
(`src/preview3d/dye.ts`) and the paved floor (`Floor.tsx`) are written in TSL, so one source
compiles for both.

**Fabric is a photo scan.** The weave comes from scanned polyester ([Terlenka](https://polyhaven.com/a/terlenka),
Poly Haven, CC0), repeated at its real size of 10.5 in. Only the light and dark of the threads is
used, centered on 1, so printed colors stay as designed. `npm run fabric` packs the downloaded maps
into the two textures of the app. Folds and creases are generated in `textures.ts`.

**Bloom only where there is light.** With the light-up frame, the preview turns to dusk and the frame
glows. Lamps write to their own shader variable (`glow.ts`) and bloom reads only that, so white
logos stay sharp. PDF previews are always drawn in daylight, to show the printed colors. Without
WebGPU there is no halo, but the light itself is the same.

**A steady frame rate.** 3D frames cost about half of what they did before these rules:

- Shadow maps are drawn again only when the shape changes, and the noise of the color change is only
  computed while a change runs.
- Ambient occlusion is prepared at half resolution, and no more than 6 million pixels are drawn,
  however large the window is.
- Glass panels stop refracting while the 3D scene moves. Chromium needs longer for that filter than
  the GPU needs for the whole scene.

**Memory stays level.** three.js keeps references to removed lights, materials and render passes. So
one renderer, sun, floor and lamp serve all products, and the day and evening pipelines are built
once (`pipeline.ts`). All textures are WebP, at the smallest size that looks the same.

**Glass degrades on its own.** Refraction needs an SVG filter on the backdrop, which only Chromium
supports. Other browsers show a frosted blur, and the "reduce transparency" and "reduce motion"
system settings are respected.

## Add a product

1. Write a `ProductDefinition`, and a 3D scene in `src/products/<name>`. Sections are either meshes
   in a GLB, named after the section, or a function from 2D to 3D.
2. Register them in `src/products/registry.ts` and `scenes.tsx`.
3. Add its variants and fees to `server/pricing/priceBook.ts`.

## Tent models

`bun run models` turns the supplied files in `public/glb` into the ones the app loads
(`scripts/prepare-tent-models.mjs`). It names the printable sections, gives each its own UVs,
smooths the roof and compresses the result. In the supplied models the frame cuts through the
fabric, so the script also moves it inside. `tests/models.test.ts` checks that clearance.

There was no 10×10 model. It is the 8×8 scaled up with longer legs.

## Put it in a store

```html
<script src="https://CONFIGURATOR_HOST/embed.js"></script>
<script>
  const designer = ProductConfigurator.create({
    product: 'canopy-tent-10x10',
    onAddToCart: ProductConfigurator.shopifyCart({ redirect: '/cart' }),
  })
  button.onclick = () => designer.open()
</script>
```

`shopify/product-configurator.liquid` is the same as a theme section. The preview, PDF and JSON are
uploaded as line item properties, so they show up in the order.

### Prices from a real store

Set these on the server, and amounts, currency and availability come from Shopify instead of the
mock (`server/shopify/storefrontPrices.ts`). They are cached for a minute. If Shopify cannot be
reached, the customer sees an error, never a made-up price.

| Variable                   | Value                                  |
| -------------------------- | -------------------------------------- |
| `SHOPIFY_STORE_DOMAIN`     | `your-store.myshopify.com`             |
| `SHOPIFY_STOREFRONT_TOKEN` | Private Storefront API token           |

Before that, create the fee variants in Shopify and put their IDs, and those of your products, in
`server/pricing/priceBook.ts` and `server/data`.

`bun run build:vercel` writes a ready-to-deploy Vercel build, with the API as one function.

## What is mocked, and what is missing

- Tent variants and their prices are copied from the public reference store. **Fees, discounts, all
  table cover prices, and all variant IDs starting with 800 or 900 are invented.**
- **Volume discounts are only quoted.** The cart lines carry full prices. A store needs a matching
  automatic discount in Shopify, or the checkout total will be higher than the quote.
- Nothing has been run against a real Shopify store: not the Liquid section, `shopifyCart` or the
  live prices. The price query is valid for API version 2026-07, and the rest is covered by tests
  with simulated answers.
- Drafts are kept in the browser. There are no accounts or saved designs on the server.
- Screen colors are approximate. Pantone names are passed on to production as text.
