import { useGLTF } from '@react-three/drei'
import { useMemo, type ReactNode } from 'react'
import { DoubleSide } from 'three'
import { findMesh } from '../../preview3d/findMesh'
import { LampLight, LampMaterial } from '../../preview3d/Lamp'
import { ModelSections } from '../../preview3d/ModelSections'
import { UnprintedMaterial } from '../../preview3d/UnprintedMaterial'
import { useEditor, useRuntime } from '../../runtimeContext'

/** Canopy and frame from the supplied GLB. Walls are drawn by the generic preview. */
export function TentScene({ url }: { url: string }) {
  const { scene } = useGLTF(url, false, true)
  const setup = useEditor((s) => s.doc.options.setup)
  const { camera } = useRuntime().product
  const roofColor = useEditor((s) => s.doc.sections['roof-front'].color.hex)

  return (
    <>
      <ModelSections model={scene} />
      <Part model={scene} name="lining">
        <UnprintedMaterial color={roofColor} side={DoubleSide} />
      </Part>
      {['legs', 'mechanism'].map((name) => (
        <Part key={name} model={scene} name={name} castShadow={setup === 'frame'}>
          {setup === 'frame' ? (
            <primitive object={findMesh(scene, 'legs')!.material} attach="material" />
          ) : setup === 'light-frame' ? (
            <LampMaterial />
          ) : (
            // Not part of the order: shown as a hint of how the canopy is used.
            <meshStandardMaterial color="#9ca3af" transparent opacity={0.12} depthWrite={false} />
          )}
        </Part>
      ))}
      {setup === 'light-frame' && (
        // Just below the roof, where most of the frame is.
        <LampLight position={[0, camera.target[1] * 1.2, 0]} />
      )}
    </>
  )
}

interface PartProps {
  model: Parameters<typeof findMesh>[0]
  name: string
  castShadow?: boolean
  /** The material. */
  children: ReactNode
}

function Part({ model, name, castShadow, children }: PartProps) {
  const mesh = useMemo(() => {
    model.updateMatrixWorld(true)
    return findMesh(model, name)
  }, [model, name])
  if (!mesh) return null
  return (
    <mesh
      geometry={mesh.geometry}
      matrix={mesh.matrixWorld}
      matrixAutoUpdate={false}
      castShadow={castShadow}
      receiveShadow
    >
      {children}
    </mesh>
  )
}
