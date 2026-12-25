export const LEAD_HOURS_MAX = 24
export const REPEAT_MINUTES_MAX = 60
export const REPEAT_HOURS_MAX = 24
export const REPEAT_STORED_MINUTES_MAX = REPEAT_HOURS_MAX * 60
export const INTERVAL_MONTHS_MAX = 12

export function isAllowedRepeatMinutes(value: number): boolean {
  return (
    value >= 0 &&
    (value <= REPEAT_MINUTES_MAX || (value % 60 === 0 && value <= REPEAT_STORED_MINUTES_MAX))
  )
}

export function boundedDigits(raw: string, max: number, min = 0): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits === '') return ''
  if (digits.length > 6) return null
  const value = Number(digits)
  if (!Number.isInteger(value) || value < min) return null
  if (value > max) return String(max)
  return digits
}

export function repeatEveryForUnit(current: string, unit: 'minutes' | 'hours'): string {
  const max = unit === 'hours' ? REPEAT_HOURS_MAX : REPEAT_MINUTES_MAX
  if (current === '') return ''
  const value = Number(current)
  if (!Number.isInteger(value) || value < 0) return current
  return value > max ? String(max) : current
}
