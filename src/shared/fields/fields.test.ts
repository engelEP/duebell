import { describe, expect, it } from 'vitest'
import { boundedDigits, repeatEveryForUnit } from './fields'

describe('quantity inputs', () => {
  it('drops letters and keeps a number inside the limit', () => {
    expect(boundedDigits('12a', 60)).toBe('12')
    expect(boundedDigits('', 60)).toBe('')
    expect(boundedDigits('60', 60)).toBe('60')
  })

  it('uses the maximum when the typed number is past it', () => {
    expect(boundedDigits('70', 60)).toBe('60')
    expect(boundedDigits('1200', 60)).toBe('60')
    expect(boundedDigits('25', 24)).toBe('24')
    expect(boundedDigits('30', 24, 1)).toBe('24')
  })

  it('refuses an interval of zero and keeps one through 24', () => {
    expect(boundedDigits('0', 24, 1)).toBeNull()
    expect(boundedDigits('24', 24, 1)).toBe('24')
    expect(boundedDigits('', 24, 1)).toBe('')
  })

  it('clamps the repeat count when the unit cannot hold it', () => {
    expect(repeatEveryForUnit('60', 'hours')).toBe('24')
    expect(repeatEveryForUnit('15', 'hours')).toBe('15')
    expect(repeatEveryForUnit('24', 'minutes')).toBe('24')
  })
})
