import type Konva from 'konva'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Group, Layer, Line, Stage, Transformer } from 'react-konva'
import { containsPoint, sectionToSheet, sheetBounds, sheetToSection } from '../domain/geometry'
import type { SectionDefinition, Vec2 } from '../domain/product'
import { Glass } from '../ui/glass/Glass'
import { useActions, useActiveSections, useEditor, useRuntime } from '../runtimeContext'
import { useElementSize } from '../ui/useElementSize'
import { LayerHandle } from './LayerHandle'
import { SectionImage } from './SectionImage'

const PADDING = 28
const ACCENT = '#2563eb'

interface Camera {
  zoom: number
  x: number
  y: number
}

const HOME: Camera = { zoom: 1, x: 0, y: 0 }
const clampZoom = (zoom: number) => Math.min(6, Math.max(0.5, zoom))

export default function Editor2D() {
  const { product } = useRuntime()
  const actions = useActions()
  const active = useActiveSections()
  const sheetId = useEditor((s) => s.sheetId)
  const sectionId = useEditor((s) => s.sectionId)
  const layerId = useEditor((s) => s.layerId)
  const focused = useEditor((s) => s.focused)
  const layers = useEditor((s) => s.doc.layers)
  const selectedType = layers.find((l) => l.id === layerId)?.type

  const container = useRef<HTMLDivElement>(null)
  const world = useRef<Konva.Group>(null)
  const transformer = useRef<Konva.Transformer>(null)
  const size = useElementSize(container)
  const [guides, setGuides] = useState<{ section: SectionDefinition; x: boolean; y: boolean }>()

  const sections = active.filter((s) => s.sheetId === sheetId)
  const focusedSection = focused ? sections.find((s) => s.id === sectionId) : undefined

  // Zoom and pan belong to what is being looked at, and reset when that changes.
  const subject = focusedSection?.id ?? `${product.id}:${sheetId}`
  const [view, setView] = useState({ subject, camera: HOME })
  const camera = view.subject === subject ? view.camera : HOME
  const moveCamera = (change: (camera: Camera) => Camera) =>
    setView((v) => ({ subject, camera: change(v.subject === subject ? v.camera : HOME) }))

  const bounds = sheetBounds(sections)
  const frame = focusedSection
    ? {
        ...focusedSection.placement,
        width: focusedSection.width,
        height: focusedSection.height,
      }
    : {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
        rotation: 0,
        width: bounds.width,
        height: bounds.height,
      }
  const fit = Math.min(
    (size.width - PADDING * 2) / frame.width,
    (size.height - PADDING * 2) / frame.height,
  )
  const scale = Math.max(fit, 0.01) * camera.zoom

  // Text boxes are measured, so they need another look once fonts have arrived.
  const [fontRevision, fontsLoaded] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    document.fonts.addEventListener('loadingdone', fontsLoaded)
    return () => document.fonts.removeEventListener('loadingdone', fontsLoaded)
  }, [])

  useEffect(() => {
    const node = transformer.current
    if (!node) return
    const target = layerId ? node.getStage()?.findOne(`#layer-${layerId}`) : undefined
    node.nodes(target ? [target] : [])
  }, [layerId, sheetId, layers, fontRevision, size.width])

  const pan = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  function onPointerDown(event: Konva.KonvaEventObject<PointerEvent>) {
    const onArtwork = event.target.name() === 'layer' || event.target.findAncestor('Transformer')
    pan.current = onArtwork ? null : { x: event.evt.clientX, y: event.evt.clientY, moved: false }
  }

  function onPointerMove(event: Konva.KonvaEventObject<PointerEvent>) {
    const start = pan.current
    if (!start || !event.evt.buttons) return
    const { clientX, clientY } = event.evt
    const dx = clientX - start.x
    const dy = clientY - start.y
    if (!start.moved && Math.hypot(dx, dy) < 4) return
    pan.current = { x: clientX, y: clientY, moved: true }
    moveCamera((c) => ({ ...c, x: c.x + dx, y: c.y + dy }))
  }

  /** Runs on click or tap, unless the pointer was panning. */
  function pick(action: () => void) {
    if (!pan.current?.moved) action()
  }

  function onWheel(event: Konva.KonvaEventObject<WheelEvent>) {
    event.evt.preventDefault()
    const factor = Math.exp(-event.evt.deltaY * 0.0015)
    moveCamera((c) => ({ ...c, zoom: clampZoom(c.zoom * factor) }))
  }

  /** Artwork dropped on another section moves there. Dropped beside all, it stays in sight. */
  function onDropped(id: string, node: Konva.Node) {
    const pointer = node.getStage()?.getPointerPosition()
    const from = sections.find((s) => s.id === layers.find((l) => l.id === id)?.sectionId)
    if (!pointer || !world.current || !from) return
    const { x, y } = world.current.getAbsoluteTransform().copy().invert().point(pointer)
    const centre = sectionToSheet(from, [node.x(), node.y()])
    const sectionAt = (point: Vec2) =>
      [from, ...sections].find((s) => containsPoint(s.outline, sheetToSection(s, point)))
    const target = sectionAt([x, y]) ?? sectionAt(centre)
    if (target === from) return
    if (target) {
      const [tx, ty] = sheetToSection(target, centre)
      const middle = target.height / 2
      // On a narrow strip, artwork should not end up hanging over the edge.
      const isStrip = target.height < target.width / 4
      actions.moveToSection(id, target.id, [tx, isStrip ? middle : ty])
    } else {
      actions.updateLayer(id, {
        x: Math.min(from.width, Math.max(0, node.x())),
        y: Math.min(from.height, Math.max(0, node.y())),
      })
    }
  }

  return (
    <div className="editor2d">
      <div ref={container} className="editor2d-stage" data-testid="editor-2d">
        <Stage
          width={size.width}
          height={size.height}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onWheel={onWheel}
          onPointerClick={(e) => {
            if (e.target === e.target.getStage()) pick(() => actions.selectSection(null))
          }}
        >
          <Layer>
            <Group
              ref={world}
              x={size.width / 2 + camera.x}
              y={size.height / 2 + camera.y}
              offsetX={frame.x}
              offsetY={frame.y}
              rotation={-frame.rotation}
              scaleX={scale}
              scaleY={scale}
            >
              {sections.map((section) => {
                const { placement, width, height, outline } = section
                const isSelected = section.id === sectionId
                return (
                  <Group
                    key={section.id}
                    x={placement.x}
                    y={placement.y}
                    rotation={placement.rotation}
                    offsetX={width / 2}
                    offsetY={height / 2}
                  >
                    <SectionImage section={section} />
                    {/* White under the accent, so it shows on a panel of any color. */}
                    {isSelected && (
                      <Line
                        points={section.outline.flat()}
                        closed
                        listening={false}
                        stroke="#ffffff"
                        strokeWidth={6}
                        strokeScaleEnabled={false}
                      />
                    )}
                    <Line
                      name="section"
                      points={outline.flat()}
                      closed
                      fill="transparent"
                      stroke={isSelected ? ACCENT : '#8b8f98'}
                      strokeWidth={isSelected ? 2 : 1}
                      dash={isSelected ? undefined : [4, 3]}
                      strokeScaleEnabled={false}
                      onPointerClick={() => pick(() => actions.selectSection(section.id))}
                      onPointerDblClick={() => {
                        actions.selectSection(section.id)
                        actions.setFocused(true)
                      }}
                    />
                    {layers
                      .filter((l) => l.sectionId === section.id)
                      .map((layer) => (
                        <LayerHandle
                          key={layer.id}
                          layer={layer}
                          section={section}
                          snap={6 / scale}
                          onGuides={(x, y) => setGuides(x || y ? { section, x, y } : undefined)}
                          onDropped={onDropped}
                        />
                      ))}
                    {guides?.section.id === section.id && (
                      <>
                        {guides.x && <Guide points={[width / 2, 0, width / 2, height]} />}
                        {guides.y && <Guide points={[0, height / 2, width, height / 2]} />}
                      </>
                    )}
                  </Group>
                )
              })}
            </Group>
            <Transformer
              ref={transformer}
              keepRatio
              enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
              rotationSnaps={[-180, -90, 0, 90, 180]}
              rotateAnchorOffset={26}
              anchorSize={selectedType ? 10 : 0}
              anchorCornerRadius={2}
              anchorStroke={ACCENT}
              borderStroke={ACCENT}
              boundBoxFunc={(before, after) =>
                Math.min(Math.abs(after.width), Math.abs(after.height)) < 6 ? before : after
              }
            />
          </Layer>
        </Stage>
      </div>
      <Glass className="zoom" role="group" aria-label="Zoom">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => moveCamera((c) => ({ ...c, zoom: clampZoom(c.zoom / 1.25) }))}
        >
          −
        </button>
        <button type="button" title="Fit to screen" onClick={() => moveCamera(() => HOME)}>
          {camera === HOME || camera.zoom === 1 ? 'Fit' : `${Math.round(camera.zoom * 100)}%`}
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => moveCamera((c) => ({ ...c, zoom: clampZoom(c.zoom * 1.25) }))}
        >
          +
        </button>
      </Glass>
    </div>
  )
}

function Guide({ points }: { points: number[] }) {
  return (
    <Line
      points={points}
      stroke="#e11d48"
      strokeWidth={1}
      strokeScaleEnabled={false}
      listening={false}
    />
  )
}
