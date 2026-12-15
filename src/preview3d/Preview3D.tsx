import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, Suspense, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Vector3, type DirectionalLight, type PerspectiveCamera } from 'three'
import { WebGPURenderer } from 'three/webgpu'
import type { ProductDefinition } from '../domain/product'
import { productScenes } from '../products/scenes'
import type { CameraView } from '../runtime'
import { useActiveSections, useEditor, useRuntime } from '../runtimeContext'
import { dyeVisible } from './dye'
import { evening, setEvening } from './evening'
import { Studio } from './Studio'
import { SurfaceSection } from './SurfaceSection'

const FOV = 32
/** About a full-screen window on a Retina laptop. Larger ones are drawn slightly softer. */
const MAX_PIXELS = 6_000_000

const pixelRatio = (width: number, height: number) =>
  Math.min(2, Math.max(1, window.devicePixelRatio), Math.sqrt(MAX_PIXELS / (width * height)))

const DIRECTIONS: Record<CameraView, [number, number, number]> = {
  orbit: [0.62, 0.36, 1],
  front: [0, 0.12, 1],
  back: [0, 0.12, -1],
  left: [-1, 0.12, 0],
  right: [1, 0.12, 0],
  top: [0, 1, 0.001],
}

/** Space covered by panels, in pixels. The product is centred in what is left. */
export interface Insets {
  left: number
  right: number
  top: number
  bottom: number
}

const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 }

function placeCamera(
  camera: PerspectiveCamera,
  { camera: { target, distance } }: ProductDefinition,
  view: CameraView,
  width: number,
  height: number,
  { left, right, top, bottom } = NO_INSETS,
) {
  const freeWidth = Math.max(width - left - right, 80)
  const freeHeight = Math.max(height - top - bottom, 80)
  // Step back when space is narrow, so the whole product stays visible.
  const reach = distance * Math.max(1, (1.15 * freeHeight) / freeWidth) * (height / freeHeight)
  const centre = new Vector3(...target)
  camera.position
    .set(...DIRECTIONS[view])
    .normalize()
    .multiplyScalar(reach)
    .add(centre)
  camera.aspect = width / height
  camera.lookAt(centre)
  // Also updates the projection matrix.
  camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height)
}

/** Uses WebGPU where available. three.js falls back to WebGL 2 by itself. */
async function createRenderer(props: object) {
  const renderer = new WebGPURenderer({ ...props, antialias: true, alpha: true })
  await renderer.init()
  return renderer
}

interface Props {
  view: CameraView
  /** The small preview next to the 2D editor only orbits. */
  compact: boolean
  insets?: Insets
}

export default function Preview3D(props: Props) {
  const { product } = useRuntime()
  const [dpr, setDpr] = useState(() => pixelRatio(window.innerWidth, window.innerHeight))
  return (
    <RendererBoundary>
      <Canvas
        gl={createRenderer as never}
        shadows="percentage"
        frameloop="demand"
        dpr={dpr}
        camera={{ fov: FOV, near: 2, far: 2500, position: [0, 100, 600] }}
      >
        <Studio product={product} />
        <Suspense fallback={null}>
          <Product key={product.id} />
        </Suspense>
        <PixelBudget onChange={setDpr} />
        <Motion />
        <Controls {...props} />
      </Canvas>
    </RendererBoundary>
  )
}

function Product() {
  const { product } = useRuntime()
  const sections = useActiveSections().filter((s) => s.surface)
  return (
    <>
      {productScenes[product.id]}
      {sections.map((section) => (
        <SurfaceSection key={section.id} section={section} />
      ))}
      <Capture />
      <Shadows />
    </>
  )
}

/** Keeps the cost of a frame the same, however large the window is. */
function PixelBudget({ onChange }: { onChange: (dpr: number) => void }) {
  const { width, height } = useThree((s) => s.size)
  useEffect(() => {
    if (width && height) onChange(pixelRatio(width, height))
  }, [width, height, onChange])
  return null
}

/**
 * Draws shadow maps only when the shape of the product changes, not on every frame.
 * Mounted only when the model is loaded.
 */
function Shadows() {
  const get = useThree((s) => s.get)
  const options = useEditor((s) => s.doc.options)
  useEffect(() => {
    const { scene, invalidate } = get()
    scene.traverse((object) => {
      const { shadow } = object as DirectionalLight
      if (!shadow) return
      shadow.autoUpdate = false
      shadow.needsUpdate = true
    })
    invalidate()
  }, [get, options])
  return null
}

/**
 * Marks the page while 3D frames are drawn. The glass panels then stop bending what
 * is behind them (glass.css), which takes more time than the 3D scene itself.
 */
function Motion() {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useFrame(() => {
    const { dataset } = document.documentElement
    if (!('moving' in dataset)) dataset.moving = ''
    clearTimeout(timer.current)
    timer.current = setTimeout(() => delete dataset.moving, 250)
  })
  return null
}

/** Lets the PDF export render fixed views. Mounted only when the model is loaded. */
function Capture() {
  const { capture, product, surfaces } = useRuntime()
  const get = useThree((s) => s.get)

  useEffect(() => {
    capture.register((view, width, height) => {
      const { gl, size, viewport, camera: current, scene, invalidate } = get()
      const camera = current as PerspectiveCamera
      const before = camera.clone()
      surfaces.flush()
      gl.setPixelRatio(1)
      gl.setSize(width, height, false)
      placeCamera(camera, product, view, width, height)
      // Not through the pipeline in Studio.tsx: its passes run once per browser frame,
      // so several views in a row would all show the first one.
      // Daylight, because production has to see the colors as they are printed.
      const time = evening.value
      dyeVisible.value = 0
      setEvening(scene, 0)
      gl.render(scene, camera)
      dyeVisible.value = 1
      setEvening(scene, time)
      const image = document.createElement('canvas')
      image.width = width
      image.height = height
      // Has to happen in the same task as rendering, before the frame is presented.
      image.getContext('2d')!.drawImage(gl.domElement, 0, 0)
      gl.setPixelRatio(viewport.dpr)
      gl.setSize(size.width, size.height, false)
      camera.copy(before)
      camera.updateProjectionMatrix()
      invalidate()
      return image
    })
    return () => capture.register(null)
  }, [capture, get, product, surfaces])
  return null
}

function Controls({ view, compact, insets = NO_INSETS }: Props) {
  const { product } = useRuntime()
  const get = useThree((s) => s.get)
  const size = useThree((s) => s.size)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)

  useEffect(() => {
    const { invalidate, camera } = get()
    placeCamera(camera as PerspectiveCamera, product, view, size.width, size.height, insets)
    controls.current?.target.set(...product.camera.target)
    controls.current?.update()
    invalidate()
  }, [get, product, view, size.width, size.height, insets])

  const { target, distance } = product.camera
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={target as [number, number, number]}
      enablePan={!compact}
      enableZoom={!compact}
      // Towards the pointer and up close, so the weave of the fabric can be seen.
      zoomToCursor
      minDistance={distance * 0.06}
      maxDistance={distance * 2.2}
      // Stays above the floor.
      maxPolarAngle={Math.PI * 0.495}
    />
  )
}

function PreviewUnavailable() {
  return (
    <p className="preview-unavailable">
      The 3D preview could not be shown on this device. You can keep designing in 2D.
    </p>
  )
}

class RendererBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <PreviewUnavailable /> : this.props.children
  }
}
