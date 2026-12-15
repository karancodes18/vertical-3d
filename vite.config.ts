import { rm } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './server/vitePlugin.ts'

/**
 * public/glb holds the original 3D files (60 MB). The app uses the optimised copies
 * made by scripts/prepare-tent-models.mjs, so the originals stay out of the build.
 */
function skipModelSources(): Plugin {
  let outDir = 'dist'
  return {
    name: 'skip-model-sources',
    apply: 'build',
    configResolved: (config) => void (outDir = config.build.outDir),
    closeBundle: async () => {
      for (const name of ['glb', 'Tent_glb (1).zip', '.DS_Store']) {
        await rm(`${outDir}/${name}`, { recursive: true, force: true })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), mockApi(), skipModelSources()],
})
