import { rectangle } from '../../domain/geometry.ts'
import type { ProductDefinition, SectionDefinition, Vec3 } from '../../domain/product.ts'

export const TABLE = { width: 72, depth: 30, height: 29 } as const
const { width: W, depth: D, height: H } = TABLE
const GAP = 3

function panel(
  id: string,
  label: string,
  size: readonly [number, number],
  placement: SectionDefinition['placement'],
  surface: (x: number, y: number) => Vec3,
  extra: Partial<SectionDefinition> = {},
): SectionDefinition {
  const [width, height] = size
  return {
    id,
    label,
    groupId: 'side',
    sheetId: 'cover',
    width,
    height,
    outline: rectangle(width, height),
    placement,
    anchor: [width / 2, height / 2],
    surface,
    ...extra,
  }
}

const outX = W / 2 + GAP + H / 2
const outY = D / 2 + GAP + H / 2

/** Second product: same editor, preview, pricing and cart code, different data. */
export const tableCover: ProductDefinition = {
  id: 'table-cover-6ft',
  name: '6 ft Fitted Table Cover',
  family: { id: 'table-cover', label: 'Table cover', size: '6', width: W },
  options: [
    {
      id: 'coverage',
      label: 'Coverage',
      kind: 'variant',
      values: [
        { id: 'four-sided', label: '4-sided', hint: 'Closed on all sides' },
        { id: 'three-sided', label: '3-sided', hint: 'Open back for seating' },
      ],
    },
    {
      id: 'production',
      label: 'Production',
      kind: 'addon',
      values: [
        { id: 'standard', label: 'Standard', hint: '2 business days' },
        { id: 'rush', label: 'Rush', hint: 'Next business day' },
      ],
    },
  ],
  groups: [
    { id: 'side', label: 'All sides' },
    { id: 'top', label: 'Table top' },
  ],
  sheets: [{ id: 'cover', label: 'Cover' }],
  sections: [
    panel('front', 'Front', [W, H], { x: 0, y: outY, rotation: 0 }, (x, y) => [
      x - W / 2,
      H - y,
      D / 2,
    ]),
    panel(
      'top',
      'Table top',
      [W, D],
      { x: 0, y: 0, rotation: 0 },
      (x, y) => [x - W / 2, H, y - D / 2],
      { groupId: 'top' },
    ),
    panel(
      'back',
      'Back',
      [W, H],
      { x: 0, y: -outY, rotation: 180 },
      (x, y) => [W / 2 - x, H - y, -D / 2],
      { visibleWhen: { coverage: ['four-sided'] } },
    ),
    panel('left', 'Left', [D, H], { x: -outX, y: 0, rotation: 90 }, (x, y) => [
      -W / 2,
      H - y,
      x - D / 2,
    ]),
    panel('right', 'Right', [D, H], { x: outX, y: 0, rotation: -90 }, (x, y) => [
      W / 2,
      H - y,
      D / 2 - x,
    ]),
  ],
  defaultSectionId: 'front',
  defaultColor: { name: 'Royal blue', hex: '#1d4ed8' },
  swatches: [
    { name: 'Royal blue', hex: '#1d4ed8' },
    { name: 'White', hex: '#ffffff' },
    { name: 'Gold', hex: '#f1b241' },
    { name: 'Forest green', hex: '#15803d' },
    { name: 'Red', hex: '#dc2626' },
    { name: 'Black', hex: '#18181b' },
  ],
  camera: { target: [0, 14, 0], distance: 170 },
}
