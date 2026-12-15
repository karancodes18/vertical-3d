import type {
  ApiErrorBody,
  ApiErrorCode,
  Catalog,
  PreparedCart,
  Quote,
} from '../domain/api'
import type { Configuration } from '../domain/configuration'

export class ApiRequestError extends Error {
  readonly code: ApiErrorCode | 'NETWORK'

  constructor(code: ApiErrorCode | 'NETWORK', message: string) {
    super(message)
    this.code = code
  }
}

/** Everything the configurator needs from a backend. */
export interface ConfiguratorApi {
  catalog(productId: string): Promise<Catalog>
  quote(configuration: Configuration, signal?: AbortSignal): Promise<Quote>
  prepareCart(configuration: Configuration, expectedTotal: number): Promise<PreparedCart>
}

export function createHttpApi(baseUrl: string): ConfiguratorApi {
  async function send<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    let response: Response
    let data: unknown
    try {
      response = await fetch(baseUrl + path, {
        signal,
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      data = await response.json()
    } catch {
      throw new ApiRequestError('NETWORK', 'The store could not be reached. Please try again.')
    }
    if (!response.ok) {
      const { error } = data as ApiErrorBody
      throw new ApiRequestError(error?.code ?? 'INTERNAL', error?.message ?? 'Request failed.')
    }
    return data as T
  }

  return {
    catalog: (productId) => send(`/products/${productId}`),
    quote: (configuration, signal) => send('/quote', { configuration }, signal),
    prepareCart: (configuration, expectedTotal) =>
      send('/cart/prepare', { configuration, expectedTotal }),
  }
}
