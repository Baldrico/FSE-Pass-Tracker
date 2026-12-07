# FSE Pass Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a SharePoint-ready FSE Pass Tracker POC web application tracking ~30 FSEs across inactivity-based airport passes and fixed-expiry compliance timers, with exact visual countdown tiers (14d yellow, 7d orange, 3d red, 0d flashing red/black, <0d parked/expired) and open FSE/RRC access.

**Architecture:** A flat, SharePoint-List-mirrored domain layer (`src/types/tracker.ts`) and pure `YYYY-MM-DD` UTC status/countdown engine (`src/domain/statusEngine.ts`) are shared between a React 19 + Vite + Tailwind v4 SPA and a thin Express 4 + atomic JSON file backend (`server/`). All UI components access data exclusively via `IDataService` (`src/services/DataService.ts`) so `ApiDataService` can be swapped 1:1 for SPFx `SharePointRestDataService` or Power Apps List formulas (`docs/SHAREPOINT-PORTING-MAP.md`).

**Tech Stack:** TypeScript 5.7, React 19, Vite 6, Tailwind CSS 4 (`@tailwindcss/vite`), Lucide React, Node.js + Express 4 (`tsx`), Vitest 3 + React Testing Library + Supertest, Docker (`node:20-alpine` on host port `8082 -> 3001`).

**Spec:** `/home/matt/projects/fse-pass-tracker/docs/superpowers/specs/2026-12-07-fse-pass-tracker-design.md`

## Global Constraints

- Project root is `/home/matt/projects/fse-pass-tracker` (keep completely isolated from `/opt/docker-compose`).
- Zero direct `fetch()` calls inside React UI components or pages; all reads/writes pass through `IDataService` (`src/services/DataService.ts`).
- Both `FSE` and `RRC` personas have full read/write capabilities—no auth walls, RBAC edit blocks, visit scheduling, or 3rd-party reactivation approval queues.
- Visual urgency tiers for countdowns: `daysRemaining < 0` → `'overdue'` (`Parked` for `Inactivity`, `Expired` for `FixedExpiry`); `daysRemaining === 0` → `'flashing'` (flashing red/black); `1..3` → `'red'`; `4..7` → `'orange'`; `8..warningDays` (default `14` for airport passes) → `'yellow'`; above `warningDays` (and `> 7` when `warningDays >= 8`, or `> warningDays` when custom `warningDays < 8`) → `'green'` (`Active`).
- Pin `@types/express` to `^4.17.21` to match `express@^4.21.2` under strict `tsc --noEmit`.
- Ports: Vite dev `5173`, Express API `3001`, Docker Compose host port `8082 -> 3001` (do not bind `3000`, `7575`, `8080`, or `8085`–`8099`).

## Review Focus

1. **Invalid or DST-crossing calendar strings (`"2026-02-30"`, non-ISO strings, `2026-03-29` UK BST transition):** `parseIsoDate` must reject roll-over dates like Feb 30 and execute pure UTC day math so 60-day pass intervals never drift by 1 day across DST changes (pinned in Task 1).
2. **Exact boundary transitions across all 6 visual urgency tiers (`15d`, `14d`, `8d`, `7d`, `4d`, `3d`, `1d`, `0d`, `-1d`):** Off-by-one `<` vs `<=` comparisons would violate the 2-week yellow / 1-week orange / 3-day red / 0-day flashing red-black spec (pinned in Task 1 & Task 5).
3. **Backdating an older historical visit onto an active pass (`activityDate < existing lastActivityDate`):** Must append to `ActivityLog` while keeping `lastActivityDate = max(existing, activityDate)` so logging a forgotten earlier swipe never shortens remaining pass life (pinned in Task 1 & Task 3).
4. **Unparking a `Parked` pass with unconfirmed `isUnpark: false`, future `activityDate > today`, or stale `addDays(activityDate, intervalDays) < today`:** Must reject with a descriptive validation error and leave the pass `Parked` (pinned in Task 1 & Task 3).
5. **Missing `store.json` on fresh boot or concurrent write mutations:** `JsonStore` must auto-seed when the data file is absent and write via atomic temp-file rename so parallel updates never corrupt JSON state (pinned in Task 2).

---

### Task 1: Dependencies, Domain Types, Shared `statusEngine`, `DataService` & SharePoint Porting Map

**Files:**
- Modify: `/home/matt/projects/fse-pass-tracker/package.json`
- Modify: `/home/matt/projects/fse-pass-tracker/vite.config.ts`
- Create: `/home/matt/projects/fse-pass-tracker/tests/setup.ts`
- Create: `/home/matt/projects/fse-pass-tracker/src/types/tracker.ts`
- Create: `/home/matt/projects/fse-pass-tracker/src/domain/statusEngine.ts`
- Create: `/home/matt/projects/fse-pass-tracker/src/services/DataService.ts`
- Create: `/home/matt/projects/fse-pass-tracker/docs/SHAREPOINT-PORTING-MAP.md`
- Test: `/home/matt/projects/fse-pass-tracker/tests/statusEngine.test.ts`

**Interfaces:**
- Consumes: Existing `package.json`, `tsconfig.json`, `vite.config.ts`.
- Produces:
  - `src/types/tracker.ts`:
    - `UserRole = 'FSE' | 'RRC'`
    - `TimerCategory = 'Airport Pass' | 'Vehicle' | 'Training' | 'Other'`
    - `TimerMode = 'Inactivity' | 'FixedExpiry'`
    - `TimerStatus = 'Active' | 'Expiring Soon' | 'Parked' | 'Expired'`
    - `UrgencyTier = 'green' | 'yellow' | 'orange' | 'red' | 'flashing' | 'overdue'`
    - `ActivityActionType = 'Created' | 'Updated' | 'Visit' | 'Unpark' | 'Renewal' | 'Archived'`
    - `UserProfile`, `TimerTemplate`, `TrackerItem`, `TrackerItemWithStatus`, `ActivityLogEntry`
    - `TimerFilter`, `AuditFilter`, `CreateTimerInput`, `UpdateTimerInput`, `LogVisitInput` (`{ activityDate: string; isUnpark?: boolean; notes?: string }`), `RenewTimerInput` (`{ newExpiryDate: string; completionDate?: string; notes?: string }`)
  - `src/domain/statusEngine.ts`:
    - `DomainValidationError extends Error`
    - `todayIso(now?: Date): string`
    - `isValidIsoDate(dateStr: string): boolean`
    - `addDays(isoDate: string, days: number): string`
    - `diffDays(targetIsoDate: string, baseIsoDate: string): number`
    - `computeUrgencyTier(daysRemaining: number, warningDays: number): UrgencyTier`
    - `computeTimerStatus(item: TrackerItem, today?: string): TrackerItemWithStatus`
    - `applyVisitToTimer(item: TrackerItem, input: LogVisitInput, today: string): { updatedFields: Pick<TrackerItem, 'lastActivityDate' | 'expiryDate'>; actionType: 'Visit' | 'Unpark' }`
    - `applyRenewalToTimer(item: TrackerItem, input: RenewTimerInput, today: string): Pick<TrackerItem, 'lastActivityDate' | 'expiryDate'>`
  - `src/services/DataService.ts`:
    - `IDataService` (`getUsers`, `getTemplates`, `getTimers`, `createTimer`, `updateTimer`, `archiveTimer`, `logVisit`, `renewTimer`, `getAuditLog`, `resetSeed`)
    - `ApiDataService implements IDataService` + singleton `apiDataService`

- [ ] **Step 1: Update `package.json` & `vite.config.ts`, install dependencies, and create `tests/setup.ts`**

Pin `@types/express` to `"^4.17.21"`, add devDependencies `"@testing-library/jest-dom": "^6.6.3"`, `"@testing-library/react": "^16.2.0"`, `"@testing-library/user-event": "^14.6.1"`, `"@types/supertest": "^6.0.2"`, `"jsdom": "^26.0.0"`, `"supertest": "^7.0.0"`. Configure `test` in `vite.config.ts` (`environment: 'jsdom'`, `globals: true`, `setupFiles: ['./tests/setup.ts']`) plus `server.watch.ignored: ['**/node_modules/**', '**/server/data/**']`. Run `npm install --include=dev --no-audit --no-fund` in `/home/matt/projects/fse-pass-tracker`.

- [ ] **Step 2: Write failing unit tests in `tests/statusEngine.test.ts`**

```typescript
import { describe, expect, it } from 'vitest';
import {
  addDays,
  applyRenewalToTimer,
  applyVisitToTimer,
  computeTimerStatus,
  computeUrgencyTier,
  DomainValidationError,
  isValidIsoDate,
} from '../src/domain/statusEngine';
import type { TrackerItem } from '../src/types/tracker';

const basePass: TrackerItem = {
  id: 'item-1',
  title: 'Heathrow (LHR) Airside Pass',
  category: 'Airport Pass',
  airportCode: 'LHR',
  airportName: 'London Heathrow',
  engineerId: 'fse-alice',
  engineerName: 'Alice Carter',
  mode: 'Inactivity',
  intervalDays: 60,
  warningDays: 14,
  lastActivityDate: '2026-10-23',
  expiryDate: '2026-12-22',
  notes: '',
  isArchived: false,
  updatedAt: '2026-10-23T10:00:00.000Z',
  updatedBy: 'Alice Carter',
};

describe('statusEngine', () => {
  it('rejects impossible rollover dates and preserves exact UTC day math across UK DST', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-12-07')).toBe(true);
    expect(addDays('2026-03-01', 60)).toBe('2026-04-30');
  });

  it('maps exact urgency tiers: >14 green, 14..8 yellow, 7..4 orange, 3..1 red, 0 flashing, <0 overdue', () => {
    expect(computeUrgencyTier(15, 14)).toBe('green');
    expect(computeUrgencyTier(14, 14)).toBe('yellow');
    expect(computeUrgencyTier(8, 14)).toBe('yellow');
    expect(computeUrgencyTier(7, 14)).toBe('orange');
    expect(computeUrgencyTier(4, 14)).toBe('orange');
    expect(computeUrgencyTier(3, 14)).toBe('red');
    expect(computeUrgencyTier(1, 14)).toBe('red');
    expect(computeUrgencyTier(0, 14)).toBe('flashing');
    expect(computeUrgencyTier(-1, 14)).toBe('overdue');
  });

  it('computes Active, Expiring Soon (including day 0 flashing), Parked, and Expired statuses', () => {
    expect(computeTimerStatus(basePass, '2026-12-07')).toMatchObject({
      daysRemaining: 15,
      status: 'Active',
      urgencyTier: 'green',
    });
    expect(computeTimerStatus(basePass, '2026-12-22')).toMatchObject({
      daysRemaining: 0,
      status: 'Expiring Soon',
      urgencyTier: 'flashing',
    });
    expect(computeTimerStatus(basePass, '2026-12-23')).toMatchObject({
      daysRemaining: -1,
      status: 'Parked',
      urgencyTier: 'overdue',
    });
  });

  it('keeps newer lastActivityDate when logging an older backdated swipe on an active pass', () => {
    const res = applyVisitToTimer(
      { ...basePass, lastActivityDate: '2026-12-05', expiryDate: '2027-02-03' },
      { activityDate: '2026-11-20' },
      '2026-12-07'
    );
    expect(res.actionType).toBe('Visit');
    expect(res.updatedFields.lastActivityDate).toBe('2026-12-05');
    expect(res.updatedFields.expiryDate).toBe('2027-02-03');
  });

  it('blocks regular visits on Parked passes and validates unpark visit dates', () => {
    const parked = { ...basePass, lastActivityDate: '2026-09-01', expiryDate: '2026-10-31' };
    expect(() =>
      applyVisitToTimer(parked, { activityDate: '2026-12-07', isUnpark: false }, '2026-12-07')
    ).toThrow(DomainValidationError);
    expect(() =>
      applyVisitToTimer(parked, { activityDate: '2026-09-15', isUnpark: true }, '2026-12-07')
    ).toThrow(DomainValidationError);
    expect(() =>
      applyVisitToTimer(parked, { activityDate: '2026-12-08', isUnpark: true }, '2026-12-07')
    ).toThrow(DomainValidationError);

    const unparked = applyVisitToTimer(
      parked,
      { activityDate: '2026-12-06', isUnpark: true },
      '2026-12-07'
    );
    expect(unparked).toEqual({
      actionType: 'Unpark',
      updatedFields: { lastActivityDate: '2026-12-06', expiryDate: '2027-02-04' },
    });
  });

  it('allows renewing an Expired FixedExpiry compliance item directly', () => {
    const expiredMot: TrackerItem = {
      ...basePass,
      title: 'Van MOT — AB24 FSE',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      intervalDays: 365,
      warningDays: 30,
      lastActivityDate: '2025-11-01',
      expiryDate: '2026-11-01',
    };
    expect(computeTimerStatus(expiredMot, '2026-12-07').status).toBe('Expired');
    const renewed = applyRenewalToTimer(
      expiredMot,
      { newExpiryDate: '2027-12-07', completionDate: '2026-12-07' },
      '2026-12-07'
    );
    expect(renewed).toEqual({ lastActivityDate: '2026-12-07', expiryDate: '2027-12-07' });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/statusEngine.test.ts`
Expected: FAIL (`Cannot find module '../src/domain/statusEngine'`)

- [ ] **Step 4: Implement `src/types/tracker.ts`, `src/domain/statusEngine.ts`, `src/services/DataService.ts`, and `docs/SHAREPOINT-PORTING-MAP.md`**

- `computeUrgencyTier(daysRemaining, warningDays)`:
  - `< 0` → `'overdue'`
  - `=== 0` → `'flashing'`
  - `<= 3` → `'red'`
  - `<= 7` → `'orange'`
  - `<= warningDays` → `'yellow'`
  - otherwise → `'green'`
- `computeTimerStatus(item, today)` sets `status = 'Active'` iff `urgencyTier === 'green'`, `'Parked'`/`'Expired'` iff `urgencyTier === 'overdue'`, and `'Expiring Soon'` for `'yellow' | 'orange' | 'red' | 'flashing'`.
- `ApiDataService` wraps all `/api/*` endpoints, sending actor headers (`x-actor-id`, `x-actor-name`, `x-actor-role`) or body `actor` payload and throwing `DataServiceError` with server error messages on non-2xx responses.
- `docs/SHAREPOINT-PORTING-MAP.md` documents exact SharePoint List columns (`TrackerItems`, `ActivityLog`, `TimerTemplates`), indexing (`EngineerId`, `AirportCode`, `ExpiryDate`, `Category`), SPFx `SharePointRestDataService` class implementation, and delegation-safe Power Apps formulas including the 6-tier RAG color Switch formula.

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest run tests/statusEngine.test.ts && npx tsc --noEmit`
Expected: PASS (all `statusEngine` assertions green, `0` TypeScript errors)

---

### Task 2: Atomic JSON Store & Dynamic Relative Seed Data (`server/seed.ts`, `server/store.ts`)

**Files:**
- Create: `/home/matt/projects/fse-pass-tracker/server/seed.ts`
- Create: `/home/matt/projects/fse-pass-tracker/server/store.ts`
- Test: `/home/matt/projects/fse-pass-tracker/tests/store.test.ts`

**Interfaces:**
- Consumes: `src/types/tracker.ts`, `src/domain/statusEngine.ts`.
- Produces:
  - `server/seed.ts`:
    - `StoreData` (`{ users: UserProfile[]; templates: TimerTemplate[]; items: TrackerItem[]; auditLog: ActivityLogEntry[] }`)
    - `buildSeedStore(today?: string): StoreData` (30 FSEs including `fse-alice` Alice Carter & `fse-bob` Bob Singh; 4 RRC coordinators including `rrc-carol` Carol Davies & `rrc-dave` Dave Evans; 10 UK airport templates `LHR`, `LGW`, `MAN`, `STN`, `EDI`, `BHX`, `GLA` at 60d/14d, `BRS` & `NCL` at 90d/14d, `BFS` at 30d/14d; 3 compliance templates `Van MOT` 365d/30d, `Airside Safety Training` 730d/45d, `First Aid at Work` 1095d/60d; ~130 items spanning all 6 urgency tiers `green`, `yellow`, `orange`, `red`, `flashing` (`daysRemaining === 0`), and `overdue` (`Parked` & `Expired`) plus backdated/unpark audit entries).
  - `server/store.ts`:
    - `JsonStore` constructor `(filePath?: string, clock?: () => Date)`
    - Methods: `getUsers()`, `getTemplates()`, `getTimers(filters?)`, `createTimer(input, actor)`, `updateTimer(id, input, actor)`, `archiveTimer(id, actor)`, `logVisit(id, input, actor)`, `renewTimer(id, input, actor)`, `getAuditLog(filters?)`, `resetToSeed()`

- [ ] **Step 1: Write failing store tests in `tests/store.test.ts`**

Cover:
1. Auto-seeding when a temp `store.json` path does not exist, verifying 30 FSEs, 4 RRC, 13 templates (10 airports + 3 compliance), and items present across every `UrgencyTier` (`green`, `yellow`, `orange`, `red`, `flashing`, `overdue`).
2. Duplicate active airport pass rejection for the same `(engineerId, airportCode)`, while allowing creation after archiving the old pass.
3. Parallel mutations (`Promise.all` of 10 `logVisit` calls) completing without corrupting JSON on disk and recording 10 distinct `ActivityLog` entries.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/store.test.ts`
Expected: FAIL (`Cannot find module '../server/store'`)

- [ ] **Step 3: Implement `server/seed.ts` (including CLI `--reset` support) and `server/store.ts`**

Use atomic write-to-temp-and-rename (`${this.filePath}.tmp.${process.pid}.${++this.writeSeq}` → `fs.renameSync`) in `JsonStore` so readers never observe partial JSON.

- [ ] **Step 4: Run store tests and seed CLI check**

Run: `npx vitest run tests/store.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 3: Express REST API Server (`server/app.ts`, `server/index.ts`)

**Files:**
- Create: `/home/matt/projects/fse-pass-tracker/server/app.ts`
- Create: `/home/matt/projects/fse-pass-tracker/server/index.ts`
- Test: `/home/matt/projects/fse-pass-tracker/tests/api.test.ts`

**Interfaces:**
- Consumes: `server/store.ts`, `src/domain/statusEngine.ts`, `src/types/tracker.ts`.
- Produces:
  - `createApp(store: JsonStore, options?: { staticDir?: string }): express.Express`
  - Endpoints:
    - `GET` & `HEAD /api/health` → `{ status: 'ok', today }`
    - `GET /api/users` → `UserProfile[]`
    - `GET /api/templates` → `TimerTemplate[]`
    - `GET /api/timers` (query filters: `engineerId`, `airportCode`, `category`, `status`, `search`, `includeArchived`) → `TrackerItemWithStatus[]` (default sorted by `effectiveExpiryDate` ascending)
    - `POST /api/timers` → `201 TrackerItemWithStatus` (`400` on duplicate airport pass or invalid dates)
    - `PATCH /api/timers/:id` → `200 TrackerItemWithStatus`
    - `DELETE /api/timers/:id` → archives timer (`204`)
    - `POST /api/timers/:id/visit` → `200 TrackerItemWithStatus` (`400` on unconfirmed parked pass or future/stale date)
    - `POST /api/timers/:id/renew` → `200 TrackerItemWithStatus`
    - `GET /api/audit` (query filters: `engineerId`, `trackerItemId`, `actionType`, `search`) → `ActivityLogEntry[]` (newest `loggedTimestamp` first)
    - `POST /api/seed/reset` → `200 { ok: true, count: number }`
    - Catch-all `/api/*` → `404 { error: 'API route not found' }`

- [ ] **Step 1: Write failing Supertest API suite in `tests/api.test.ts`**

Exercise: `GET /api/health` + `HEAD /api/health`, `GET /api/timers?category=Airport%20Pass`, `POST /api/timers` + duplicate airport `400`, `POST /api/timers/:id/visit` (active swipe, older backdated swipe keeping newer `lastActivityDate`, parked regular visit `400`, confirmed unpark `200`), `POST /api/timers/:id/renew` on expired MOT by FSE, `GET /api/audit` showing `activityDate` vs `loggedTimestamp` and RRC `loggedByName` when RRC edits an FSE pass, and `GET /api/does-not-exist` returning `404` JSON.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/api.test.ts`
Expected: FAIL (`Cannot find module '../server/app'`)

- [ ] **Step 3: Implement `server/app.ts` and `server/index.ts`**

Map `DomainValidationError` to HTTP `400 { error: err.message }` and missing IDs to HTTP `404 { error: err.message }`. In `server/app.ts`, if `options?.staticDir` exists on disk, serve static assets and fall back non-`/api` `GET`/`HEAD` routes to `index.html`.

- [ ] **Step 4: Run API tests**

Run: `npx vitest run tests/api.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 4: Visual Urgency Styles, TopBar, StatusBadge & Action Modals

**Files:**
- Modify: `/home/matt/projects/fse-pass-tracker/index.html`
- Modify: `/home/matt/projects/fse-pass-tracker/src/index.css`
- Create: `/home/matt/projects/fse-pass-tracker/src/components/StatusBadge.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/components/TopBar.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/components/VisitModal.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/components/RenewModal.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/components/TimerFormModal.tsx`

**Interfaces:**
- Consumes: `src/types/tracker.ts`, `src/domain/statusEngine.ts`.
- Produces:
  - `.urgency-flashing` CSS animation in `src/index.css` (`@keyframes flashRedBlack` alternating `#dc2626` red and `#09090b` black background with `#ffffff` bold text and crisp ring).
  - `StatusBadge({ item, compact? })`: renders urgency color pill + countdown text:
    - `green`: emerald badge (`Active · 42d left`)
    - `yellow`: yellow badge (`2w Warning · 12d left` / `12d left`)
    - `orange`: orange badge (`1w Warning · 6d left` / `6d left`)
    - `red`: solid red badge (`Urgent · 2d left` / `2d left`)
    - `flashing`: `.urgency-flashing` red/black animated badge (`PARKS TODAY` / `EXPIRES TODAY`)
    - `overdue`: dark slate/rose badge (`PARKED · 12d ago` / `EXPIRED · 12d ago`)
  - `TopBar`: app title, tab switcher (`my-timers`, `rrc-matrix`, `activity-log`), live summary pills (`Expiring Soon`, `Parks/Expires Today`, `Parked / Expired`), and `Active User` `<select>` (Quick Personas optgroup: `FSE: Alice Carter`, `FSE: Bob Singh`, `RRC: Carol Davies`, `RRC: Dave Evans`, followed by all RRC & all 30 FSEs).
  - `VisitModal`, `RenewModal`, `TimerFormModal`: accessible dialog modals receiving `onSubmit` callbacks (no `fetch()` inside modals).

- [ ] **Step 1: Update `index.html` (inline data-URI SVG badge icon) and `src/index.css` (`@keyframes flashRedBlack` + `.urgency-flashing`)**

- [ ] **Step 2: Implement `StatusBadge.tsx`, `TopBar.tsx`, `VisitModal.tsx`, `RenewModal.tsx`, and `TimerFormModal.tsx`**

Ensure `VisitModal` in unpark mode (`item.status === 'Parked'`) displays the Pass Department unpark reminder and requires checking *"Pass Dept arranged the airport unpark and pass was swiped airside on this date"* before enabling submit.

- [ ] **Step 3: Verify TypeScript compilation**

Run: `npx tsc --noEmit`
Expected: PASS (`0` errors)

---

### Task 5: Pages (`MyTimersPage`, `RrcMatrixPage`, `ActivityLogPage`), `App.tsx` & UI Smoke Tests

**Files:**
- Create: `/home/matt/projects/fse-pass-tracker/src/pages/MyTimersPage.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/pages/RrcMatrixPage.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/pages/ActivityLogPage.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/App.tsx`
- Create: `/home/matt/projects/fse-pass-tracker/src/main.tsx`
- Test: `/home/matt/projects/fse-pass-tracker/tests/ui.smoke.test.tsx`

**Interfaces:**
- Consumes: `src/services/DataService.ts`, `src/types/tracker.ts`, `src/domain/statusEngine.ts`, `src/components/*`.
- Produces:
  - `App({ dataService = apiDataService })`
  - `MyTimersPage`: FSE mobile-first card grid sorted by urgency (`flashing` / `overdue` / `red` / `orange` / `yellow` / `green`), category filter chips, engineer-inspector dropdown when Active User has role `'RRC'`, one-tap `Log Visit Today` on active/expiring passes, `Log Unpark Visit` on parked passes, `Renew` on fixed-expiry items, and `+ Add Timer`.
  - `RrcMatrixPage`: Filter bar (`Airport`, `Category` defaulting to `'Airport Pass'`, `Status`, `Search`), view toggle between **Dispatch Table** (default sorted by `effectiveExpiryDate` ascending with inline actions) and **Airport × FSE Grid** (`30 FSEs × 10 Airports` matrix cells colored by `urgencyTier`, clickable to open actions or add a pass).
  - `ActivityLogPage`: Filterable audit table highlighting backdated rows (`activityDate !== loggedTimestamp.slice(0, 10)`).

- [ ] **Step 1: Write failing UI smoke tests in `tests/ui.smoke.test.tsx`**

Using an in-memory `IDataService` implementation backed by `JsonStore` on a temp directory:
1. Renders `App`, verifies all countdown tier styles (`yellow` at 14d, `orange` at 7d, `red` at 3d, `.urgency-flashing` on `PARKS TODAY` at 0d, and `PARKED` at <0d).
2. Active User defaults to `FSE: Alice Carter` on `My Timers`; tapping `Log Visit Today` resets an expiring pass to `Active` (`green`).
3. Clicking `Log Unpark Visit` on a `Parked` pass requires confirming the Pass Dept checkbox and unparks the pass back to `Active`.
4. Switching Active User to `RRC: Carol Davies` opens/allows `RRC Matrix`, filters by airport (e.g. `LGW`), toggles to `Airport × FSE Grid`, and logs an edit attributed to `Carol Davies` in `Activity Log`.
5. Assert `git grep`/code scan confirms zero `fetch(` calls outside `src/services/DataService.ts`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui.smoke.test.tsx`
Expected: FAIL (`Cannot find module '../src/App'`)

- [ ] **Step 3: Implement `MyTimersPage.tsx`, `RrcMatrixPage.tsx`, `ActivityLogPage.tsx`, `App.tsx`, and `main.tsx`**

- [ ] **Step 4: Run full Vitest suite and production build**

Run: `npm test && npm run build`
Expected: PASS (all unit, store, API, and UI smoke tests pass; `vite build` succeeds cleanly)

---

### Task 6: Docker Packaging (`Dockerfile`, `docker-compose.yml`), `README.md` & Live End-to-End Verification

**Files:**
- Create: `/home/matt/projects/fse-pass-tracker/Dockerfile`
- Create: `/home/matt/projects/fse-pass-tracker/docker-compose.yml`
- Create: `/home/matt/projects/fse-pass-tracker/.dockerignore`
- Create: `/home/matt/projects/fse-pass-tracker/.gitignore`
- Create: `/home/matt/projects/fse-pass-tracker/README.md`

**Interfaces:**
- Consumes: Built `dist/`, `server/`, `package.json`.
- Produces: Single-command local dev (`npm run dev`), seed reset (`npm run seed:reset`), and optional containerized LAN demo (`docker compose up -d` on port `8082`).

- [ ] **Step 1: Author `Dockerfile`, `docker-compose.yml` (`8082:3001`, Pi 5 resource limits `cpus: '1.5'`, `memory: 512M`), `.dockerignore`, `.gitignore`, and `README.md`**

- [ ] **Step 2: Run `npm run seed:reset`, `npm test`, and `npm run build`**

Run: `npm run seed:reset && npm test && npm run build`
Expected: Exit `0` across seed, all 4 test files, TypeScript check, and Vite production bundle.

- [ ] **Step 3: Start production server on `:3001` and run live HTTP end-to-end verification**

Start `PORT=3001 npm start` (or background verify and cleanly stop if only testing, or leave running per user request), execute live `curl` checks against `/api/health` (`GET` & `HEAD`), `/api/users`, `/api/timers`, `/api/timers/:id/visit` (live visit + backdate + parked rejection + confirmed unpark), `/api/timers/:id/renew`, `/api/audit`, and `/` (SPA `index.html`), then reset seed cleanly so demo data starts fresh.
