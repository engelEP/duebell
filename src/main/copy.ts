import { pad2 } from '../shared/dates'

export const copy = {
  tray: {
    show: 'Mostrar',
    quit: 'Salir',
    tooltip: 'duebell'
  },
  menu: {
    edit: 'Edición',
    undo: 'Deshacer',
    redo: 'Rehacer',
    cut: 'Cortar',
    copy: 'Copiar',
    paste: 'Pegar',
    selectAll: 'Seleccionar todo',
    window: 'Ventana',
    minimize: 'Minimizar',
    close: 'Cerrar',
    about: 'Acerca de duebell',
    quit: 'Salir'
  },
  backup: {
    saveTitle: 'Guardar copia de duebell',
    openTitle: 'Elegir copia de duebell',
    saveButton: 'Guardar',
    openButton: 'Elegir',
    filter: 'Copia de duebell'
  },
  errors: {
    databaseTitle: 'No se pudo abrir duebell',
    databaseBody: 'No se pudo abrir la base de recordatorios.'
  }
}

function sameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

const months = [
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
]

export function describeWhen(occurrence: Date, now: Date): string {
  const time = `${pad2(occurrence.getHours())}:${pad2(occurrence.getMinutes())}`
  if (sameDay(occurrence, now)) return `Hoy a las ${time}`
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  if (sameDay(occurrence, tomorrow)) return `Mañana a las ${time}`
  return `El ${occurrence.getDate()} de ${months[occurrence.getMonth()]} a las ${time}`
}
