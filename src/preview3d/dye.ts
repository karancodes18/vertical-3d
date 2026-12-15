import { CanvasTexture, SRGBColorSpace } from 'three'
import {
  color,
  float,
  Fn,
  If,
  length,
  mix,
  mx_fractal_noise_float,
  positionWorld,
  smoothstep,
  step,
  texture,
  uniform,
  vec3,
} from 'three/tsl'
import type { Node } from 'three/webgpu'

const DURATION = 2.2
/** The old look is only visible for a moment, so it needs less resolution. */
const SNAPSHOT_SCALE = 0.5

/** Set to 0 to show the final colors at once, as production files need them. */
export const dyeVisible = uniform(1)

/**
 * Color transition of one section: the new color soaks through the fabric from the
 * top of the product, like dye. It compares two images, the section as it was and
 * as it is, so artwork is part of the transition as well.
 */
export class Dye {
  readonly previous: CanvasTexture
  readonly progress = uniform(1)
  private source: HTMLCanvasElement
  private snapshot = document.createElement('canvas')

  constructor(source: HTMLCanvasElement) {
    this.source = source
    this.snapshot.width = Math.ceil(source.width * SNAPSHOT_SCALE)
    this.snapshot.height = Math.ceil(source.height * SNAPSHOT_SCALE)
    this.previous = new CanvasTexture(this.snapshot)
    this.previous.colorSpace = SRGBColorSpace
    this.previous.flipY = false
  }

  get isRunning() {
    return this.progress.value < 1
  }

  /**
   * Must be called before the section is repainted. While a transition runs, newer
   * colors simply show up behind the front: dragging in the color picker would
   * otherwise restart it all the time.
   */
  start() {
    if (this.isRunning) return
    const { width, height } = this.snapshot
    this.snapshot.getContext('2d')!.drawImage(this.source, 0, 0, width, height)
    this.previous.needsUpdate = true
    this.progress.value = 0
  }

  advance(seconds: number) {
    this.progress.value = Math.min(1, this.progress.value + seconds / DURATION)
  }

  /**
   * TSL nodes for a material.
   * @param current color of the section as it is now
   * @param top highest point of the product, where the dye is poured
   * @param reach distance from there to the furthest point, or a bit more
   */
  nodes(current: Node<'vec4'>, top: number, reach: number) {
    // Everything is in world space, so the front crosses the seams of all panels.
    const distance = length(positionWorld.sub(vec3(0, top, 0))).div(reach)
    // Runs from before the first point to behind the last, at a nearly even speed:
    // the roof is closest to the top, and most of the design is there.
    const eased = this.progress.oneMinus().pow(1.25).oneMinus()
    const front = eased.mul(1.4).sub(0.15)
    // The noise is the most expensive part of the fabric, so it is skipped when idle.
    const ahead = Fn(() => {
      const result = float(-1).toVar()
      If(this.progress.lessThan(1), () => {
        const fibres = mx_fractal_noise_float(positionWorld.mul(vec3(0.09, 0.035, 0.09)), 3)
        const bleed = mx_fractal_noise_float(positionWorld.mul(0.45), 2)
        result.assign(distance.add(fibres.mul(0.085)).add(bleed.mul(0.018)).sub(front))
      })
      return result
    })().toVar()

    // A finished transition is complete everywhere, whatever the shape of the product.
    const running = step(this.progress, 0.999).mul(dyeVisible)
    const dyed = mix(float(1), smoothstep(0.012, -0.012, ahead), running)
    // A wet band follows the front: darker, glossy, with a thin bright rim.
    const active = smoothstep(1, 0.9, this.progress).mul(dyeVisible)
    const wet = smoothstep(-0.16, -0.005, ahead).mul(dyed).mul(active)
    const rim = smoothstep(0.03, 0, ahead.abs()).mul(active)

    const fabric = mix(texture(this.previous), current, dyed)
    return {
      color: fabric.mul(wet.mul(-0.22).add(1)),
      roughness: mix(float(0.82), float(0.28), wet),
      emissive: mix(current.rgb, color('#ffffff'), 0.45).mul(rim).mul(0.55),
    }
  }

  dispose() {
    this.previous.dispose()
  }
}
