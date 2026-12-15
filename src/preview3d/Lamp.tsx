import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { PointLight } from 'three'
import { color, Fn } from 'three/tsl'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { useEditor } from '../runtimeContext'
import { glow } from './glow'

const WARM_WHITE = '#ffc773'

/** Material of a part that gives light. */
export function LampMaterial() {
  const material = useMemo(() => {
    const result = new MeshStandardNodeMaterial({ color: '#fff3d6' })
    result.emissiveNode = Fn(() => {
      glow.assign(color(WARM_WHITE))
      return color('#ffdfa6').mul(1.5)
    })()
    return result
  }, [])
  useEffect(() => () => material.dispose(), [material])
  return <primitive object={material} attach="material" />
}

/** The light such a part throws on its surroundings. Intensity is for inches. */
export function LampLight({ position }: { position: [number, number, number] }) {
  const light = useRef<PointLight>(null)
  const options = useEditor((s) => s.doc.options)
  const invalidate = useThree((s) => s.invalidate)

  // Six more views of the scene are needed for its shadows. Only options change them.
  useEffect(() => {
    if (!light.current) return
    light.current.shadow.autoUpdate = false
    light.current.shadow.needsUpdate = true
    invalidate()
  }, [options, invalidate])

  return (
    <pointLight
      ref={light}
      position={position}
      color={WARM_WHITE}
      intensity={16000}
      castShadow
      shadow-mapSize={[512, 512]}
      shadow-radius={6}
      shadow-bias={-0.002}
      shadow-normalBias={0.6}
      shadow-camera-near={4}
      shadow-camera-far={500}
    />
  )
}
