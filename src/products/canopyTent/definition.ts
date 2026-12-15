import { rectangle, rotate } from '../../domain/geometry.ts'
import type {
  Condition,
  OptionValue,
  ProductDefinition,
  SectionDefinition,
  Vec2,
  Vec3,
} from '../../domain/product.ts'

/** Measurements in inches, as reported by scripts/prepare-tent-models.mjs. */
export interface TentSize {
  id: string
  name: string
  size: string
  width: number
  roof: number
  valance: number
  /** Height of the lower valance edge above the ground. */
  clearance: number
  peak: number
  /** Distance of the walls from the centre: outside the legs, inside the valance. */
  wallPlane: number
  lightFrame?: boolean
}

const SIDES = [
  { id: 'front', label: 'Front', turn: 0 },
  { id: 'back', label: 'Back', turn: 180 },
  { id: 'left', label: 'Left', turn: 90 },
  { id: 'right', label: 'Right', turn: -90 },
] as const

type Side = (typeof SIDES)[number]

/** Turns a point on the front side (facing +z) to another side of the tent. */
function turned({ turn }: Side, [x, y, z]: Vec3): Vec3 {
  const [rx, rz] = rotate([x, z], turn)
  return [rx, y, rz]
}

/** The canopy sheet is a top view of the tent: front at the bottom, left at the left. */
function aroundCentre({ turn }: Side, distance: number) {
  const [x, y] = rotate([0, distance], turn)
  return { x, y, rotation: turn }
}

/** Roof and valances. Their 3D shape comes from the GLB model. */
function canopySections({ width, roof, valance }: TentSize): SectionDefinition[] {
  const gap = width * 0.03
  const common = { sheetId: 'canopy', width }
  const roofOutline: Vec2[] = [
    [width / 2, 0],
    [width, roof],
    [0, roof],
  ]
  return [
    ...SIDES.map((side) => ({
      ...common,
      id: `roof-${side.id}`,
      label: `${side.label} roof`,
      groupId: 'roof',
      height: roof,
      outline: roofOutline,
      placement: aroundCentre(side, 2 * gap + roof / 2),
      anchor: [width / 2, roof * 0.72] as Vec2,
    })),
    ...SIDES.map((side) => ({
      ...common,
      id: `valance-${side.id}`,
      label: `${side.label} valance`,
      groupId: 'valance',
      height: valance,
      outline: rectangle(width, valance),
      placement: aroundCentre(side, 3 * gap + roof + valance / 2),
      anchor: [width / 2, valance / 2] as Vec2,
    })),
  ]
}

const WALL_COLUMN = { left: -1, back: 0, right: 1 } as const

/** Outside and inside print of one wall. Walls are flat, so no model is needed. */
function wallSections(
  { width, clearance, wallPlane }: TentSize,
  kind: 'wall' | 'half',
  sideId: 'back' | 'left' | 'right',
  single: Condition,
  double: Condition,
): SectionDefinition[] {
  const side = SIDES.find((s) => s.id === sideId)!
  // Full walls reach a little way up behind the valance.
  const fullHeight = clearance + 4
  const height = kind === 'wall' ? fullHeight : Math.round(fullHeight * 0.44)
  const noun = kind === 'wall' ? 'wall' : 'half wall'
  const half = width / 2
  const z = wallPlane
  // As wide as the planes are apart: neighbouring walls meet at the corner without crossing.
  const across = (px: number) => ((px - half) * wallPlane) / half
  const x = WALL_COLUMN[sideId] * (width + 8)
  const common = {
    sheetId: 'walls',
    width,
    height,
    outline: rectangle(width, height),
    anchor: [half, height / 2] as Vec2,
  }
  const outsideId = `${kind}-${sideId}-outside`
  const insideId = `${kind}-${sideId}-inside`
  return [
    {
      ...common,
      id: outsideId,
      label: `${side.label} ${noun}, outside`,
      groupId: `${kind}-outside`,
      placement: { x, y: -height / 2 - 4, rotation: 0 },
      surface: (px, py) => turned(side, [across(px), height - py, z]),
      visibleWhen: Object.fromEntries(
        Object.entries(single).map(([id, values]) => [id, [...values, ...double[id]]]),
      ),
      reverseId: insideId,
    },
    {
      ...common,
      id: insideId,
      label: `${side.label} ${noun}, inside`,
      groupId: `${kind}-inside`,
      placement: { x, y: height / 2 + 4, rotation: 0 },
      // Mirrored, so artwork reads correctly when standing in the tent.
      surface: (px, py) => turned(side, [-across(px), height - py, z]),
      visibleWhen: double,
      reverseId: outsideId,
    },
  ]
}

const setups: OptionValue[] = [
  { id: 'frame', label: 'Canopy with frame' },
  { id: 'canopy-only', label: 'Canopy only', hint: 'Fits a compatible frame you own' },
]

export function createCanopyTent(size: TentSize): ProductDefinition {
  const oneWall = [{ sideWalls: ['one-single'] }, { sideWalls: ['one-double'] }] as const
  const threeWalls = [{ sideWalls: ['three-single'] }, { sideWalls: ['three-double'] }] as const
  const backWall = [
    { sideWalls: [...oneWall[0].sideWalls, ...threeWalls[0].sideWalls] },
    { sideWalls: [...oneWall[1].sideWalls, ...threeWalls[1].sideWalls] },
  ] as const
  const halfWalls = [{ halfWalls: ['single'] }, { halfWalls: ['double'] }] as const

  return {
    id: size.id,
    name: size.name,
    family: { id: 'canopy-tent', label: 'Canopy tent', size: size.size, width: size.width },
    options: [
      {
        id: 'setup',
        label: 'Setup',
        kind: 'variant',
        values: size.lightFrame
          ? [...setups, { id: 'light-frame', label: 'Canopy with light-up frame' }]
          : setups,
      },
      {
        id: 'sideWalls',
        label: 'Side walls',
        kind: 'variant',
        values: [
          { id: 'none', label: 'None' },
          { id: 'one-single', label: '1 wall, printed outside' },
          { id: 'three-single', label: '3 walls, printed outside' },
          { id: 'one-double', label: '1 wall, printed both sides' },
          { id: 'three-double', label: '3 walls, printed both sides' },
        ],
      },
      {
        id: 'halfWalls',
        label: 'Half walls (set of 2)',
        kind: 'variant',
        values: [
          { id: 'none', label: 'None' },
          { id: 'single', label: 'Printed outside' },
          { id: 'double', label: 'Printed both sides' },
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
      { id: 'roof', label: 'All roof panels' },
      { id: 'valance', label: 'All valances' },
      { id: 'wall-outside', label: 'All walls, outside' },
      { id: 'wall-inside', label: 'All walls, inside' },
      { id: 'half-outside', label: 'Both half walls, outside' },
      { id: 'half-inside', label: 'Both half walls, inside' },
    ],
    sheets: [
      { id: 'canopy', label: 'Canopy' },
      { id: 'walls', label: 'Walls' },
    ],
    sections: [
      ...canopySections(size),
      ...wallSections(size, 'wall', 'back', ...backWall),
      ...(['left', 'right'] as const).flatMap((side) => [
        ...wallSections(size, 'wall', side, ...threeWalls),
        ...wallSections(size, 'half', side, ...halfWalls),
      ]),
    ],
    defaultSectionId: 'roof-front',
    defaultColor: { name: 'Gold', hex: '#f1b241' },
    swatches: [
      { name: 'Gold', hex: '#f1b241' },
      { name: 'White', hex: '#ffffff' },
      { name: 'Royal blue', hex: '#1d4ed8' },
      { name: 'Forest green', hex: '#15803d' },
      { name: 'Red', hex: '#dc2626' },
      { name: 'Black', hex: '#18181b' },
      { name: 'Orange', hex: '#ea580c' },
      { name: 'Yellow', hex: '#eab308' },
      { name: 'Hot pink', hex: '#db2777' },
    ],
    litWhen: { setup: ['light-frame'] },
    camera: { target: [0, size.peak * 0.47, 0], distance: size.width + size.peak * 1.95 },
  }
}

export const canopyTents: readonly ProductDefinition[] = [
  {
    id: 'canopy-tent-5x5',
    name: '5×5 Logo Canopy Tent',
    size: '5×5',
    width: 60,
    roof: 41.5,
    valance: 10.9,
    clearance: 37,
    peak: 84,
    wallPlane: 28.64,
  },
  {
    id: 'canopy-tent-6x6',
    name: '6.5×6.5 Logo Canopy Tent',
    size: '6.5×6.5',
    width: 78,
    roof: 61.6,
    valance: 18,
    clearance: 45,
    peak: 108,
    wallPlane: 36.96,
  },
  {
    id: 'canopy-tent-8x8',
    name: '8×8 Logo Canopy Tent',
    size: '8×8',
    width: 96,
    roof: 59.5,
    valance: 12.7,
    clearance: 47,
    peak: 103,
    wallPlane: 46.64,
  },
  {
    id: 'canopy-tent-10x10',
    name: '10×10 Logo Canopy Tent',
    size: '10×10',
    width: 120,
    roof: 74.5,
    valance: 15.8,
    clearance: 78,
    peak: 148,
    wallPlane: 58.38,
    lightFrame: true,
  },
].map(createCanopyTent)
