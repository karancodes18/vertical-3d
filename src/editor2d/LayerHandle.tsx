import type Konva from 'konva'
import { Rect } from 'react-konva'
import type { Layer } from '../domain/configuration'
import type { SectionDefinition } from '../domain/product'
import { layerSize } from '../rendering/paint'
import { useActions } from '../runtimeContext'

interface Props {
  layer: Layer
  section: SectionDefinition
  /** Snap distance in inches. */
  snap: number
  onGuides: (x: boolean, y: boolean) => void
  onDropped: (layerId: string, node: Konva.Node) => void
}

/**
 * Invisible box that receives drag, resize and rotate. It draws nothing: it only
 * updates the document, and the artwork follows from there in 2D and 3D alike.
 */
export function LayerHandle({ layer, section, snap, onGuides, onDropped }: Props) {
  const actions = useActions()
  const { width, height } = layerSize(layer)

  function onDragMove(event: Konva.KonvaEventObject<DragEvent>) {
    const node = event.target
    const snapX = Math.abs(node.x() - section.width / 2) < snap
    const snapY = Math.abs(node.y() - section.height / 2) < snap
    if (snapX) node.x(section.width / 2)
    if (snapY) node.y(section.height / 2)
    onGuides(snapX, snapY)
    actions.updateLayer(layer.id, { x: node.x(), y: node.y() })
  }

  function onTransform(event: Konva.KonvaEventObject<Event>) {
    const node = event.target
    const factor = node.scaleX()
    const w = width * factor
    const h = height * factor
    // Turn Konva's scale into real dimensions before React renders again.
    node.setAttrs({ scaleX: 1, scaleY: 1, width: w, height: h, offsetX: w / 2, offsetY: h / 2 })
    actions.updateLayer(layer.id, {
      x: node.x(),
      y: node.y(),
      rotation: Math.round(node.rotation() * 10) / 10,
      ...(layer.type === 'text' ? { fontSize: layer.fontSize * factor } : { width: w, height: h }),
    })
  }

  return (
    <Rect
      id={`layer-${layer.id}`}
      name="layer"
      x={layer.x}
      y={layer.y}
      offsetX={width / 2}
      offsetY={height / 2}
      width={width}
      height={height}
      rotation={layer.rotation}
      fill="transparent"
      draggable
      onPointerDown={() => actions.selectLayer(layer.id)}
      onDragStart={actions.beginGesture}
      onDragMove={onDragMove}
      onDragEnd={(e) => {
        onGuides(false, false)
        onDropped(layer.id, e.target)
        actions.endGesture()
      }}
      onTransformStart={actions.beginGesture}
      onTransform={onTransform}
      onTransformEnd={actions.endGesture}
      onMouseEnter={(e) => void (e.target.getStage()!.container().style.cursor = 'move')}
      onMouseLeave={(e) => void (e.target.getStage()!.container().style.cursor = '')}
    />
  )
}
