# FSE Pass Tracker — 5-Day Red & Pulsing Overdue Urgency Tiers (Short Design)

**Date:** 2026-12-07
**Project Path:** `/home/matt/projects/fse-pass-tracker`
**Size:** Small change (Short Design)

## 1. Intent & Why
Give FSEs and RRC a full 5-day window on solid **Red** warnings before an airside pass parks or compliance item expires, widen the **Orange** (`6–12d`) and **Yellow** (`13–21d`) lead-in tiers to match, and unify **Due Today** (`0d`) and **Overdue** (`< 0d`) under a smooth dark-red pulsing red alert instead of a harsh red/black flash.

## 2. Goals, Non-Goals & Anti-Goals
- **Goals:** Update `computeUrgencyTier` day cutoffs (`21` / `12` / `5` / `0`); style both `flashing` (`0d`) and `overdue` (`< 0d`) with a dark-red ↔ red pulsing animation; keep Alice Carter's demo seed showcasing every tier; update tests, `README.md`, `docs/SHAREPOINT-PORTING-MAP.md`, `server/data/store.json`, and the running `:8082` Docker container.
- **Non-Goals / Anti-Goals:** Do not change `TimerStatus` business rules (`0d` remains `Expiring Soon` and one-tap swipeable; `< 0d` remains `Parked` / `Expired` behind `Log Unpark Visit` / `Renew`). Do not touch anything outside `/home/matt/projects/fse-pass-tracker`.

## 3. Constraints
- Preserve existing uncommitted working-tree enhancements (`21d` default airport `warningDays` and light/dark mode toggle).
- Keep all UI reads/writes behind `IDataService` (`src/services/DataService.ts`) and keep Docker host port mapping at `8082 -> 3001`.

## 4. Approaches
- **Approach 1 *(Selected)*:** Keep all 6 `UrgencyTier` domain values (`green`, `yellow`, `orange`, `red`, `flashing`, `overdue`) in `src/domain/statusEngine.ts`, update the numeric day thresholds, and share the dark-red ↔ red pulse CSS animation across `flashing` and `overdue` in the UI. Chosen because it cleanly preserves `Due Today` (swipeable) vs `Parked / Expired` (unpark-gated) across `TopBar`, `MyTimersPage`, `RrcMatrixPage`, and SharePoint formulas without breaking existing contracts.
- **Approach 2 *(Rejected)*:** Collapse `flashing` and `overdue` into a single `pulsing` tier in `src/types/tracker.ts`. Rejected because every UI component and SharePoint formula would need extra `daysRemaining < 0` checks to distinguish swipeable `0d` passes from locked `Parked` passes.

## 5. Decided Design
- **Countdown Tier Mapping (`computeUrgencyTier(daysRemaining, warningDays)`):**
  - `daysRemaining < 0` → `'overdue'` (`Parked` / `Expired`) — Dark Red ⇄ Red Pulse (`PARKED · Xd ago` / `EXPIRED · Xd ago`)
  - `daysRemaining === 0` → `'flashing'` (`Expiring Soon`) — Dark Red ⇄ Red Pulse (`PARKS TODAY` / `EXPIRES TODAY`)
  - `daysRemaining > warningDays` → `'green'` (`Active`, `22d+` for 21-day airport passes; `> warningDays` for longer compliance timers) — Solid Green (`Active · Xd left`)
  - `1 <= daysRemaining <= 5` → `'red'` (`Expiring Soon`) — Solid Red (`Urgent · Xd left`)
  - `6 <= daysRemaining <= 12` → `'orange'` (`Expiring Soon`) — Solid Orange (`Soon · Xd left`)
  - `13 <= daysRemaining <= warningDays` → `'yellow'` (`Expiring Soon`) — Solid Yellow (`Warning · Xd left`)
- **Demo Seed (`server/seed.ts`):** Adjust Alice Carter's seeded passes (`LHR` → `16d` Yellow, `LGW` → `8d` Orange, keeping `BRS` `48d` Green, `STN` `2d` Red, `BHX` `0d` Pulsing Today, `MAN` `-8d` Pulsing Parked) so all 6 domain tiers remain visible on initial load.

## 6. Left to the Builder
- Smooth CSS `@keyframes` dark-red (`#450a0a` / `#7f1d1d`) ↔ bright-red (`#dc2626`) pulse timing (`~1.6s ease-in-out infinite`) with legible contrast in both light and dark themes.
- Updating unit/UI smoke tests, Power Fx 6-tier color formula in `docs/SHAREPOINT-PORTING-MAP.md`, `README.md`, reseeding `store.json`, and rebuilding the `fse-pass-tracker` Docker container on `:8082`.
