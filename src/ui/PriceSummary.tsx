import { ChevronDown, FileDown, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { useStore } from 'zustand'
import { formatMoney } from '../domain/api'
import { download } from './download'
import { Glass } from './glass/Glass'
import { useActions, useEditor, useRuntime } from '../runtimeContext'

export function PriceSummary() {
  const runtime = useRuntime()
  const { quote, status, error } = useStore(runtime.quotes)
  const quantity = useEditor((s) => s.doc.quantity)
  const { setQuantity } = useActions()
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)

  async function savePdf() {
    if (!quote) return
    setExporting(true)
    setExportError(false)
    try {
      const { exportPdf } = await import('../export/submission')
      const { blob, filename } = await exportPdf(runtime, quote)
      download(blob, filename)
    } catch (cause) {
      console.error(cause)
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Glass as="section" className="summary" aria-label="Price" aria-busy={status === 'loading'}>
      <button
        type="button"
        className="summary-total"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>Total</span>
        <strong data-testid="total">{quote ? formatMoney(quote.total, quote.currency) : '…'}</strong>
        <ChevronDown size={16} aria-hidden />
      </button>
      {status === 'error' && (
        <p className="error" role="alert">
          {error}{' '}
          <button type="button" className="link" onClick={runtime.quotes.refresh}>
            Try again
          </button>
        </p>
      )}
      {open && quote && (
        <div className="summary-body">
          <ul className="price-lines">
            {quote.lines.map((line) => (
              <li key={line.code}>
                <span>
                  {line.label}
                  {line.quantity > 1 && ` × ${line.quantity}`}
                </span>
                <span>{formatMoney(line.amount, quote.currency)}</span>
              </li>
            ))}
          </ul>
          <div className="quantity">
            <span>Quantity</span>
            <div className="stepper">
              <button
                type="button"
                aria-label="Less"
                disabled={quantity <= 1}
                onClick={() => setQuantity(quantity - 1)}
              >
                <Minus size={14} aria-hidden />
              </button>
              <input
                type="number"
                aria-label="Quantity"
                min={1}
                max={999}
                value={quantity}
                onChange={(e) => setQuantity(e.target.valueAsNumber)}
              />
              <button type="button" aria-label="More" onClick={() => setQuantity(quantity + 1)}>
                <Plus size={14} aria-hidden />
              </button>
            </div>
          </div>
          <button type="button" className="secondary" disabled={exporting} onClick={savePdf}>
            <FileDown size={15} aria-hidden />
            {exporting ? 'Creating PDF' : 'Download PDF summary'}
          </button>
          {exportError && (
            <p className="error" role="alert">
              The PDF could not be created. Please try again.
            </p>
          )}
        </div>
      )}
    </Glass>
  )
}
