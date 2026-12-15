import type { IncomingMessage, ServerResponse } from 'node:http'
import { createApi } from './app.ts'
import { priceBooksFromEnv } from './config.ts'

const MAX_BODY_BYTES = 1_000_000
const handle = createApi(priceBooksFromEnv(process.env))

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Plain Node handler, shared by the Vite dev/preview server and the Vercel function. */
export default async function nodeHandler(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, body: unknown) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(body))
  }
  const fail = (status: number, message: string) =>
    send(status, { error: { code: 'BAD_REQUEST', message } })

  const raw = await readBody(req)
  if (raw === null) return fail(413, 'Request body is too large.')
  let body: unknown
  try {
    body = raw ? JSON.parse(raw) : undefined
  } catch {
    return fail(400, 'Request body is not valid JSON.')
  }
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  const result = await handle({ method: req.method ?? 'GET', path: pathname, body })
  send(result.status, result.body)
}
