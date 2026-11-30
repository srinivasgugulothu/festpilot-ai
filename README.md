# FestPilot AI — CampusFest Growth & Execution Platform

**Candidate:** Gugulothu Srinivas  
**GitHub:** `srinivasgugulothu`  
**Track:** Challenge A — Attendee Growth (Bengaluru)  
**North Star Metric:** Verified Unique External Attendees  
**Growth Loop:** `Measure → Diagnose → Experiment → Execute → Learn → Scale`  

**Live demo: https://festpilot-ai.onrender.com/**

> Hosted on a free server: the first load after idle can take 30 to 60 seconds. Sandbox edits and tasks may reset when the server restarts.

---

## 1. Executive Summary & City Choice (Bengaluru)

We chose **Bengaluru** for the 8-week, 5-member, ₹300,000 CampusFest growth plan:
- **Student & Campus Density:** 100+ engineering, management, and degree colleges within 25 km (IISc, RVCE, BMSCE, PES, Christ, IIIT-B), representing ~180,000 metro UG/PG students (TAM, AISHE-anchored estimate) and ~45,000 active tech/cultural fest-goers (SAM).
- **SOM & Funnel Targets (8 Weeks):** 6,200 identified external people → 4,400 registrations (71%) → 3,850 confirmed (87.5%) → **3,200 Base** / **4,000 Stretch** verified unique external attendees (against a **4,500 hard venue capacity**).

---

## 2. Historical Dataset Audit & Metric Definitions (`Attendee Dataset.xlsx`)

All metrics are computed deterministically from SQLite (`data/festpilot.sqlite`), imported reproducibly via `python scripts/import_dataset.py`:

| Metric / Rule | Implementation | Reconciled Historical Value |
|---|---|---|
| **Deduplication** | Deduplicate by stable ID (`activity_id`, `history_id`, `event_id`, etc.) | Removed 2 `daily_marketing`, 4 `registration_history`, 20 `checkins` duplicates; skipped blank rows |
| **External Filtering** | `person_type = 'external'` only | Excluded 40 `internal`, 10 `staff`, 10 `test` accounts (`3,625` external of `3,685` total) |
| **Registrations** | Unique external `person_id` in `registrations` | `2,800` (vs `3,200` revised target) |
| **Latest Status** | Latest `effective_at <= EOD IST` per `registration_id` | `2,500` confirmed, `183` cancelled, `88` waitlisted, `29` interested |
| **Verified Attendees (North Star)** | `COUNT(DISTINCT person_id)` where `result='admitted'` AND `verification='verified'` AND `person_type='external'` | **`2,050`** (`1,925` campaign-attributed + `125` walk-ins; vs `2,200` revised target) |
| **Net Marketing Spend** | `SUM(marketing_spend_inr)` including 4 negative-spend credit rows (`₹-6,500`) | **`₹274,000`** (`₹133.66` blended CPA, `₹97.86` CPR) |
| **IST Snapshots** | End-of-day `+05:30` filtering across `targets`, `people`, `registrations`, `registration_history`, `checkins`, `daily_marketing` | Prevents future leakage; `2025-02-28` shows `0` check-ins and Launch Plan (`1,800` goal) |

### Channel Performance (Historical Baseline)
- **Best CPA:** `Student Referrals` (`C05`, ₹69.09 CPA, 275 attendees) & `Organic Search` (`C06`, ₹71.79 CPA, 195 attendees)
- **Best Volume & Show-up:** `College Partnerships` (`C04`, 385 attendees, ₹80.52 CPA, 91.7% show-up) & `Campus Ambassadors` (`C01`, 390 attendees, ₹107.69 CPA)
- **Bottleneck #1 (Unit Economics):** `Creator Partners` (`C03`, ₹337.14 CPA, 175 attendees on ₹59,000 spend)
- **Bottleneck #2 (Post-Reg Drop-off):** `Paid Social` (`C02`, ₹93,000 spend → 580 confirmed → 340 verified = 58.6% show-up; 240 confirmed no-shows)

---

## 3. Prioritized Growth Bets (ICE Framework, ₹300,000 Budget)

1. **College Partnerships + Ambassadors (₹90k | ICE 9.7):** 950 attendees (~₹95 CPA)
2. **Student Referrals — Squad Pass (₹65k | ICE 8.7):** 820 attendees (~₹79 CPA)
3. **Attendance Recovery & Reconfirmation (₹25k | ICE 8.0):** +260 net recovered attendees (measured via 20% holdout control to avoid double-counting)
4. **Community-Led Distribution (₹55k | ICE 7.7):** 520 attendees (~₹106 CPA)
5. **High-Intent Digital Acquisition (₹45k | ICE 6.0):** 400 attendees (~₹113 CPA)
- **Organic/Walk-in Baseline:** 250 attendees | **Contingency:** ₹20k | **Total Base:** `3,200` attendees (`₹93.75` CPA).
- **Rejected:** Creator Partners (₹337.14 CPA), Broad Cold Paid Social (50% no-show), Print/OOH (no fast attribution).

---

## 4. Architecture & Features

- **Frontend (`src/`):** Next.js 13.5 App Router, TypeScript, Tailwind CSS, Recharts.
  - **7 Views:** Growth Overview, Campaign Intelligence (with Sandbox spend/budget editor), Historical Time Machine (IST EOD snapshots), Growth Simulator (Downside/Base/Stretch + 4,500 capacity guard), Experiment Lab, Execution Manager (Table + Kanban CRUD), and AI Growth Copilot.
  - **3 Isolated Workspaces:** `historical` (immutable), `sandbox` (editable with 1-click reset), `future` (Bengaluru 2026 simulation).
- **Backend (`server.py` + `data/festpilot.sqlite`):** Deterministic Python SQLite analytics engine + Gemini Function Calling (`/api/copilot`) with built-in deterministic fallback, prompt-injection guard, confirmation-token deduplication, and `historical` write protection. Gemini availability depends on the configured API key; each Copilot answer is labelled as Gemini or deterministic fallback.
- **PostgreSQL / Supabase Ready:** Full DDL in `supabase/schema.sql`.

---
## Deployment

The app is deployed on Render as one Docker container (see `Dockerfile`). Python `server.py` runs the analytics and AI Copilot on port 3001, and Next.js serves the UI and proxies `/api` requests to it. The dataset is imported into SQLite at build time. Set `GEMINI_API_KEY` and `GEMINI_MODEL` as environment variables to enable live Gemini; without them the Copilot uses its labelled deterministic fallback.

## 5. Setup & Local Run Commands

```bash
# 1. Install JS dependencies
npm install --legacy-peer-deps

# 2. Import Attendee Dataset.xlsx into SQLite (creates data/festpilot.sqlite)
python scripts/import_dataset.py

# 3. Run automated verification tests
python tests/run_tests.py

# 4. Start Analytics & AI Copilot server (Terminal 1, port 3001)
python server.py

# 5. Build and start Next.js UI (Terminal 2, port 3000)
npm run build
npm run start

# Attendee Dataset.xlsx is included in the repo root; the import script reads it from there.
```

Open `http://localhost:3000`. To enable live Gemini function calling, copy `.env.example` to `.env` and set `GEMINI_API_KEY`.

---

## 6. Known Limitations & Tools Used

- **Limitations:** Historical dataset lacks demographic, college-name, weather, and revenue fields (the AI Copilot explicitly reports insufficient evidence for those queries). Local persistence uses SQLite (`festpilot.sqlite`) out-of-the-box; `supabase/schema.sql` is provided for cloud Postgres migration.
- **Tools Used:** Next.js 13.5, React 18, TypeScript 5, Tailwind CSS 3, Recharts 2, Python 3.10 (`sqlite3`, `http.server`), Gemini REST Function Calling API, Microsoft Edge headless PDF export.
