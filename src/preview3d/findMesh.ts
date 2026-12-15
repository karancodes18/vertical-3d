import { Mesh, type Object3D } from 'three'

export function findMesh(model: Object3D, name: string): Mesh | null {
  let found: Mesh | null = null
  model.getObjectByName(name)?.traverse((o) => {
    if (o instanceof Mesh) found ??= o
  })
  return found
}
