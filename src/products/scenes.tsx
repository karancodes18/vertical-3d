import type { ReactNode } from 'react'
import tent10 from './canopyTent/models/tent-10x10.glb?url'
import tent5 from './canopyTent/models/tent-5x5.glb?url'
import tent6 from './canopyTent/models/tent-6x6.glb?url'
import tent8 from './canopyTent/models/tent-8x8.glb?url'
import { TentScene } from './canopyTent/TentScene'
import { TableScene } from './tableCover/TableScene'

/**
 * 3D parts beyond the printable surfaces of a definition: models and hardware.
 * Kept apart from registry.ts, because the server also imports the definitions.
 */
export const productScenes: Record<string, ReactNode> = {
  'canopy-tent-5x5': <TentScene url={tent5} />,
  'canopy-tent-6x6': <TentScene url={tent6} />,
  'canopy-tent-8x8': <TentScene url={tent8} />,
  'canopy-tent-10x10': <TentScene url={tent10} />,
  'table-cover-6ft': <TableScene />,
}
