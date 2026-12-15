import { PointLight } from 'three'
import { color, Fn } from 'three/tsl'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { glow } from './glow'
import { once } from './once'

// three.js keeps references to lights and materials that were removed, so both are
// made once and used again each time the lamps are switched on.

const WARM_WHITE = '#ffc773'

const lampMaterial = once(() => {
  const material = new MeshStandardNodeMaterial({ color: '#fff3d6' })
  material.emissiveNode = Fn(() => {
    glow.assign(color(WARM_WHITE))
    return color('#ffdfa6').mul(1.5)
  })()
  return material
})

const lampLight = once(() => {
  // Intensity is for inches.
  const light = new PointLight(WARM_WHITE, 16000)
  const { shadow } = light
  light.castShadow = true
  shadow.mapSize.set(512, 512)
  shadow.radius = 6
  shadow.bias = -0.002
  shadow.normalBias = 0.6
  shadow.camera.near = 4
  shadow.camera.far = 500
  return light
})

/** Material of a part that gives light. */
export function LampMaterial() {
  return <primitive object={lampMaterial()} attach="material" />
}

/** The light such a part throws on its surroundings. One per product. */
export function LampLight({ position }: { position: [number, number, number] }) {
  return <primitive object={lampLight()} position={position} />
}
