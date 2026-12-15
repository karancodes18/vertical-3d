import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createConfiguration, type Asset } from '../src/domain/configuration'
import { findProduct } from '../src/products/registry'
import { createEditorStore, type EditorStore } from '../src/state/editorStore'

// Fonts are only needed for drawing, which these tests do not do.
vi.mock('../src/rendering/fonts', () => ({ cssFont: () => '' }))

const tent = findProduct('canopy-tent-10x10')!
const logo: Asset = {
  id: 'logo',
  name: 'logo.png',
  mimeType: 'image/png',
  bytes: 10,
  width: 400,
  height: 400,
}

describe('editor store', () => {
  let editor: EditorStore
  const doc = () => editor.getState().doc

  beforeEach(() => {
    editor = createEditorStore(tent, createConfiguration(tent))
  })

  it('records a whole drag as one undo step', () => {
    editor.actions.addImage(logo)
    const { id, x } = doc().layers[0]
    editor.actions.beginGesture()
    for (let i = 1; i <= 20; i++) editor.actions.updateLayer(id, { x: x + i })
    editor.actions.endGesture()
    expect(doc().layers[0].x).toBe(x + 20)
    editor.actions.undo()
    expect(doc().layers[0].x).toBe(x)
    editor.actions.redo()
    expect(doc().layers[0].x).toBe(x + 20)
    editor.actions.undo()
    editor.actions.undo()
    expect(doc().layers).toHaveLength(0)
    expect(editor.getState().layerId).toBeNull()
  })

  it('changes only the sections it is asked to', () => {
    const before = doc().sections
    editor.actions.setColor(['roof-front'], { hex: '#ffffff', name: 'White', source: 'swatch' })
    expect(doc().sections['roof-front'].color.hex).toBe('#ffffff')
    // Same references: untouched sections are not repainted.
    expect(doc().sections['roof-back']).toBe(before['roof-back'])
  })

  it('shrinks artwork to fit a smaller section', () => {
    editor.actions.addImage(logo)
    editor.actions.moveToSection(doc().layers[0].id, 'valance-front')
    const layer = doc().layers[0]
    expect(layer).toMatchObject({ sectionId: 'valance-front', type: 'image' })
    expect(layer.type === 'image' && layer.height).toBeLessThan(15.8)
    expect(editor.getState().sectionId).toBe('valance-front')
  })

  it('repeats artwork on the other sections of a group only', () => {
    editor.actions.selectSection('valance-left')
    editor.actions.addImage(logo)
    editor.actions.repeatLayer(doc().layers[0].id)
    expect(doc().layers.map((l) => l.sectionId).sort()).toEqual([
      'valance-back',
      'valance-front',
      'valance-left',
      'valance-right',
    ])
  })

  it('deselects a wall that is no longer ordered, but keeps its artwork', () => {
    const { options } = doc()
    editor.actions.setOptions({ ...options, sideWalls: 'one-single' })
    editor.actions.selectSection('wall-back-outside')
    editor.actions.addImage(logo)
    editor.actions.setOptions(options)
    expect(editor.getState()).toMatchObject({ sectionId: null, layerId: null, sheetId: 'canopy' })
    expect(doc().layers).toHaveLength(1)
  })
})
