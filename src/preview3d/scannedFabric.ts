import { LinearMipmapLinearFilter, RepeatWrapping, TextureLoader } from 'three'
import { float, mix, texture, triplanarTexture, vec2 } from 'three/tsl'
import type { Texture } from 'three'
import type { Node } from 'three/webgpu'
import reliefUrl from './fabric/relief.webp'
import threadsUrl from './fabric/threads.webp'

/** Size of the scanned piece of polyester in inches. See scripts/prepare-fabric.mjs. */
const SCAN = 10.46

export interface ScannedFabric {
  /** Red: brightness of the threads. Green: roughness. Blue: shadows between them. */
  threads: Texture
  /** Normal map of the weave. */
  relief: Texture
}

let fabric: Promise<ScannedFabric> | undefined

/** Loaded once and shared by all materials. Read it with React's `use`. */
export function loadScannedFabric(): Promise<ScannedFabric> {
  return (fabric ??= (async () => {
    const loader = new TextureLoader()
    const [threads, relief] = await Promise.all(
      [threadsUrl, reliefUrl].map(async (url) => {
        const map = await loader.loadAsync(url)
        map.wrapS = map.wrapT = RepeatWrapping
        map.minFilter = LinearMipmapLinearFilter
        map.anisotropy = 16
        return map
      }),
    )
    return { threads, relief }
  })())
}

/** How the threads change a printed color. Is 1 on average, so colors stay as designed. */
const shade = (threads: Node<'vec4'>) =>
  threads.r.mul(2).mul(mix(0.92, 1.04, threads.b))

/** The scan at its real size on a section with UVs from 0 to 1. */
export function wovenSection(
  { threads, relief }: ScannedFabric,
  uv: Node<'vec2'>,
  width: number,
  height: number,
) {
  const at = uv.mul(vec2(width, height)).div(SCAN)
  const sample = texture(threads, at)
  return {
    shade: shade(sample),
    roughness: sample.g,
    slope: texture(relief, at).xy.mul(2).sub(1),
  }
}

/** The same for meshes without usable UVs, such as the lining of the canopy. */
export function wovenAnywhere({ threads }: ScannedFabric) {
  const sample = triplanarTexture(texture(threads), null, null, float(1 / SCAN)) as unknown as Node<'vec4'>
  return { shade: shade(sample), roughness: sample.g }
}

