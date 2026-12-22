import { ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'

const BLUE = '#257de0'
const fmt = (v, d = 1) => (v == null || Number.isNaN(v) ? '–' : v.toFixed(d))
const short = (d) => d.slice(5) // MM-DD

function Kpi({ label, value, unit, delta, status }) {
  return (
    <div className={`kpi ${status ?? ''}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}<small>{unit}</small></div>
      {delta != null && Number.isFinite(delta) && (
        <div className="kpi-delta">{delta > 0.05 ? '▲' : delta < -0.05 ? '▼' : '='} {Math.abs(delta).toFixed(1)}% vs prev 7d</div>
      )}
      {status === 'warn' && <div className="kpi-delta">⚠ needs attention</div>}
    </div>
  )
}
const pct = (a, b) => (a != null && b ? ((a - b) / b) * 100 : null)

function Chart({ title, children, height = 150 }) {
  return (
    <section className="chart">
      <h4>{title}</h4>
      <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
    </section>
  )
}
const axis = { tick: { fontSize: 11, fill: '#666' }, stroke: '#ccc' }
const tip = { contentStyle: { fontSize: 12, borderRadius: 8 }, cursor: { stroke: '#999', strokeDasharray: '3 3' } }

function TimeLine({ data, dataKey, unit, area, gaps }) {
  const C = area ? AreaChart : LineChart
  return (
    <C data={data} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
      <CartesianGrid stroke="#eee" vertical={false} />
      <XAxis dataKey="date" tickFormatter={short} minTickGap={30} {...axis} />
      <YAxis {...axis} domain={['auto', 'auto']} />
      <Tooltip {...tip} labelFormatter={(d) => d} formatter={(v) => [`${fmt(v)} ${unit}`, '']} />
      {area
        ? <Area dataKey={dataKey} stroke={BLUE} strokeWidth={2} fill={BLUE} fillOpacity={0.12} dot={false} connectNulls={!gaps} />
        : <Line dataKey={dataKey} stroke={BLUE} strokeWidth={2} dot={false} connectNulls />}
    </C>
  )
}

// ---------- farm overview ----------
function FarmView({ model, onSelect }) {
  const h = model.herd
  const byPen = model.pens.map((p) => ({ name: p.name, id: p.pen_id, milk: model.penStats.get(p.pen_id).milk7 }))
    .filter((p) => p.milk != null)
  return (
    <>
      <div className="kpis">
        <Kpi label="Cows in herd" value={h.active} unit={` / ${h.lactating} milking`} />
        <Kpi label="Milk per cow" value={fmt(h.milk7)} unit=" L/day" delta={pct(h.milk7, h.milkPrev7)} />
        <Kpi label="Herd milk" value={fmt(h.herdPerDay, 0)} unit=" L/day" />
        <Kpi label="Feed efficiency" value={fmt(h.feedEff, 2)} unit=" L/kg DM" />
        <Kpi label="Feed cost" value={fmt(h.costPerL * 100, 1)} unit=" ct/L" />
        <Kpi label="Bulk SCC (last test)" value={fmt(h.scc, 0)} unit=" k/ml" status={h.scc > 200 ? 'warn' : null} />
        <Kpi label="Health events" value={h.health30} unit=" last 30d" />
        <Kpi label="Calvings" value={h.calvings} unit={` · ${h.stillborn} stillborn`} />
      </div>
      <Chart title="Herd milk, litres per day (90 days)">
        <TimeLine data={model.herdDaily} dataKey="total" unit="L" area />
      </Chart>
      <Chart title="Milk per cow by pen, last 7 days (L/day) · click a bar">
        <BarChart data={byPen} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
          <CartesianGrid stroke="#eee" vertical={false} />
          <XAxis dataKey="name" {...axis} interval={0} tick={{ fontSize: 10, fill: '#666' }} />
          <YAxis {...axis} />
          <Tooltip {...tip} cursor={{ fill: '#f2f2f2' }} formatter={(v) => [`${fmt(v)} L`, 'per cow']} />
          <Bar dataKey="milk" fill={BLUE} radius={[4, 4, 0, 0]} cursor="pointer"
            onClick={(d) => onSelect({ type: 'pen', id: d.id ?? d.payload?.id })} />
        </BarChart>
      </Chart>
      <Chart title="Health events by type (90 days)" height={170}>
        <BarChart data={model.healthByType} layout="vertical" margin={{ top: 0, right: 12, left: 10, bottom: 0 }}>
          <XAxis type="number" allowDecimals={false} {...axis} />
          <YAxis type="category" dataKey="type" width={78} {...axis} />
          <Tooltip {...tip} cursor={{ fill: '#f2f2f2' }} formatter={(v) => [v, 'events']} />
          <Bar dataKey="count" fill={BLUE} radius={[0, 4, 4, 0]} barSize={14} />
        </BarChart>
      </Chart>
      {h.left.length > 0 && (
        <section className="chart">
          <h4>Left the herd</h4>
          <table><tbody>
            {h.left.map((a) => <tr key={a.animal_id}><td>{a.tag}</td><td>{a.exit_reason}</td><td>{a.exit_date}</td></tr>)}
          </tbody></table>
        </section>
      )}
    </>
  )
}

// ---------- pen ----------
function PenView({ model, id, onSelect }) {
  const pen = model.pens.find((p) => p.pen_id === id)
  const s = model.penStats.get(id)
  const cows = [...s.cows].sort((a, b) => (model.cowStats.get(b.animal_id).milk7 ?? 0) - (model.cowStats.get(a.animal_id).milk7 ?? 0))
  const lactating = s.milk7 != null
  return (
    <>
      <p className="sub">{pen.group_type} group · {s.ration}</p>
      <div className="kpis">
        <Kpi label="Head count" value={s.cows.length} unit={` / ${pen.capacity}`} status={s.cows.length > pen.capacity ? 'warn' : null} />
        <Kpi label="Milk per cow" value={fmt(s.milk7)} unit=" L/day" delta={pct(s.milk7, s.milkPrev7)} />
        <Kpi label="Avg days in milk" value={fmt(s.avgDim, 0)} unit=" d" />
        <Kpi label="Avg lactation" value={fmt(s.avgLact)} unit="" />
        <Kpi label="Dry matter intake" value={fmt(s.dmiPerCow)} unit=" kg/cow" />
        <Kpi label={lactating ? 'Feed efficiency' : 'Feed refusals'} value={lactating ? fmt(s.feedEff, 2) : fmt(s.refusal)} unit={lactating ? ' L/kg DM' : ' %'} />
        <Kpi label="Feed cost" value={fmt(s.costPerCow, 2)} unit=" €/cow/day" />
        <Kpi label="Health" value={s.sickNow} unit={` sick now · ${s.health30} in 30d`} status={s.sickNow ? 'warn' : null} />
      </div>
      {lactating && (
        <Chart title="Milk per cow, L/day">
          <TimeLine data={s.daily} dataKey="perCow" unit="L" />
        </Chart>
      )}
      <Chart title="Dry matter intake, kg per cow per day">
        <TimeLine data={s.daily} dataKey="dmiPerCow" unit="kg" />
      </Chart>
      <section className="chart">
        <h4>Cows in this pen · click a row</h4>
        <table className="rows">
          <thead><tr><th>Cow</th><th>Lact</th><th>DIM</th><th>L/day</th><th></th></tr></thead>
          <tbody>
            {cows.map((c) => {
              const cs = model.cowStats.get(c.animal_id)
              return (
                <tr key={c.animal_id} onClick={() => onSelect({ type: 'cow', id: c.animal_id })}>
                  <td>{c.tag}</td><td>{c.lactation_no}</td><td>{cs.dim ?? '–'}</td><td>{fmt(cs.milk7)}</td>
                  <td>{cs.sickNow ? <span className="badge">⚠ sick</span> : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </>
  )
}

// ---------- cow ----------
function CowView({ model, id, onSelect }) {
  const cow = model.cowById.get(id)
  const s = model.cowStats.get(id)
  const pen = model.pens.find((p) => p.pen_id === cow.pen_id)
  const age = ((new Date(model.lastDate) - new Date(cow.birth_date)) / 3.156e10).toFixed(1)
  const t = s.lastTest
  const byDate = new Map(s.milkings.map((m) => [m.date, m.total_l]))
  const curve = model.dates.map((d) => ({ date: d, total: byDate.get(d) ?? null }))
  return (
    <>
      <p className="sub">
        {cow.breed} · {age} yrs · in <a onClick={() => onSelect({ type: 'pen', id: cow.pen_id })}>{pen?.name}</a> pen
      </p>
      <div className="kpis">
        <Kpi label="Lactation" value={cow.lactation_no} unit="" />
        <Kpi label="Days in milk" value={s.dim ?? '–'} unit=" d" />
        <Kpi label="Milk, 7-day avg" value={fmt(s.milk7)} unit=" L/day" delta={pct(s.milk7, s.milkPrev7)} />
        <Kpi label="Peak (90d)" value={fmt(s.peak)} unit=" L" />
        <Kpi label="Repro status" value={cow.repro_status} unit="" />
        <Kpi label="Health" value={s.sickNow ? 'Under treatment' : 'OK'} unit="" status={s.sickNow ? 'warn' : null} />
        <Kpi label="Fat / protein" value={t ? `${fmt(t.fat_pct, 2)} / ${fmt(t.protein_pct, 2)}` : '–'} unit=" %" />
        <Kpi label="SCC (last test)" value={t ? t.scc_k : '–'} unit=" k/ml" status={t?.scc_k > 200 ? 'warn' : null} />
      </div>
      {s.milkings.length > 0 ? (
        <Chart title="Daily milk, L (3 milkings summed; gap = dry)">
          <TimeLine data={curve} dataKey="total" unit="L" area gaps />
        </Chart>
      ) : <p className="empty">Dry: no milkings in the last 90 days.</p>}
      {s.tests.length > 0 && (
        <section className="chart">
          <h4>Milk recording tests</h4>
          <table className="rows">
            <thead><tr><th>Date</th><th>DIM</th><th>Milk</th><th>Fat</th><th>Prot</th><th>SCC</th><th>Urea</th></tr></thead>
            <tbody>{s.tests.map((x) => (
              <tr key={x.test_id}><td>{short(x.date)}</td><td>{x.dim}</td><td>{x.milk_l}</td><td>{x.fat_pct}</td><td>{x.protein_pct}</td>
                <td className={x.scc_k > 200 ? 'bad' : ''}>{x.scc_k}</td><td>{x.urea_mg_l}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}
      <section className="chart">
        <h4>Events</h4>
        {s.health.length + s.calvings.length === 0 && <p className="empty">No health events or calvings in 90 days.</p>}
        <ul className="events">
          {[...s.calvings.map((c) => ({ date: c.date, text: `Calved (lact ${c.lactation_no}) · ${c.calf_sex === 'F' ? 'heifer' : 'bull'} calf, ${c.calf_status}, ${c.calf_weight_kg} kg`, kind: 'calv' })),
            ...s.health.map((h) => ({ date: h.date, text: `${h.type} (${h.severity}) · ${h.treatment} · ${h.days_to_recover}d`, kind: 'health' }))]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((e, i) => <li key={i} className={e.kind}><b>{e.date}</b> {e.text}</li>)}
        </ul>
      </section>
    </>
  )
}

export default function Panel({ model, selection, onSelect }) {
  const title = !selection ? 'Farm overview'
    : selection.type === 'pen' ? `Pen ${selection.id} · ${model.pens.find((p) => p.pen_id === selection.id).name}`
    : `Cow ${model.cowById.get(selection.id).tag}`
  return (
    <aside className="panel">
      <header>
        <nav className="crumbs">
          <a onClick={() => onSelect(null)}>Farm</a>
          {selection?.type === 'cow' && <> › <a onClick={() => onSelect({ type: 'pen', id: model.cowById.get(selection.id).pen_id })}>Pen</a></>}
        </nav>
        <h2>{title}</h2>
        {selection && <button className="close" onClick={() => onSelect(null)} aria-label="Back to farm">×</button>}
      </header>
      <div className="panel-body">
        {!selection && <FarmView model={model} onSelect={onSelect} />}
        {selection?.type === 'pen' && <PenView model={model} id={selection.id} onSelect={onSelect} />}
        {selection?.type === 'cow' && <CowView model={model} id={selection.id} onSelect={onSelect} />}
      </div>
      <footer>Fake data · {model.meta.start} to {model.meta.end} · KPIs use the last 7 days</footer>
    </aside>
  )
}
