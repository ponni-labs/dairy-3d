# Dairy 3D: herd dashboard

An interactive 3D dairy barn you can orbit, zoom and click. Each pen and each cow opens a panel with KPIs and charts: milk yield, feed intake and efficiency, health events, lactation stage and milk test results.

All data is **fake**. A seeded script generates 90 days of records for about 120 cows in 8 pens.

![Farm overview](docs/overview.png)
![Cow detail](docs/cow.png)

## Run it

```bash
npm install
npm run dev        # makes the data, then starts Vite
```

Then open the URL Vite prints, usually http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run generate` | Writes the fake tables to `public/data/*.json` |
| `npm run dev` | Generates the data, then starts the dev server |
| `npm run build` | Generates the data, then builds a static site into `dist/` |

## How to use it

- Drag to orbit, scroll to zoom.
- Click a pen (its floor or its label) to see pen KPIs, the pen's milk and feed trends, and its cows.
- Click a cow in the barn, or a row in the pen's cow table, to see that cow.
- A red diamond above a cow means it is under treatment.
- The pen floor colour shows milk per cow over the last 7 days (light to dark blue). Dry pens are grey.
- Press Esc, or click empty space, to go back to the farm view.

## Data model

Seven tables, one JSON file each. Everything joins on `animal_id`, `pen_id` and `date`.

```
pens 1───* animals 1───* milkings        (one row per cow per day, 3 milkings)
  │            ├───* milk_tests          (monthly milk recording)
  │            ├───* health_events
  │            └───* calvings
  └───* feedings                         (one row per pen per day)
```

| Table | Key columns |
|---|---|
| `pens` | pen_id, name, group_type (fresh, high, mid, late, dry, closeup, hospital), capacity |
| `animals` | animal_id, tag, breed, birth_date, lactation_no, last_calving_date, pen_id, repro_status, status, exit_date, exit_reason |
| `milkings` | date, animal_id, pen_id, dim (days in milk), m1, m2, m3, total_l, conductivity |
| `milk_tests` | test_id, date, animal_id, dim, milk_l, fat_pct, protein_pct, scc_k (somatic cell count, thousands/ml), urea_mg_l |
| `feedings` | feeding_id, date, pen_id, ration, head_count, kg_as_fed, kg_dm_fed, refusal_pct, kg_dm_eaten, cost_eur |
| `health_events` | event_id, animal_id, date, type, severity, treatment, days_to_recover, pen_id |
| `calvings` | calving_id, animal_id, date, lactation_no, ease (1 to 3), calf_sex, calf_status, calf_weight_kg |

## How the fake data is made

`scripts/generate-data.mjs` runs a day-by-day simulation with a fixed seed, so every run gives the same data.

- **Lactation cycle.** Each cow has a calving interval of 375 to 430 days and is dried off 60 days before calving. Her stage decides her pen: Fresh (0 to 21 days in milk), High, Mid, Late, Far-off Dry, then Close-up (the last 21 days before calving).
- **Milk.** Daily yield follows Wood's lactation curve `a · t^0.2 · e^(-0.004 t)`, peaking around day 50. First-lactation cows give about 20% less, Jerseys give less volume with higher fat and protein, and there is about 6% daily noise.
- **Health.** Each disease has its own daily risk and risk window. Ketosis and metritis happen early in lactation, milk fever at calving. Sick cows give less milk, mastitis raises the cell count, and serious cases move to the Hospital pen.
- **Feed.** Dry matter intake is about `13 + 0.33 × milk` kg for milking cows and 11 to 12.5 kg for dry cows. It is summed per pen per day, with 2 to 6% refusals and a cost per kg of dry matter for each ration.
- **Herd changes.** About 30 calvings happen in the 90 days (about 5% stillborn), and 4 cows leave the herd (sold, culled, died).

## KPIs

| KPI | Definition |
|---|---|
| Milk per cow | Average daily litres per milking cow, last 7 days, with the change from the 7 days before |
| Feed efficiency | Litres of milk per kg of dry matter eaten, last 7 days |
| Feed cost | Feed cost per litre of milk (herd), or per cow per day (pen) |
| Days in milk | Days since the last calving |
| SCC | Somatic cell count from the latest milk test. Above 200 k/ml is flagged |
| Health | Cows under treatment now, and events in the last 30 days |

## Stack

React 19, Vite, React Three Fiber with drei (the 3D scene), and Recharts (charts). The barn and cows are built from simple shapes in code, so there are no 3D model files.

```
src/
  data.js       loads the tables and computes KPIs per herd, pen and cow
  Farm3D.jsx    barn, pens, cows (they wander and eat at the bunk), camera moves, labels
  Panel.jsx     KPI tiles and charts for the farm, a pen or a cow
scripts/
  generate-data.mjs
```
