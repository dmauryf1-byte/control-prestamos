// Run: node --test test/   — checks the app math against the cached values of Control_Prestamos.xlsx
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ledger, liquidacion, periodOf, dueDate, periodRange, interestOn } from '../src/calc.js'

const fx = JSON.parse(readFileSync(new URL('./excel_fixture.json', import.meta.url), 'utf8'))
const rows = ledger(fx.clients, fx.payments, periodRange('2026-11', '2026-12'))

test('every Excel row matches (nov + dic 2026)', () => {
  for (const e of fx.expected) {
    const r = rows[e.client_id].find(x => x.period === e.period)
    for (const k of ['saldo', 'interes', 'pendiente', 'aInt', 'aCap', 'debe', 'saldoFinal', 'estado'])
      assert.equal(r[k], e[k], `${e.period} cliente ${e.client_id} ${k}`)
  }
})

test('liquidación nov matches Control!E4/G4/K4 and splits 70/15/15', () => {
  const l = liquidacion(rows, '2026-11')
  assert.equal(l.cobrado, fx.liq.cobrado)
  assert.equal(l.mi, fx.liq.mi)
  assert.equal(l.capital, fx.liq.capital)
  assert.equal(l.yo + l.tio, l.mi)
  assert.equal(l.socio + l.mi, l.cobrado)
})

test('periods: socio day 4', () => {
  assert.equal(periodOf('2026-11-29', 4), '2026-12')
  assert.equal(periodOf('2026-12-04', 4), '2026-12')
  assert.equal(periodOf('2026-12-05', 4), '2027-01')
  assert.equal(dueDate('2026-12', 30, 4), '2026-11-30')
  assert.equal(dueDate('2026-12', 4, 4), '2026-12-04')
  assert.equal(dueDate('2027-03', 30, 4), '2027-02-28')
})

test('periods: calendar months (tío, liquida a fin de mes)', () => {
  assert.equal(periodOf('2026-11-23', 31), '2026-11')
  assert.equal(periodOf('2026-11-30', 31), '2026-11')
  assert.equal(periodOf('2026-12-01', 31), '2026-12')
  assert.equal(dueDate('2026-11', 3, 31), '2026-11-03')
  assert.equal(dueDate('2027-02', 30, 31), '2027-02-28')
})

test('liquidación sin dividir: 30% mío, 70% socio', () => {
  const l = liquidacion(rows, '2026-11', 0.3)
  assert.equal(l.mi, fx.liq.mi)
  assert.equal(l.socio, fx.liq.cobrado - fx.liq.mi)
})

test('capital payment: next month interest is rate × new capital', () => {
  const c = { id: 1, capital: 2000000, rate: 0.1 }
  const r = ledger([c], [{ client_id: 1, period: '2026-12', amount: 300000 }], ['2026-12', '2027-01'])[1]
  assert.equal(r[0].aCap, 100000)
  assert.equal(r[0].saldoFinal, 1900000)
  assert.equal(r[1].interes, interestOn(r[0].saldoFinal, c.rate))
  assert.equal(r[1].interes, 190000)
})

test('desembolso adicional: interest from its period on the new balance (caso Angie)', () => {
  const c = { id: 1, capital: 2000000, rate: 0.1 }
  const r = ledger([c], [
    { client_id: 1, period: '2026-12', amount: 400000 },
    { client_id: 1, period: '2027-01', amount: 600000, kind: 'desembolso' },
  ], periodRange('2026-12', '2027-01'))[1]
  assert.deepEqual([r[0].interes, r[0].aInt, r[0].aCap, r[0].saldoFinal], [200000, 200000, 200000, 1800000])
  assert.deepEqual([r[1].saldo, r[1].interes, r[1].abono], [2400000, 240000, undefined])
  assert.equal(liquidacion({ 1: r }, '2027-01').recaudado, 0) // a disbursement is not money collected
})
