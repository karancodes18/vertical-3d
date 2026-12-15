import { useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { formatMoney } from '../domain/api'
import type { CartSubmission } from '../embed/protocol'
import { ApiRequestError } from '../services/api'
import { download } from './download'
import { useActions, useRuntime } from '../runtimeContext'

type Phase =
  | { name: 'idle' }
  | { name: 'working' }
  | { name: 'failed'; message: string }
  | { name: 'done'; submission: CartSubmission }

export function AddToCart() {
  const runtime = useRuntime()
  const { quote, status } = useStore(runtime.quotes)
  const { startRevision } = useActions()
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const dialog = useRef<HTMLDialogElement>(null)
  const showDialog = phase.name === 'failed' || phase.name === 'done'

  useEffect(() => {
    if (showDialog) dialog.current?.showModal()
    else dialog.current?.close()
  }, [showDialog])

  async function submit() {
    if (!quote) return
    setPhase({ name: 'working' })
    try {
      const { addToCart } = await import('../export/submission')
      const submission = await addToCart(runtime, quote.total)
      startRevision()
      // An embedding store shows its own cart.
      setPhase(runtime.cart.kind === 'host' ? { name: 'idle' } : { name: 'done', submission })
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'PRICE_CHANGED') {
        runtime.quotes.refresh()
      }
      setPhase({
        name: 'failed',
        message: error instanceof Error ? error.message : 'Something went wrong.',
      })
    }
  }

  return (
    <>
      <button
        type="button"
        className="cart-button"
        disabled={!quote || status !== 'ready' || phase.name === 'working'}
        onClick={submit}
      >
        {phase.name === 'working' ? 'Preparing your design' : 'Add to cart'}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="cart-dialog-title"
        onClose={() => setPhase({ name: 'idle' })}
      >
        {phase.name === 'failed' && (
          <>
            <h2 id="cart-dialog-title">Not added to the cart</h2>
            <p>{phase.message}</p>
            <DialogClose label="Back to the design" />
          </>
        )}
        {phase.name === 'done' && <Receipt submission={phase.submission} />}
      </dialog>
    </>
  )
}

function DialogClose({ label }: { label: string }) {
  return (
    <form method="dialog">
      <button type="submit" className="primary">
        {label}
      </button>
    </form>
  )
}

/** Shown without a store around us: what a Shopify cart would have received. */
function Receipt({ submission }: { submission: CartSubmission }) {
  const { designId, lines, quote, files } = submission
  return (
    <>
      <h2 id="cart-dialog-title">Added to the demo cart</h2>
      <p>
        Design <strong className="mono">{designId}</strong>. No store is connected, so this is what Shopify would
        receive.
      </p>
      <ul className="price-lines">
        {lines.map((line) => (
          <li key={line.variantId}>
            <span>
              {line.title}
              <small className="mono">
                Variant {line.variantId} × {line.quantity}
              </small>
            </span>
            <span>{formatMoney(line.unitAmount * line.quantity, quote.currency)}</span>
          </li>
        ))}
        {quote.discount > 0 && (
          <li>
            <span>
              Volume discount<small>Automatic discount in Shopify</small>
            </span>
            <span>{formatMoney(-quote.discount, quote.currency)}</span>
          </li>
        )}
        <li className="price-total">
          <span>Total</span>
          <span>{formatMoney(quote.total, quote.currency)}</span>
        </li>
      </ul>
      <h3 className="label">Files attached to the order</h3>
      <ul className="file-list">
        {files.map((file) => (
          <li key={file.property}>
            <button type="button" className="link" onClick={() => download(file.blob, file.filename)}>
              {file.filename}
            </button>
            <small>{file.property}</small>
          </li>
        ))}
      </ul>
      <DialogClose label="Continue designing" />
    </>
  )
}
