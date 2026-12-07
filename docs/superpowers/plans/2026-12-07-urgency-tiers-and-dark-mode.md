# 5-Day Red, Pulsing Overdue Tiers & Light/Dark Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shift FSE Pass Tracker's countdown urgency cutoffs to `>21d` Green, `13–21d` Yellow, `6–12d` Orange, `1–5d` Red, and `0d` + `<0d` Dark Red pulsing Red, while completing and deploying persistent Light/Dark Mode to the `:8082` Docker container.

**Architecture:** Keep all 6 `UrgencyTier` domain values (`green`, `yellow`, `orange`, `red`, `flashing`, `overdue`) in `src/domain/statusEngine.ts` so `0d` (`Expiring Soon`, one-tap swipeable) and `<0d` (`Parked` / `Expired`, unpark-gated) retain separate business statuses while sharing a `.urgency-pulsing` CSS dark-red ↔ red keyframe animation in `StatusBadge` and `TopBar`. Theme state (`'light' | 'dark'`) toggles `.dark` on `document.documentElement` via a pre-paint script in `index.html` and React state persisted to `localStorage('fse-theme')`.

**Tech Stack:** TypeScript 5.7, React 19, Vite 6, Tailwind CSS 4 (`@custom-variant dark`), Vitest 3 + React Testing Library, Docker Compose (`8082 -> 3001`).

**Spec:** `/home/matt/projects/fse-pass-tracker/docs/superpowers/specs/2026-12-07-urgency-tiers-5d-red-design.md`

## Global Constraints

- Project root is `/home/matt/projects/fse-pass-tracker`; do not touch anything outside this directory.
- Keep all UI reads/writes behind `IDataService` (`src/services/DataService.ts`) with zero direct `fetch()` calls in components or pages.
- Preserve `TimerStatus` business rules: `daysRemaining === 0` remains `'Expiring Soon'` (one-tap `Log Visit Today` enabled); `daysRemaining < 0` remains `'Parked'` (`Inactivity`) or `'Expired'` (`FixedExpiry`).
- Preserve existing working-tree changes (`21d` default airport `warningDays` and `TopBar`/`App`/`index.html`/`index.css` theme scaffolding) rather than discarding them.
- Keep Docker host port mapping at `8082 -> 3001`.

## Review Focus

1. **Exact boundary transitions at `22d`, `21d`, `13d`, `12d`, `6d`, `5d`, `1d`, `0d`, `-1d`:** Off-by-one `<` vs `<=` comparisons would put `5d` in Orange or `12d` in Yellow instead of triggering at `5` and `12` days out (pinned in Task 1).
2. **Custom `warningDays` shorter than `12` or `5` (e.g., `warningDays = 8` or `3`) and longer than `21` (e.g., `30d` Van MOT):** `daysRemaining > warningDays` must still evaluate to `'green'` before checking `<= 5` / `<= 12`, and `13..warningDays` must evaluate to `'yellow'` when `warningDays > 21` (pinned in Task 1).
3. **`0d` vs `-1d` visual convergence without business-status collision:** Both `0d` (`flashing`) and `<0d` (`overdue`) must share `.urgency-pulsing`, yet `0d` must keep `Log Visit Today` while `<0d` requires `Log Unpark Visit` (pinned in Task 1 & Task 2).
4. **Alice Carter (`fse-alice`) seeded demo coverage after threshold shift:** Moving Orange up to `6–12d` and Red up to `1–5d` would turn both her old `12d` LHR pass and `5d` LGW pass non-Yellow/non-Orange unless shifted to `16d` (Yellow) and `8d` (Orange) (pinned in Task 1 & Task 2).
5. **OS `prefers-color-scheme: dark` fallback and `localStorage` failure resilience:** First visit with no saved `fse-theme` and `prefers-color-scheme: dark` must initialize `.dark` on `<html>`, and toggling themes must persist `'dark'` / `'light'` cleanly (pinned in Task 2).

---

### Task 1: Urgency Cutoffs (`statusEngine.ts`), Seed Alignment (`server/seed.ts`), & Docs

**Files:**
- Modify: `/home/matt/projects/fse-pass-tracker/src/domain/statusEngine.ts:64-71`
- Modify: `/home/matt/projects/fse-pass-tracker/server/seed.ts:297-307`
- Modify: `/home/matt/projects/fse-pass-tracker/src/components/TimerFormModal.tsx:62-64`
- Modify: `/home/matt/projects/fse-pass-tracker/README.md:9-22`
- Modify: `/home/matt/projects/fse-pass-tracker/docs/SHAREPOINT-PORTING-MAP.md:24,166-182`
- Test: `/home/matt/projects/fse-pass-tracker/tests/statusEngine.test.ts`
- Test: `/home/matt/projects/fse-pass-tracker/tests/store.test.ts`

**Interfaces:**
- Consumes: `UrgencyTier`, `TrackerItem`, `TrackerItemWithStatus` from `src/types/tracker.ts`.
- Produces:
  - `computeUrgencyTier(daysRemaining: number, warningDays: number): UrgencyTier` in `src/domain/statusEngine.ts`:
    - `< 0` → `'overdue'`
    - `=== 0` → `'flashing'`
    - `> warningDays` → `'green'`
    - `<= 5` → `'red'`
    - `<= 12` → `'orange'`
    - otherwise → `'yellow'`
  - `buildSeedStore(today?: string): StoreData` in `server/seed.ts` with `fse-alice` passes spanning all 6 tiers (`BRS` `48d` green, `LHR` `16d` yellow, `LGW` `8d` orange, `STN` `2d` red, `BHX` `0d` flashing, `MAN` `-8d` overdue).

- [ ] **Step 1: Update unit tests in `tests/statusEngine.test.ts` and `tests/store.test.ts` for the new `21 / 12 / 5 / 0` cutoffs**

In `tests/statusEngine.test.ts`, assert every boundary and custom `warningDays` case:
```typescript
  it('maps exact urgency tiers: >21 green, 21..13 yellow, 12..6 orange, 5..1 red, 0 flashing, <0 overdue', () => {
    expect(computeUrgencyTier(22, 21)).toBe('green');
    expect(computeUrgencyTier(21, 21)).toBe('yellow');
    expect(computeUrgencyTier(13, 21)).toBe('yellow');
    expect(computeUrgencyTier(12, 21)).toBe('orange');
    expect(computeUrgencyTier(6, 21)).toBe('orange');
    expect(computeUrgencyTier(5, 21)).toBe('red');
    expect(computeUrgencyTier(1, 21)).toBe('red');
    expect(computeUrgencyTier(0, 21)).toBe('flashing');
    expect(computeUrgencyTier(-1, 21)).toBe('overdue');
  });

  it('respects extended warningDays > 21 and short warningDays < 12 or < 5', () => {
    expect(computeUrgencyTier(30, 30)).toBe('yellow');
    expect(computeUrgencyTier(31, 30)).toBe('green');
    expect(computeUrgencyTier(9, 8)).toBe('green');
    expect(computeUrgencyTier(8, 8)).toBe('orange');
    expect(computeUrgencyTier(4, 3)).toBe('green');
    expect(computeUrgencyTier(3, 3)).toBe('red');
  });
```
Also update `computeTimerStatus(basePass, '2026-12-07')` (`15d` remaining with `warningDays: 21` → `status: 'Expiring Soon'`, `urgencyTier: 'yellow'`; and `computeTimerStatus(basePass, '2026-11-30')` → `22d`, `status: 'Active'`, `urgencyTier: 'green'`). In `tests/store.test.ts`, add an assertion that `store.getTimers({ engineerId: 'fse-alice' })` alone covers all 6 `UrgencyTier` values.

- [ ] **Step 2: Run domain and store tests to verify they fail**

Run: `npx vitest run tests/statusEngine.test.ts tests/store.test.ts`
Expected: FAIL (`computeUrgencyTier(12, 21)` returns `'yellow'` instead of `'orange'`, `computeUrgencyTier(5, 21)` returns `'orange'` instead of `'red'`).

- [ ] **Step 3: Update `computeUrgencyTier` in `src/domain/statusEngine.ts`, Alice's seed offsets in `server/seed.ts`, and tier docs in `README.md` + `docs/SHAREPOINT-PORTING-MAP.md`**

- In `src/domain/statusEngine.ts`, change `<= 3` to `<= 5` and `<= 7` to `<= 12`.
- In `server/seed.ts`, update Alice Carter's `LHR` offset from `12` to `16` (`yellow`) and `LGW` offset from `5` to `8` (`orange`), keeping `AIRPORTS` `warningDays: 21` and `TimerFormModal.tsx` fallback `warningDays: 21`.
- Update `README.md` (countdown tier bullets + Dark Mode bullet) and `docs/SHAREPOINT-PORTING-MAP.md` (`WarningDays` default `21` and Power Fx `Fill` formula using `daysLeft <= 0` pulsing dark-red/red, `daysLeft <= 5` Red, `daysLeft <= 12` Orange, `<= warnDays` Yellow).

- [ ] **Step 4: Run domain and store tests to verify they pass**

Run: `npx vitest run tests/statusEngine.test.ts tests/store.test.ts && npx tsc --noEmit`
Expected: PASS (`0` TypeScript errors).

- [ ] **Step 5: Commit Task 1**

```bash
git -C /home/matt/projects/fse-pass-tracker add src/domain/statusEngine.ts server/seed.ts src/components/TimerFormModal.tsx README.md docs/SHAREPOINT-PORTING-MAP.md tests/statusEngine.test.ts tests/store.test.ts
git -C /home/matt/projects/fse-pass-tracker commit -m "feat: shift red urgency to 5d, orange to 12d, and yellow to 21d"
```

---

### Task 2: Dark-Red Pulsing Alert CSS, Light/Dark Mode Polish, UI Tests & `:8082` Container Rebuild

**Files:**
- Modify: `/home/matt/projects/fse-pass-tracker/index.html`
- Modify: `/home/matt/projects/fse-pass-tracker/src/index.css`
- Modify: `/home/matt/projects/fse-pass-tracker/src/components/StatusBadge.tsx`
- Modify: `/home/matt/projects/fse-pass-tracker/src/components/TopBar.tsx`
- Modify: `/home/matt/projects/fse-pass-tracker/src/App.tsx`
- Modify: `/home/matt/projects/fse-pass-tracker/src/pages/MyTimersPage.tsx:148-192`
- Modify: `/home/matt/projects/fse-pass-tracker/src/pages/ActivityLogPage.tsx:10-18,128-150`
- Test: `/home/matt/projects/fse-pass-tracker/tests/ui.smoke.test.tsx`

**Interfaces:**
- Consumes: `computeTimerStatus` / `UrgencyTier` from Task 1.
- Produces:
  - `.urgency-pulsing` CSS animation in `src/index.css` (`@keyframes pulseDarkRed`, `1.6s ease-in-out infinite`, smoothly pulsing `#450a0a` dark crimson ↔ `#dc2626` red with `#ffffff` text and subtle crimson ring), applied to both `urgencyTier === 'flashing'` and `urgencyTier === 'overdue'` in `StatusBadge.tsx` and to non-zero `Due Today` / `Parked / Expired` pills in `TopBar.tsx`.
  - `formatCountdownLabel` in `StatusBadge.tsx`: `'red'` → `Urgent · ${daysRemaining}d left`, `'orange'` → `Soon · ${daysRemaining}d left`, `'yellow'` → `Warning · ${daysRemaining}d left`, `'flashing'` → `PARKS TODAY` / `EXPIRES TODAY` (compact `0d!`), `'overdue'` → `PARKED · ${ago}d ago` / `EXPIRED · ${ago}d ago` (compact `PKD` / `EXP`).
  - Complete `.dark` theme support across `index.html`, `App.tsx`, `TopBar.tsx`, `MyTimersPage.tsx`, `RrcMatrixPage.tsx`, `ActivityLogPage.tsx`, and all 4 modals.

- [ ] **Step 1: Expand UI smoke tests in `tests/ui.smoke.test.tsx` to assert `.urgency-pulsing` on both `0d` and `<0d` cards plus `prefers-color-scheme: dark` initialization**

Update `renders Alice Carter timers with all 6 visual urgency tiers` and theme tests in `tests/ui.smoke.test.tsx`:
```typescript
    const flashing = document.querySelector('[data-urgency="flashing"]');
    const overdue = document.querySelector('[data-urgency="overdue"]');
    expect(flashing).toHaveClass('urgency-pulsing');
    expect(flashing?.textContent).toMatch(/PARKS TODAY/i);
    expect(overdue).toHaveClass('urgency-pulsing');
    expect(overdue?.textContent).toMatch(/PARKED · 8d ago/i);
```
And add a test verifying that when `localStorage.getItem('fse-theme')` is empty and `window.matchMedia('(prefers-color-scheme: dark)').matches` is `true`, `<App />` initializes with `document.documentElement.classList.contains('dark') === true`, and clicking `Switch to light mode` flips it off and persists `'light'`.

- [ ] **Step 2: Run UI smoke tests to verify they fail**

Run: `npx vitest run tests/ui.smoke.test.tsx`
Expected: FAIL (`flashing` and `overdue` do not yet both have `urgency-pulsing`).

- [ ] **Step 3: Implement `.urgency-pulsing` and dark-mode contrast fixes across `src/index.css`, `StatusBadge.tsx`, `TopBar.tsx`, `MyTimersPage.tsx`, and `ActivityLogPage.tsx`**

- In `src/index.css`:
  - Replace `@keyframes flashRedBlack` / `.urgency-flashing` with `@keyframes pulseDarkRed` (`0%, 100%` `#450a0a` bg + `0 0 0 1px #991b1b`; `50%` `#dc2626` bg + `0 0 0 2px #f87171, 0 0 10px rgba(220, 38, 38, 0.45)`) and `.urgency-pulsing { animation: pulseDarkRed 1.6s ease-in-out infinite; font-weight: 700; }`.
  - Add `.dark` overrides for `.hover\:bg-slate-50\/80:hover`, `.hover\:bg-slate-200\/70:hover`, `.disabled\:bg-slate-100:disabled`, `.bg-amber-50\/40`, `.hover\:bg-amber-50\/70:hover`, and pastel action/role badges (`.bg-emerald-100`, `.bg-amber-100`, `.bg-blue-100`, `.bg-indigo-100`, `.bg-rose-100`) so tables and modals have crisp dark contrast.
- In `src/components/StatusBadge.tsx`:
  - Map both `flashing` and `overdue` in `TIER_CLASSES` to `'urgency-pulsing text-white border border-red-800'`.
  - Update `formatCountdownLabel` for `orange` (`Soon · ${daysRemaining}d left`) and `yellow` (`Warning · ${daysRemaining}d left`).
- In `src/components/TopBar.tsx`:
  - Use `urgency-pulsing` on the `Due Today` pill and on the `Parked / Expired` pill whenever `overdueCount > 0`.
- In `src/pages/MyTimersPage.tsx`:
  - Style active category filter pill with `dark:bg-emerald-600 dark:text-white` so it stands out against `#0b1120`, and give both `flashing` and `overdue` cards a cohesive crimson border (`border-red-600 ring-1 ring-red-500/30`).

- [ ] **Step 4: Run full test suite and production build**

Run: `npm test && npm run build`
Expected: PASS (all 4 test suites green, `tsc --noEmit` and `vite build` succeed with `0` errors).

- [ ] **Step 5: Reseed `store.json`, commit Task 2, rebuild `:8082` Docker container, and verify live HTTP endpoints**

```bash
npm --prefix /home/matt/projects/fse-pass-tracker run seed:reset
git -C /home/matt/projects/fse-pass-tracker add index.html src/index.css src/components/StatusBadge.tsx src/components/TopBar.tsx src/App.tsx src/pages/MyTimersPage.tsx src/pages/ActivityLogPage.tsx tests/ui.smoke.test.tsx
git -C /home/matt/projects/fse-pass-tracker commit -m "feat: add dark-red pulsing overdue/today alerts and complete light/dark mode"
docker compose -f /home/matt/projects/fse-pass-tracker/docker-compose.yml up -d --build
```
Verify live container on `http://127.0.0.1:8082`:
- `curl -fsS http://127.0.0.1:8082/api/health` returns `200`
- `curl -fsS http://127.0.0.1:8082/ | grep -q "fse-theme"` exits `0`
- `curl -fsS "http://127.0.0.1:8082/api/timers?engineerId=fse-alice"` returns all 6 `urgencyTier` values with `5d`/`2d` in `red`, `8d` in `orange`, and `16d` in `yellow`.
