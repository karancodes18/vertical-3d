import type { PreparedCart, Quote } from '../domain/api'
import { finalizeConfiguration, type Configuration } from '../domain/configuration'
import type { CartSubmission, OrderFile } from '../embed/protocol'
import { fontsReady } from '../rendering/fonts'
import type { CameraView, Runtime } from '../runtime'
import type { PreviewImage } from './productionPdf'

const PREVIEWS: { view: CameraView; label: string }[] = [
  { view: 'orbit', label: 'Overview' },
  { view: 'front', label: 'Front' },
  { view: 'back', label: 'Back' },
  { view: 'left', label: 'Left' },
  { view: 'right', label: 'Right' },
]

async function renderPreviews({ capture }: Runtime): Promise<PreviewImage[]> {
  // The model may still be loading. Without WebGL the PDF has flat artwork only.
  for (let i = 0; i < 40 && !capture.get(); i++) await new Promise((r) => setTimeout(r, 100))
  const take = capture.get()
  if (!take) return []
  return PREVIEWS.map(({ view, label }) => ({ label, canvas: take(view, 960, 720) }))
}

async function exportDesign(runtime: Runtime, doc: Configuration, quote: Quote) {
  const { product, surfaces } = runtime
  await fontsReady(doc.layers.filter((l) => l.type === 'text'))
  const [previews, { createProductionPdf }] = await Promise.all([
    renderPreviews(runtime),
    import('./productionPdf'),
  ])
  const pdf = createProductionPdf({
    product,
    doc,
    quote,
    previews,
    artwork: (sectionId) => surfaces.export(sectionId, 1000),
    createdAt: new Date(),
  })
  return { pdf, previews }
}

export async function exportPdf(runtime: Runtime, quote: Quote) {
  const doc = finalizeConfiguration(runtime.product, runtime.editor.getState().doc)
  const { pdf } = await exportDesign(runtime, doc, quote)
  return { blob: pdf, filename: `${doc.designId}.pdf` }
}

/** Artwork on a light background: the 3D canvas itself is transparent. */
function toJpeg(source: HTMLCanvasElement): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f4f4f5'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The preview could not be created.'))),
      'image/jpeg',
      0.85,
    ),
  )
}

/**
 * Everything the store receives for one design. Files become line item
 * properties, so Shopify keeps them with the order. Names starting with "_" are
 * only visible to staff.
 */
async function buildSubmission(
  runtime: Runtime,
  doc: Configuration,
  { designId, lines, quote }: PreparedCart,
): Promise<CartSubmission> {
  const { pdf, previews } = await exportDesign(runtime, doc, quote)
  const files: OrderFile[] = []
  if (previews.length) {
    files.push({
      property: 'Design preview',
      filename: `${designId}-preview.jpg`,
      blob: await toJpeg(previews[0].canvas),
    })
  }
  files.push(
    { property: '_Production PDF', filename: `${designId}.pdf`, blob: pdf },
    {
      property: '_Configuration',
      filename: `${designId}.json`,
      blob: new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }),
    },
  )
  Object.values(doc.assets).forEach((asset, i) => {
    const blob = runtime.assets.file(asset.id)
    if (blob) files.push({ property: `_Artwork ${i + 1}`, filename: asset.name, blob })
  })
  return { designId, lines, quote, configuration: doc, files }
}

/** Price check on the server, then files, then hand-over to the store. */
export async function addToCart(
  runtime: Runtime,
  expectedTotal: number,
): Promise<CartSubmission> {
  const doc = finalizeConfiguration(runtime.product, runtime.editor.getState().doc)
  const prepared = await runtime.api.prepareCart(doc, expectedTotal)
  const submission = await buildSubmission(runtime, doc, prepared)
  await runtime.cart.add(submission)
  return submission
}
