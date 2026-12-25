import { daysInMonth, pad2, todayISO } from '@shared/dates'
import type { MonthEntry } from '@shared/calendar'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactElement } from 'react'
import { ActionTooltip } from '@/components/ActionTooltip'
import { copy } from '@/copy'
import { formatDay, monthTitle } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

const tones: Record<MonthEntry['tone'], string> = {
  pending: 'bg-primary/10 text-foreground',
  notified: 'bg-sky-100 text-sky-950',
  passed: 'bg-violet-100 text-violet-950',
  done: 'bg-emerald-50 text-emerald-900 line-through'
}

export function MonthCalendar({
  year,
  month,
  entries,
  onPrevious,
  onNext,
  onToday,
  onDayClick,
  onEntryClick
}: {
  year: number
  month: number
  entries: Record<string, MonthEntry[]>
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
  onDayClick: (iso: string) => void
  onEntryClick: (id: string, iso: string) => void
}): ReactElement {
  const leading = (new Date(year, month - 1, 1).getDay() + 6) % 7
  const total = daysInMonth(year, month)
  const today = todayISO()
  const monthName = copy.months[month - 1] ?? ''
  const hasEntries = Object.keys(entries).length > 0
  const cells: ReactElement[] = []

  for (let blank = 0; blank < leading; blank += 1) {
    cells.push(<div key={`blank-${blank}`} className="min-h-24 bg-muted/40" />)
  }

  for (let day = 1; day <= total; day += 1) {
    const iso = `${year}-${pad2(month)}-${pad2(day)}`
    const dayEntries = entries[iso] ?? []
    cells.push(
      <div
        key={iso}
        className={cn('min-h-24 bg-card p-1.5', iso === today && 'ring-2 ring-inset ring-primary')}
        onClick={() => onDayClick(iso)}
      >
        <button
          type="button"
          className="mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs hover:bg-accent"
          aria-label={copy.calendar.dayLabel(`${day} de ${monthName}`)}
          onClick={(event) => {
            event.stopPropagation()
            onDayClick(iso)
          }}
        >
          {day}
        </button>
        <div className="flex max-h-16 flex-col gap-1 overflow-auto">
          {dayEntries.map((entry) => {
            const status = copy.calendar.entryLabel(entry.time, entry.name, copy.status[entry.tone])
            const label = entry.movedFrom
              ? `${status} · ${copy.occurrence.movedFrom(formatDay(entry.movedFrom))}`
              : status
            return (
              <ActionTooltip key={`${entry.id}-${entry.time}`} label={label}>
                <button
                  type="button"
                  aria-label={label}
                  className={cn(
                    'w-full truncate rounded px-1 py-0.5 text-left text-[11px] leading-4',
                    tones[entry.tone],
                    entry.movedFrom && 'border border-dashed border-current'
                  )}
                  onClick={(event) => {
                    event.stopPropagation()
                    onEntryClick(entry.id, iso)
                  }}
                >
                  <span className="font-semibold">{entry.time}</span> {entry.name}
                </button>
              </ActionTooltip>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl">{monthTitle(year, month)}</h2>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onToday}>
            {copy.calendar.today}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={copy.calendar.previous}
            onClick={onPrevious}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={copy.calendar.next}
            onClick={onNext}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {hasEntries ? null : <p className="text-sm text-muted-foreground">{copy.calendar.empty}</p>}
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
        {copy.weekdays.map((day) => (
          <div
            key={day.value}
            className="bg-muted px-2 py-2 text-center text-xs font-medium text-muted-foreground"
          >
            {day.short}
          </div>
        ))}
        {cells}
      </div>
    </div>
  )
}
