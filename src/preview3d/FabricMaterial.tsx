import { use, useEffect, useMemo } from 'react'
import type { Side, Texture } from 'three'
import {
  float,
  length,
  mix,
  normalMap,
  positionViewDirection,
  positionWorld,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { MeshPhysicalNodeMaterial, type Node } from 'three/webgpu'
import type { SectionDefinition } from '../domain/product'
import { useRuntime } from '../runtimeContext'
import type { Dye } from './dye'
import { evening } from './evening'
import { loadScannedFabric, wovenSection } from './scannedFabric'
import { creasesTexture } from './textures'

/** Size of the crease pattern in inches. Not a divisor of a panel, so it never lines up. */
const CREASES = 53

interface Props {
  section: SectionDefinition
  map: Texture
  dye: Dye
  /** Normal map of large folds, stretched over the whole section. */
  folds?: Texture
  side: Side
}

/** Printed polyester: the artwork on a photo-scanned weave, with folds and creases. */
export function FabricMaterial({ section, map, dye, folds, side }: Props) {
  const fabric = use(loadScannedFabric())
  const { width, height } = section
  // The camera looks at the middle of the product, so its top is twice as high.
  const { target, distance } = useRuntime().product.camera
  const top = target[1] * 2
  // The camera distance grows with the size of the product, also when it is low and wide.
  const reach = Math.hypot(top, distance * 0.35)
  const material = useMemo(() => {
    const result = new MeshPhysicalNodeMaterial({ sheen: 0.12, sheenRoughness: 0.55, side })
    const woven = wovenSection(fabric, uv(), width, height)
    const transition = dye.nodes(texture(map), top, reach)
    result.colorNode = transition.color.mul(woven.shade)
    // The scan is about 0.66 rough. Wet dye makes it shine, whatever the threads do.
    result.roughnessNode = transition.roughness.mul(woven.roughness.add(0.34)).clamp(0.2, 1)

    const slopeOf = (normals: Texture, at: Node<'vec2'> = uv()) => texture(normals, at).xy.mul(2).sub(1)
    const creases = slopeOf(creasesTexture(), uv().mul(vec2(width, height)).div(CREASES))
    const bent = woven.slope.mul(0.9).add(creases.mul(0.8))
    const slope = folds ? bent.add(slopeOf(folds).mul(0.7)) : bent
    const normal = normalMap(vec3(slope, 1).normalize().mul(0.5).add(0.5))
    // Seen at a flat angle, some threads would face away from the camera and turn black.
    const away = float(0.2).sub(normal.dot(positionViewDirection)).max(0)
    result.normalNode = normal.add(positionViewDirection.mul(away)).normalize()

    // Thin fabric lets the light of lamps inside through, most where they are closest.
    const toLamp = length(positionWorld.sub(vec3(0, top * 0.6, 0)))
    const through = smoothstep(reach * 0.75, float(0), toLamp).mul(0.55).mul(evening)
    const backlit = transition.color.rgb.mul(mix(1, woven.shade, 1.5))
    result.emissiveNode = transition.emissive.add(backlit.mul(through))
    return result
  }, [fabric, map, dye, folds, side, width, height, top, reach])
  useEffect(() => () => material.dispose(), [material])
  return <primitive object={material} attach="material" />
}
