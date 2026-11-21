import { todayISO } from '@shared/dates'
import type { Template } from '@shared/types'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import { ActionTooltip } from '@/components/ActionTooltip'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/components/toast'
import { EmptyState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { copy } from '@/copy'
import { duebell, errorText } from '@/lib/duebell'
import { useServerPage } from '@/lib/use-server-page'
import { formatLead, formatRecurrence, formatRepeat, formatStamp } from '@/lib/format'
import { blankForm, formFromTemplate, templateDraftFromForm, type FormState } from '@/lib/form-state'
import { EntityDialog } from '@/features/form/EntityDialog'

type Pending = { type: 'use'; template: Template } | { type: 'delete'; template: Template }

function confirmDetails(pending: Pending): { title: string; body: string; confirmLabel: string; destructive: boolean } {
  switch (pending.type) {
    case 'use':
      return {
        title: copy.confirm.useTitle,
        body: copy.confirm.useBody(pending.template.name),
        confirmLabel: copy.confirm.use,
        destructive: false
      }
    case 'delete':
      return {
        title: copy.confirm.templateTitle,
        body: copy.confirm.templateBody(pending.template.name),
        confirmLabel: copy.confirm.delete,
        destructive: true
      }
  }
}

export function TemplatesView({ onError }: { onError: (message: string | null) => void }): ReactElement {
  const [page, setPage] = useState(1)
  const [pending, setPending] = useState<Pending | null>(null)
  const [session, setSession] = useState<{ key: string; title: string; initial: FormState; id?: string } | null>(null)
  const result = useServerPage(page, setPage, 'templates', (nextPage) => duebell().templates.page({ page: nextPage }), onError)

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
    const draft = templateDraftFromForm(form)
    const editing = session?.id
    if (editing) await duebell().templates.update(editing, draft)
    else await duebell().templates.create(draft)
    setPage(1)
    onError(null)
    toast.success(editing ? copy.toasts.templateUpdated : copy.toasts.templateCreated)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">{copy.templates.emptyBody}</p>
        <Button
          type="button"
          onClick={() =>
            setSession({
              key: `template-${Date.now()}`,
              title: copy.form.templateCreate,
              initial: blankForm(todayISO())
            })
          }
        >
          <Plus className="h-4 w-4" />
          {copy.templates.new}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
      {result === null ? (
        <p className="text-sm text-muted-foreground">{copy.app.loading}</p>
      ) : result.total === 0 ? (
        <EmptyState title={copy.templates.emptyTitle} body={copy.templates.emptyBody} />
      ) : (
        <Table containerClassName="min-h-0 flex-1">
          <TableHeader className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:border-b [&_th]:bg-background">
            <TableRow>
              <TableHead>{copy.reminders.columns.name}</TableHead>
              <TableHead>{copy.reminders.columns.recurrence}</TableHead>
              <TableHead>{copy.reminders.columns.lead}</TableHead>
              <TableHead>{copy.reminders.columns.created}</TableHead>
              <TableHead>{copy.reminders.columns.updated}</TableHead>
              <TableHead className="text-right">{copy.reminders.columns.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.items.map((template) => (
              <TableRow key={template.id}>
                <TableCell>
                  <div className="font-medium">{template.name}</div>
                  {template.note ? <div className="max-w-xs truncate text-xs text-muted-foreground">{template.note}</div> : null}
                  <div className="text-xs text-muted-foreground">{template.timeLocal}</div>
                </TableCell>
                <TableCell>{formatRecurrence(template.recurrence)}</TableCell>
                <TableCell>
                  <div>{formatLead(template.leadHours)}</div>
                  <div className="text-xs text-muted-foreground">{formatRepeat(template.repeatMinutes)}</div>
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatStamp(template.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatStamp(template.updatedAt)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPending({ type: 'use', template })}
                    >
                      {copy.templates.use}
                    </Button>
                    <ActionTooltip label={copy.actions.edit}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={copy.actions.edit}
                        onClick={() =>
                          setSession({
                            key: `template-edit-${template.id}-${Date.now()}`,
                            title: copy.form.templateEdit,
                            initial: formFromTemplate(template),
                            id: template.id
                          })
                        }
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </ActionTooltip>
                    <ActionTooltip label={copy.actions.delete}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={copy.actions.delete}
                        onClick={() => setPending({ type: 'delete', template })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </ActionTooltip>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      </div>
      {result && result.total > 0 ? (
        <Pagination page={result.page} total={result.total} pageSize={result.pageSize} onPageChange={setPage} />
      ) : null}
      {session ? (
        <EntityDialog
          key={session.key}
          open
          mode="template"
          intent={session.id ? 'edit' : 'create'}
          title={session.title}
          initial={session.initial}
          onOpenChange={(open) => {
            if (!open) setSession(null)
          }}
          onSubmit={save}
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
            void run(() => duebell().templates.delete(current.template.id), copy.toasts.templateDeleted)
            return
          }
          void run(() => duebell().templates.apply(current.template.id), copy.templates.used)
        }}
      />
    </div>
  )
}
