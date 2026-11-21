import type { Reminder, Settings } from '@shared/types'
import { Bell } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { copy } from '@/copy'
import { CalendarView } from '@/features/calendar/CalendarView'
import { RemindersView } from '@/features/reminders/RemindersView'
import { SettingsView } from '@/features/settings/SettingsView'
import { TemplatesView } from '@/features/templates/TemplatesView'
import { toast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { duebell, errorText } from '@/lib/duebell'

export function App(): ReactElement {
  const [ready, setReady] = useState(false)
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [settings, setSettings] = useState<Settings>({ openAtLogin: false })
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)

  const reload = useCallback(async () => {
    const id = ++request.current
    const [nextReminders, nextSettings] = await Promise.all([
      duebell().reminders.list(),
      duebell().settings.get()
    ])
    if (id !== request.current) return
    setReminders(nextReminders)
    setSettings(nextSettings)
    setError(null)
    setReady(true)
  }, [])

  const report = useCallback((caught: unknown) => setError(errorText(caught)), [])

  useEffect(() => {
    if (!window.duebell) return
    void reload().catch(report)
    return duebell().reminders.onChanged(() => {
      void reload().catch(report)
    })
  }, [reload, report])

  useEffect(() => {
    if (!window.duebell) return
    return duebell().reminders.onNotificationFailed((name) => {
      toast.error(copy.toasts.notificationFailed(name), { persist: true })
    })
  }, [])

  if (!window.duebell) {
    return <main className="p-8">{copy.app.desktopOnly}</main>
  }

  if (!ready) {
    return (
      <main className="grid max-w-md gap-3 p-8">
        {error ? (
          <>
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button type="button" variant="outline" className="w-fit" onClick={() => void reload().catch(report)}>
              {copy.app.retry}
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{copy.app.loading}</p>
        )}
      </main>
    )
  }

  return (
    <Tabs defaultValue="calendar" className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="font-serif text-xl leading-none">duebell</div>
            <p className="text-xs text-muted-foreground">{copy.app.tagline}</p>
          </div>
        </div>
        <TabsList>
          <TabsTrigger value="calendar">{copy.nav.calendar}</TabsTrigger>
          <TabsTrigger value="reminders">{copy.nav.reminders}</TabsTrigger>
          <TabsTrigger value="templates">{copy.nav.templates}</TabsTrigger>
          <TabsTrigger value="settings">{copy.nav.settings}</TabsTrigger>
        </TabsList>
      </header>
      {error ? (
        <div role="alert" className="border-b bg-destructive/10 px-5 py-2 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      <TabsContent value="calendar" className="mt-0 min-h-0 flex-1 overflow-auto px-5 py-4">
        <CalendarView reminders={reminders} onError={setError} />
      </TabsContent>
      <TabsContent value="reminders" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-4 data-[state=inactive]:hidden">
        <RemindersView onError={setError} />
      </TabsContent>
      <TabsContent value="templates" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-4 data-[state=inactive]:hidden">
        <TemplatesView onError={setError} />
      </TabsContent>
      <TabsContent value="settings" className="mt-0 min-h-0 flex-1 overflow-auto px-5 py-4">
        <SettingsView
          settings={settings}
          onError={setError}
          onOpenAtLogin={(value) => {
            void duebell()
              .settings.setOpenAtLogin(value)
              .then((next) => {
                setSettings(next)
                setError(null)
                toast.success(value ? copy.toasts.loginOn : copy.toasts.loginOff)
              })
              .catch((caught: unknown) => toast.error(errorText(caught)))
          }}
        />
      </TabsContent>
    </Tabs>
  )
}
