import type { DuebellApi } from '@shared/api'
import { errorCodes, isErrorCode } from '@shared/errors'
import { copy } from '@/copy'

export function duebell(): DuebellApi {
  if (!window.duebell) throw new Error(errorCodes.internal)
  return window.duebell
}

export function errorText(error: unknown): string {
  const code = error instanceof Error ? error.message : errorCodes.internal
  return isErrorCode(code) ? copy.errors[code] : copy.errors[errorCodes.internal]
}
