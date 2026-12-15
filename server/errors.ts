import type { ApiErrorCode } from '../src/domain/api.ts'

const STATUS: Record<ApiErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  VARIANT_UNAVAILABLE: 422,
  PRICE_CHANGED: 409,
  PRICES_UNAVAILABLE: 503,
  INTERNAL: 500,
}

export class ApiError extends Error {
  readonly code: ApiErrorCode

  constructor(code: ApiErrorCode, message: string) {
    super(message)
    this.code = code
  }

  get status() {
    return STATUS[this.code]
  }
}
