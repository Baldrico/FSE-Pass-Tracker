# FSE Pass Tracker (POC & SharePoint Blueprint)

A mobile- and desktop-friendly Proof-of-Concept web application for Field Service Engineers (**FSE**) and Call Schedulers (**RRC**) to track airside airport pass inactivity windows, Airside Driving Permits (ADP), Airside Van Passes, and recurring compliance timers (Van MOT, Airside Safety Training, First Aid), architected for 1:1 porting to **Microsoft SharePoint Online** (SPFx React or SharePoint Lists + Power Apps).

---

## Key Features

- **Zero-Friction Read-Only RRC View & FSE-Only Profiles:** Only Field Service Engineers have user profiles (no RRC user accounts or roles). Opening the app with no saved FSE lands straight on the read-only **RRC Matrix** with no blocking prompt. FSEs select their name from the top-bar **Active User** dropdown (or when clicking **FSE Timers**) to add/edit timers, log visits, and record `Activity Log` attribution.
- **Exact 6-Tier Visual Countdown System:**
  - `> warningDays` (default `21` days for airport passes): **Green** (`Active`)
  - `13–21` days (`<= warningDays`): **Yellow** (`Warning`)
  - `6–12` days: **Orange** (`Soon`)
  - `1–5` days: **Red** (`Urgent`)
  - `0` days (expiry / park day): **Dark Red Pulsing** (`PARKS TODAY` / `EXPIRES TODAY` — still swipeable)
  - `< 0` days: **Dark Red Pulsing** — **Parked** (`Inactivity`) or **Expired** (`FixedExpiry`)
- **Automatic Light & Dark Mode:** Follows the OS/browser `prefers-color-scheme` automatically (no manual theme toggle required).
- **Parked Pass Unpark Guard:** `Parked` airport passes replace one-tap `Log Visit Today` with **Log Unpark Visit**, requiring confirmation that the Pass Department arranged the airport unpark and the pass was swiped airside on that date (rejecting stale dates where `visitDate + intervalDays < today`).
- **Read-Only RRC Dispatch Matrix:** Priority summary cards plus filters for Airport, Category (defaults to `Airside All`), Status (`All`, `Expiring Soon`, `Due Today`, `Overdue`, `Active`), and Engineer search, with a toggle between **Dispatch Table** and **Airport × FSE Grid** (`30 FSEs × 10 UK Airports`). Clicking top-bar status summary pills jumps straight to the filtered Dispatch Table.
- **FSE User Management:** Add or delete FSE profiles (Name, Region, Email) via the **Users** modal; deleting an FSE archives their active timers while preserving Activity Log history.
- **Immutable Activity Log:** Records `activityDate` vs. `loggedTimestamp` (highlighting backdated entries), `loggedByName`, expiry transition, and notes.
- **SharePoint-Ready Data Boundary:** Zero direct `fetch()` calls in React components—every read/write flows through `IDataService` (`src/services/DataService.ts`) using flat scalar SharePoint-compatible columns and shared pure UTC date math (`src/domain/statusEngine.ts`). See [`docs/SHAREPOINT-PORTING-MAP.md`](docs/SHAREPOINT-PORTING-MAP.md).

---

## Quick Start (Local Development)

```bash
npm install --include=dev
npm run seed:reset
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- API (Express): `http://localhost:3001`

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run Vite dev server (`:5173`) + Express API (`:3001`) concurrently |
| `npm test` | Run Vitest suite (`statusEngine`, `JsonStore`, Express API, React UI smoke tests) |
| `npm run build` | TypeScript strict check (`tsc --noEmit`) + Vite production build (`dist/`) |
| `npm start` | Start production Express server serving both `/api/*` and built `dist/` on `:3001` |
| `npm run seed:reset` | Reset `server/data/store.json` to fresh relative demo data (30 FSEs, 10 UK airports) |

---

## Optional Containerized LAN Demo (Docker)

Runs as a single self-contained container mapped to host port **`8082`** (`8082 -> 3001`), isolated from production homelab stacks:

```bash
docker compose up -d --build
```

Then open `http://<host-ip>:8082`.
