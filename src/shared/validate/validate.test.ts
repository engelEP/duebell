import { describe, expect, it } from 'vitest'
import { ValidationError } from '../errors'
import { parsePage, parseReminderDraft, parseReminderPageQuery, parseTemplatePageQuery } from './validate'

const base = {
  name: 'Nómina',
  note: null,
  timeLocal: '09:00',
  leadHours: 1,
  repeatMinutes: 15,
  paused: false,
  recurrence: { kind: 'monthly', daysOfMonth: [31, 15] }
}

describe('parseReminderDraft', () => {
  it('sorts month days and keeps a valid draft', () => {
    expect(parseReminderDraft(base).recurrence).toEqual({ kind: 'monthly', daysOfMonth: [15, 31] })
  })

  it('accepts a page, a reminder filter, and a trimmed query', () => {
    expect(parsePage(2)).toBe(2)
    expect(parseReminderPageQuery({ page: 3, filter: 'paused', query: '  Luz  ' })).toEqual({
      page: 3,
      filter: 'paused',
      query: 'Luz'
    })
    expect(parseReminderPageQuery({ page: 1, filter: 'all', query: '' })).toEqual({
      page: 1,
      filter: 'all',
      query: ''
    })
  })

  it('rejects a page below 1, an unknown filter, and a query that is not text', () => {
    expect(() => parsePage(0)).toThrow(ValidationError)
    expect(() => parseReminderPageQuery({ page: 1, filter: 'late', query: '' })).toThrow(
      new ValidationError('invalid_filter')
    )
    expect(() => parseReminderPageQuery({ page: 1, filter: 'all', query: 4 })).toThrow(
      new ValidationError('invalid_query')
    )
    expect(() => parseReminderPageQuery({ page: 1, filter: 'all', query: 'a'.repeat(121) })).toThrow(
      new ValidationError('invalid_query')
    )
  })

  it('rejects a page query that is not an object', () => {
    expect(() => parseReminderPageQuery(null)).toThrow(new ValidationError('invalid_body'))
    expect(() => parseTemplatePageQuery(null)).toThrow(new ValidationError('invalid_body'))
  })

  it('rejects an empty name and a missing weekday', () => {
    expect(() => parseReminderDraft({ ...base, name: '  ' })).toThrow(ValidationError)
    expect(() =>
      parseReminderDraft({ ...base, recurrence: { kind: 'weekly', weekdays: [] } })
    ).toThrow(new ValidationError('invalid_weekdays'))
  })

  it('accepts a lead of 24 hours and a repeat of 2 or 24 hours', () => {
    expect(parseReminderDraft({ ...base, leadHours: 24, repeatMinutes: 120 }).leadHours).toBe(24)
    expect(parseReminderDraft({ ...base, repeatMinutes: 1440 }).repeatMinutes).toBe(1440)
    expect(parseReminderDraft({ ...base, repeatMinutes: 0 }).repeatMinutes).toBe(0)
    expect(parseReminderDraft({ ...base, repeatMinutes: 60 }).repeatMinutes).toBe(60)
  })

  it('accepts 20 hours stored as minutes', () => {
    expect(parseReminderDraft({ ...base, repeatMinutes: 1200 }).repeatMinutes).toBe(1200)
  })

  it('rejects a lead past 24 hours and a repeat that is not minutes or whole hours', () => {
    expect(() => parseReminderDraft({ ...base, leadHours: 25 })).toThrow(new ValidationError('invalid_lead'))
    expect(() => parseReminderDraft({ ...base, repeatMinutes: 61 })).toThrow(new ValidationError('invalid_repeat'))
    expect(() => parseReminderDraft({ ...base, repeatMinutes: 90 })).toThrow(new ValidationError('invalid_repeat'))
    expect(() => parseReminderDraft({ ...base, repeatMinutes: 1500 })).toThrow(new ValidationError('invalid_repeat'))
  })
})
