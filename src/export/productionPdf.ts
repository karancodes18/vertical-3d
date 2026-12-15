import { jsPDF } from 'jspdf'
import { formatMoney, type Quote } from '../domain/api'
import type { Configuration, Layer } from '../domain/configuration'
import { activeSections, optionLabel, type ProductDefinition } from '../domain/product'
import { fontLabel } from '../rendering/fonts'
import { layerSize } from '../rendering/paint'

export interface PreviewImage {
  label: string
  canvas: HTMLCanvasElement
}

export interface ProductionPdfInput {
  product: ProductDefinition
  doc: Configuration
  quote: Quote
  previews: PreviewImage[]
  /** Flat artwork per section, clipped to the cut line. */
  artwork: (sectionId: string) => HTMLCanvasElement
  createdAt: Date
}

const PAGE = { width: 210, height: 297, margin: 14 }
const CONTENT = PAGE.width - PAGE.margin * 2
const INK = '#18181b'
const MUTED = '#71717a'
const RULE = '#e4e4e7'

/** The built-in PDF fonts only cover Latin-1. The artwork images show the real text. */
const latin = (text: string) => text.replace(/×/g, 'x').replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
const inches = (n: number) => `${n.toFixed(1)}"`

/**
 * Production summary: page 1 is the order overview, the following pages list each
 * section with the measurements needed to print it. The design id is in the
 * header of every page, in the file name and in the metadata. It is the key that
 * connects the document to the Shopify order.
 */
export function createProductionPdf(input: ProductionPdfInput): Blob {
  const { product, doc, quote, previews, artwork, createdAt } = input
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  pdf.setProperties({
    title: `Production summary ${doc.designId}`,
    subject: `${product.id} ${quote.variant.sku}`,
    keywords: `design:${doc.designId}, variant:${quote.variant.id}, schema:${doc.schemaVersion}`,
    creator: 'Product configurator',
  })
  let y = PAGE.margin

  const write = (
    value: string,
    x: number,
    top: number,
    { size = 9, color = INK, bold = false, align = 'left' as 'left' | 'right', width = 0 } = {},
  ) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal')
    pdf.setFontSize(size)
    pdf.setTextColor(color)
    const safe = latin(value)
    const lines: string[] = width ? pdf.splitTextToSize(safe, width) : [safe]
    pdf.text(lines, x, top, { align })
    return lines.length * size * 0.42
  }
  const rule = (top: number) => {
    pdf.setDrawColor(RULE)
    pdf.line(PAGE.margin, top, PAGE.width - PAGE.margin, top)
  }
  const header = () => {
    write('Production summary', PAGE.margin, 18, { size: 15, bold: true })
    write(doc.designId, PAGE.width - PAGE.margin, 18, { size: 12, bold: true, align: 'right' })
    rule(23)
    y = 31
  }
  const ensure = (height: number) => {
    if (y + height <= PAGE.height - PAGE.margin - 6) return
    pdf.addPage()
    header()
  }
  const heading = (text: string) => {
    ensure(16)
    write(text, PAGE.margin, y, { size: 11, bold: true })
    y += 6
  }
  const row = (label: string, value: string) => {
    ensure(6)
    write(label, PAGE.margin, y, { color: MUTED })
    y += Math.max(5, write(value, PAGE.margin + 46, y, { width: CONTENT - 46 }) + 1.4)
  }
  const image = (canvas: HTMLCanvasElement, x: number, top: number, w: number, h: number) => {
    const scale = Math.min(w / canvas.width, h / canvas.height)
    const iw = canvas.width * scale
    const ih = canvas.height * scale
    // PNG keeps the transparent area outside the cut line.
    pdf.addImage(canvas, 'PNG', x + (w - iw) / 2, top + (h - ih) / 2, iw, ih, undefined, 'FAST')
  }

  header()
  write(product.name, PAGE.margin, y, { size: 12, bold: true })
  y += 7

  if (previews.length) {
    const [main, ...others] = previews
    const large = 92
    image(main.canvas, PAGE.margin, y, large, 69)
    others.slice(0, 4).forEach((preview, i) => {
      const x = PAGE.margin + large + 4 + (i % 2) * 43
      const top = y + Math.floor(i / 2) * 35
      image(preview.canvas, x, top, 42, 30)
      write(preview.label, x + 1, top + 33, { size: 7.5, color: MUTED })
    })
    y += 78
  }

  heading('Order')
  row('Shopify order', '______________________  (filled in when the order is placed)')
  row('Design ID', doc.designId)
  row('SKU', quote.variant.sku)
  row('Variant ID', quote.variant.id)
  row('Quantity', String(doc.quantity))
  row('Created', createdAt.toISOString().slice(0, 16).replace('T', ' ') + ' UTC')
  y += 4

  heading('Selections')
  for (const option of product.options) {
    row(option.label, optionLabel(product, option.id, doc.options[option.id]))
  }
  y += 4

  heading('Price')
  const right = PAGE.width - PAGE.margin
  for (const line of quote.lines) {
    ensure(6)
    write(line.quantity > 1 ? `${line.label} × ${line.quantity}` : line.label, PAGE.margin, y)
    write(formatMoney(line.amount, quote.currency), right, y, { align: 'right' })
    y += 5
  }
  ensure(8)
  rule(y - 2)
  write('Total', PAGE.margin, y + 3, { bold: true, size: 10 })
  write(formatMoney(quote.total, quote.currency), right, y + 3, {
    bold: true,
    size: 10,
    align: 'right',
  })

  pdf.addPage()
  header()
  write(
    'Positions are measured from the top left corner of each section to the center of the artwork.',
    PAGE.margin,
    y,
    { size: 8, color: MUTED },
  )
  y += 7

  for (const section of activeSections(product, doc.options)) {
    const layers = doc.layers.filter((l) => l.sectionId === section.id)
    const canvas = artwork(section.id)
    const imageWidth = 70
    const imageHeight = Math.min(50, (imageWidth * canvas.height) / canvas.width)
    ensure(Math.max(imageHeight, 12) + 8)
    const top = y
    image(canvas, PAGE.margin, top, imageWidth, imageHeight)
    const x = PAGE.margin + imageWidth + 6
    const { color } = doc.sections[section.id]
    write(section.label, x, top + 4, { size: 10, bold: true })
    write(`${inches(section.width)} × ${inches(section.height)}`, right, top + 4, {
      color: MUTED,
      align: 'right',
    })
    pdf.setFillColor(color.hex)
    pdf.setDrawColor(RULE)
    pdf.rect(x, top + 6.5, 4, 4, 'FD')
    const colorName = color.source === 'custom' ? color.hex : `${color.name} (${color.hex})`
    write(colorName, x + 6, top + 9.8, { size: 8.5 })
    y = Math.max(top + imageHeight, top + 11) + 5

    for (const [index, layer] of layers.entries()) {
      ensure(12)
      write(`${index + 1}. ${describeLayer(doc, layer)}`, PAGE.margin, y, {
        size: 8.5,
        width: CONTENT,
      })
      y += 4
      write(describePlacement(layer), PAGE.margin + 4, y, { size: 8, color: MUTED })
      y += 5.5
    }
    rule(y - 1)
    y += 5
  }

  const pages = pdf.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page)
    write(`${doc.designId}  ·  page ${page} of ${pages}`, right, PAGE.height - 8, {
      size: 7.5,
      color: MUTED,
      align: 'right',
    })
  }
  return pdf.output('blob')
}

function describeLayer(doc: Configuration, layer: Layer): string {
  if (layer.type === 'image') {
    const asset = doc.assets[layer.assetId]
    if (asset.mimeType === 'image/svg+xml') return `Image: ${asset.name} (vector)`
    const dpi = Math.round(asset.width / layer.width)
    return `Image: ${asset.name} (${asset.width} × ${asset.height} px, ${dpi} dpi at print size)`
  }
  const style = [layer.bold && 'bold', layer.italic && 'italic'].filter(Boolean).join(' ')
  const text = layer.text.replace(/\n/g, ' / ')
  return `Text: "${text}" in ${[fontLabel(layer.fontId), style].join(' ').trim()}, ${layer.color}`
}

function describePlacement(layer: Layer): string {
  const { width, height } = layerSize(layer)
  return [
    `x ${inches(layer.x)}  y ${inches(layer.y)}`,
    `size ${inches(width)} × ${inches(height)}`,
    `rotation ${layer.rotation.toFixed(1)}°`,
  ].join('   ')
}
