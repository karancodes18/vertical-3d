import { createContext, use } from 'react'
import { useStore } from 'zustand'
import { activeSections, type SectionDefinition } from './domain/product'
import type { Runtime } from './runtime'
import type { EditorState } from './state/editorStore'

export const RuntimeContext = createContext<Runtime | null>(null)

export function useRuntime(): Runtime {
  const runtime = use(RuntimeContext)
  if (!runtime) throw new Error('useRuntime must be used inside <Configurator>')
  return runtime
}

export function useEditor<T>(selector: (state: EditorState) => T): T {
  return useStore(useRuntime().editor, selector)
}

export const useActions = () => useRuntime().editor.actions

export function useActiveSections(): SectionDefinition[] {
  const { product } = useRuntime()
  return activeSections(
    product,
    useEditor((s) => s.doc.options),
  )
}

export function useSelectedLayer() {
  return useEditor((s) => s.doc.layers.find((l) => l.id === s.layerId) ?? null)
}
