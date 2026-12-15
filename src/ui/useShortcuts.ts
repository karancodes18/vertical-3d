import { useEffect } from 'react'
import { useRuntime } from '../runtimeContext'

const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

export function useShortcuts() {
  const { editor } = useRuntime()
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, dialog, [role="group"]')) return
      const { actions } = editor
      const { doc, layerId } = editor.getState()
      const layer = doc.layers.find((l) => l.id === layerId)
      const command = event.metaKey || event.ctrlKey
      const nudge = NUDGE[event.key]

      if (command && event.key.toLowerCase() === 'z') {
        if (event.shiftKey) actions.redo()
        else actions.undo()
      } else if (layer && command && event.key.toLowerCase() === 'd') {
        actions.duplicateLayer(layer.id)
      } else if (layer && (event.key === 'Delete' || event.key === 'Backspace')) {
        actions.removeLayer(layer.id)
      } else if (layer && nudge) {
        const step = event.shiftKey ? 2 : 0.25
        actions.updateLayer(layer.id, {
          x: layer.x + nudge[0] * step,
          y: layer.y + nudge[1] * step,
        })
      } else if (event.key === 'Escape') {
        actions.selectSection(null)
      } else {
        return
      }
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editor])
}
