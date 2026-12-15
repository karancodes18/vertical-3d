import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { useRuntime } from '../runtimeContext'
import { Dye } from './dye'

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

/**
 * GPU copy of a section's canvas, uploaded again only when it was repainted, and
 * the transition that plays when its color changes.
 */
export function useSectionTexture(sectionId: string) {
  const { surfaces } = useRuntime()
  const invalidate = useThree((s) => s.invalidate)

  const { texture, dye } = useMemo(() => {
    const canvas = surfaces.canvas(sectionId)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    // Section space has y pointing down, as UVs do in glTF.
    texture.flipY = false
    texture.anisotropy = 8
    return { texture, dye: new Dye(canvas) }
  }, [surfaces, sectionId])

  useEffect(() => {
    const unsubscribe = surfaces.subscribe(sectionId, () => {
      texture.needsUpdate = true
      invalidate()
    })
    const unsubscribeColor = surfaces.subscribeColor(sectionId, () => {
      if (!reducedMotion.matches) dye.start()
    })
    return () => {
      unsubscribe()
      unsubscribeColor()
      texture.dispose()
      dye.dispose()
    }
  }, [surfaces, sectionId, texture, dye, invalidate])

  useFrame((_, delta) => {
    if (!dye.isRunning) return
    // Frames are only drawn on demand, so the first delta can be very long.
    dye.advance(Math.min(delta, 1 / 30))
    invalidate()
  })

  return { texture, dye }
}
