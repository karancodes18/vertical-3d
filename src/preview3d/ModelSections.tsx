import { useMemo } from 'react'
import { DoubleSide, type Object3D } from 'three'
import type { SectionDefinition } from '../domain/product'
import { useActiveSections } from '../runtimeContext'
import { FabricMaterial } from './FabricMaterial'
import { findMesh } from './findMesh'
import { useSectionClick } from './useSectionClick'
import { useSectionTexture } from './useSectionTexture'

/** Puts section artwork on the meshes of a GLB that are named after sections. */
export function ModelSections({ model }: { model: Object3D }) {
  return useActiveSections()
    .filter((s) => !s.surface)
    .map((section) => <ModelSection key={section.id} section={section} model={model} />)
}

function ModelSection({ section, model }: { section: SectionDefinition; model: Object3D }) {
  const { texture, dye } = useSectionTexture(section.id)
  const onClick = useSectionClick(section.id)
  const mesh = useMemo(() => {
    model.updateMatrixWorld(true)
    const found = findMesh(model, section.id)
    if (!found) throw new Error(`The model has no mesh named "${section.id}"`)
    return found
  }, [model, section.id])

  return (
    <mesh
      geometry={mesh.geometry}
      matrix={mesh.matrixWorld}
      matrixAutoUpdate={false}
      castShadow
      receiveShadow
      onClick={onClick}
    >
      <FabricMaterial
        section={section}
        map={texture}
        dye={dye}
        side={DoubleSide}
      />
    </mesh>
  )
}
