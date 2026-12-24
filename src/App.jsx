import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import { ledger, liquidacion, periodOf, periodRange, liqDate, dueDate, addMonths, interestOn } from './calc.js'
import { money, today, fmtDate, fmtDay, fmtLong, daysBetween, initials, Icon, GoogleMark, Estado, estadoVisible } from './ui.jsx'
// Chart library is big: load it after the rest of the page.
const History = lazy(() => import('./History.jsx'))

const IDLE_KEY = 'lastActive', IDLE_MS = 45 * 60e3

export default function App() {
  const [session, setSession] = useState(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  if (session === undefined) return <div className="loading">Cargando…</div>
  return session ? <Main session={session} /> : <Login />
}

/* ---------------- Login ---------------- */

function Login() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [msg, setMsg] = useState(null), [busy, setBusy] = useState(false)
  useEffect(() => localStorage.removeItem(IDLE_KEY), []) // a fresh login starts a fresh idle clock
  async function submit(e, signUp) {
    e.preventDefault(); setBusy(true); setMsg(null)
    const { error } = signUp
      ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setMsg({ bad: true, text: error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message })
    else if (signUp) setMsg({ text: 'Cuenta creada. Abre el correo de confirmación y vuelve a entrar.' })
  }
  return (
    <div className="login">
      <section className="login-brand">
        <div className="brand-mark">CP</div>
        <h1>Control de Préstamos</h1>
        <p>Cobros, abonos y la liquidación con tu socio, calculados al peso.</p>
        <div className="login-split" aria-hidden="true">
          <div className="split-bar">
            <span style={{ flex: 70 }} className="s1" /><span style={{ flex: 30 }} className="s2" />
          </div>
          <div className="split-legend"><span><i className="s1" />Socio</span><span><i className="s2" />Tu parte</span></div>
        </div>
      </section>
      <section className="login-form">
        <form onSubmit={e => submit(e, false)}>
          <h2>Entrar</h2>
          <button type="button" className="btn google" onClick={() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })}>
            <GoogleMark /> Continuar con Google
          </button>
          <div className="divider"><span>o con tu correo</span></div>
          <label className="field">Correo<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
          <label className="field">Contraseña<input type="password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></label>
          <button className="btn primary block" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <button type="button" className="btn ghost block" disabled={busy} onClick={e => submit(e, true)}>Crear cuenta con este correo</button>
          {msg && <p className={`notice ${msg.bad ? 'bad' : ''}`} role="alert">{msg.text}</p>}
        </form>
      </section>
    </div>
  )
}

/* ---------------- Shell ---------------- */

const TABS = [['dashboard', 'Resumen', 'home'], ['clientes', 'Clientes', 'users'], ['liquidacion', 'Liquidaciones', 'split']]

function Main({ session }) {
  const [db, setDb] = useState(null), [error, setError] = useState('')
  const [tab, setTab] = useState('dashboard')
  const [payFor, setPayFor] = useState(null)
  const [lendFor, setLendFor] = useState(null)
  const [clientView, setClientView] = useState(null)
  const [toast, setToast] = useState('')
  const me = session.user.email.toLowerCase()
  // Account being viewed: always starts on your own (so a payment never lands in another account by accident).
  const [owner, setOwner] = useState(me)
  const [admin, setAdmin] = useState(null) // null = not admin, else list of account owners
  const [names, setNames] = useState({}) // email -> display name (RLS: own row, or all for admin)
  const nameOf = e => names[e] || e

  // full = also re-check access; after a save we only refetch the data (RLS still guards every query).
  async function load(view = owner, full = true) {
    if (full) {
      const a = await supabase.from('allowed_users').select().eq('email', me).maybeSingle()
      if (a.error) return setError(a.error.message)
      if (!a.data) return setError(`El correo ${session.user.email} no tiene acceso a esta aplicación.`)
      const n = await supabase.from('allowed_users').select('email, name')
      setNames(Object.fromEntries((n.data ?? []).filter(x => x.name).map(x => [x.email, x.name])))
      if (a.data.is_admin) {
        const all = await supabase.from('settings').select('owner').order('owner')
        setAdmin(all.data?.map(x => x.owner) ?? [me])
        if (!all.data?.some(x => x.owner === view)) view = me
      } else view = me
      if (view !== owner) setOwner(view)
    }
    const [s, c, p, l] = await Promise.all([
      supabase.from('settings').select().eq('owner', view).maybeSingle(),
      supabase.from('clients').select().eq('owner', view).order('name'),
      supabase.from('payments').select().eq('owner', view).order('paid_on'),
      supabase.from('liquidaciones').select().eq('owner', view),
    ])
    const err = [s, c, p, l].find(r => r.error)?.error
    if (err) return setError(err.message)
    if (!s.data) return setError('Esta cuenta no tiene ajustes iniciales. Pide que la configuren.')
    setDb({ settings: s.data, clients: c.data, payments: p.data, liqs: l.data })
  }
  useEffect(() => { load() }, [])
  // Sign out after 45 min without activity. Kept in localStorage so it also counts while the tab or laptop was closed.
  useEffect(() => {
    const last = () => +localStorage.getItem(IDLE_KEY) || Date.now()
    const check = () => Date.now() - last() > IDLE_MS && supabase.auth.signOut()
    const touch = () => { if (check()) return; if (Date.now() - last() > 15e3 || !localStorage.getItem(IDLE_KEY)) localStorage.setItem(IDLE_KEY, Date.now()) }
    touch()
    const evs = ['pointerdown', 'keydown', 'scroll', 'mousemove', 'touchstart']
    evs.forEach(e => addEventListener(e, touch, { passive: true }))
    const t = setInterval(check, 30e3)
    return () => { clearInterval(t); evs.forEach(e => removeEventListener(e, touch)) }
  }, [])
  function switchOwner(o) {
    setDb(null); setOwner(o); setTab('dashboard'); setClientView(null); load(o)
  }
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t) } }, [toast])

  const calc = useMemo(() => {
    if (!db) return null
    const socioDay = db.settings.socio_day
    const current = periodOf(today(), socioDay)
    const start = db.settings.start_period
    const last = [current, start, ...db.payments.map(p => p.period)].sort().at(-1)
    const periods = periodRange(start, last)
    const pct = Number(db.settings.mi_parte), split = db.settings.split_tio
    return { socioDay, pct, split, current: current < start ? start : current, periods, rows: ledger(db.clients, db.payments, periods) }
  }, [db])

  if (error) return (
    <div className="loading"><div className="panel narrow"><h2>Sin acceso</h2><p className="muted">{error}</p>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button></div></div>
  )
  if (!calc) return <div className="loading">Cargando tus préstamos…</div>

  const accountPicker = cls => admin && (
    <label className={cls}>Cuenta (administrador)
      <select value={owner} onChange={e => switchOwner(e.target.value)}>
        {admin.map(o => <option key={o} value={o}>{o === me ? `${nameOf(me)} (yo)` : nameOf(o)}</option>)}
      </select>
    </label>)
  const go = t => { setTab(t); setClientView(null); window.scrollTo(0, 0) }
  const ctx = { db, calc, owner, reload: () => load(owner, false), notify: setToast, openPay: setPayFor, openLend: setLendFor, openClient: id => { setClientView(id); setTab('clientes'); window.scrollTo(0, 0) } }
  return (
    <div className="shell">
      <aside className="rail">
        <div className="rail-brand"><div className="brand-mark small">CP</div><span>Control de<br />Préstamos</span></div>
        <nav>
          {TABS.map(([k, t, ic]) => (
            <button key={k} className={tab === k ? 'active' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>
              <Icon name={ic} /><span>{t}</span>
            </button>))}
        </nav>
        <button className="btn accent rail-pay" onClick={() => setPayFor('new')}><Icon name="plus" />Registrar pago</button>
        {accountPicker('rail-admin')}
        <div className="rail-user">
          <span className="avatar">{initials(names[me] || session.user.user_metadata?.full_name || session.user.email)}</span>
          <span className="rail-email" title={session.user.email}>{nameOf(me)}</span>
          <button className="icon-btn" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={() => supabase.auth.signOut()}><Icon name="out" /></button>
        </div>
      </aside>
      <main className="content">
        {accountPicker('rail-admin top-admin')}
        {owner !== me && <div className="admin-banner"><Icon name="alert" />Estás viendo la cuenta de <b>{nameOf(owner)}</b> como administrador. Lo que registres queda en esa cuenta.
          <button className="btn small" onClick={() => switchOwner(me)}>Volver a mi cuenta</button></div>}
        {tab === 'dashboard' && <Dashboard {...ctx} />}
        {tab === 'clientes' && (clientView ? <ClientDetail {...ctx} id={clientView} back={() => setClientView(null)} /> : <Clients {...ctx} />)}
        {tab === 'liquidacion' && <Liquidaciones {...ctx} />}
      </main>
      <button className="fab" aria-label="Registrar pago" onClick={() => setPayFor('new')}><Icon name="plus" size={24} /></button>
      {payFor && <PaymentModal {...ctx} clientId={payFor === 'new' ? null : payFor} close={() => setPayFor(null)} />}
      {lendFor && <PaymentModal {...ctx} clientId={lendFor} lend close={() => setLendFor(null)} />}
      {toast && <div className="toast" role="status"><Icon name="check" />{toast}</div>}
    </div>
  )
}

function PeriodSelect({ calc, value, onChange }) {
  return (
    <select className="select" value={value} onChange={e => onChange(e.target.value)} aria-label="Liquidación">
      {calc.periods.slice().reverse().map(p => <option key={p} value={p}>Liquidación del {fmtDate(liqDate(p, calc.socioDay))}</option>)}
    </select>
  )
}

/* ---------------- Dashboard ---------------- */

const pctTxt = x => `${Math.round(x * 1000) / 10}%`
// Who gets the collected interest: socio + my share (split in half with the tío when enabled).
function Shares({ l, calc }) {
  return calc.split ? <>
    <div><dt><i className="s1" />Socio {pctTxt(1 - calc.pct)}</dt><dd>{money(l.socio)}</dd></div>
    <div><dt><i className="s2" />Tu parte {pctTxt(calc.pct / 2)}</dt><dd className="ok-text">{money(l.yo)}</dd></div>
    <div><dt><i className="s3" />Tu tío {pctTxt(calc.pct / 2)}</dt><dd>{money(l.tio)}</dd></div>
  </> : <>
    <div><dt><i className="s1" />Socio {pctTxt(1 - calc.pct)}</dt><dd>{money(l.socio)}</dd></div>
    <div><dt><i className="s2" />Tu parte {pctTxt(calc.pct)}</dt><dd className="ok-text">{money(l.mi)}</dd></div>
  </>
}

function cobrosDe(db, calc, period) {
  return db.clients
    .map(c => ({ c, r: calc.rows[c.id].find(x => x.period === period), due: dueDate(period, c.pay_day, calc.socioDay) }))
    .filter(x => x.r && !(x.r.estado === 'Pagado'))
    .sort((a, b) => a.due.localeCompare(b.due) || a.c.name.localeCompare(b.c.name))
}

function Dashboard({ db, calc, openPay, openClient }) {
  const [period, setPeriod] = useState(calc.current)
  const t = today()
  const l = liquidacion(calc.rows, period, calc.pct)
  const cobros = cobrosDe(db, calc, period)
  const esperado = cobros.reduce((s, x) => s + x.r.total, 0)
  const end = liqDate(period, calc.socioDay)
  const left = daysBetween(t, end)
  const pct = esperado ? Math.min(100, Math.round((l.cobrado / esperado) * 100)) : 0
  const miTotal = Math.round(esperado * calc.pct), miProy = calc.split ? Math.round(miTotal / 2) : miTotal

  return (
    <>
      <header className="page-head">
        <div><h1>Resumen</h1><p className="muted">Hoy es {fmtLong(t)}</p></div>
        <PeriodSelect calc={calc} value={period} onChange={setPeriod} />
      </header>

      <section className="hero" aria-label="Liquidación del periodo">
        <div className="hero-top">
          <div>
            <p className="hero-kicker">Cobrado para la liquidación del {fmtLong(end)}</p>
            <p className="hero-number">{money(l.cobrado)}</p>
            <p className="hero-sub">de {money(esperado)} en intereses por cobrar</p>
          </div>
          <div className="hero-countdown">
            <b>{left > 0 ? left : left === 0 ? 'Hoy' : 'Cerrada'}</b>
            <span>{left > 0 ? (left === 1 ? 'día para liquidar' : 'días para liquidar') : left === 0 ? 'toca enviarle al socio' : `hace ${-left} días`}</span>
          </div>
        </div>
        <div className="progress" role="img" aria-label={`${pct}% cobrado`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="progress-legend"><span>{pct}% cobrado</span><span>Falta {money(l.pendiente)}</span></div>

        <div className="hero-split">
          <div className="split-bar" role="img" aria-label="Reparto del interés cobrado">
            {l.cobrado > 0
              ? <><span className="s1" style={{ flex: l.socio }} />{calc.split ? <><span className="s2" style={{ flex: l.yo }} /><span className="s3" style={{ flex: l.tio }} /></> : <span className="s2" style={{ flex: l.mi }} />}</>
              : <span className="empty" style={{ flex: 1 }} />}
          </div>
          <dl className="split-figures">
            <Shares l={l} calc={calc} />
            <div className="send"><dt>Enviar al socio</dt><dd>{money(l.recaudado)}</dd></div>
          </dl>
          <p className="hero-note">Si todos pagan a tiempo, tu parte será {money(miProy)}.{l.capital > 0 && ` Incluye ${money(l.capital)} en abonos a capital.`}</p>
        </div>
      </section>

      <CycleStrip cobros={cobros} period={period} calc={calc} openClient={openClient} />

      <div className="grid-main">
        <section className="panel">
          <div className="panel-head"><h2>Cobros de este periodo</h2><span className="muted">{cobros.length} clientes</span></div>
          <div className="table-wrap">
            <table className="table fit cobros">
              <thead><tr><th>Cliente</th><th>Fecha</th><th className="num">A pagar</th><th className="num">Abonado</th><th>Estado</th><th><span className="sr">Acción</span></th></tr></thead>
              <tbody>
                {cobros.map(({ c, r, due }) => {
                  const est = estadoVisible(r, due, t)
                  return (
                    <tr key={c.id} className={est === 'Vencido' ? 'row-late' : ''}>
                      <td><button className="client-link" onClick={() => openClient(c.id)}><span className="avatar sm">{initials(c.name)}</span>{c.name}</button></td>
                      <td>{fmtDay(due)}</td>
                      <td className="num">{money(r.total)}</td>
                      <td className="num">{r.abono === undefined ? <span className="muted">—</span> : money(r.abono)}</td>
                      <td><Estado estado={est} /></td>
                      <td className="right">{r.debe > 0 && <button className="btn small" aria-label={`Registrar pago de ${c.name}`} onClick={() => openPay(c.id)}><Icon name="plus" size={14} /><span className="lbl">Registrar</span></button>}</td>
                    </tr>
                  )
                })}
                {!cobros.length && <tr><td colSpan="6" className="empty-row">No hay cobros en este periodo. Agrega un cliente para empezar.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <Cartera db={db} calc={calc} period={period} openClient={openClient} />
      </div>

      <NuevoCapital db={db} calc={calc} period={period} openClient={openClient} />

      <Suspense fallback={<section className="panel" style={{ minHeight: 300 }} />}><History calc={calc} /></Suspense>
    </>
  )
}

function CycleStrip({ cobros, period, calc, openClient }) {
  const start = addDays(liqDate(addMonths(period, -1), calc.socioDay), 1)
  const end = liqDate(period, calc.socioDay)
  const span = daysBetween(start, end) || 1
  const t = today()
  const groups = Object.entries(cobros.reduce((g, x) => ((g[x.due] ??= []).push(x), g), {})).sort(([a], [b]) => a.localeCompare(b))
  const todayPos = Math.min(100, Math.max(0, (daysBetween(start, t) / span) * 100))
  const inCycle = t >= start && t <= end
  return (
    <section className="panel strip" aria-label="Calendario de cobro">
      <div className="panel-head"><h2>Calendario de cobro</h2><span className="muted">{fmtDay(start)} al {fmtDay(end)}</span></div>
      <div className="strip-track">
        <div className="strip-line" />
        {inCycle && <div className="strip-today" style={{ left: `${todayPos}%` }}><span>Hoy</span></div>}
        {groups.map(([due, list]) => {
          const pos = (daysBetween(start, due) / span) * 100
          const align = pos > 80 ? 'end' : pos < 12 ? 'start' : 'mid'
          return (
            <div key={due} className={`strip-group ${align}`} style={{ left: `${pos}%` }}>
              <span className="strip-pin" />
              <b>{fmtDay(due)}</b>
              <ul>
                {list.map(({ c, r }) => {
                  const est = estadoVisible(r, due, t)
                  return <li key={c.id}><button onClick={() => openClient(c.id)} className={`dot-${est === 'Vencido' || est === 'Debe interés' ? 'bad' : r.debe === 0 ? 'ok' : 'wait'}`}>{c.name.split(' ')[0]}</button></li>
                })}
              </ul>
            </div>
          )
        })}
        <div className="strip-end" style={{ left: '100%' }}><span>Liquidación</span></div>
      </div>
      <p className="strip-key"><span className="dot-ok">Pagó</span><span className="dot-wait">Pendiente</span><span className="dot-bad">Vencido o debe</span></p>
    </section>
  )
}
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)

// Clients that paid capital this period: old capital → new capital, and the interest it now generates.
function NuevoCapital({ db, calc, period, openClient }) {
  const items = db.clients
    .map(c => ({ c, r: calc.rows[c.id].find(x => x.period === period) }))
    .filter(x => x.r?.aCap > 0)
  return (
    <section className="panel">
      <div className="panel-head"><h2>Nuevo capital</h2><span className="muted">{money(items.reduce((s, x) => s + x.r.aCap, 0))} abonados a capital</span></div>
      <p className="muted">El interés de cada mes es su porcentaje (10%) sobre el capital que se debe. Cuando abonan a capital, el interés siguiente se calcula sobre el nuevo capital.</p>
      {items.length ? (
        <ul className="pay-list">{items.map(({ c, r }) => (
          <li key={c.id}>
            <div>
              <button className="client-link" onClick={() => openClient(c.id)}><b>{c.name}</b></button>
              <span className="muted">Capital {money(r.saldo)} − abono {money(r.aCap)} = <b>{money(r.saldoFinal)}</b></span>
              <span className="muted">Interés: antes {money(r.interes)} → ahora <b className="ok-text">{money(interestOn(r.saldoFinal, c.rate))}</b> al mes</span>
            </div>
          </li>))}
        </ul>) : <p className="empty-row">Nadie ha abonado a capital en este periodo.</p>}
    </section>
  )
}

function Cartera({ db, calc, period, openClient }) {
  const items = db.clients
    .map(c => ({ c, saldo: calc.rows[c.id].find(x => x.period === period)?.saldoFinal ?? Number(c.capital) }))
    .filter(x => x.saldo > 0).sort((a, b) => b.saldo - a.saldo)
  const total = items.reduce((s, x) => s + x.saldo, 0)
  const max = items[0]?.saldo || 1
  return (
    <section className="panel">
      <div className="panel-head"><h2>Cartera</h2><span className="muted">{money(total)}</span></div>
      <ul className="bars">
        {items.map(({ c, saldo }) => (
          <li key={c.id}>
            <button onClick={() => openClient(c.id)} title={`${c.name}: ${money(saldo)}`}>
              <span className="bar-label">{c.name}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(saldo / max) * 100}%` }} /></span>
              <span className="bar-value">{money(saldo)}</span>
            </button>
          </li>))}
      </ul>
    </section>
  )
}

/* ---------------- Clientes ---------------- */

function Clients({ db, calc, openClient }) {
  const [q, setQ] = useState('')
  const t = today()
  const list = db.clients.filter(c => c.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <header className="page-head">
        <div><h1>Clientes</h1><p className="muted">{db.clients.length} préstamos activos</p></div>
        <button className="btn primary" onClick={() => openClient('new')}><Icon name="plus" />Nuevo cliente</button>
      </header>
      <section className="panel">
        <label className="search"><Icon name="search" /><input placeholder="Buscar cliente" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar cliente" /></label>
        <div className="table-wrap">
          <table className="table fit cli">
            <thead><tr><th>Cliente</th><th>Paga el</th><th className="num">Interés</th><th className="num">Saldo</th><th className="num">Debe</th><th>Estado</th></tr></thead>
            <tbody>
              {list.map(c => {
                const r = calc.rows[c.id].find(x => x.period === calc.current) ?? calc.rows[c.id].at(-1)
                const due = dueDate(calc.current, c.pay_day, calc.socioDay)
                return (
                  <tr key={c.id} className="clickable" onClick={() => openClient(c.id)}>
                    <td><button className="client-link" onClick={e => { e.stopPropagation(); openClient(c.id) }}><span className="avatar sm">{initials(c.name)}</span>
                      <span>{c.name}{c.verified && <span className="verified" title="Verificado"><Icon name="check" size={12} /></span>}</span></button></td>
                    <td>Día {c.pay_day}</td>
                    <td className="num">{Math.round(c.rate * 100)}%</td>
                    <td className="num">{money(r ? r.saldoFinal : Number(c.capital))}</td>
                    <td className="num">{r?.debe ? money(r.debe) : <span className="muted">—</span>}</td>
                    <td>{r ? <Estado estado={estadoVisible(r, due, t)} /> : <span className="muted">Empieza {c.active_from}</span>}</td>
                  </tr>)
              })}
              {!list.length && <tr><td colSpan="6" className="empty-row">{q ? `Ningún cliente coincide con "${q}".` : 'Aún no tienes clientes. Crea el primero con "Nuevo cliente".'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

function ClientDetail({ db, calc, owner, id, back, reload, openPay, openLend, notify }) {
  const c = db.clients.find(x => x.id === id)
  const [edit, setEdit] = useState(id === 'new')
  if (edit) return <ClientForm client={c} owner={owner} socioStart={db.settings.start_period}
    done={async msg => { await reload(); notify(msg); id === 'new' ? back() : setEdit(false) }}
    deleted={async () => { await reload(); notify('Cliente eliminado'); back() }}
    cancel={() => id === 'new' ? back() : setEdit(false)} />
  if (!c) return null
  const rows = calc.rows[c.id]
  const last = rows.at(-1)
  const pays = db.payments.filter(p => p.client_id === c.id).slice().reverse()
  const pagados = rows.reduce((s, r) => s + r.aInt, 0)
  async function del(p) {
    const what = p.kind === 'desembolso' ? 'el desembolso' : 'el pago'
    if (!confirm(`¿Borrar ${what} de ${money(Number(p.amount))} del ${fmtDate(p.paid_on)}? Los cálculos se rehacen sin él.`)) return
    const { error } = await supabase.from('payments').delete().eq('id', p.id)
    if (error) return alert(error.message)
    await reload(); notify(p.kind === 'desembolso' ? 'Desembolso borrado' : 'Pago borrado')
  }
  return (
    <>
      <button className="btn ghost back" onClick={back}><Icon name="back" />Clientes</button>
      <header className="page-head client-head">
        <div className="client-title">
          <span className="avatar lg">{initials(c.name)}</span>
          <div>
            <h1>{c.name}</h1>
            <p className="muted">Paga el día {c.pay_day} · {Math.round(c.rate * 100)}% mensual · {c.verified ? 'Verificado' : 'Sin verificar'}</p>
          </div>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEdit(true)}><Icon name="edit" />Editar</button>
          <button className="btn" onClick={() => openLend(c.id)}><Icon name="plus" />Desembolso</button>
          <button className="btn primary" onClick={() => openPay(c.id)}><Icon name="plus" />Registrar pago</button>
        </div>
      </header>

      <dl className="stats">
        <div><dt>Préstamo inicial</dt><dd>{money(Number(c.capital))}</dd></div>
        <div><dt>Saldo de capital</dt><dd>{money(last?.saldoFinal ?? Number(c.capital))}</dd></div>
        <div><dt>Intereses pagados</dt><dd className="ok-text">{money(pagados)}</dd></div>
        <div><dt>Interés pendiente</dt><dd className={last?.debe ? 'bad-text' : ''}>{money(last?.debe ?? 0)}</dd></div>
      </dl>
      <p className="notice next-int">Sobre el capital de <b>{money(last?.saldoFinal ?? Number(c.capital))}</b>, el interés del próximo mes es <b>{money(interestOn(last?.saldoFinal ?? Number(c.capital), c.rate))}</b> ({pctTxt(Number(c.rate))}). Si abona a capital, baja.</p>

      {(c.cedula || c.phone || c.address || c.notes) && (
        <section className="panel facts">
          {c.cedula && <div><span>Cédula</span><b>{c.cedula}</b></div>}
          {c.phone && <div><span>Teléfono</span><b><a href={`tel:${c.phone}`}>{c.phone}</a></b></div>}
          {c.address && <div><span>Dirección</span><b>{c.address}</b></div>}
          {c.notes && <div className="wide"><span>Observaciones</span><b>{c.notes}</b></div>}
        </section>)}

      <section className="panel">
        <div className="panel-head"><h2>Mes a mes</h2></div>
        <div className="table-wrap">
          <table className="table dense">
            <thead><tr><th>Liquidación</th><th className="num">Saldo inicial</th><th className="num">Interés</th><th className="num">Pendiente ant.</th><th className="num">Abono</th><th className="num">A interés</th><th className="num">A capital</th><th className="num">Debe</th><th className="num">Saldo final</th><th>Estado</th></tr></thead>
            <tbody>{rows.slice().reverse().map(r => (
              <tr key={r.period}>
                <td>{fmtDate(r.period)}</td><td className="num">{money(r.saldo)}</td><td className="num">{money(r.interes)}</td><td className="num">{money(r.pendiente)}</td>
                <td className="num">{r.abono === undefined ? <span className="muted">—</span> : money(r.abono)}</td><td className="num">{money(r.aInt)}</td><td className="num">{money(r.aCap)}</td>
                <td className="num">{money(r.debe)}</td><td className="num">{money(r.saldoFinal)}</td><td><Estado estado={r.estado} /></td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Pagos y desembolsos</h2><span className="muted">{pays.length}</span></div>
        {pays.length ? (
          <ul className="pay-list">{pays.map(p => (
            <li key={p.id}>
              <div><b>{p.kind === 'desembolso' ? `Desembolso +${money(Number(p.amount))}` : money(Number(p.amount))}</b><span className="muted">{fmtDate(p.paid_on)} · liquidación de {fmtDate(p.period)}{p.note ? ` · ${p.note}` : ''}</span></div>
              <button className="icon-btn danger" aria-label="Borrar" title="Borrar" onClick={() => del(p)}><Icon name="x" /></button>
            </li>))}
          </ul>) : <p className="empty-row">Todavía no hay pagos. Usa "Registrar pago" cuando {c.name.split(' ')[0]} te pague.</p>}
      </section>
    </>
  )
}

function ClientForm({ client, owner, socioStart, done, deleted, cancel }) {
  const [f, setF] = useState(client ? { ...client, rate: client.rate * 100 } : { name: '', capital: '', rate: 10, pay_day: '', active_from: '', cedula: '', phone: '', address: '', notes: '', verified: false })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  async function save(e) {
    e.preventDefault(); setBusy(true)
    const row = {
      name: f.name.trim(), capital: Number(f.capital), rate: Number(f.rate) / 100, pay_day: Number(f.pay_day),
      active_from: f.active_from || null, cedula: f.cedula || null, phone: f.phone || null, address: f.address || null, notes: f.notes || null, verified: f.verified,
    }
    const { error } = client ? await supabase.from('clients').update(row).eq('id', client.id) : await supabase.from('clients').insert({ ...row, owner })
    setBusy(false)
    error ? setErr(error.message) : done(client ? 'Cambios guardados' : 'Cliente creado')
  }
  async function remove() {
    if (!confirm(`¿Eliminar a ${client.name} y todos sus pagos? Esto no se puede deshacer.`)) return
    const { error } = await supabase.from('clients').delete().eq('id', client.id)
    error ? setErr(error.message) : deleted()
  }
  return (
    <>
      <button className="btn ghost back" onClick={cancel}><Icon name="back" />Volver</button>
      <form className="panel form" onSubmit={save}>
        <h1>{client ? `Editar a ${client.name}` : 'Nuevo cliente'}</h1>
        <fieldset>
          <legend>Préstamo</legend>
          <label className="field">Nombre completo<input required value={f.name} onChange={set('name')} /></label>
          <div className="form-grid">
            <label className="field">Valor prestado<input required type="number" inputMode="numeric" min="0" step="1" value={f.capital} onChange={set('capital')} /></label>
            <label className="field">Interés mensual (%)<input required type="number" inputMode="decimal" min="0" max="99" step="0.1" value={f.rate} onChange={set('rate')} /></label>
            <label className="field">Día de pago<input required type="number" inputMode="numeric" min="1" max="31" value={f.pay_day} onChange={set('pay_day')} /></label>
            <label className="field">Empieza en la liquidación de<input type="month" min={socioStart} value={f.active_from ?? ''} onChange={set('active_from')} /><small>Déjalo vacío si ya está activo.</small></label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Datos del cliente</legend>
          <div className="form-grid">
            <label className="field">Cédula<input inputMode="numeric" value={f.cedula ?? ''} onChange={set('cedula')} /></label>
            <label className="field">Teléfono<input type="tel" value={f.phone ?? ''} onChange={set('phone')} /></label>
          </div>
          <label className="field">Dirección<input value={f.address ?? ''} onChange={set('address')} /></label>
          <label className="field">Observaciones<textarea rows="2" value={f.notes ?? ''} onChange={set('notes')} /></label>
          <label className="check"><input type="checkbox" checked={f.verified} onChange={set('verified')} />Revisé su documento y sus datos</label>
        </fieldset>
        {client && <p className="notice">Si cambias el valor prestado o el interés, se recalcula todo su historial, igual que en el Excel. Si le prestas más dinero, no cambies el valor prestado: usa "Desembolso" en su ficha.</p>}
        {err && <p className="notice bad" role="alert">{err}</p>}
        <div className="form-actions">
          {client ? <button type="button" className="btn danger" onClick={remove}>Eliminar cliente</button> : <span />}
          <div className="row"><button type="button" className="btn" onClick={cancel}>Cancelar</button><button className="btn primary" disabled={busy}>{client ? 'Guardar cambios' : 'Crear cliente'}</button></div>
        </div>
      </form>
    </>
  )
}

/* ---------------- Pago ---------------- */

function PaymentModal({ db, calc, owner, clientId, lend, close, reload, notify }) {
  const [cid, setCid] = useState(clientId ?? db.clients[0]?.id ?? '')
  const [amount, setAmount] = useState(''), [date, setDate] = useState(today()), [note, setNote] = useState('')
  const [period, setPeriod] = useState(periodOf(today(), calc.socioDay))
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const client = db.clients.find(c => c.id === Number(cid))
  useEffect(() => { const k = e => e.key === 'Escape' && close(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [close])

  // Live preview: recompute the ledger as if this payment were already saved.
  const preview = useMemo(() => {
    if (!client) return null
    const periods = calc.periods.includes(period) ? calc.periods : periodRange(calc.periods[0], period > calc.periods.at(-1) ? period : calc.periods.at(-1))
    const before = ledger([client], db.payments, periods)[client.id].find(r => r.period === period)
    const after = ledger([client], [...db.payments, { client_id: client.id, period, amount: Number(amount) || 0, kind: lend ? 'desembolso' : 'pago' }], periods)[client.id].find(r => r.period === period)
    return before && after ? { before, after, aInt: after.aInt - before.aInt, aCap: after.aCap - before.aCap } : null
  }, [client, period, amount, db, calc])

  async function save(e) {
    e.preventDefault(); setBusy(true)
    const { error } = await supabase.from('payments').insert({ owner, client_id: client.id, amount: Number(amount), paid_on: date, period, note: note || null, kind: lend ? 'desembolso' : 'pago' })
    setBusy(false)
    if (error) return setErr(error.message)
    await reload(); notify(`${lend ? 'Desembolso' : 'Pago'} de ${money(Number(amount))} registrado`); close()
  }
  const periodOptions = [...new Set([...calc.periods, periodOf(date, calc.socioDay)])].sort()
  const n = Number(amount) || 0
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && close()}>
      <form className="modal" onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="pay-title">
        <div className="modal-head"><h2 id="pay-title">{lend ? 'Desembolso adicional' : 'Registrar pago'}</h2><button type="button" className="icon-btn" aria-label="Cerrar" onClick={close}><Icon name="x" /></button></div>
        <label className="field">Cliente<select className="select" value={cid} onChange={e => setCid(e.target.value)}>{db.clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field amount">{lend ? 'Valor prestado adicional' : 'Valor recibido'}{n > 0 && <b className="amount-echo">{money(n)}</b>}
          <span className="amount-input"><span>$</span><input required autoFocus type="number" inputMode="numeric" min="1" step="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" /></span>
        </label>
        {!lend && preview?.before.debe > 0 && (
          <div className="quick">
            <button type="button" className="chip-btn" onClick={() => setAmount(String(preview.before.debe))}>Interés pendiente · {money(preview.before.debe)}</button>
            <button type="button" className="chip-btn" onClick={() => setAmount(String(preview.before.debe + preview.before.saldo))}>Pagar todo · {money(preview.before.debe + preview.before.saldo)}</button>
          </div>)}
        <div className="form-grid">
          <label className="field">{lend ? 'Fecha del desembolso' : 'Fecha del pago'}<input required type="date" value={date} onChange={e => { setDate(e.target.value); setPeriod(periodOf(e.target.value, calc.socioDay)) }} /></label>
          <label className="field">{lend ? 'Cobra interés desde la liquidación del' : 'Entra en la liquidación del'}
            <select className="select" value={period} onChange={e => setPeriod(e.target.value)}>{periodOptions.map(p => <option key={p} value={p}>{fmtDate(liqDate(p, calc.socioDay))}</option>)}</select>
          </label>
        </div>
        <label className="field">Nota (opcional)<input value={note} onChange={e => setNote(e.target.value)} placeholder="Ej. transferencia Nequi" /></label>
        {lend && preview && n > 0 && (
          <div className="preview"><dl>
            <div><dt>Nuevo saldo de capital</dt><dd>{money(preview.after.saldo)}</dd></div>
            <div><dt>Interés de esa liquidación</dt><dd>{money(preview.after.interes)}</dd></div>
          </dl></div>)}
        {!lend && preview && n > 0 && (
          <div className="preview">
            <div className="split-bar thin">
              {preview.aInt > 0 && <span className="int" style={{ flex: preview.aInt }} />}
              {preview.aCap > 0 && <span className="cap" style={{ flex: preview.aCap }} />}
            </div>
            <dl>
              <div><dt><i className="int" />Va a interés</dt><dd>{money(preview.aInt)}</dd></div>
              <div><dt><i className="cap" />Va a capital</dt><dd>{money(preview.aCap)}</dd></div>
              <div><dt>Queda debiendo interés</dt><dd className={preview.after.debe ? 'bad-text' : ''}>{money(preview.after.debe)}</dd></div>
              <div><dt>Nuevo saldo de capital</dt><dd>{money(preview.after.saldoFinal)}</dd></div>
            </dl>
            {n > preview.aInt + preview.aCap && <p className="notice bad">El pago supera lo que debe. Sobran {money(n - preview.aInt - preview.aCap)} que no se aplican, igual que en el Excel.</p>}
          </div>)}
        {err && <p className="notice bad" role="alert">{err}</p>}
        <div className="modal-actions"><button type="button" className="btn" onClick={close}>Cancelar</button><button className="btn primary" disabled={busy || !client}>{busy ? 'Guardando…' : lend ? 'Registrar desembolso' : 'Registrar pago'}</button></div>
      </form>
    </div>
  )
}

/* ---------------- Liquidaciones ---------------- */

function Liquidaciones({ db, calc, owner, reload, notify }) {
  const [day, setDay] = useState(db.settings.socio_day)
  const liqs = Object.fromEntries(db.liqs.map(l => [l.period, l]))
  async function mark(period, field, value) {
    const { error } = await supabase.from('liquidaciones').upsert({ ...liqs[period], owner, period, [field]: value || null }, { onConflict: 'owner,period' })
    if (error) return alert(error.message)
    await reload(); notify(value ? 'Fecha guardada' : 'Fecha quitada')
  }
  async function saveDay() {
    const { error } = await supabase.from('settings').update({ socio_day: Number(day) }).eq('owner', owner)
    if (error) return alert(error.message)
    await reload(); notify(`Ahora liquidas con el socio el día ${day}`)
  }
  function exportCsv() {
    const lines = [['Liquidación', 'Cliente', 'Saldo inicial', 'Interés mes', 'Pendiente anterior', 'Total a pagar', 'Abono', 'Va a interés', 'Va a capital', 'Queda debiendo', 'Saldo final', 'Estado']]
    for (const c of db.clients) for (const r of calc.rows[c.id])
      lines.push([r.period, c.name, r.saldo, r.interes, r.pendiente, r.total, r.abono ?? '', r.aInt, r.aCap, r.debe, r.saldoFinal, r.estado])
    const csv = '﻿' + lines.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `prestamos_${today()}.csv`; a.click()
  }
  return (
    <>
      <header className="page-head">
        <div><h1>Liquidaciones</h1><p className="muted">Lo que le envías al socio y lo que te devuelve, mes a mes.</p></div>
        <button className="btn" onClick={exportCsv}><Icon name="download" />Descargar Excel</button>
      </header>
      <div className="liq-list">
        {calc.periods.slice().reverse().map(p => {
          const l = liquidacion(calc.rows, p, calc.pct), q = liqs[p] ?? {}
          return (
            <section key={p} className="panel liq">
              <div className="liq-head">
                <div><h2>{fmtLong(liqDate(p, calc.socioDay))}</h2><p className="muted">Interés generado {money(l.generado)} · cobrado {money(l.cobrado)}{l.pendiente > 0 && ` · faltan ${money(l.pendiente)}`}</p></div>
                <div className="liq-send"><span>Enviar al socio</span><b>{money(l.recaudado)}</b></div>
              </div>
              <dl className="liq-figures">
                <Shares l={l} calc={calc} />
                {calc.split && <div><dt>Te devuelve {pctTxt(calc.pct)}</dt><dd>{money(l.mi)}</dd></div>}
                <div><dt>Abonos a capital</dt><dd>{money(l.capital)}</dd></div>
              </dl>
              <div className="liq-marks">
                <label className="field inline">Enviado al socio<input type="date" value={q.sent_on ?? ''} onChange={e => mark(p, 'sent_on', e.target.value)} /></label>
                <label className="field inline">Socio devolvió tu {pctTxt(calc.pct)}<input type="date" value={q.returned_on ?? ''} onChange={e => mark(p, 'returned_on', e.target.value)} /></label>
                {q.sent_on && q.returned_on && <Estado estado="Pagado" />}
              </div>
            </section>)
        })}
      </div>
      <section className="panel settings">
        <div><h2>Día de pago al socio</h2><p className="muted">Los pagos que llegan después de este día pasan a la liquidación del mes siguiente.</p></div>
        <div className="row">
          <label className="field inline">Día<input type="number" min="1" max="31" value={day} onChange={e => setDay(e.target.value)} /></label>
          <button className="btn primary" onClick={saveDay} disabled={Number(day) === db.settings.socio_day}>Guardar</button>
        </div>
      </section>
      <AuditLog db={db} owner={owner} />
    </>
  )
}

/* ---------------- Historial (audit_log, written by DB triggers; nobody can edit it) ---------------- */

const ACCION = { INSERT: 'creó', UPDATE: 'cambió', DELETE: 'borró' }
function describe(e, db) {
  const r = e.despues ?? e.antes
  const who = id => db.clients.find(c => c.id === id)?.name ?? (e.tabla === 'clients' ? r.name : `cliente #${id}`)
  if (e.tabla === 'payments') return `${r.kind === 'desembolso' ? 'desembolso' : 'pago'} de ${money(Number(r.amount))} · ${who(r.client_id)} · ${fmtDate(r.paid_on)}`
  if (e.tabla === 'clients') {
    const changed = e.antes && e.despues ? Object.keys(e.despues).filter(k => JSON.stringify(e.antes[k]) !== JSON.stringify(e.despues[k])) : []
    return `cliente ${r.name}${changed.length ? ` (${changed.join(', ')})` : ''}`
  }
  if (e.tabla === 'liquidaciones') return `fechas de la liquidación ${fmtDate(r.period)}`
  return 'ajustes de la cuenta'
}

function AuditLog({ db, owner }) {
  const [list, setList] = useState(null), [err, setErr] = useState('')
  async function open() {
    const { data, error } = await supabase.from('audit_log').select().eq('owner', owner).order('at', { ascending: false }).limit(100)
    error ? setErr(error.message) : setList(data)
  }
  return (
    <section className="panel">
      <div className="panel-head"><h2>Historial de cambios</h2>{!list && <button className="btn small" onClick={open}>Ver historial</button>}</div>
      <p className="muted">Cada pago, cliente o fecha que se crea, cambia o borra queda anotado aquí con quién y cuándo. Nadie puede editarlo.</p>
      {err && <p className="notice bad" role="alert">{err}</p>}
      {list && (list.length ? (
        <ul className="pay-list">{list.map(e => (
          <li key={e.id}><div><b>{e.actor} {ACCION[e.accion]} {describe(e, db)}</b>
            <span className="muted">{new Date(e.at).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</span></div></li>))}
        </ul>) : <p className="empty-row">Todavía no hay cambios registrados.</p>)}
    </section>
  )
}
