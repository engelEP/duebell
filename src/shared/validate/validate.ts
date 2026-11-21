import { z } from 'zod'
import { isRealDate, parseTimeLocal } from '../dates'
import { errorCodes, isErrorCode, ValidationError, type ErrorCode } from '../errors'
import {
  INTERVAL_MONTHS_MAX,
  LEAD_HOURS_MAX,
  isAllowedRepeatMinutes
} from '../fields'
import type { ReminderFilter } from '../reminders'
import type { Recurrence, ReminderDraft, TemplateDraft } from '../types'

const reminderFilters: readonly ReminderFilter[] = ['all', 'pending', 'notified', 'passed', 'done', 'paused']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function integer(value: unknown, code: ErrorCode, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(code)
  }
  return value
}

function coded(code: ErrorCode): { error: ErrorCode } {
  return { error: code }
}

function codeOf(issues: readonly z.core.$ZodIssue[]): ErrorCode | null {
  for (const issue of issues) {
    if (isErrorCode(issue.message)) return issue.message
    if (issue.code === 'invalid_union' && issue.errors.length > 0) {
      for (const group of issue.errors) {
        const nested = codeOf(group)
        if (nested) return nested
      }
    }
  }
  return null
}

function read<T>(schema: z.ZodType<T>, value: unknown, fallback: ErrorCode): T {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  throw new ValidationError(codeOf(result.error.issues) ?? fallback)
}

function dayList(code: ErrorCode, min: number, max: number): z.ZodType<number[]> {
  return z
    .array(
      z.number(coded(code)).int(coded(code)).min(min, coded(code)).max(max, coded(code)),
      coded(code)
    )
    .min(1, coded(code))
    .max(31, coded(code))
    .transform((values) => [...new Set(values)].sort((left, right) => left - right))
}

const recurrenceSchema: z.ZodType<Recurrence> = z.discriminatedUnion(
  'kind',
  [
    z.object({
      kind: z.literal('none'),
      date: z
        .string(coded(errorCodes.invalid_date))
        .refine((value) => isRealDate(value), coded(errorCodes.invalid_date))
    }),
    z.object({
      kind: z.literal('monthly'),
      daysOfMonth: dayList(errorCodes.invalid_days, 1, 31)
    }),
    z.object({
      kind: z.literal('weekly'),
      weekdays: dayList(errorCodes.invalid_weekdays, 0, 6)
    }),
    z.object({
      kind: z.literal('everyNMonths'),
      intervalMonths: z
        .number(coded(errorCodes.invalid_interval))
        .int(coded(errorCodes.invalid_interval))
        .min(1, coded(errorCodes.invalid_interval))
        .max(INTERVAL_MONTHS_MAX, coded(errorCodes.invalid_interval)),
      anchorMonth: z
        .number(coded(errorCodes.invalid_recurrence))
        .int(coded(errorCodes.invalid_recurrence))
        .min(1, coded(errorCodes.invalid_recurrence))
        .max(12, coded(errorCodes.invalid_recurrence)),
      anchorYear: z
        .number(coded(errorCodes.invalid_recurrence))
        .int(coded(errorCodes.invalid_recurrence))
        .min(1, coded(errorCodes.invalid_recurrence))
        .max(9999, coded(errorCodes.invalid_recurrence))
        .optional(),
      dayOfMonth: z
        .number(coded(errorCodes.invalid_days))
        .int(coded(errorCodes.invalid_days))
        .min(1, coded(errorCodes.invalid_days))
        .max(31, coded(errorCodes.invalid_days))
    })
  ],
  coded(errorCodes.invalid_recurrence)
)

const noteSchema = z
  .union(
    [
      z
        .string(coded(errorCodes.invalid_note))
        .trim()
        .max(500, coded(errorCodes.invalid_note))
        .transform((value) => (value.length === 0 ? null : value)),
      z.null(),
      z.undefined(),
      z.literal('')
    ],
    coded(errorCodes.invalid_note)
  )
  .transform((value): string | null => (value ? value : null))

const timeSchema = z.string(coded(errorCodes.invalid_time)).refine((value) => {
  try {
    parseTimeLocal(value)
    return true
  } catch {
    return false
  }
}, coded(errorCodes.invalid_time))

const contentObject = z.object(
  {
    name: z.string(coded(errorCodes.invalid_name)).trim().min(1, coded(errorCodes.invalid_name)).max(120, coded(errorCodes.invalid_name)),
    note: noteSchema,
    timeLocal: timeSchema,
    leadHours: z
      .number(coded(errorCodes.invalid_lead))
      .int(coded(errorCodes.invalid_lead))
      .min(0, coded(errorCodes.invalid_lead))
      .max(LEAD_HOURS_MAX, coded(errorCodes.invalid_lead)),
    repeatMinutes: z
      .number(coded(errorCodes.invalid_repeat))
      .int(coded(errorCodes.invalid_repeat))
      .refine(isAllowedRepeatMinutes, coded(errorCodes.invalid_repeat)),
    recurrence: recurrenceSchema
  },
  coded(errorCodes.invalid_body)
)

const contentSchema: z.ZodType<TemplateDraft> = contentObject

const reminderSchema: z.ZodType<ReminderDraft> = contentObject.extend({
  paused: z.boolean(coded(errorCodes.invalid_paused))
})

export function parseRecurrence(value: unknown): Recurrence {
  return read(recurrenceSchema, value, errorCodes.invalid_recurrence)
}

export function parseReminderDraft(input: unknown): ReminderDraft {
  return read(reminderSchema, input, errorCodes.invalid_body)
}

export function parseTemplateDraft(input: unknown): TemplateDraft {
  return read(contentSchema, input, errorCodes.invalid_body)
}

export function parseId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{1,80}$/.test(value)) throw new ValidationError(errorCodes.invalid_id)
  return value
}

export function parsePage(value: unknown): number {
  return integer(value, errorCodes.invalid_page, 1, 1_000_000)
}

export function parseReminderPageQuery(value: unknown): { page: number; filter: ReminderFilter; query: string } {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_body)
  if (typeof value.filter !== 'string' || !reminderFilters.includes(value.filter as ReminderFilter)) {
    throw new ValidationError(errorCodes.invalid_filter)
  }
  if (typeof value.query !== 'string') throw new ValidationError(errorCodes.invalid_query)
  const query = value.query.trim()
  if (query.length > 120) throw new ValidationError(errorCodes.invalid_query)
  return { page: parsePage(value.page), filter: value.filter as ReminderFilter, query }
}

export function parseTemplatePageQuery(value: unknown): { page: number } {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_body)
  return { page: parsePage(value.page) }
}
