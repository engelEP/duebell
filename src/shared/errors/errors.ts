export const errorCodes = {
  invalid_name: 'invalid_name',
  invalid_note: 'invalid_note',
  invalid_time: 'invalid_time',
  invalid_lead: 'invalid_lead',
  invalid_repeat: 'invalid_repeat',
  invalid_recurrence: 'invalid_recurrence',
  invalid_date: 'invalid_date',
  invalid_days: 'invalid_days',
  invalid_weekdays: 'invalid_weekdays',
  invalid_interval: 'invalid_interval',
  invalid_paused: 'invalid_paused',
  invalid_settings: 'invalid_settings',
  invalid_body: 'invalid_body',
  invalid_id: 'invalid_id',
  invalid_page: 'invalid_page',
  invalid_filter: 'invalid_filter',
  invalid_query: 'invalid_query',
  not_found: 'not_found',
  internal: 'internal',
  invalid_backup: 'invalid_backup',
  invalid_backup_size: 'invalid_backup_size',
  unsupported_backup: 'unsupported_backup',
  restore_missing: 'restore_missing',
  backup_failed: 'backup_failed'
} as const

export type ErrorCode = (typeof errorCodes)[keyof typeof errorCodes]

const errorCodeValues: ReadonlySet<string> = new Set(Object.values(errorCodes))

export function isErrorCode(value: string): value is ErrorCode {
  return errorCodeValues.has(value)
}

export class ValidationError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode) {
    super(code)
    this.name = 'ValidationError'
    this.code = code
  }
}
