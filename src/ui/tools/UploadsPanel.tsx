import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ImageLayer } from '../../domain/configuration'
import { ACCEPTED_TYPES } from '../../rendering/assets'
import { useActions, useEditor, useRuntime, useSelectedLayer } from '../../runtimeContext'
import { LayerControls } from './LayerControls'
import { TargetSection } from './TargetSection'

/** Large prints are viewed from a distance, so this is well below photo quality. */
const LOW_DPI = 40

export function UploadsPanel() {
  const { assets } = useRuntime()
  const { addImage } = useActions()
  const layer = useSelectedLayer()
  const input = useRef<HTMLInputElement>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  async function add(files: readonly File[]) {
    setBusy(true)
    const problems: string[] = []
    for (const file of files) {
      try {
        addImage(await assets.add(file))
      } catch (error) {
        problems.push((error as Error).message)
      }
    }
    setErrors(problems)
    setBusy(false)
  }

  return (
    <>
      <div
        className="dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void add([...e.dataTransfer.files])
        }}
      >
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Upload size={16} aria-hidden /> {busy ? 'Adding' : 'Add images'}
        </button>
        <p className="hint">JPG, PNG, SVG or WebP, up to 10 MB. You can also drop files here.</p>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={ACCEPTED_TYPES.join()}
          data-testid="file-input"
          onChange={(e) => {
            void add([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      </div>
      {errors.map((message) => (
        <p key={message} className="error" role="alert">
          {message}
        </p>
      ))}
      {layer?.type === 'image' ? (
        <>
          <ImageInfo layer={layer} />
          <LayerControls layer={layer} />
        </>
      ) : (
        <TargetSection />
      )}
    </>
  )
}

function ImageInfo({ layer }: { layer: ImageLayer }) {
  const asset = useEditor((s) => s.doc.assets[layer.assetId])
  const dpi = Math.round(asset.width / layer.width)
  const isVector = asset.mimeType === 'image/svg+xml'
  return (
    <div className="field">
      <p className="file-name">{asset.name}</p>
      <p className="hint">
        {isVector ? 'Vector file, sharp at any size' : `${dpi} dpi at this print size`}
      </p>
      {!isVector && dpi < LOW_DPI && (
        <p className="warning">
          This image may look blurry when printed. Make it smaller or upload a larger file.
        </p>
      )}
    </div>
  )
}
