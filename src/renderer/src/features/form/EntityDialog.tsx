import { useRef, useState, type FormEvent, type ReactElement, type ReactNode } from 'react'
import {
  boundedDigits,
  INTERVAL_MONTHS_MAX,
  LEAD_HOURS_MAX,
  REPEAT_HOURS_MAX,
  REPEAT_MINUTES_MAX,
  repeatEveryForUnit
} from '@shared/fields'
import { copy } from '@/copy'
import { reminderDraftFromForm, type FormState } from '@/lib/form-state'
import { errorText } from '@/lib/duebell'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

const columns =
  'grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))]'

export type EditIntent = 'create' | 'edit' | 'series' | 'occurrence'

function confirmCopy(intent: EditIntent): { title: string; body: (name: string) => string } {
  if (intent === 'create') {
    return { title: copy.confirm.createReminderTitle, body: copy.confirm.createReminderBody }
  }
  if (intent === 'series') {
    return { title: copy.confirm.editSeriesTitle, body: copy.confirm.editSeriesBody }
  }
  if (intent === 'occurrence') {
    return { title: copy.confirm.editOccurrenceTitle, body: copy.confirm.editOccurrenceBody }
  }
  return { title: copy.confirm.editReminderTitle, body: copy.confirm.editReminderBody }
}

function Field({
  label,
  htmlFor,
  hint,
  children
}: {
  label: string
  htmlFor?: string
  hint?: string
  children: ReactNode
}): ReactElement {
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function DayPicker({
  selected,
  mode,
  onChange
}: {
  selected: number[]
  mode: 'single' | 'multiple'
  onChange: (days: number[]) => void
}): ReactElement {
  return (
    <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(3.25rem,1fr))]">
      {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => {
        const checked = selected.includes(day)
        return (
          <label
            key={day}
            className={cn(
              'flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-md px-1 py-1.5 text-sm',
              checked ? 'bg-primary/10' : 'bg-muted/70'
            )}
          >
            <Checkbox
              checked={checked}
              aria-label={copy.form.dayNumber(day)}
              onCheckedChange={(value) => {
                if (mode === 'single') {
                  if (value === true) onChange([day])
                  return
                }
                onChange(
                  value === true
                    ? [...selected, day].sort((left, right) => left - right)
                    : selected.filter((item) => item !== day)
                )
              }}
            />
            <span>{day}</span>
          </label>
        )
      })}
    </div>
  )
}

export function EntityDialog({
  open,
  intent,
  title,
  help = copy.form.reminderHelp,
  initial,
  children,
  onOpenChange,
  onSubmit
}: {
  open: boolean
  intent: EditIntent
  title: string
  help?: string
  initial: FormState
  children?: ReactNode
  onOpenChange: (open: boolean) => void
  onSubmit: (form: FormState) => Promise<void>
}): ReactElement {
  const [form, setForm] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const committing = useRef(false)
  const blocked = saving || noticeOpen || confirmOpen

  function submit(event: FormEvent): void {
    event.preventDefault()
    if (blocked) return
    setError(null)
    setNoticeOpen(false)
    try {
      reminderDraftFromForm(form)
    } catch (caught) {
      setError(errorText(caught))
      setNoticeOpen(true)
      return
    }
    setConfirmOpen(true)
  }

  async function commit(): Promise<void> {
    if (committing.current) return
    committing.current = true
    setSaving(true)
    try {
      await onSubmit(form)
      setConfirmOpen(false)
      onOpenChange(false)
    } catch (caught) {
      setConfirmOpen(false)
      setError(errorText(caught))
      setNoticeOpen(true)
    } finally {
      committing.current = false
      setSaving(false)
    }
  }

  function setDigits(
    key: 'leadHours' | 'repeatEvery' | 'intervalMonths' | 'anchorYear',
    raw: string,
    max: number,
    min = 0
  ): void {
    const next = boundedDigits(raw, max, min)
    if (next === null) return
    setForm({ ...form, [key]: next })
  }

  function toggleWeekday(day: number, checked: boolean): void {
    setForm((current) => ({
      ...current,
      weekdays: checked
        ? [...current.weekdays, day]
        : current.weekdays.filter((item) => item !== day)
    }))
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (blocked) return
        onOpenChange(next)
      }}
    >
      <DialogContent
        closeLabel={copy.actions.close}
        className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-3xl overflow-hidden"
        onPointerDownOutside={(event) => {
          if (blocked) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (blocked) event.preventDefault()
        }}
        onEscapeKeyDown={(event) => {
          if (blocked) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{help}</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          autoComplete="off"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Field label={copy.form.name} htmlFor="entity-name">
              <Input
                id="entity-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
            <Field label={copy.form.note} htmlFor="entity-note" hint={copy.form.noteHint}>
              <Textarea
                id="entity-note"
                value={form.note}
                onChange={(event) => setForm({ ...form, note: event.target.value })}
              />
            </Field>
            <div className={columns}>
              <Field label={copy.form.time} htmlFor="entity-time">
                <Input
                  id="entity-time"
                  type="time"
                  value={form.timeLocal}
                  onChange={(event) => setForm({ ...form, timeLocal: event.target.value })}
                />
              </Field>
              <Field
                label={copy.form.leadHours}
                htmlFor="entity-lead-hours"
                hint={copy.form.leadHint}
              >
                <Input
                  id="entity-lead-hours"
                  inputMode="numeric"
                  value={form.leadHours}
                  onChange={(event) => setDigits('leadHours', event.target.value, LEAD_HOURS_MAX)}
                />
              </Field>
            </div>
            <div className={columns}>
              <Field
                label={copy.form.repeatEvery}
                htmlFor="entity-repeat"
                hint={copy.form.repeatHint}
              >
                <Input
                  id="entity-repeat"
                  inputMode="numeric"
                  value={form.repeatEvery}
                  onChange={(event) =>
                    setDigits(
                      'repeatEvery',
                      event.target.value,
                      form.repeatUnit === 'hours' ? REPEAT_HOURS_MAX : REPEAT_MINUTES_MAX
                    )
                  }
                />
              </Field>
              <Field label={copy.form.repeatUnit} htmlFor="entity-repeat-unit">
                <Select
                  value={form.repeatUnit}
                  onValueChange={(value) => {
                    const repeatUnit = value as FormState['repeatUnit']
                    setForm({
                      ...form,
                      repeatUnit,
                      repeatEvery: repeatEveryForUnit(form.repeatEvery, repeatUnit)
                    })
                  }}
                >
                  <SelectTrigger id="entity-repeat-unit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minutes">{copy.form.repeatMinutes}</SelectItem>
                    <SelectItem value="hours">{copy.form.repeatHours}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {intent === 'occurrence' ? null : (
              <Field label={copy.form.recurrence} htmlFor="entity-kind">
                <Select
                  value={form.kind}
                  onValueChange={(value) => setForm({ ...form, kind: value as FormState['kind'] })}
                >
                  <SelectTrigger id="entity-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{copy.form.kinds.none}</SelectItem>
                    <SelectItem value="monthly">{copy.form.kinds.monthly}</SelectItem>
                    <SelectItem value="everyNMonths">{copy.form.kinds.everyNMonths}</SelectItem>
                    <SelectItem value="weekly">{copy.form.kinds.weekly}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
            {form.kind === 'none' ? (
              <Field label={copy.form.date} htmlFor="entity-date">
                <Input
                  id="entity-date"
                  type="date"
                  value={form.date}
                  onChange={(event) => setForm({ ...form, date: event.target.value })}
                />
              </Field>
            ) : null}
            {form.kind === 'monthly' ? (
              <Field label={copy.form.daysOfMonth}>
                <DayPicker
                  mode="multiple"
                  selected={form.daysOfMonth}
                  onChange={(days) => setForm({ ...form, daysOfMonth: days })}
                />
              </Field>
            ) : null}
            {form.kind === 'everyNMonths' ? (
              <div className="grid gap-4">
                <div className={columns}>
                  <Field
                    label={copy.form.interval}
                    htmlFor="entity-interval"
                    hint={copy.form.intervalHint}
                  >
                    <Input
                      id="entity-interval"
                      inputMode="numeric"
                      value={form.intervalMonths}
                      onChange={(event) =>
                        setDigits('intervalMonths', event.target.value, INTERVAL_MONTHS_MAX, 1)
                      }
                    />
                  </Field>
                  <Field label={copy.form.anchorMonth} htmlFor="entity-anchor">
                    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                      <Select
                        value={form.anchorMonth}
                        onValueChange={(value) => setForm({ ...form, anchorMonth: value })}
                      >
                        <SelectTrigger id="entity-anchor">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {copy.months.map((month, index) => (
                            <SelectItem key={month} value={String(index + 1)}>
                              {month.charAt(0).toUpperCase()}
                              {month.slice(1)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        id="entity-anchor-year"
                        inputMode="numeric"
                        aria-label={copy.form.anchorYear}
                        value={form.anchorYear}
                        onChange={(event) => setDigits('anchorYear', event.target.value, 9999, 1)}
                      />
                    </div>
                  </Field>
                </div>
                <Field label={copy.form.dayOfMonth}>
                  <DayPicker
                    mode="single"
                    selected={[Number(form.dayOfMonth)]}
                    onChange={(days) =>
                      setForm({ ...form, dayOfMonth: String(days[0] ?? form.dayOfMonth) })
                    }
                  />
                </Field>
              </div>
            ) : null}
            {form.kind === 'weekly' ? (
              <Field label={copy.form.weekdays}>
                <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr))]">
                  {copy.weekdays.map((day) => (
                    <label key={day.value} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={form.weekdays.includes(day.value)}
                        onCheckedChange={(checked) => toggleWeekday(day.value, checked === true)}
                      />
                      {day.long}
                    </label>
                  ))}
                </div>
              </Field>
            ) : null}
            {intent === 'occurrence' ? null : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2">
                <Label htmlFor="entity-paused">{copy.form.paused}</Label>
                <Switch
                  id="entity-paused"
                  checked={form.paused}
                  onCheckedChange={(checked) => setForm({ ...form, paused: checked === true })}
                />
              </div>
            )}
            {children}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={blocked}
            >
              {copy.form.cancel}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? copy.form.saving : copy.form.save}
            </Button>
          </div>
        </form>
        <ConfirmDialog
          open={confirmOpen}
          title={confirmCopy(intent).title}
          body={confirmCopy(intent).body(form.name.trim())}
          confirmLabel={intent === 'create' ? copy.confirm.create : copy.confirm.edit}
          className="z-[70]"
          overlayClassName="z-[70]"
          onOpenChange={(next) => {
            if (saving) return
            setConfirmOpen(next)
          }}
          onConfirm={() => void commit()}
        />
        <Dialog open={noticeOpen} onOpenChange={setNoticeOpen}>
          <DialogContent
            closeLabel={copy.actions.close}
            className="z-[70]"
            overlayClassName="z-[70]"
          >
            <DialogHeader>
              <DialogTitle>{copy.form.cannotSaveTitle}</DialogTitle>
              <DialogDescription>{error}</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end">
              <Button type="button" onClick={() => setNoticeOpen(false)}>
                {copy.form.cannotSaveClose}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  )
}
