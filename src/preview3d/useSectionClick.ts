import type { ThreeEvent } from '@react-three/fiber'
import { useActions } from '../runtimeContext'

/** Clicking a part of the product selects its section. Orbiting does not. */
export function useSectionClick(sectionId: string) {
  const { selectSection } = useActions()
  return (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (event.delta < 5) selectSection(sectionId)
  }
}
