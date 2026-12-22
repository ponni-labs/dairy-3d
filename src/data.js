// Loads the generated tables and builds the lookups the UI needs.
const TABLES = ['pens', 'animals', 'milkings', 'feedings', 'health_events', 'calvings', 'milk_tests', 'meta']

export async function loadFarm() {
  const base = import.meta.env.BASE_URL + 'data/'
  const parts = await Promise.all(TABLES.map((t) => fetch(base + t + '.json').then((r) => r.json())))
  const db = Object.fromEntries(TABLES.map((t, i) => [t, parts[i]]))
  return buildModel(db)
}

const groupBy = (rows, key) => {
  const m = new Map()
  for (const r of rows) {
    const k = r[key]
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(r)
  }
  return m
}
const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0)
export const avg = (arr, f) => (arr.length ? sum(arr, f) / arr.length : null)

function buildModel(db) {
  const dates = [...new Set(db.milkings.map((m) => m.date))].sort()
  const lastDate = dates.at(-1)
  const last7 = new Set(dates.slice(-7))
  const prev7 = new Set(dates.slice(-14, -7))
  const last30 = new Set(dates.slice(-30))

  const milkByCow = groupBy(db.milkings, 'animal_id')
  const milkByDate = groupBy(db.milkings, 'date')
  const feedByPen = groupBy(db.feedings, 'pen_id')
  const healthByCow = groupBy(db.health_events, 'animal_id')
  const testsByCow = groupBy(db.milk_tests, 'animal_id')
  const calvByCow = groupBy(db.calvings, 'animal_id')

  const active = db.animals.filter((a) => a.status === 'active')
  const cowsByPen = groupBy(active, 'pen_id')
  const cowById = new Map(db.animals.map((a) => [a.animal_id, a]))

  // per-cow summaries
  const cowStats = new Map()
  for (const a of db.animals) {
    const ms = milkByCow.get(a.animal_id) ?? []
    const lastM = ms.at(-1)
    const tests = testsByCow.get(a.animal_id) ?? []
    cowStats.set(a.animal_id, {
      milkings: ms,
      milk7: avg(ms.filter((m) => last7.has(m.date)), (m) => m.total_l),
      milkPrev7: avg(ms.filter((m) => prev7.has(m.date)), (m) => m.total_l),
      peak: ms.length ? Math.max(...ms.map((m) => m.total_l)) : null,
      dim: a.last_calving_date ? Math.round((new Date(lastDate) - new Date(a.last_calving_date)) / 864e5) : null,
      milkingToday: lastM?.date === lastDate,
      lastTest: tests.at(-1) ?? null,
      tests,
      health: healthByCow.get(a.animal_id) ?? [],
      calvings: calvByCow.get(a.animal_id) ?? [],
      sickNow: (healthByCow.get(a.animal_id) ?? []).some(
        (h) => (new Date(lastDate) - new Date(h.date)) / 864e5 <= h.days_to_recover,
      ),
    })
  }

  // herd per day
  const herdDaily = dates.map((d) => {
    const rows = milkByDate.get(d)
    return { date: d, total: sum(rows, (r) => r.total_l), perCow: avg(rows, (r) => r.total_l), cows: rows.length }
  })

  // pen per day (milk by the pen the cow was in that day)
  const penStats = new Map()
  for (const p of db.pens) {
    const rows = db.milkings.filter((m) => m.pen_id === p.pen_id)
    const byDate = groupBy(rows, 'date')
    const feeds = feedByPen.get(p.pen_id) ?? []
    const feedByDate = new Map(feeds.map((f) => [f.date, f]))
    const daily = dates.map((d) => {
      const r = byDate.get(d) ?? []
      const f = feedByDate.get(d)
      return {
        date: d,
        perCow: r.length ? avg(r, (x) => x.total_l) : null,
        total: sum(r, (x) => x.total_l),
        dmiPerCow: f ? f.kg_dm_eaten / f.head_count : null,
        head: f?.head_count ?? 0,
      }
    })
    const f7 = feeds.filter((f) => last7.has(f.date))
    const m7 = rows.filter((m) => last7.has(m.date))
    const milk7Total = sum(m7, (m) => m.total_l)
    const dmi7 = sum(f7, (f) => f.kg_dm_eaten)
    const cows = cowsByPen.get(p.pen_id) ?? []
    penStats.set(p.pen_id, {
      cows,
      daily,
      milk7: m7.length ? milk7Total / m7.length : null,
      milkPrev7: avg(rows.filter((m) => prev7.has(m.date)), (m) => m.total_l),
      dmiPerCow: f7.length ? dmi7 / sum(f7, (f) => f.head_count) : null,
      feedEff: dmi7 && milk7Total ? milk7Total / dmi7 : null,
      refusal: avg(f7, (f) => f.refusal_pct),
      costPerCow: f7.length ? sum(f7, (f) => f.cost_eur) / sum(f7, (f) => f.head_count) : null,
      ration: feeds.at(-1)?.ration ?? '-',
      avgDim: avg(cows.filter((c) => cowStats.get(c.animal_id).dim != null), (c) => cowStats.get(c.animal_id).dim),
      avgLact: avg(cows, (c) => c.lactation_no),
      health30: db.health_events.filter((h) => h.pen_id === p.pen_id && last30.has(h.date)).length,
      sickNow: cows.filter((c) => cowStats.get(c.animal_id).sickNow).length,
    })
  }

  // herd KPIs
  const m7 = db.milkings.filter((m) => last7.has(m.date))
  const f7 = db.feedings.filter((f) => last7.has(f.date))
  const tests = db.milk_tests.filter((t) => t.date === db.milk_tests.at(-1)?.date)
  const herd = {
    active: active.length,
    lactating: (milkByDate.get(lastDate) ?? []).length,
    milk7: avg(m7, (m) => m.total_l),
    milkPrev7: avg(db.milkings.filter((m) => prev7.has(m.date)), (m) => m.total_l),
    herdPerDay: sum(m7, (m) => m.total_l) / 7,
    feedEff: sum(m7, (m) => m.total_l) / sum(f7, (f) => f.kg_dm_eaten),
    costPerL: sum(f7, (f) => f.cost_eur) / sum(m7, (m) => m.total_l),
    scc: avg(tests, (t) => t.scc_k),
    health30: db.health_events.filter((h) => last30.has(h.date)).length,
    calvings: db.calvings.length,
    stillborn: db.calvings.filter((c) => c.calf_status === 'stillborn').length,
    left: db.animals.filter((a) => a.status === 'left'),
  }
  const healthByType = [...groupBy(db.health_events, 'type')].map(([type, rows]) => ({ type, count: rows.length }))
    .sort((a, b) => b.count - a.count)

  return { ...db, dates, lastDate, cowById, cowStats, penStats, herd, herdDaily, healthByType }
}
