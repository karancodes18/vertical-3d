import type { PerspectiveCamera, Scene } from 'three'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { builtinAOContext, max, mrt, normalView, output, pass, screenUV, vec4 } from 'three/tsl'
import { RenderPipeline, type WebGPURenderer } from 'three/webgpu'
import { evening } from './evening'
import { glow } from './glow'
import { once } from './once'

/**
 * Ambient occlusion, and bloom when lamps are on.
 *
 * Both versions are built once and kept. three.js holds on to the compiled shaders of
 * a pass for as long as the materials in the scene exist, so building a new one each
 * time the lamps are switched would fill the memory.
 */
export function createPipeline(gl: WebGPURenderer, scene: Scene, camera: PerspectiveCamera) {
  const prePass = pass(scene, camera)
  prePass.setResolutionScale(0.5)
  prePass.setMRT(mrt({ output: normalView }))
  const occlusion = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera)
  occlusion.radius.value = 14
  occlusion.thickness.value = 6
  occlusion.resolutionScale = 0.5

  const createScenePass = () => {
    const scenePass = pass(scene, camera, { samples: 4 })
    // Darkens indirect light only, so the print itself does not get dirty.
    scenePass.contextNode = builtinAOContext(occlusion.getTextureNode().sample(screenUV).r)
    return scenePass
  }

  const day = once(() => {
    const scenePass = createScenePass()
    return { scenePass, bloomPass: null, pipeline: new RenderPipeline(gl, scenePass) }
  })

  const night = once(() => {
    const scenePass = createScenePass()
    scenePass.setMRT(mrt({ output, glow: vec4(glow, 1) }))
    const picture = scenePass.getTextureNode('output')
    const bloomPass = bloom(scenePass.getTextureNode('glow'), 1.1, 0.5)
    // A blur needs no detail, and this is drawn on every frame.
    bloomPass.setResolutionScale(0.3)
    const halo = bloomPass.rgb.mul(evening)
    // The canvas is transparent: the halo also has to cover the page behind it.
    const cover = max(halo.r, max(halo.g, halo.b)).saturate().pow(1 / 2.2)
    const result = vec4(picture.rgb.add(halo), max(picture.a, cover))
    return { scenePass, bloomPass, pipeline: new RenderPipeline(gl, result) }
  })

  let current: ReturnType<typeof day> | ReturnType<typeof night> | undefined
  const used = new Set<NonNullable<typeof current>>()

  return {
    render(lit: boolean) {
      const next = lit ? night() : day()
      // Frees the full-screen images of the other version. They come back when needed.
      if (next !== current) current?.scenePass.dispose()
      current = next
      used.add(next)
      next.pipeline.render()
    },
    /** A RenderPipeline does not dispose its passes. */
    dispose() {
      for (const { scenePass, bloomPass, pipeline } of used) {
        pipeline.dispose()
        bloomPass?.dispose()
        scenePass.dispose()
      }
      occlusion.dispose()
      prePass.dispose()
    },
  }
}
