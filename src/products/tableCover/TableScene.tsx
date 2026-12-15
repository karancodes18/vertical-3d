import { useEditor } from '../../runtimeContext'
import { TABLE } from './definition'

/** The table itself, visible through the open back of the 3-sided cover. */
export function TableScene() {
  const coverage = useEditor((s) => s.doc.options.coverage)
  if (coverage !== 'three-sided') return null
  const { width, depth, height } = TABLE
  const x = width / 2 - 3
  const z = depth / 2 - 3
  return (
    <>
      <mesh position={[0, height - 1.2, 0]}>
        <boxGeometry args={[width - 1, 1.6, depth - 1]} />
        <meshStandardMaterial color="#e5e7eb" roughness={0.7} />
      </mesh>
      {[-x, x].flatMap((lx) =>
        [-z, z].map((lz) => (
          <mesh key={`${lx}:${lz}`} position={[lx, height / 2 - 1, lz]}>
            <cylinderGeometry args={[0.6, 0.6, height - 2, 12]} />
            <meshStandardMaterial color="#6b7280" metalness={0.4} roughness={0.5} />
          </mesh>
        )),
      )}
    </>
  )
}
