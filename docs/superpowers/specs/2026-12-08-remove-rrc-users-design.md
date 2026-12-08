# Design: Remove RRC Users & Make RRC Matrix Read-Only

**Date:** 2026-12-08  
**Project:** `/home/matt/projects/fse-pass-tracker`  
**Size:** Small change

## Intent & Why
The RRC Matrix view does not depend on who is viewing it, so maintaining separate RRC user accounts adds unnecessary friction and clutter. Only Field Service Engineers (FSEs) need to identify themselves in order to view and edit their own timers.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Completely remove RRC users and the `role` concept from types, seed data, store, API, UI, and tests.
  - Keep the **RRC Matrix** view (both Dispatch Table and Airport × FSE Grid, plus priority cards and filters) intact as a strictly **read-only** overview.
  - Allow anyone (including RRC staff) to open the app directly onto the read-only **RRC Matrix** without a blocking "Who are you?" modal.
  - Require an FSE identity only when viewing/editing **My Timers** (or selecting an FSE in the top bar).
- **Non-Goals:**
  - Adding authentication, passwords, or server-side RBAC.
  - Changing timer urgency calculations, pass categories, or SharePoint list structure beyond dropping the `role` column on Users.
- **Anti-Goals:**
  - Forcing RRC viewers to pick a fake FSE name just to inspect airport pass cover.
  - Leaving dead `role: 'FSE'` boilerplate or edit controls on the RRC Matrix.

## Constraints
- Existing persisted `server/data/store.json` (which currently contains 4 legacy RRC users and `role` fields) must load cleanly without manual intervention — `JsonStore` will strip any legacy `role === 'RRC'` users and drop the `role` property on load, and the repo's `store.json` will be cleaned/re-seeded.
- Keep all work isolated inside `/home/matt/projects/fse-pass-tracker` (air-gapped POC; synthetic personas only).

## Approaches Considered
1. **Approach 1 — Full clean removal (Selected):** Remove `UserRole`, `role` fields, `x-actor-role` header, and all RRC user UI/seed/validation; make `RrcMatrixPage` strictly read-only; default to `rrc-matrix` when no FSE is saved. *Tradeoff:* Touches types, API, store, UI, and tests, but leaves zero dead role scaffolding.
2. **Approach 2 — Keep `role: 'FSE'` in schema, remove RRC only:** Narrow `UserRole` to `'FSE'` and strip RRC users/UI. *Tradeoff:* Slightly smaller diff, but leaves a redundant single-value field across the codebase.

## Design Decisions
- **Data Model & API:**
  - Remove `UserRole` from `src/types/tracker.ts`.
  - `UserProfile` becomes `{ id, name, region, email }`; `CreateUserInput` becomes `{ name, region, email }`; `ActorContext` becomes `Pick<UserProfile, 'id' | 'name'>`.
  - Remove `x-actor-role` from `ApiDataService` and `extractActor()` in `server/app.ts`.
  - `JsonStore.createUser` validates `name`, `region`, and `email` (all users are FSEs with `fse-` id prefix). `JsonStore.loadOrSeed()` migrates any legacy store by filtering out `role === 'RRC'` entries and omitting `role` from user objects.
  - `server/seed.ts` removes `RRC_ROSTER` (30 FSEs only) and attributes seeded backdated visits to the owning FSE.
- **Startup & Navigation (`App.tsx`, `TopBar.tsx`, `UserPickerModal.tsx`):**
  - If `localStorage` has a saved valid FSE id, start on `my-timers` with that FSE selected.
  - If no valid FSE is saved, start on `rrc-matrix` with no active FSE and no blocking startup modal.
  - Clicking **My Timers** when no FSE is selected opens the FSE-only `UserPickerModal` (with a close/cancel button to stay on RRC Matrix).
  - Clicking the app logo ("reset session") clears the saved FSE and returns to `rrc-matrix` without forcing a modal.
  - `TopBar` shows a flat FSE dropdown with a `"Select FSE..."` placeholder when no FSE is active (no RRC optgroup, no `"FSE:"` prefix needed), and the Users button manages FSEs only.
- **Read-Only RRC Matrix (`RrcMatrixPage.tsx`):**
  - Remove `Add Timer` button, table `Actions` column (`Log Visit Today`, `Backdate`, `Log Unpark`, `Renew`, `Edit`), priority-list click-to-edit handlers, and grid cell click-to-edit/add handlers.
  - Retain all summary/priority cards, search, Airport/Category/Status filters, Dispatch Table, Airport × FSE Grid (with pass badges and hover titles), and status legend.
- **My Timers & Modals (`MyTimersPage.tsx`, `ManageUsersModal.tsx`, `TimerFormModal.tsx`, `VisitModal.tsx`, `RenewModal.tsx`):**
  - `MyTimersPage` removes the RRC-only "Inspect Engineer" dropdown and RRC banner branch; always shows the selected FSE's timers.
  - `ManageUsersModal` removes the Role dropdown, Role filter, and role badges — manages FSEs directly (Name, Region, Email).
  - `TimerFormModal`, `VisitModal`, `RenewModal` drop `({activeUser.role})` from attribution strings and use `users` directly without `.filter(u => u.role === 'FSE')`.

## Left to the Builder
- Exact wording/styling of the read-only grid cells and non-interactive priority rows.
- Updating `docs/SHAREPOINT-PORTING-MAP.md` and `README.md` if they mention RRC users.
- Updating unit, API, store, and UI smoke tests to cover the new FSE-only + read-only RRC Matrix behaviour.
