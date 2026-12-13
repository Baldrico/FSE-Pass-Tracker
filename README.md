# FSE Pass Tracker (POC & SharePoint Blueprint)

A mobile- and desktop-friendly Proof-of-Concept web application for Field Service Engineers (**FSE**) and Resource & Routing Coordinators (**RRC**) to track airside airport pass inactivity windows, Airside Driving Permits (ADP), Airside Van Passes, and recurring compliance timers (Security Clearance, Vehicle & Fleet, Health/Safety/Training, Tools & Calibration), architected for 1:1 porting to **Microsoft SharePoint Online** (SPFx React or SharePoint Lists + Power Apps).

---

## How It Works

- **Read-Only RRC Matrix by Default:** Opening the app with no saved FSE lands directly on the read-only **RRC Matrix** with no login wall or blocking user picker. Coordinators can immediately view priority cards, filter by Region (North or South), Airport, Category (defaults to `Airside All`), Status (`All`, `Live`, `Expiring Soon`, `Due Today`, `Overdue`), or Engineer search, and switch between the **Airport × FSE Grid** (the default view, `20 FSEs × 16 UK Airports`) and the **Dispatch Table**. Clicking the top-bar status pills (`Expiring Soon`, `Due Today`, `Parked / Expired`) jumps straight to the filtered Dispatch Table. In the Dispatch Table, click any column header to sort, use **Group by** to bucket rows by engineer or airport, and **Export CSV** (Dispatch Table only) to download the rows on screen. **Print** gives a clean printable copy. Filters carry across both views, and grid search also matches pass notes and titles.
- **FSE-Only User Profiles:** Only Field Service Engineers have user profiles (`name`, `region`, `email`) — there are no RRC user accounts or roles. FSEs pick their name from the top-bar **Active User** dropdown or when clicking **FSE Timers** (which opens a searchable, dismissible FSE picker). Selection persists in `localStorage` (`fse-active-user`), and clicking the top-left **FSE Pass Tracker** header resets the session back to the read-only RRC Matrix.
- **FSE Timers (Self-Service):** Once an FSE is selected, **FSE Timers** displays their airport passes and compliance timers with:
  - **Two-Tap `Log Visit Today`:** Requires a second tap (`Confirm for <Engineer>`) to prevent accidental swipes. A toast then offers **Undo** for 8 seconds, which reverses the visit if the timer hasn't changed since (the reversal is recorded in the Activity Log, not erased).
  - **Backdate Visit:** Record a recent airside swipe with audit tracking of `activityDate` vs. `loggedTimestamp`.
  - **Parked Passes:** `Parked` airport passes show `Log Visit`. Logging any visit (today or backdated) reactivates the pass, so there is no separate unpark step.
  - **Renew, Add, Edit & Archive:** Manage fixed-expiry compliance timers and airside permits using a grouped **Quick-Fill from Template** picker and icon-coded category selector, with reassignment warnings if changing a timer's owner.
- **Pass Templates:** Settings → Manage Templates. Add compliance templates (not airside), edit names, descriptions and default interval/warning days, and archive or restore templates. Changes apply to new passes only.
- **Locations:** Add, archive, restore or remove airports and other sites from **Settings → Manage Locations**. Airside passes can only be placed at active Airport locations. A location that still has passes or permits can be archived but not removed.
- **FSE User Management:** Add or delete FSE profiles via **Settings → Manage Users**. Deleting an FSE archives their active timers while preserving Activity Log history.
- **Immutable Activity Log:** Records every creation, visit, renewal, edit, and archive with `activityDate`, `loggedTimestamp` (highlighting backdated entries), `loggedByName`, expiry transitions, and notes. Location and template changes are recorded there too. Times and day headings are shown in London time.

---

## Tracked Timer Types & 6-Tier Urgency System

### Timer Categories
- **Airport Pass (`Inactivity`):** Resets on airside swipe (e.g. 30 / 60 / 90-day inactivity windows across 16 UK airports, default 21-day warning).
- **Airside Driving Permit (`FixedExpiry`):** 3-year permit per airport (`ADP` tag).
- **Airside Van Pass (`FixedExpiry`):** 1-year pass per airport (`Van` tag).
- **Security Clearance (`FixedExpiry`):** CTC / SC / Counter-Terrorist and background clearances.
- **Vehicle (`FixedExpiry`):** Van MOT, service intervals, insurance, and fleet checks.
- **Training (`FixedExpiry`):** Airside Safety, First Aid, Manual Handling, Working at Height, and site induction refreshers.
- **Tools & Calibration (`FixedExpiry`):** Test equipment calibration, PAT testing, and van kit inspections.
- **Other (`FixedExpiry` / `Inactivity`):** Custom timers not covered by the built-in templates.

### 6-Tier Visual Countdown
- `> warningDays` (default `21` days for airport passes): **Green** (`Active`)
- `13–21` days (`<= warningDays`): **Yellow** (`Warning`)
- `6–12` days: **Orange** (`Soon`)
- `1–5` days: **Red** (`Urgent`)
- `0` days (expiry / park day): **Dark Red Pulsing** (`PARKS TODAY` / `EXPIRES TODAY` — still swipeable)
- `< 0` days: **Dark Red Pulsing** — **Parked** (`Inactivity`) or **Expired** (`FixedExpiry`)

### Appearance
- **Automatic Light & Dark Mode:** Follows the OS/browser `prefers-color-scheme` automatically (no manual theme toggle).

---

## Architecture & SharePoint Readiness

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons.
- **Backend:** Express 4 REST API backed by a local JSON store (`server/data/store.json`) with automatic legacy migration on load. The store file is written owner-only (`0600`).
- **Attribution & access:** every change must send `x-actor-id` and `x-actor-name` headers, so the Activity Log never guesses who acted. The API is same-origin only (no cross-origin access). Responses carry `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` headers. There is no login yet; access control waits for the SharePoint identity work.
- **Free-text limits:** names, titles, notes and descriptions are length-capped on the server.
- **SharePoint-Ready Data Boundary:** Zero direct `fetch()` calls in React components — every read/write flows through `IDataService` (`src/services/DataService.ts`) using flat scalar SharePoint-compatible columns and shared pure UTC date math (`src/domain/statusEngine.ts`). See [`docs/SHAREPOINT-PORTING-MAP.md`](docs/SHAREPOINT-PORTING-MAP.md).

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
| `npm test` | Run Vitest suite (`statusEngine`, `JsonStore`, locations, templates, hardening, CSV export, Express API, React UI smoke tests) |
| `npm run build` | TypeScript strict check (`tsc --noEmit`) + Vite production build (`dist/`) |
| `npm start` | Start production Express server serving both `/api/*` and built `dist/` on `:3001` |
| `npm run seed:reset` | Reset the store to fresh demo data (20 FSEs, 16 UK airports). Writes to `DATA_PATH` if set, otherwise `server/data/store.json` |

---

## Containerized LAN Demo (Docker)

Runs as a single self-contained container mapped to host port **`8082`** (`8082 -> 3001`), with persistent store data mounted at `./server/data`:

```bash
docker compose up -d --build
```

Then open `http://<host-ip>:8082`.
