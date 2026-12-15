import type Konva from 'konva'
import { useEffect, useRef } from 'react'
import { Group, Image } from 'react-konva'
import type { SectionDefinition } from '../domain/product'
import { tracePath } from '../rendering/paint'
import { useRuntime } from '../runtimeContext'

/** Shows the section's shared canvas, the same one the 3D texture uses. */
export function SectionImage({ section }: { section: SectionDefinition }) {
  const { surfaces } = useRuntime()
  const image = useRef<Konva.Image>(null)

  useEffect(
    () => surfaces.subscribe(section.id, () => image.current?.getLayer()?.batchDraw()),
    [surfaces, section.id],
  )

  return (
    <Group clipFunc={(ctx) => tracePath(ctx, section)} listening={false}>
      <Image
        ref={image}
        image={surfaces.canvas(section.id)}
        width={section.width}
        height={section.height}
        perfectDrawEnabled={false}
      />
    </Group>
  )
}
