import type { ErrorCode } from '@shared/errors'
import type { ReminderFilter } from '@shared/reminders'

export const copy = {
  app: {
    tagline: 'Recordatorios de pagos y tareas',
    desktopOnly: 'Abre duebell desde la aplicación de escritorio.',
    loading: 'Cargando…',
    retry: 'Reintentar'
  },
  nav: {
    calendar: 'Calendario',
    reminders: 'Recordatorios',
    settings: 'Ajustes'
  },
  calendar: {
    previous: 'Mes anterior',
    next: 'Mes siguiente',
    today: 'Hoy',
    empty: 'No hay recordatorios este mes.',
    dayLabel: (label: string) => `Crear un recordatorio el ${label}`,
    entryLabel: (time: string, name: string, status: string) => `${time} ${name} — ${status}`
  },
  reminders: {
    new: 'Nuevo recordatorio',
    emptyTitle: 'Sin recordatorios',
    emptyBody: 'Crea el primero.',
    emptyFilter: 'Nada coincide con este filtro.',
    emptySearch: 'Nada coincide con la búsqueda.',
    emptySearchBody: 'Prueba con otra palabra o cambia el filtro.',
    searchLabel: 'Buscar por nombre o nota',
    searchPlaceholder: 'Nombre o nota',
    searching: 'Buscando…',
    columns: {
      name: 'Nombre',
      next: 'Próximo',
      recurrence: 'Recurrencia',
      lead: 'Anticipación',
      status: 'Estado',
      created: 'Creado',
      updated: 'Actualizado',
      actions: 'Acciones'
    }
  },
  occurrence: {
    chooseTitle: '¿Qué quieres cambiar?',
    chooseBody: (name: string, day: string) => `«${name}» se repite. Elegiste el ${day}.`,
    editOne: 'Solo este evento',
    editSeries: 'Toda la serie',
    skipOne: 'Omitir este evento',
    changedTitle: 'Eventos cambiados',
    changedDay: (day: string, when: string) => `${day} → ${when}`,
    skippedDay: (day: string) => `${day} · Omitido`,
    movedFrom: (day: string) => `Cambiado · era el ${day}`,
    restore: 'Restaurar',
    restoreLabel: (day: string) => `Restaurar el ${day}`
  },
  settings: {
    openAtLogin: 'Iniciar con el sistema',
    openAtLoginHelp:
      'Con esta opción activa, duebell se abre automáticamente al iniciar sesión en este equipo.',
    dataTitle: 'Copias y datos',
    dataHelp:
      'Una copia guarda los recordatorios. Al cargarla, duebell revisa el archivo primero. Solo si es válido te pide confirmación y, entonces, sustituye los datos actuales.',
    backup: 'Guardar copia',
    restore: 'Cargar copia',
    reset: 'Restablecer',
    resetHelp: 'Vuelve a la configuración base. El inicio con el sistema se conserva.',
    backupSaved: (fileName: string) => `Copia guardada: ${fileName}.`,
    restored: (reminders: number) =>
      `Datos reemplazados: ${records(reminders, 'recordatorio', 'recordatorios')}.`,
    resetDone: 'Volvió la configuración base.'
  },
  form: {
    reminderCreate: 'Nuevo recordatorio',
    reminderEdit: 'Editar recordatorio',
    seriesEdit: 'Editar toda la serie',
    occurrenceEdit: 'Editar solo este evento',
    occurrenceHelp: (day: string) =>
      `Cambia solo el evento del ${day}. El resto de la serie sigue igual.`,
    changedHelp: (day: string) => `Este evento sustituye al del ${day} de una serie.`,
    reminderHelp:
      'El primer aviso sale con esas horas de anticipación. En cero, avisa a la hora del evento. Después se repite hasta esa hora.',
    save: 'Guardar',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    name: 'Nombre',
    note: 'Nota',
    noteHint: 'Sale en el aviso.',
    time: 'Hora',
    leadHours: 'Horas de anticipación',
    leadHint: 'De 0 a 24. En cero, avisa a la hora.',
    repeatEvery: 'Repetir cada',
    repeatUnit: 'Unidad',
    repeatMinutes: 'Minutos',
    repeatHours: 'Horas',
    repeatHint: 'Minutos: hasta 60. Horas: hasta 24. Cero avisa una sola vez.',
    intervalHint: 'De 1 a 12.',
    cannotSaveTitle: 'No se puede guardar',
    cannotSaveClose: 'Entendido',
    recurrence: 'Recurrencia',
    date: 'Fecha',
    daysOfMonth: 'Días del mes',
    interval: 'Cada cuántos meses',
    anchorMonth: 'Mes de inicio',
    anchorYear: 'Año de inicio',
    dayOfMonth: 'Día del mes',
    weekdays: 'Días de la semana',
    paused: 'En pausa',
    dayNumber: (day: number) => `Día ${day}`,
    kinds: {
      none: 'Una sola vez',
      monthly: 'Cada mes',
      everyNMonths: 'Cada varios meses',
      weekly: 'Cada semana'
    }
  },
  status: {
    pending: 'Pendiente',
    notified: 'Avisando',
    passed: 'Ocurrido',
    done: 'Listo',
    paused: 'En pausa'
  },
  pagination: {
    label: 'Paginación',
    previous: 'Anterior',
    next: 'Siguiente',
    range: (start: number, end: number, total: number) => `${start}–${end} de ${total}`,
    page: (page: number, pageCount: number) => `Página ${page} de ${pageCount}`
  },
  filters: {
    pending: 'Pendientes',
    notified: 'Avisando',
    passed: 'Ocurridos',
    done: 'Listos',
    paused: 'En pausa',
    all: 'Todos',
    help: {
      all: 'Recordatorios de hoy, en cualquier estado.',
      pending: 'Recordatorios de hoy cuyo aviso todavía no se ha enviado.',
      notified: 'Recordatorios de hoy con el aviso ya enviado. La hora del evento no ha llegado.',
      passed: 'Recordatorios de hoy con la hora ya pasada. El ciclo siguiente no ha empezado.',
      done: 'Eventos de una sola vez cuya hora ya pasó hoy.',
      paused: 'Recordatorios en pausa. Incluye los de cualquier día, no solo los de hoy.'
    } satisfies Record<ReminderFilter, string>
  },
  toasts: {
    reminderCreated: 'Recordatorio creado.',
    reminderUpdated: 'Recordatorio actualizado.',
    reminderPaused: 'Recordatorio desactivado.',
    reminderResumed: 'Recordatorio activado.',
    reminderDeleted: 'Recordatorio borrado.',
    occurrenceUpdated: 'Evento cambiado. La serie sigue igual.',
    occurrenceSkipped: 'Evento omitido. La serie sigue igual.',
    occurrenceRestored: 'Evento restaurado.',
    loginOn: 'El inicio con el sistema quedó activo.',
    loginOff: 'El inicio con el sistema quedó desactivado.',
    notificationFailed: (name: string) => `No se pudo mostrar el aviso de «${name}».`
  },
  actions: {
    edit: 'Editar',
    pause: 'Desactivar',
    resume: 'Activar',
    delete: 'Borrar',
    close: 'Cerrar'
  },
  confirm: {
    reminderTitle: '¿Borrar este recordatorio?',
    reminderBody: (name: string) => `Se borrará «${name}». Esta acción no se puede deshacer.`,
    seriesTitle: '¿Borrar toda la serie?',
    seriesBody: (name: string) =>
      `Se borrará «${name}» con todos sus eventos, también los que cambiaste por separado. Esta acción no se puede deshacer.`,
    changedBody: (name: string) =>
      `Se borrará «${name}». El evento original de la serie seguirá omitido; puedes restaurarlo al editar toda la serie.`,
    delete: 'Borrar',
    cancel: 'Cancelar',
    createReminderTitle: '¿Crear este recordatorio?',
    createReminderBody: (name: string) => `Se guardará «${name}».`,
    editReminderTitle: '¿Guardar los cambios de este recordatorio?',
    editReminderBody: (name: string) => `Se actualizará «${name}».`,
    editSeriesTitle: '¿Guardar los cambios de toda la serie?',
    editSeriesBody: (name: string) =>
      `Se actualizará «${name}» en todas sus fechas. Los eventos que cambiaste por separado no cambian.`,
    editOccurrenceTitle: '¿Cambiar solo este evento?',
    editOccurrenceBody: (name: string) =>
      `Se guardará «${name}» solo para este evento. El resto de la serie sigue igual.`,
    skipTitle: '¿Omitir este evento?',
    skipBody: (name: string, day: string) =>
      `«${name}» no aparecerá ni avisará el ${day}. Puedes restaurarlo al editar toda la serie.`,
    skip: 'Omitir',
    restoreDayTitle: '¿Restaurar este evento?',
    restoreDayBody: (day: string) =>
      `El ${day} vuelve a la serie. Si lo habías cambiado, se borra ese cambio.`,
    create: 'Crear',
    edit: 'Guardar',
    pauseTitle: '¿Desactivar este recordatorio?',
    pauseBody: (name: string) => `«${name}» dejará de avisar hasta que lo actives de nuevo.`,
    pause: 'Desactivar',
    resumeTitle: '¿Activar este recordatorio?',
    resumeBody: (name: string) => `«${name}» volverá a avisar según su horario.`,
    resume: 'Activar',
    loginOnTitle: '¿Iniciar con el sistema?',
    loginOnBody: 'duebell se abrirá automáticamente al iniciar sesión en este equipo.',
    loginOffTitle: '¿Dejar de iniciar con el sistema?',
    loginOffBody: 'duebell ya no se abrirá al iniciar sesión.',
    loginOn: 'Activar',
    loginOff: 'Desactivar',
    backupTitle: '¿Guardar una copia?',
    backupBody: 'Se abrirá un diálogo para elegir dónde guardar los recordatorios.',
    backup: 'Guardar copia',
    restoreTitle: '¿Reemplazar los datos con esta copia?',
    restoreBody: (reminders: number, when: string) =>
      `El archivo es válido: ${records(reminders, 'recordatorio', 'recordatorios')}, exportado el ${when}. Si continúas, esos datos sustituyen a los actuales. Si cancelas, no cambia nada.`,
    restore: 'Reemplazar',
    resetTitle: '¿Volver a la configuración base?',
    resetBody:
      'Se borran los recordatorios actuales. Vuelven los de la configuración base, los casos de uso listos para usar. El inicio con el sistema se conserva. Esta acción no se puede deshacer.',
    reset: 'Restablecer'
  },
  recurrence: {
    none: (date: string) => `Una sola vez · ${date}`,
    monthly: (days: string) => `Cada mes · día ${days}`,
    everyNMonths: (interval: number, day: number, month: string, year?: number) =>
      year
        ? `Cada ${interval} meses · día ${day} · inicio ${month} de ${year}`
        : `Cada ${interval} meses · día ${day} · inicio ${month}`,
    weekly: (days: string) => `Cada semana · ${days}`,
    atTime: 'A la hora',
    hour: (count: number) => (count === 1 ? '1 hora' : `${count} horas`),
    repeatOnce: 'Una vez',
    repeatMinutes: (count: number) => (count === 1 ? 'Cada minuto' : `Cada ${count} min`),
    repeatHours: (count: number) => (count === 1 ? 'Cada hora' : `Cada ${count} horas`),
    noneDate: '—'
  },
  weekdays: [
    { value: 1, short: 'Lun', long: 'Lunes' },
    { value: 2, short: 'Mar', long: 'Martes' },
    { value: 3, short: 'Mié', long: 'Miércoles' },
    { value: 4, short: 'Jue', long: 'Jueves' },
    { value: 5, short: 'Vie', long: 'Viernes' },
    { value: 6, short: 'Sáb', long: 'Sábado' },
    { value: 0, short: 'Dom', long: 'Domingo' }
  ],
  months: [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre'
  ],
  errors: {
    invalid_name: 'Escribe un nombre.',
    invalid_note: 'La nota es demasiado larga.',
    invalid_time: 'Usa una hora válida.',
    invalid_lead: 'Las horas de anticipación son un entero de 0 a 24.',
    invalid_repeat: 'La repetición es de 0 a 60 minutos, o de 0 a 24 horas.',
    invalid_recurrence: 'Revisa la recurrencia.',
    invalid_date: 'La fecha no es válida.',
    invalid_days: 'Elige al menos un día del mes.',
    invalid_weekdays: 'Elige al menos un día de la semana.',
    invalid_interval: 'El intervalo es de 1 a 12 meses.',
    invalid_paused: 'No se pudo leer el estado.',
    invalid_settings: 'No se pudo guardar el ajuste.',
    invalid_body: 'Revisa los datos del formulario.',
    invalid_id: 'No se encontró el registro.',
    invalid_page: 'La página no es válida.',
    invalid_filter: 'El filtro no es válido.',
    invalid_query: 'La búsqueda no es válida.',
    not_found: 'Ese registro ya no está.',
    internal: 'No se pudo completar la acción.',
    invalid_backup: 'El archivo no es una copia válida de duebell. No se cambió nada.',
    invalid_backup_size: 'La copia supera el tamaño que duebell puede leer. No se cambió nada.',
    unsupported_backup:
      'Esta copia se creó con una versión que duebell no puede leer. No se cambió nada.',
    restore_missing: 'Vuelve a elegir la copia. No se cambió nada.',
    backup_failed: 'No se pudo guardar la copia. Los datos actuales siguen igual.'
  } satisfies Record<ErrorCode, string>
}

function records(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}
