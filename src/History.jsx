import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { liquidacion } from './calc.js'
import { money, fmtDate } from './ui.jsx'

export default function History({ calc }) {
  const data = calc.periods.map(p => ({ name: fmtDate(p), ...liquidacion(calc.rows, p, calc.pct) }))
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Intereses mes a mes</h2>
        <span className="legend"><span><i style={{ background: 'var(--series-gen)' }} />Generado</span><span><i style={{ background: 'var(--series-cob)' }} />Cobrado</span></span>
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: 'var(--ink-2)' }} />
          <YAxis tickLine={false} axisLine={false} fontSize={12} width={48} tick={{ fill: 'var(--ink-2)' }} tickFormatter={v => v >= 1e6 ? `${(v / 1e6).toLocaleString('es-CO')}M` : `${v / 1000}k`} />
          <Tooltip cursor={{ fill: 'rgba(20,33,61,.05)' }} formatter={(v, n) => [money(v), n]} contentStyle={{ borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }} />
          <Bar dataKey="generado" name="Generado" fill="var(--series-gen)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="cobrado" name="Cobrado" fill="var(--series-cob)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </section>
  )
}
