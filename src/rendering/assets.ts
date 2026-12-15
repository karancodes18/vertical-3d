import { createId, type Asset } from '../domain/configuration'

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']
export const MAX_FILE_BYTES = 10 * 1024 * 1024
/** Enough for on-screen use. The original file is kept for production. */
const MAX_WORKING_SIZE = 2048
const DB_NAME = 'product-configurator'
const STORE = 'files'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const open = indexedDB.open(DB_NAME, 1)
  open.onupgradeneeded = () => open.result.createObjectStore(STORE)
  const db = await request(open)
  try {
    return await request(run(db.transaction(STORE, mode).objectStore(STORE)))
  } finally {
    db.close()
  }
}

async function decode(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    // An SVG without a size reports 0 in some browsers.
    const width = img.naturalWidth || 1024
    const height = img.naturalHeight || 1024
    const fit = MAX_WORKING_SIZE / Math.max(width, height)
    const scale = file.type === 'image/svg+xml' ? fit : Math.min(1, fit)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    // Vector files have no pixel size of their own, so report the rasterised one.
    if (file.type !== 'image/svg+xml') {
      canvas.dataset.width = String(width)
      canvas.dataset.height = String(height)
    }
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Holds uploaded files outside the configuration, persisted in IndexedDB. */
export class AssetStore {
  private files = new Map<string, Blob>()
  private images = new Map<string, HTMLCanvasElement>()
  private listeners = new Set<(assetId: string) => void>()

  image = (id: string) => this.images.get(id)
  file = (id: string) => this.files.get(id)

  subscribe(listener: (assetId: string) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Throws an Error with a message meant for the customer. */
  async add(file: File): Promise<Asset> {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      throw new Error(`${file.name} is not a JPG, PNG, SVG or WebP image.`)
    }
    if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 10 MB.`)
    let image: HTMLCanvasElement
    try {
      image = await decode(file)
    } catch {
      throw new Error(`${file.name} could not be read. Try exporting it again.`)
    }
    const id = createId(12)
    this.files.set(id, file)
    this.images.set(id, image)
    // Without storage (private mode, quota) the design still works until reload.
    withStore('readwrite', (s) => s.put(file, id)).catch(() => undefined)
    return {
      id,
      name: file.name.slice(0, 255),
      mimeType: file.type,
      bytes: file.size,
      width: Number(image.dataset.width ?? image.width),
      height: Number(image.dataset.height ?? image.height),
    }
  }

  /** Loads files of a saved draft. Returns the ids that no longer exist. */
  async restore(ids: readonly string[]): Promise<string[]> {
    const missing: string[] = []
    await Promise.all(
      ids.map(async (id) => {
        if (this.images.has(id)) return
        try {
          const file = await withStore<Blob | undefined>('readonly', (s) => s.get(id))
          if (!file) throw new Error('missing')
          this.images.set(id, await decode(file))
          this.files.set(id, file)
          this.listeners.forEach((notify) => notify(id))
        } catch {
          missing.push(id)
        }
      }),
    )
    return missing
  }
}
