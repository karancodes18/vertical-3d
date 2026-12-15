import { useFrame, useThree } from '@react-three/fiber'
import { use, useEffect, useMemo, useRef } from 'react'
import { Color, MathUtils, type Side } from 'three'
import { materialColor } from 'three/tsl'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { tint } from '../domain/color'
import { loadScannedFabric, wovenAnywhere } from './scannedFabric'

/** Back of single-sided fabric: pale, and glowing a little from the light behind it. */
export function UnprintedMaterial({ color, side }: { color: string; side: Side }) {
  const fabric = use(loadScannedFabric())
  const material = useRef<MeshStandardNodeMaterial>(null)
  const instance = useMemo(() => {
    const result = new MeshStandardNodeMaterial({ emissiveIntensity: 0.12, side })
    const woven = wovenAnywhere(fabric)
    result.colorNode = materialColor.mul(woven.shade)
    result.roughnessNode = woven.roughness.add(0.24)
    return result
  }, [fabric, side])
  useEffect(() => () => instance.dispose(), [instance])
  const invalidate = useThree((s) => s.invalidate)
  const target = useRef<{ pale: Color; glow: Color } | null>(null)

  // Follows the color of the printed side slowly, in step with its transition.
  useEffect(() => {
    const next = { pale: new Color(tint(color, 0.5)), glow: new Color(color) }
    if (!target.current) {
      material.current?.color.copy(next.pale)
      material.current?.emissive.copy(next.glow)
    }
    target.current = next
    invalidate()
  }, [color, invalidate])

  useFrame((_, delta) => {
    const current = material.current
    if (!current || !target.current) return
    const { pale, glow } = target.current
    const amount = MathUtils.damp(0, 1, 4, Math.min(delta, 1 / 30))
    const distance =
      Math.abs(current.color.r - pale.r) +
      Math.abs(current.color.g - pale.g) +
      Math.abs(current.color.b - pale.b)
    if (distance < 0.002) return
    current.color.lerp(pale, amount)
    current.emissive.lerp(glow, amount)
    invalidate()
  })

  return <primitive ref={material} object={instance} attach="material" />
}
