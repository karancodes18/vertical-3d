/**
 * Packages `dist` and the API for Vercel (Build Output API v3):
 *
 *   npm run build:vercel        then: vercel deploy --prebuilt
 *
 * The API is bundled into one file, so the function starts fast and does not
 * depend on how the platform resolves TypeScript imports.
 */
import { cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { build } from 'vite'

const OUT = '.vercel/output'
const FUNCTION = `${OUT}/functions/api.func`
const writeJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2))

await rm(OUT, { recursive: true, force: true })
await mkdir(OUT, { recursive: true })
await cp('dist', `${OUT}/static`, { recursive: true })

await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'server/nodeAdapter.ts',
    outDir: FUNCTION,
    emptyOutDir: true,
    rolldownOptions: { output: { entryFileNames: 'index.mjs' } },
  },
})
await writeJson(`${FUNCTION}/.vc-config.json`, {
  runtime: 'nodejs22.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
})
await writeJson(`${OUT}/config.json`, {
  version: 3,
  routes: [
    {
      src: '/assets/(.*)',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    // Stores on any domain may embed the configurator. List them here to restrict it.
    { src: '/(.*)', headers: { 'Content-Security-Policy': 'frame-ancestors *' }, continue: true },
    { src: '/api/(.*)', dest: '/api' },
    { handle: 'filesystem' },
  ],
})
console.log(`Ready in ${OUT}`)
