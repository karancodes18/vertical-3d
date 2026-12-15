import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectToHost } from '../src/embed/host'
import { PROTOCOL, type CartSubmission } from '../src/embed/protocol'

const STORE = 'https://store.example'

describe('connection to the embedding page', () => {
  const parent = { postMessage: vi.fn() }
  let page: EventTarget & { parent?: unknown }
  const connect = () => connectToHost(new URLSearchParams({ parentOrigin: `${STORE}/products/x` }))!
  const answer = (change: object = {}, data: object = {}) => {
    const { requestId } = parent.postMessage.mock.lastCall![0]
    const message = { protocol: PROTOCOL, type: 'cart-result', requestId, ok: true, ...data }
    const event = Object.assign(new Event('message'), {
      origin: STORE,
      source: parent,
      data: message,
      ...change,
    })
    page.dispatchEvent(event)
  }

  beforeEach(() => {
    parent.postMessage.mockReset()
    page = Object.assign(new EventTarget(), { parent })
    vi.stubGlobal('window', page)
  })
  afterEach(() => void vi.unstubAllGlobals())

  it('is not used when the configurator is opened directly', () => {
    page.parent = page
    expect(connectToHost(new URLSearchParams())).toBeNull()
  })

  it('sends designs to the declared origin only', () => {
    connect().send({ type: 'close' })
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'close', protocol: PROTOCOL }, STORE)
  })

  it('accepts an answer only from the store, for the right request', async () => {
    const done = vi.fn()
    const added = connect().cart.add({} as CartSubmission).then(done)
    answer({ origin: 'https://evil.example' })
    answer({ source: {} })
    answer({}, { requestId: 'other' })
    await Promise.resolve()
    expect(done).not.toHaveBeenCalled()
    answer()
    await added
    expect(done).toHaveBeenCalledOnce()
  })

  it('passes on why the store refused', async () => {
    const added = connect().cart.add({} as CartSubmission)
    answer({}, { ok: false, error: 'Sold out' })
    await expect(added).rejects.toThrow('Sold out')
  })
})
