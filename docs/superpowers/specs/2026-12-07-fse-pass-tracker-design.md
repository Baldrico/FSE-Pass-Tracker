# FSE Pass Tracker (POC & SharePoint Blueprint) — Design Document

**Date:** 2026-12-07
**Project Path:** `/home/matt/projects/fse-pass-tracker`
**Size:** Project (Full Design)

---

## 1. Intent & Why

Field Service Engineers (~30 FSEs) hold security passes across multiple airports, along with recurring compliance requirements (Van MOT, Airside Safety Training, First Aid). Most airports automatically **"park"** an airside pass if it is not swiped at the airport within a fixed inactivity window (typically 60 days, with airport-specific exceptions such as 30 or 90 days). Once parked by the airport, the pass cannot simply be swiped to reactivate—the FSE must contact the company Pass Department to arrange an airport unpark for a specific visit day, and physically use the pass on that day.

Today, two day-to-day operational questions need instant answers without friction:
1. **For RRC (Call Schedulers):** *"A job just came in at Gatwick—which FSEs hold a live, unparked pass for Gatwick right now?"*
2. **For FSEs:** *"How many days do I have left on each of my airport passes before one parks—so I know when a pass-swipe visit is needed—and when are my MOT/training renewals due?"*

This Proof-of-Concept (POC) provides a fast, mobile- and desktop-friendly web app to validate the daily workflow locally with FSEs and RRC, engineered from the ground up so its data model and service contract port 1:1 to **Microsoft SharePoint Online** (either as an SPFx React web part or as SharePoint Lists + Power Apps).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Instant RRC Dispatch Visibility:** Filter or view a matrix of all ~30 FSEs across airports to see who has an **Active**, **Expiring Soon**, or **Parked** pass.
- **Zero-Friction FSE Self-Service:** Mobile-first "My Timers" cards where FSEs can log a pass-swipe visit in one tap, backdate a recent swipe, log an unpark visit after arranging it with the Pass Department, and track custom compliance timers (MOT, training, full card expiry).
- **Open Team Access (No Auth Friction):** Both **FSE** and **RRC** can view and edit all timers. A lightweight top-bar **Active User** selector sets the current user context ("My Timers" owner + audit trail attribution), matching how SharePoint Online automatically resolves the signed-in Microsoft 365 user on a shared team site.
- **SharePoint-Ready Architecture:** All frontend reads and writes flow through a single `IDataService` interface (`src/services/DataService.ts`) using flat, SharePoint-List-compatible scalar columns, with status calculations executed by a shared pure TypeScript module (`src/domain/statusEngine.ts`) rather than trapped inside server-only SQL logic.
- **Transparent Activity History:** Every creation, edit, swipe visit, unpark visit, renewal, and archive action appends an immutable `ActivityLog` entry capturing both `activityDate` (when the event occurred) and `loggedTimestamp` (when it was recorded) plus `loggedByName`.

### Non-Goals & Anti-Goals
- **No Visit Scheduling or Pass Dept Workflow Engine:** The app does **not** schedule site visits, book unpark dates, or message the Pass Department. Real-world unparking happens externally between the FSE, the Pass Department, and the airport.
- **No 3rd-Party Reactivation Approval Queue:** Neither airport pass unparks nor compliance renewals are gated behind a manager/RRC approval queue. FSEs (and RRC) update status directly once an unpark visit or renewal has taken place.
- **No Complex Logins or Permission Lockouts:** No passwords, OAuth setup, or role-based edit blocks—anyone on the FSE/RRC team can view and update records.
- **No Corporate Tenant Coupling in POC:** Strictly clean-room and air-gapped using synthetic personas, registrations, and relative seed dates.

---

## 3. Constraints

1. **Single Data Boundary (`IDataService`):** UI components must never call `fetch()` directly. Every query and mutation passes through `src/services/DataService.ts`.
2. **SharePoint List Schema Fidelity:** Every persisted entity (`TrackerItems`, `ActivityLog`, `TimerTemplates`, `Users`) uses flat scalar properties mapping cleanly to SharePoint Online column types (`Single line of text`, `Choice`, `Number`, `DateOnly`, `Boolean`, `Note`). No nested JSON arrays or multi-table SQL joins.
3. **Calendar-Day Date Math (`YYYY-MM-DD`):** All date calculations use ISO calendar date strings (`YYYY-MM-DD`) normalized at UTC midnight so BST/GMT daylight-saving transitions never cause off-by-one countdown shifts.
4. **Host Isolation & Ports:**
   - Project stays self-contained in `/home/matt/projects/fse-pass-tracker` (separate from production `/opt/docker-compose` services).
   - Dev ports: Vite client on `5173`, Express API on `3001`.
   - Containerized LAN demo (`docker-compose.yml`): single container exposing host port `8082 -> 3001` (avoiding occupied host ports `3000`, `7575`, `8080`, `8085`–`8099`).
   - Dependency pin fix: align `@types/express` to `^4.17.21` to match `express@^4.21.2` under strict `tsc --noEmit`, and include `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom` for UI smoke tests.

---

## 4. Approaches Considered

### Approach A — SharePoint-Flat React SPA + Thin Express JSON Store + Shared `statusEngine` *(Selected)*
- **Structure:** Vite + React + Tailwind frontend talking via `ApiDataService` to an Express + local JSON file store (`server/data/store.json`), with pure status/date calculation in `src/domain/statusEngine.ts` shared by both client and server.
- **Trade-offs:** Requires a lightweight Node API process alongside Vite (or one Docker container), enabling multiple FSEs on phones and RRC on desktop to hit the same live state simultaneously during POC testing. Because `statusEngine` is pure TypeScript and records are flat, swapping `ApiDataService` for `SharePointRestDataService` (or translating formulas into Power Apps + Lists) requires zero data-model refactoring.

### Approach B — Browser-Only Static SPA (`localStorage` only) *(Rejected)*
- **Trade-offs:** Simplest static hosting, but isolates data inside each tester's browser—an FSE logging a swipe on mobile would never appear on RRC's desktop screen.

### Approach C — Normalized Relational SQLite Backend *(Rejected)*
- **Trade-offs:** Traditional multi-table SQL joins (`engineers` ↔ `airports` ↔ `passes` ↔ `visits`) map poorly to SharePoint Online Lists and hit Power Apps lookup/delegation limits, forcing a schema rewrite after the POC.

---

## 5. Domain Model & Business Logic

### 5.1 Personas & Active User Context (`UserProfile`)
- Fields: `id`, `name`, `email`, `role: 'FSE' | 'RRC'`, `region: string`.
- **Seeded Users:** 30 FSEs (including quick-pick personas **Alice Carter** and **Bob Singh**) + 4 RRC coordinators (including **Carol Davies** and **Dave Evans**).
- **Behavior *(Builder Call)*:** Both `'FSE'` and `'RRC'` have full read/write capabilities across the app. Selecting an FSE in the top-bar switcher sets "My Timers" to that engineer; if an RRC persona is active and views "My Timers", a secondary engineer dropdown lets them inspect any FSE's card view while keeping `loggedBy` attributed to the RRC user.

### 5.2 Unified Timer Model (`TrackerItem`)
Persisted fields (mirroring SharePoint `TrackerItems` list):
- `id`: string (`Title` / `ID` equivalent)
- `title`: string (e.g., `"Heathrow (LHR) Airside Pass"`, `"Van MOT — AB24 FSE"`)
- `category`: `'Airport Pass' | 'Vehicle' | 'Training' | 'Other'`
- `airportCode`: `string | null` (e.g., `'LHR'`, `'LGW'`, null for non-airport items)
- `airportName`: `string | null` (e.g., `'London Heathrow'`)
- `engineerId`: string
- `engineerName`: string (denormalized display name, matching SharePoint Person field display value)
- `mode`: `'Inactivity' | 'FixedExpiry'`
- `intervalDays`: `number | null` (required for `Inactivity`, e.g., `60`; optional renewal interval for `FixedExpiry`, e.g., `365`)
- `warningDays`: `number` (e.g., `14` for airport passes, `30` for MOT/training)
- `lastActivityDate`: `string | null` (`YYYY-MM-DD` — last airside swipe for `Inactivity`, or issue/completion date for `FixedExpiry`)
- `expiryDate`: `string` (`YYYY-MM-DD` — computed `lastActivityDate + intervalDays` stored on write for SharePoint sorting/indexing, or explicit expiry date for `FixedExpiry`)
- `notes`: `string`
- `isArchived`: `boolean`
- `updatedAt`: `string` (ISO timestamp)
- `updatedBy`: `string`

Computed runtime fields (`TrackerItemWithStatus`, produced by `computeTimerStatus(item, today)`):
- `effectiveExpiryDate`: `string` (`YYYY-MM-DD` — for `Inactivity`, `addDays(lastActivityDate, intervalDays)`; for `FixedExpiry`, `expiryDate`)
- `daysRemaining`: `number` (`diffDays(effectiveExpiryDate, today)`)
- `status`: `TimerStatus` (`'Active' | 'Expiring Soon' | 'Parked' | 'Expired'`)
- `urgencyTier`: `UrgencyTier` (`'green' | 'yellow' | 'orange' | 'red' | 'flashing' | 'overdue'`)

### 5.3 Status, Countdown Tiers & Mutation Rules (`src/domain/statusEngine.ts`)

1. **Status & Visual Countdown Tiers (User-Specified Thresholds):**
   - `daysRemaining < 0` (`today > effectiveExpiryDate`):
     - `status`: `'Parked'` (when `mode === 'Inactivity'`) or `'Expired'` (when `mode === 'FixedExpiry'`)
     - `urgencyTier`: `'overdue'` (distinct dark/crimson badge showing `"Parked Xd ago"` / `"Expired Xd ago"`)
   - `daysRemaining === 0` (on the expiry / park day — `"Parks today"` / `"Expires today"`):
     - `status`: `'Expiring Soon'`
     - `urgencyTier`: `'flashing'` (**Flashing Red / Black** animated alert style)
   - `1 <= daysRemaining <= 3` (3 days or less to expire):
     - `status`: `'Expiring Soon'`
     - `urgencyTier`: `'red'` (**Red** solid warning style)
   - `4 <= daysRemaining <= 7` (1 week or less to expire):
     - `status`: `'Expiring Soon'`
     - `urgencyTier`: `'orange'` (**Orange** warning style)
   - `8 <= daysRemaining <= warningDays` (2 weeks to expire when `warningDays = 14`, the default for airport passes; extends if a custom timer sets `warningDays > 14`):
     - `status`: `'Expiring Soon'`
     - `urgencyTier`: `'yellow'` (**Yellow** warning style)
   - `daysRemaining > Math.max(7, warningDays)` (or `daysRemaining > warningDays` when `warningDays < 7`):
     - `status`: `'Active'`
     - `urgencyTier`: `'green'` (**Green** active style)

2. **Logging a Visit on `Inactivity` Timers (`logVisit`):**
   - `activityDate` must be a valid `YYYY-MM-DD` with `activityDate <= today` (future dates rejected).
   - **When `Active` or `Expiring Soon` (`isUnpark = false`):**
     - Sets `lastActivityDate = max(existing lastActivityDate, activityDate)` so recording an older historical visit never rolls the pass expiry backwards.
     - Recomputes `expiryDate = addDays(lastActivityDate, intervalDays)` and appends an `ActivityLog` entry with `actionType: 'Visit'`.
   - **When `Parked`:**
     - Regular one-tap visit (`isUnpark = false`) is rejected by the API/UI with a clear message instructing the user to use **Log Unpark Visit** once the Pass Department unpark + site swipe has occurred (or, if explicitly submitted as an audit-only historical note `auditOnly = true`, records to `ActivityLog` without changing `lastActivityDate`).
     - **Confirmed Unpark Visit (`isUnpark = true`):** Requires `addDays(activityDate, intervalDays) >= today` (you cannot unpark a pass using a swipe date so far in the past that it would already be re-parked today). Updates `lastActivityDate = activityDate`, recomputes `expiryDate`, returns status to `Active` (or `Expiring Soon`), and appends `ActivityLog` with `actionType: 'Unpark'`.

3. **Renewing `FixedExpiry` Timers (`renewTimer`):**
   - Works in any status (`Active`, `Expiring Soon`, or `Expired`).
   - Accepts `newExpiryDate` (`YYYY-MM-DD`) and optional `completionDate` (`<= today`) + `notes`.
   - Updates `expiryDate = newExpiryDate` (and `lastActivityDate = completionDate ?? today`), recalculates status, and appends `ActivityLog` with `actionType: 'Renewal'`.

4. **Duplicate Airport Pass Guard *(Builder Call)*:**
   - Creating a new non-archived `Airport Pass` with an `airportCode` that the target `engineerId` already holds returns a validation error prompting the user to edit or log a visit on the existing pass instead.

### 5.4 Activity Log (`ActivityLogEntry`)
- Fields: `id`, `trackerItemId`, `itemTitle`, `category`, `airportCode`, `engineerId`, `engineerName`, `actionType: 'Created' | 'Updated' | 'Visit' | 'Unpark' | 'Renewal' | 'Archived'`, `activityDate` (`YYYY-MM-DD`), `loggedTimestamp` (ISO UTC timestamp), `loggedById`, `loggedByName`, `previousExpiryDate`, `newExpiryDate`, `notes`.

---

## 6. UI Structure & Workflows

1. **Persistent Top Bar:**
   - Brand header (`FSE Pass Tracker`), main view tabs (`My Timers`, `RRC Matrix`, `Activity Log`), live summary pills (`Expiring Soon`, `Parked`, `Expired`), and the **Active User** selector (featuring quick-switch personas at top, followed by all RRC & FSE users).

2. **Tab 1 — My Timers (Mobile-First Card Layout):**
   - Header shows selected engineer's pass summary + **+ Add Timer** button (and an engineer switcher when viewing as RRC).
   - Filter pills: `All`, `Airport Passes`, `Compliance (Vehicle / Training)`.
   - Sorted by urgency (`Parked`/`Expired` and `Expiring Soon` at top, then ascending `daysRemaining`).
   - Card actions:
     - `Inactivity` (`Active` / `Expiring Soon`): one-tap **Log Visit Today**, **Backdate Visit** modal, **Edit**.
     - `Inactivity` (`Parked`): **Log Unpark Visit** modal (includes confirmation checkbox/notice that Pass Dept arranged the airport unpark and site swipe was completed, date picker `<= today`, optional note), **Edit**.
     - `FixedExpiry`: **Renew** modal (pre-fills `today + intervalDays` when `intervalDays` is set, editable `newExpiryDate`, optional note), **Edit**.
   - **+ Add Timer Modal:** Quick-pick from `TimerTemplates` (10 airports + 3 compliance templates) or custom timer form (`title`, `category`, `mode`, `airportCode`, `intervalDays`, `warningDays`, initial date, `engineerId` defaulting to current FSE).

3. **Tab 2 — RRC Matrix (Desktop-First Dispatch View):**
   - **Filter Bar:** Airport dropdown (`All Airports` + 10 airports with live count), Category filter (defaults to **`Airport Pass`** so RRC immediately sees airside pass availability without Van MOT clutter; can switch to `All Categories`, `Vehicle`, `Training`), Status filter (`All`, `Live Only (Active + Expiring Soon)`, `Expiring Soon`, `Parked / Expired`), and Engineer search box.
   - **View Toggle:**
     - **Dispatch Table (Default):** Sorted by `effectiveExpiryDate` ascending (or grouped Live vs Parked when filtering a single airport), with inline quick-action buttons (`Log Visit Today`, `Backdate`, `Log Unpark`, `Renew`, `Edit`).
     - **Airport × FSE Grid:** Compact overview matrix (`30 FSEs × 10 Airports`) showing RAG status cells (`42d`, `6d`, `PKD`, `—`); clicking any cell opens the action modal for that pass or offers `+ Add Pass` if empty.

4. **Tab 3 — Activity Log:**
   - Filterable by Engineer, Airport/Search text, and Action Type.
   - Displays `activityDate` vs `loggedTimestamp` clearly (highlighting backdated entries where `activityDate !== loggedTimestamp.slice(0, 10)`), `loggedByName`, `actionType` badge, expiry transition (`previousExpiryDate → newExpiryDate`), and `notes`.

---

## 7. Seed Data & SharePoint Porting Deliverables

- **Relative Dynamic Seed (`server/seed.ts`):** Generates dates relative to `today` at seed time:
  - **30 FSEs** across UK regions + **4 RRC** coordinators.
  - **10 UK Airport Templates:** `LHR` (60d), `LGW` (60d), `MAN` (60d), `STN` (60d), `EDI` (60d), `BHX` (60d), `GLA` (60d), `BRS` (90d), `BFS` (30d), `NCL` (90d).
  - **3 Compliance Templates:** `Van MOT` (365d, 30d warn), `Airside Safety Training` (730d, 45d warn), `First Aid at Work` (1095d, 60d warn).
  - ~120–150 realistic `TrackerItems` and ~200 `ActivityLog` entries spanning `Active`, `Expiring Soon`, `Parked`, and `Expired` states, including backdated visits and unpark history.
- **SharePoint Porting Guide (`docs/SHAREPOINT-PORTING-MAP.md`):**
  - Exact SharePoint List column definitions (`TrackerItems`, `ActivityLog`, `TimerTemplates`), indexing recommendations, SPFx `SharePointRestDataService` implementation blueprint, and Power Apps (`Patch`, `Filter`, `SortByColumns`) equivalents without delegation warnings.

---

## 8. Left to the Builder

- Visual styling details (clean high-contrast Tailwind slate/emerald/amber/rose RAG palette, mobile tap targets `>= 44px`, keyboard-accessible modals).
- Atomic JSON write helper in `server/store.ts` (`writeFileSync` via temp file rename so concurrent requests cannot corrupt `store.json`, plus in-memory/temp store isolation for tests).
- Express route structure (`/api/users`, `/api/templates`, `/api/timers`, `/api/timers/:id`, `/api/timers/:id/visit`, `/api/timers/:id/renew`, `/api/audit`, `/api/seed/reset`) serving both API and static `dist/` in production/Docker mode.
- Vitest suite covering `statusEngine`, API integration endpoints, and React Testing Library UI smoke tests.
