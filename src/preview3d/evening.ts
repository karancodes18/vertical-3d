import { Color, MathUtils, type DirectionalLight, type Object3D, type Scene } from 'three'
import { uniform } from 'three/tsl'

/** Name of the light that Studio.tsx adds and this module dims. */
export const SUN = 'sun'
const DAY = { sun: 2.9, sky: 0.34, color: new Color('#fff6ea') }
const EVENING = { sun: 0.5, sky: 0.1, color: new Color('#a9bcff') }

/** 0 is daylight, 1 is evening, for products with lamps. Materials can use it too. */
export const evening = uniform(0)

export function setEvening(scene: Scene, level: number) {
  evening.value = level
  scene.environmentIntensity = MathUtils.lerp(DAY.sky, EVENING.sky, level)
  const sun = scene.getObjectByName(SUN) as (Object3D & DirectionalLight) | undefined
  if (!sun) return
  sun.intensity = MathUtils.lerp(DAY.sun, EVENING.sun, level)
  sun.color.lerpColors(DAY.color, EVENING.color, level)
}
