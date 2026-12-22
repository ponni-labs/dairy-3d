// Generates FAKE dairy herd data: ~120 cows, 8 pens, 90 days.
// Output: public/data/*.json (one file per table). Seeded, so every run is identical.
import { mkdirSync, writeFileSync } from 'node:fs'

const DAYS = 90
const END = new Date('2026-12-20')
const START = new Date(END.getTime() - (DAYS - 1) * 864e5)
const COWS = 124 // 4 leave during the period, 120 at the end

// small seeded RNG (mulberry32)
let seed = 42
function rand() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (a, b) => a + rand() * (b - a)
const int = (a, b) => Math.floor(between(a, b + 1))
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const normal = (mean, sd) => {
  const u = 1 - rand(), v = rand()
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d
const day = (i) => new Date(START.getTime() + i * 864e5).toISOString().slice(0, 10)

// ---------- pens ----------
const pens = [
  { pen_id: 1, name: 'Fresh', group_type: 'fresh', capacity: 16 },
  { pen_id: 2, name: 'High A', group_type: 'high', capacity: 24 },
  { pen_id: 3, name: 'High B', group_type: 'high', capacity: 24 },
  { pen_id: 4, name: 'Mid', group_type: 'mid', capacity: 32 },
  { pen_id: 5, name: 'Late', group_type: 'late', capacity: 36 },
  { pen_id: 6, name: 'Far-off Dry', group_type: 'dry', capacity: 18 },
  { pen_id: 7, name: 'Close-up', group_type: 'closeup', capacity: 12 },
  { pen_id: 8, name: 'Hospital', group_type: 'hospital', capacity: 8 },
]
const RATION = {
  fresh: { name: 'Fresh TMR', dmPct: 0.5, costPerKgDm: 0.27 },
  high: { name: 'High TMR', dmPct: 0.48, costPerKgDm: 0.26 },
  mid: { name: 'Mid TMR', dmPct: 0.46, costPerKgDm: 0.24 },
  late: { name: 'Late TMR', dmPct: 0.44, costPerKgDm: 0.22 },
  dry: { name: 'Dry ration', dmPct: 0.42, costPerKgDm: 0.18 },
  closeup: { name: 'Close-up ration', dmPct: 0.45, costPerKgDm: 0.24 },
  hospital: { name: 'Fresh TMR', dmPct: 0.5, costPerKgDm: 0.27 },
}
const BREEDS = ['Holstein', 'Holstein', 'Holstein', 'Holstein', 'Jersey', 'Brown Swiss']

// ---------- animals ----------
const animals = []
const state = [] // per-cow simulation state
for (let i = 0; i < COWS; i++) {
  const lactation = pick([1, 1, 1, 2, 2, 2, 3, 3, 4, 5])
  const ci = int(375, 430) // calving interval in days
  // pick the stage each cow is in on the LAST day, then rewind to the start
  const r = rand()
  const endDsc = r < 0.1 ? int(0, 21) : r < 0.19 ? int(ci - 21, ci - 1) : r < 0.3 ? int(ci - 60, ci - 22) : int(22, ci - 61)
  let dsc0 = endDsc - (DAYS - 1)
  if (dsc0 < 0) dsc0 += ci // calves during the window
  const birthYearsAgo = 2 + lactation * 1.1 + rand()
  const breed = pick(BREEDS)
  animals.push({
    animal_id: 1001 + i,
    tag: `C-${String(1001 + i).slice(1)}`,
    breed,
    birth_date: new Date(END.getTime() - birthYearsAgo * 365 * 864e5).toISOString().slice(0, 10),
    lactation_no: lactation,
    last_calving_date: null,
    pen_id: null,
    repro_status: null,
    status: 'active',
    exit_date: null,
    exit_reason: null,
  })
  state.push({
    lact: endDsc < DAYS - 1 ? lactation - 1 : lactation, ci, dsc: dsc0 - 1,
    a: (breed === 'Jersey' ? 16 : 21) * between(0.88, 1.12),
    sickUntil: -1, sickFactor: 1, sccBoost: 1, gone: false,
  })
}
// four cows leave during the period
const leavers = [[7, 'sold'], [33, 'culled'], [61, 'died'], [98, 'sold']]
for (const [idx, reason] of leavers) state[idx].exitDay = int(10, 80), (state[idx].exitReason = reason)

// ---------- simulate ----------
const milkings = [], feedingsRaw = {}, health_events = [], calvings = [], milk_tests = []
const HEALTH = [
  // type, daily risk, window (dsc range), milk factor, days sick, hospital?
  { type: 'Mastitis', risk: 0.0012, from: 0, to: 999, factor: 0.7, days: [4, 8], hosp: true },
  { type: 'Lameness', risk: 0.0010, from: 0, to: 999, factor: 0.85, days: [5, 14], hosp: false },
  { type: 'Ketosis', risk: 0.006, from: 3, to: 21, factor: 0.8, days: [3, 7], hosp: false },
  { type: 'Metritis', risk: 0.005, from: 2, to: 14, factor: 0.8, days: [5, 9], hosp: true },
  { type: 'Milk fever', risk: 0.03, from: 0, to: 1, factor: 0.6, days: [1, 3], hosp: true },
  { type: 'Pneumonia', risk: 0.0002, from: 0, to: 999, factor: 0.8, days: [4, 8], hosp: true },
]
const TREAT = { Mastitis: 'Intramammary antibiotic', Lameness: 'Hoof trim + block', Ketosis: 'Propylene glycol',
  Metritis: 'Systemic antibiotic', 'Milk fever': 'IV calcium', Pneumonia: 'Antibiotic + NSAID' }
let eventId = 1, calvingId = 1, testId = 1

function penFor(s) {
  const dry = s.dsc >= s.ci - 60 || s.dsc < 0
  if (dry) return (s.dsc < 0 ? -s.dsc : s.ci - s.dsc) <= 21 ? 7 : 6
  if (s.dsc <= 21) return 1
  if (s.dsc <= 150) return s.idx % 2 ? 2 : 3
  if (s.dsc <= 240) return 4
  return 5
}
state.forEach((s, i) => (s.idx = i))

for (let d = 0; d < DAYS; d++) {
  const date = day(d)
  // test day every 30 days
  const isTestDay = d % 30 === 12
  for (let i = 0; i < COWS; i++) {
    const s = state[i], a = animals[i]
    if (s.gone) continue
    if (s.exitDay === d) {
      s.gone = true; a.status = 'left'; a.exit_date = date; a.exit_reason = s.exitReason
      continue
    }
    s.dsc++
    // calving
    if (s.dsc === 0 || s.dsc >= s.ci) {
      if (s.dsc >= s.ci) s.lact++
      s.dsc = 0
      a.last_calving_date = date
      const stillborn = rand() < 0.05
      calvings.push({
        calving_id: calvingId++, animal_id: a.animal_id, date, lactation_no: s.lact,
        ease: pick([1, 1, 1, 1, 2, 2, 3]), calf_sex: rand() < 0.5 ? 'F' : 'M',
        calf_status: stillborn ? 'stillborn' : 'alive', calf_weight_kg: round(normal(40, 4)),
      })
    }
    // health
    for (const h of HEALTH) {
      if (s.dsc >= h.from && s.dsc <= h.to && d > s.sickUntil && rand() < h.risk * (s.dsc > 0 && s.dsc < s.ci - 60 ? 1 : 0.4)) {
        const days = int(...h.days)
        s.sickUntil = d + days; s.sickFactor = h.factor; s.hosp = h.hosp && rand() < 0.85
        if (h.type === 'Mastitis') s.sccBoost = between(4, 12)
        health_events.push({
          event_id: eventId++, animal_id: a.animal_id, date, type: h.type,
          severity: pick(['mild', 'mild', 'moderate', 'severe']), treatment: TREAT[h.type],
          days_to_recover: days, pen_id: null,
        })
        break
      }
    }
    const sick = d <= s.sickUntil
    const pen = sick && s.hosp ? 8 : penFor(s)
    if (!sick) s.sccBoost = Math.max(1, s.sccBoost * 0.85)
    if (health_events.length && health_events.at(-1).animal_id === a.animal_id && health_events.at(-1).date === date) health_events.at(-1).pen_id = pen
    a.pen_id = pen

    const lactating = s.dsc >= 0 && s.dsc < s.ci - 60 && s.lact > 0
    let milk = 0
    if (lactating) {
      const t = Math.max(1, s.dsc)
      const parity = s.lact === 1 ? 0.8 : s.lact === 2 ? 0.95 : 1
      milk = s.a * parity * t ** 0.2 * Math.exp(-0.004 * t) // Wood's curve
      milk *= (sick ? s.sickFactor : 1) * normal(1, 0.06)
      milk = Math.max(2, milk)
      const split = [0.36, 0.33, 0.31]
      milkings.push({
        date, animal_id: a.animal_id, pen_id: pen, dim: s.dsc,
        m1: round(milk * split[0]), m2: round(milk * split[1]), m3: round(milk * split[2]),
        total_l: round(milk), conductivity: round(normal(sick && s.sccBoost > 1 ? 6.4 : 5.2, 0.25), 2),
      })
      if (isTestDay) {
        const late = s.dsc / 305
        milk_tests.push({
          test_id: testId++, date, animal_id: a.animal_id, dim: s.dsc, milk_l: round(milk),
          fat_pct: round(normal(3.7 + 0.6 * late + (a.breed === 'Jersey' ? 1 : 0), 0.15), 2),
          protein_pct: round(normal(3.2 + 0.35 * late + (a.breed === 'Jersey' ? 0.6 : 0), 0.1), 2),
          scc_k: Math.round(Math.exp(normal(Math.log(110), 0.55)) * s.sccBoost),
          urea_mg_l: Math.round(normal(240, 30)),
        })
      }
    }
    // pen feed demand: DMI kg/day
    const dmi = lactating ? 13 + 0.33 * milk : s.dsc < 0 || s.dsc >= s.ci - 21 ? 11 : 12.5
    const key = date + '|' + pen
    ;(feedingsRaw[key] ??= { date, pen_id: pen, head: 0, dmi: 0 })
    feedingsRaw[key].head++
    feedingsRaw[key].dmi += dmi * normal(1, 0.03)
  }
}

// ---------- feedings: one row per pen per day ----------
const feedings = Object.values(feedingsRaw).map((f, i) => {
  const g = pens[f.pen_id - 1].group_type, r = RATION[g]
  const refusalPct = round(between(2, 6))
  const dmFed = f.dmi / (1 - refusalPct / 100)
  return {
    feeding_id: i + 1, date: f.date, pen_id: f.pen_id, ration: r.name, head_count: f.head,
    kg_as_fed: round(dmFed / r.dmPct), kg_dm_fed: round(dmFed), refusal_pct: refusalPct,
    kg_dm_eaten: round(f.dmi), cost_eur: round(dmFed * r.costPerKgDm, 2),
  }
})

// ---------- final animal fields ----------
animals.forEach((a, i) => {
  const s = state[i]
  a.lactation_no = s.lact
  // never calved inside the window: count back from the end date
  if (!a.last_calving_date && s.dsc >= 0) a.last_calving_date = day(DAYS - 1 - s.dsc)
  if (a.status === 'left') a.pen_id = null
  a.repro_status = s.dsc < 0 || s.dsc >= s.ci - 60 ? 'dry (pregnant)' : s.dsc < 60 ? 'fresh / open'
    : s.dsc < 100 ? 'bred' : 'pregnant'
})

const out = new URL('../public/data/', import.meta.url)
mkdirSync(out, { recursive: true })
const tables = { pens, animals, milkings, feedings, health_events, calvings, milk_tests }
for (const [name, rows] of Object.entries(tables)) {
  writeFileSync(new URL(name + '.json', out), JSON.stringify(rows))
  console.log(name.padEnd(14), rows.length, 'rows')
}
writeFileSync(new URL('meta.json', out), JSON.stringify({ start: day(0), end: day(DAYS - 1), generated: 'fake data, seed 42' }))
