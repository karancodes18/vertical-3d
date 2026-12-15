import { useEffect, useMemo } from 'react'
import { BackSide, BufferAttribute, BufferGeometry, FrontSide } from 'three'
import type { SectionDefinition } from '../domain/product'
import { useActiveSections, useEditor } from '../runtimeContext'
import { FabricMaterial } from './FabricMaterial'
import { foldsTexture } from './textures'
import { UnprintedMaterial } from './UnprintedMaterial'
import { useSectionClick } from './useSectionClick'
import { useSectionTexture } from './useSectionTexture'

/** Flat four-cornered mesh from the section's `surface` function. */
function createGeometry({ width, height, surface }: SectionDefinition): BufferGeometry {
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ] as const
  const geometry = new BufferGeometry()
  const positions = corners.flatMap(([x, y]) => [...surface!(x, y)])
  const uvs = corners.flatMap(([x, y]) => [x / width, y / height])
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex([0, 2, 1, 1, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}

/** A section that is not part of a GLB model, such as a tent wall. */
export function SurfaceSection({ section }: { section: SectionDefinition }) {
  const { texture, dye } = useSectionTexture(section.id)
  const color = useEditor((s) => s.doc.sections[section.id].color.hex)
  const hasReverse = useActiveSections().some((s) => s.id === section.reverseId)
  const onClick = useSectionClick(section.id)
  const geometry = useMemo(() => createGeometry(section), [section])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow onClick={onClick}>
        <FabricMaterial
          section={section}
          map={texture}
          dye={dye}
          folds={foldsTexture()}
          side={FrontSide}
        />
      </mesh>
      {!hasReverse && (
        <mesh geometry={geometry} receiveShadow>
          <UnprintedMaterial color={color} side={BackSide} />
        </mesh>
      )}
    </>
  )
}
