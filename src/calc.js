// Same rules as Control_Prestamos.xlsx (hoja Control). Periods are 'YYYY-MM' = month of the liquidation to the socio.

export const MI_PARTE = 0.3 // 30% of collected interest is ours; socio keeps 70%

// Monthly interest = rate × capital still owed (a capital payment lowers next month's interest).
export const interestOn = (saldo, rate) => Math.round(saldo * Number(rate))

export function addMonths(period, n) {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

function clampDay(y, m, day) {
  return Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate())
}

// Payment dated after socio day belongs to next month's liquidation.
export function periodOf(dateStr, socioDay) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const p = `${y}-${String(m).padStart(2, '0')}`
  return d <= clampDay(y, m, socioDay) ? p : addMonths(p, 1)
}

export function liqDate(period, socioDay) {
  const [y, m] = period.split('-').map(Number)
  return `${period}-${String(clampDay(y, m, socioDay)).padStart(2, '0')}`
}

// Client due date inside a period: days after the socio day fall in the previous month.
export function dueDate(period, payDay, socioDay) {
  const p = payDay <= socioDay ? period : addMonths(period, -1)
  const [y, m] = p.split('-').map(Number)
  return `${p}-${String(clampDay(y, m, payDay)).padStart(2, '0')}`
}

export function periodRange(from, to) {
  const out = []
  for (let p = from; p <= to; p = addMonths(p, 1)) out.push(p)
  return out
}

// rows[clientId] = [{period, saldo, interes, pendiente, total, abono, aInt, aCap, debe, saldoFinal, estado}]
export function ledger(clients, payments, periods) {
  // kind 'desembolso' = more money lent: adds to capital from its period on, so that month's interest is on the new balance.
  const byKey = {}, lent = {}
  for (const p of payments) {
    const k = `${p.client_id}|${p.period}`
    const map = p.kind === 'desembolso' ? lent : byKey
    map[k] = (map[k] ?? 0) + Number(p.amount)
  }
  const rows = {}
  for (const c of clients) {
    rows[c.id] = []
    let capPaid = 0, capLent = 0, intGen = 0, intPaid = 0
    for (const period of periods) {
      capLent += lent[`${c.id}|${period}`] ?? 0
      if (c.active_from && period < c.active_from) continue
      const saldo = Number(c.capital) + capLent - capPaid
      const interes = interestOn(saldo, c.rate)
      const pendiente = intGen - intPaid
      const total = interes + pendiente
      const abono = byKey[`${c.id}|${period}`] // undefined = no payment registered
      const n = abono ?? 0
      const aInt = Math.min(n, total)
      const aCap = Math.min(Math.max(0, n - total), saldo)
      const debe = total - aInt
      const saldoFinal = saldo - aCap
      const estado = saldo === 0 && pendiente === 0 ? 'Pagado'
        : abono === undefined ? 'Sin registrar'
        : debe > 0 ? 'Debe interés'
        : aCap > 0 ? 'Abonó a capital' : 'Al día'
      rows[c.id].push({ period, saldo, interes, pendiente, total, abono, aInt, aCap, debe, saldoFinal, estado })
      capPaid += aCap; intGen += interes; intPaid += aInt
    }
  }
  return rows
}

export function liquidacion(rows, period, pct = MI_PARTE) {
  let generado = 0, cobrado = 0, capital = 0, recaudado = 0, pendiente = 0, saldo = 0
  for (const list of Object.values(rows)) {
    const r = list.find(x => x.period === period)
    if (!r) continue
    generado += r.interes; cobrado += r.aInt; capital += r.aCap
    recaudado += r.abono ?? 0; pendiente += r.debe; saldo += r.saldoFinal
  }
  const mi = Math.round(cobrado * pct)
  const yo = Math.round(mi / 2)
  return { generado, cobrado, capital, recaudado, pendiente, saldo, mi, socio: cobrado - mi, yo, tio: mi - yo }
}
