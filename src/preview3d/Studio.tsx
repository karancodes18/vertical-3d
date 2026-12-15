import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MathUtils, NeutralToneMapping, type PerspectiveCamera } from 'three'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { builtinAOContext, max, mrt, normalView, output, pass, screenUV, vec4 } from 'three/tsl'
import { RenderPipeline, type WebGPURenderer } from 'three/webgpu'
import { matches, type ProductDefinition } from '../domain/product'
import { useEditor } from '../runtimeContext'
import { evening, setEvening, SUN } from './evening'
import { Floor } from './Floor'
import { glow } from './glow'
import { studioEnvironment } from './textures'

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

/** Lights, floor and image quality. Knows nothing about the product but its size. */
export function Studio({ product }: { product: ProductDefinition }) {
  const size = product.camera.distance / 2.6
  const lit = useEditor((s) => !!product.litWhen && matches(product.litWhen, s.doc.options))
  return (
    <>
      <Look lit={lit} />
      <directionalLight
        name={SUN}
        castShadow
        position={[size * 1.1, size * 2.4, size * 1.5]}
        shadow-mapSize={[2048, 2048]}
        shadow-radius={5}
        shadow-normalBias={size * 0.004}
        shadow-bias={-0.0004}
        shadow-camera-left={-size}
        shadow-camera-right={size}
        shadow-camera-top={size * 1.1}
        shadow-camera-bottom={-size}
        shadow-camera-near={size}
        shadow-camera-far={size * 5}
      />
      <Floor radius={size * 2.1} />
    </>
  )
}

/** Image-based light, time of day, tone mapping, ambient occlusion and bloom. */
function Look({ lit }: { lit: boolean }) {
  const get = useThree((s) => s.get)
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera) as PerspectiveCamera

  useEffect(() => {
    const state = get()
    const renderer = state.gl as unknown as WebGPURenderer
    state.scene.environment = studioEnvironment()
    // Made for product images: keeps the customer's colors as they are.
    renderer.toneMapping = NeutralToneMapping
    renderer.toneMappingExposure = 1
    state.invalidate()
  }, [get])

  const pipeline = useMemo(() => {
    // On WebGL 2 the effect is too expensive for the devices that need the fallback.
    if (!('isWebGPUBackend' in gl.backend)) return null
    const prePass = pass(scene, camera)
    prePass.setMRT(mrt({ output: normalView }))
    const occlusion = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera)
    occlusion.radius.value = 14
    occlusion.thickness.value = 6
    occlusion.resolutionScale = 0.5
    const scenePass = pass(scene, camera, { samples: 4 })
    // Darkens indirect light only, so the print itself does not get dirty.
    scenePass.contextNode = builtinAOContext(occlusion.getTextureNode().sample(screenUV).r)
    if (!lit) return new RenderPipeline(gl, scenePass)

    scenePass.setMRT(mrt({ output, glow: vec4(glow, 1) }))
    const picture = scenePass.getTextureNode('output')
    const bloomPass = bloom(scenePass.getTextureNode('glow'), 1.1, 0.5)
    // A blur needs no detail, and this is drawn on every frame.
    bloomPass.setResolutionScale(0.3)
    const halo = bloomPass.rgb.mul(evening)
    // The canvas is transparent: the halo also has to cover the page behind it.
    const cover = max(halo.r, max(halo.g, halo.b)).saturate().pow(1 / 2.2)
    return new RenderPipeline(gl, vec4(picture.rgb.add(halo), max(picture.a, cover)))
  }, [gl, scene, camera, lit])
  useEffect(() => () => pipeline?.dispose(), [pipeline])

  // Night falls, or the sun comes back. The first frame is not animated.
  const started = useRef(false)
  useEffect(() => {
    if (!started.current || reducedMotion.matches) setEvening(get().scene, Number(lit))
    started.current = true
    get().invalidate()
  }, [get, lit])
  useFrame((state, delta) => {
    const goal = Number(lit)
    if (evening.value === goal) return
    const next = MathUtils.damp(evening.value, goal, 3.5, Math.min(delta, 1 / 30))
    setEvening(state.scene, Math.abs(next - goal) < 0.005 ? goal : next)
    state.invalidate()
  })

  // Priority 1 takes over rendering from React Three Fiber.
  useFrame((state) => {
    if (pipeline) pipeline.render()
    else state.gl.render(state.scene, state.camera)
  }, 1)
  return null
}
