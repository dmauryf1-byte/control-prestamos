// Small shared UI pieces: formatting, icons, status chips.
export const money = n => (n ?? 0).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
export const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD local
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const fmtDate = s => { const [y, m, d] = s.split('-'); return d ? `${+d} ${MESES[m - 1]} ${y}` : `${MESES[m - 1]} ${y}` }
export const fmtDay = s => { const [, m, d] = s.split('-'); return `${+d} ${MESES[m - 1]}` }
export const fmtLong = s => { const [y, m, d] = s.split('-'); return `${+d} de ${MESES_LARGOS[m - 1]}${y !== today().slice(0, 4) ? ` de ${y}` : ''}` }
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
export const initials = name => name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7m13 9v-1a4 4 0 0 0-3-3.87M16 3.13a3.5 3.5 0 0 1 0 6.75',
  split: 'M4 4h16v16H4zM4 12h16M12 12v8',
  plus: 'M12 5v14M5 12h14',
  out: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3',
  back: 'M15 18l-6-6 6-6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14m10 3-5-5',
  download: 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M4 19h16',
  check: 'M5 12.5l4.5 4.5L19 7',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18m0-14v5l3 2',
  alert: 'M12 8v5m0 3.5v.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  x: 'M6 6l12 12M18 6 6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
}
export function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  )
}

// Status always shows icon + text, never color alone.
const ESTADOS = {
  'Pagado': ['ok', 'check'], 'Al día': ['ok', 'check'], 'Abonó a capital': ['ok', 'check'],
  'Debe interés': ['bad', 'alert'], 'Sin registrar': ['wait', 'clock'], 'Vencido': ['bad', 'alert'],
}
export function Estado({ estado }) {
  const [tone, icon] = ESTADOS[estado] ?? ['wait', 'clock']
  return <span className={`estado ${tone}`}><Icon name={icon} size={14} />{estado}</span>
}

// A row's status as the user cares about it: an unpaid row past its due date is overdue.
export const estadoVisible = (r, due, t) => (r.debe > 0 && due < t ? 'Vencido' : r.estado)
