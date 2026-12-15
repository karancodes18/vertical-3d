import type { Connect, Plugin } from 'vite'
import nodeHandler from './nodeAdapter.ts'

/** Serves the API from the Vite dev and preview servers. */
export function mockApi(): Plugin {
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    // Connect keeps the full path in originalUrl when mounted without a prefix.
    if (!req.url?.startsWith('/api/')) return next()
    nodeHandler(req, res).catch(next)
  }
  return {
    name: 'mock-api',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  }
}
