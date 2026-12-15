import { useLayoutEffect } from 'react'
import {
  cameraViewMatrix,
  color,
  float,
  floor,
  fract,
  fwidth,
  hash,
  interleavedGradientNoise,
  length,
  max,
  min,
  mix,
  positionWorld,
  screenCoordinate,
  smoothstep,
  texture,
  uniform,
  vec3,
} from 'three/tsl'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { once } from './once'
import { noiseTexture } from './textures'

/** Size of one paving slab and the gap around it, in inches. */
const SLAB = 24
const GAP = 0.35
const BEVEL = 0.5

/**
 * Concrete paving, computed per pixel: nothing to download, sharp at any zoom, and
 * the slabs show the real size of the product. Fades into the page background, so
 * the canvas has no visible edge.
 */
const paving = once(() => {
  const radius = uniform(1)
  const ground = positionWorld.xz
  // Moved by half a slab, so the product stands on the middle of one.
  const cell = ground.div(SLAB).add(0.5)
  const inSlab = fract(cell)
  const toEdge = min(inSlab, inSlab.oneMinus()).mul(SLAB)
  const pixel = max(fwidth(ground.x), fwidth(ground.y))

  // Where a gap gets thinner than a pixel it turns paler instead of flickering.
  const edge = min(toEdge.x, toEdge.y)
  const gap = smoothstep(pixel.add(GAP), float(GAP).sub(pixel), edge).mul(
    float(GAP * 2).div(pixel).saturate(),
  )

  const index = floor(cell)
  const slabTone = hash(index.x.mul(37).add(index.y.mul(113)).add(5000)).sub(0.5).mul(0.16)
  const noise = (inches: number) => texture(noiseTexture(), ground.div(inches)).r.sub(0.5)
  const stains = noise(230).mul(0.14)
  const closeUp = smoothstep(0.6, 0.1, pixel)
  const grain = noise(3.5).mul(0.1).mul(closeUp)
  const concrete = color('#a9a6a0').mul(slabTone.add(stains).add(grain).add(1))

  // Rounded slab edges catch the light on one side and lose it on the other.
  const tilt = smoothstep(GAP + BEVEL, GAP, toEdge).mul(inSlab.sub(0.5).sign()).mul(closeUp)
  const normal = vec3(tilt.x.mul(0.5), 1, tilt.y.mul(0.5)).normalize()

  // The noise hides the steps that 8 bits leave in such a long gradient.
  const dither = interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(96)
  const fade = smoothstep(radius, radius.mul(0.45), length(ground))

  const material = new MeshStandardNodeMaterial({ transparent: true })
  material.colorNode = mix(concrete, color('#5f5c57'), gap.mul(0.75))
  material.roughnessNode = stains.mul(1.5).add(0.82)
  material.normalNode = cameraViewMatrix.transformDirection(normal)
  material.opacityNode = fade.add(dither.mul(fade)).saturate()
  const resize = (inches: number) => {
    radius.value = inches
  }
  return { material, resize }
})

export function Floor({ radius }: { radius: number }) {
  const { material, resize } = paving()
  useLayoutEffect(() => resize(radius), [resize, radius])
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      scale={radius}
      receiveShadow
      material={material}
      renderOrder={-1}
    >
      <circleGeometry args={[1, 64]} />
    </mesh>
  )
}
