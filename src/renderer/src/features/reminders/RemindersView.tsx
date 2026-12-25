import { cycleOccurrence, scheduleOf, todayISO } from '@shared/dates'
import type { ReminderFilter } from '@shared/reminders'
import type { Reminder } from '@shared/types'
import { Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { ActionTooltip } from '@/components/ActionTooltip'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/components/toast'
import { EmptyState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copy } from '@/copy'
import { duebell, errorText } from '@/lib/duebell'
import { useServerPage } from '@/lib/use-server-page'
import {
  formatDay,
  formatLead,
  formatNext,
  formatRecurrence,
  formatRepeat,
  formatStamp,
  visibleStatus
} from '@/lib/format'
import { blankForm, reminderDraftFromForm, type FormState } from '@/lib/form-state'
import { EntityDialog } from '@/features/form/EntityDialog'
import { ReminderEditor, type EditTarget } from '@/features/form/ReminderEditor'

const SEARCH_DELAY_MS = 2000

type Pending = { type: 'pause'; reminder: Reminder } | { type: 'delete'; reminder: Reminder }

// The list shows today's event of each series. A paused series has no day to pick.
function pickedDay(reminder: Reminder, now: Date): string | null {
  if (reminder.paused) return null
  const cycle = cycleOccurrence(scheduleOf(reminder), now)
  return cycle ? todayISO(cycle) : null
}

function deleteCopy(reminder: Reminder): { title: string; body: string } {
  if (reminder.recurrence.kind !== 'none') {
    return { title: copy.confirm.seriesTitle, body: copy.confirm.seriesBody(reminder.name) }
  }
  return {
    title: copy.confirm.reminderTitle,
    body: reminder.seriesId
      ? copy.confirm.changedBody(reminder.name)
      : copy.confirm.reminderBody(reminder.name)
  }
}

function confirmDetails(pending: Pending): {
  title: string
  body: string
  confirmLabel: string
  destructive: boolean
} {
  switch (pending.type) {
    case 'pause':
      return pending.reminder.paused
        ? {
            title: copy.confirm.resumeTitle,
            body: copy.confirm.resumeBody(pending.reminder.name),
            confirmLabel: copy.confirm.resume,
            destructive: false
          }
        : {
            title: copy.confirm.pauseTitle,
            body: copy.confirm.pauseBody(pending.reminder.name),
            confirmLabel: copy.confirm.pause,
            destructive: false
          }
    case 'delete':
      return {
        ...deleteCopy(pending.reminder),
        confirmLabel: copy.confirm.delete,
        destructive: true
      }
  }
}

export function RemindersView({
  onError
}: {
  onError: (message: string | null) => void
}): ReactElement {
  const [filter, setFilter] = useState<ReminderFilter>('all')
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pending, setPending] = useState<Pending | null>(null)
  const [creating, setCreating] = useState(false)
  const [target, setTarget] = useState<EditTarget | null>(null)
  const result = useServerPage(
    page,
    setPage,
    `${filter}\0${query}`,
    (nextPage) => duebell().reminders.page({ page: nextPage, filter, query }),
    onError
  )

  useEffect(() => {
    const trimmed = draft.trim()
    if (trimmed === query) return
    if (!trimmed) {
      setQuery('')
      setPage(1)
      return
    }
    const timer = window.setTimeout(() => {
      setQuery(trimmed)
      setPage(1)
    }, SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [draft, query])
  const now = useMemo(() => new Date(), [result])

  async function run(action: () => Promise<unknown>, success: string): Promise<void> {
    try {
      await action()
      onError(null)
      toast.success(success)
    } catch (error) {
      toast.error(errorText(error))
    }
  }

  async function save(form: FormState): Promise<void> {
    await duebell().reminders.create(reminderDraftFromForm(form))
    setPage(1)
    onError(null)
    toast.success(copy.toasts.reminderCreated)
  }

  const searchPending = draft.trim() !== query
  const emptyTitle = query
    ? copy.reminders.emptySearch
    : filter === 'all'
      ? copy.reminders.emptyTitle
      : copy.reminders.emptyFilter
  const emptyBody = query ? copy.reminders.emptySearchBody : copy.reminders.emptyBody

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Tabs
              value={filter}
              aria-describedby="reminder-filter-help"
              onValueChange={(value) => {
                setFilter(value as ReminderFilter)
                setPage(1)
              }}
            >
              <TabsList>
                <TabsTrigger value="all">{copy.filters.all}</TabsTrigger>
                <TabsTrigger value="pending">{copy.filters.pending}</TabsTrigger>
                <TabsTrigger value="notified">{copy.filters.notified}</TabsTrigger>
                <TabsTrigger value="passed">{copy.filters.passed}</TabsTrigger>
                <TabsTrigger value="done">{copy.filters.done}</TabsTrigger>
                <TabsTrigger value="paused">{copy.filters.paused}</TabsTrigger>
              </TabsList>
            </Tabs>
            <Input
              value={draft}
              maxLength={120}
              placeholder={copy.reminders.searchPlaceholder}
              aria-label={copy.reminders.searchLabel}
              className="h-9 w-full sm:w-64"
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <p id="reminder-filter-help" className="text-sm text-muted-foreground">
            {copy.filters.help[filter]}
          </p>
        </div>
        <Button type="button" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" />
          {copy.reminders.new}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {searchPending || result === null ? (
          <div
            className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"
            role="status"
          >
            <span
              className="spin-ring inline-block h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent"
              aria-hidden="true"
            />
            {searchPending ? copy.reminders.searching : copy.app.loading}
          </div>
        ) : result.total === 0 ? (
          <EmptyState title={emptyTitle} body={emptyBody} />
        ) : (
          <Table containerClassName="min-h-0 flex-1">
            <TableHeader className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:border-b [&_th]:bg-background">
              <TableRow>
                <TableHead>{copy.reminders.columns.name}</TableHead>
                <TableHead>{copy.reminders.columns.next}</TableHead>
                <TableHead>{copy.reminders.columns.recurrence}</TableHead>
                <TableHead>{copy.reminders.columns.lead}</TableHead>
                <TableHead>{copy.reminders.columns.status}</TableHead>
                <TableHead>{copy.reminders.columns.created}</TableHead>
                <TableHead>{copy.reminders.columns.updated}</TableHead>
                <TableHead className="text-right">{copy.reminders.columns.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((reminder) => {
                const status = visibleStatus(reminder, now)
                return (
                  <TableRow key={reminder.id}>
                    <TableCell>
                      <div className="font-medium">{reminder.name}</div>
                      {reminder.note ? (
                        <div className="max-w-xs truncate text-xs text-muted-foreground">
                          {reminder.note}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>{formatNext(reminder, now)}</TableCell>
                    <TableCell>
                      <div>{formatRecurrence(reminder.recurrence)}</div>
                      {reminder.seriesDate ? (
                        <div className="text-xs text-muted-foreground">
                          {copy.occurrence.movedFrom(formatDay(reminder.seriesDate))}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div>{formatLead(reminder.leadHours)}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatRepeat(reminder.repeatMinutes)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatStamp(reminder.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatStamp(reminder.updatedAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <ActionTooltip label={copy.actions.edit}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={copy.actions.edit}
                            onClick={() => setTarget({ reminder, date: pickedDay(reminder, now) })}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </ActionTooltip>
                        <ActionTooltip
                          label={reminder.paused ? copy.actions.resume : copy.actions.pause}
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={reminder.paused ? copy.actions.resume : copy.actions.pause}
                            onClick={() => setPending({ type: 'pause', reminder })}
                          >
                            {reminder.paused ? (
                              <Play className="h-4 w-4" />
                            ) : (
                              <Pause className="h-4 w-4" />
                            )}
                          </Button>
                        </ActionTooltip>
                        <ActionTooltip label={copy.actions.delete}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={copy.actions.delete}
                            onClick={() => setPending({ type: 'delete', reminder })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </ActionTooltip>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>
      {result && result.total > 0 && !searchPending ? (
        <Pagination
          page={result.page}
          total={result.total}
          pageSize={result.pageSize}
          onPageChange={setPage}
        />
      ) : null}
      {creating ? (
        <EntityDialog
          open
          intent="create"
          title={copy.form.reminderCreate}
          initial={blankForm(todayISO())}
          onOpenChange={setCreating}
          onSubmit={save}
        />
      ) : null}
      {target ? (
        <ReminderEditor
          target={target}
          onClose={() => setTarget(null)}
          onSaved={() => setPage(1)}
          onError={onError}
        />
      ) : null}
      <ConfirmDialog
        open={pending !== null}
        title={pending ? confirmDetails(pending).title : ''}
        body={pending ? confirmDetails(pending).body : ''}
        confirmLabel={pending ? confirmDetails(pending).confirmLabel : ''}
        destructive={pending ? confirmDetails(pending).destructive : false}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        onConfirm={() => {
          const current = pending
          setPending(null)
          if (!current) return
          if (current.type === 'delete') {
            void run(
              () => duebell().reminders.delete(current.reminder.id),
              copy.toasts.reminderDeleted
            )
            return
          }
          void run(
            () => duebell().reminders.setPaused(current.reminder.id, !current.reminder.paused),
            current.reminder.paused ? copy.toasts.reminderResumed : copy.toasts.reminderPaused
          )
        }}
      />
    </div>
  )
}
