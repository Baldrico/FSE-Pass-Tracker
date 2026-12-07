# FSE Pass Tracker — 5-Day Red, Pulsing Overdue Tiers & Light/Dark Mode (Short Design)

**Date:** 2026-12-07
**Project Path:** `/home/matt/projects/fse-pass-tracker`
**Size:** Small change (Short Design)

## 1. Intent & Why
1. **Urgency Tiers:** Give FSEs and RRC a full 5-day window on solid **Red** warnings before an airside pass parks or compliance item expires, widen **Orange** (`6–12d`) and **Yellow** (`13–21d`) lead-in tiers to match, and unify **Due Today** (`0d`) and **Overdue** (`< 0d`) under a smooth dark-red pulsing red alert instead of a harsh red/black flash.
2. **Light / Dark Mode:** Provide a persistent, flicker-free Light/Dark theme toggle in the top bar (defaulting to OS `prefers-color-scheme`, saved in `localStorage` under `fse-theme`) with full contrast across all cards, tables, sticky grid columns, badges, and modals, and deploy it live to the `:8082` container.

## 2. Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Update `computeUrgencyTier` day cutoffs (`21` / `12` / `5` / `0`) and style both `flashing` (`0d`) and `overdue` (`< 0d`) with a dark-red ↔ red pulsing animation legible in both light and dark modes.
  - Complete and polish the uncommitted Light/Dark Mode implementation (`index.html` pre-paint script, `TopBar` Sun/Moon toggle, `App.tsx` state/persistence, and `src/index.css` + component dark-mode styling covering category chips, RRC table/grid hover states, backdated Activity Log rows/action badges, and all 4 modals).
  - Keep Alice Carter's demo seed showcasing every tier; update tests, `README.md`, `docs/SHAREPOINT-PORTING-MAP.md`, `server/data/store.json`, and rebuild the `:8082` Docker container.
- **Non-Goals / Anti-Goals:** Do not change `TimerStatus` business rules (`0d` remains `Expiring Soon` and one-tap swipeable; `< 0d` remains `Parked` / `Expired` behind `Log Unpark Visit` / `Renew`). Do not touch anything outside `/home/matt/projects/fse-pass-tracker`.

## 3. Constraints
- Keep all UI reads/writes behind `IDataService` (`src/services/DataService.ts`) and keep Docker host port mapping at `8082 -> 3001`.
- Ensure high-contrast readability in both Light and Dark themes without flash-of-wrong-theme on page reload.

## 4. Approaches
- **Urgency Tiers — Approach 1 *(Selected)*:** Keep all 6 `UrgencyTier` domain values (`green`, `yellow`, `orange`, `red`, `flashing`, `overdue`) in `src/domain/statusEngine.ts`, update the numeric day thresholds, and share the dark-red ↔ red pulse CSS animation across `flashing` and `overdue` in the UI (chosen over merging `flashing` and `overdue` into 5 tiers, which would force `< 0` checks across every UI consumer and SharePoint formula).
- **Light/Dark Mode — Class-based `.dark` root toggle *(Selected)*:** Pre-hydration script in `index.html` + React `theme` state toggling `.dark` on `<html>` (`@custom-variant dark` in Tailwind v4 + cohesive dark surface overrides in `src/index.css`), persisted to `localStorage('fse-theme')`. Chosen over OS-only `@media (prefers-color-scheme: dark)` so users on desktop or mobile can flip themes manually in one tap.

## 5. Decided Design
- **Countdown Tier Mapping (`computeUrgencyTier(daysRemaining, warningDays)`):**
  - `daysRemaining < 0` → `'overdue'` (`Parked` / `Expired`) — Dark Red ⇄ Red Pulse (`PARKED · Xd ago` / `EXPIRED · Xd ago`)
  - `daysRemaining === 0` → `'flashing'` (`Expiring Soon`) — Dark Red ⇄ Red Pulse (`PARKS TODAY` / `EXPIRES TODAY`)
  - `daysRemaining > warningDays` → `'green'` (`Active`, `22d+` for 21-day airport passes; `> warningDays` for longer compliance timers) — Solid Green (`Active · Xd left`)
  - `1 <= daysRemaining <= 5` → `'red'` (`Expiring Soon`) — Solid Red (`Urgent · Xd left`)
  - `6 <= daysRemaining <= 12` → `'orange'` (`Expiring Soon`) — Solid Orange (`Soon · Xd left`)
  - `13 <= daysRemaining <= warningDays` → `'yellow'` (`Expiring Soon`) — Solid Yellow (`Warning · Xd left`)
- **Light / Dark Theme Toggle:**
  - Sun / Moon icon button in `TopBar` (`aria-label="Switch to dark mode"` / `"Switch to light mode"`), saving `'light' | 'dark'` in `localStorage('fse-theme')` and falling back to `prefers-color-scheme`.
  - Cohesive dark slate surfaces (`#0b1120` canvas, `#131c31` cards/tables/modals, `#1e293b` subtle controls/hover rows, crisp active filter pills, sticky RRC grid first column, backdated Activity Log row tint & action badges, and legible form inputs/modals).
- **Demo Seed (`server/seed.ts`):** Adjust Alice Carter's seeded passes (`LHR` → `16d` Yellow, `LGW` → `8d` Orange, keeping `BRS` `48d` Green, `STN` `2d` Red, `BHX` `0d` Pulsing Today, `MAN` `-8d` Pulsing Parked) so all 6 domain tiers remain visible on initial load.

## 6. Left to the Builder
- Smooth CSS `@keyframes` dark-red (`#450a0a` / `#7f1d1d`) ↔ bright-red (`#dc2626`) pulse timing (`~1.6s ease-in-out infinite`) with high contrast in both light and dark modes.
- Updating unit/UI smoke tests (including tier boundaries and light/dark mode toggle + persistence), Power Fx 6-tier color formula in `docs/SHAREPOINT-PORTING-MAP.md`, `README.md`, reseeding `store.json`, and rebuilding the `fse-pass-tracker` Docker container on `:8082`.
