# Remove RRC Users & Read-Only RRC Matrix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completely remove RRC users and the `role` concept from FSE Pass Tracker, make the RRC Matrix strictly read-only, and land users directly on the RRC Matrix when no FSE is saved.

**Architecture:** Drop `UserRole` and `role` across shared TypeScript contracts (`src/types/tracker.ts`), REST headers (`DataService.ts`, `server/app.ts`), seed data (`server/seed.ts`), and `JsonStore` (with automatic migration on load for legacy `store.json` files). Convert `RrcMatrixPage` into a pure read-only dispatch view and make `activeUser` nullable in `App.tsx` so RRC staff never hit a blocking startup picker while FSEs identify themselves only when opening `My Timers` or selecting their name in `TopBar`.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind v4, Express 4, Vitest, React Testing Library, Supertest.

**Spec:** `docs/superpowers/specs/2026-12-08-remove-rrc-users-design.md`

## Global Constraints

- Work strictly inside `/home/matt/projects/fse-pass-tracker` (air-gapped POC; synthetic personas only).
- All existing persisted `server/data/store.json` files with legacy `role === 'RRC'` users or `role` fields must load cleanly without manual intervention.
- TypeScript must pass `npx tsc --noEmit`, all Vitest suites must pass (`npm test`), and production build must pass (`npm run build`).
- Keep the **RRC Matrix** view (priority cards, filters, Dispatch Table, Airport × FSE Grid, legend) intact as read-only.

## Review Focus

1. **Legacy `store.json` with RRC users and `role` fields:** Loading a store file containing `role: 'RRC'` and `role: 'FSE'` records must strip RRC users and remove the `role` property from surviving FSEs without throwing. *(Tested in Task 1 — `tests/store.test.ts`)*
2. **Stale `localStorage` id (e.g. `rrc-carol` or deleted FSE):** A browser returning with an unknown saved user id must land directly on the read-only RRC Matrix with no blocking modal and `Select FSE...` in the top bar. *(Tested in Task 3 — `tests/ui.smoke.test.tsx`)*
3. **Dismissing `UserPickerModal` from My Timers:** Clicking `My Timers` with no FSE selected opens `UserPickerModal`; cancelling/closing it must return cleanly to `RRC Matrix` with no active FSE set. *(Tested in Task 3 — `tests/ui.smoke.test.tsx`)*
4. **Deleting the currently active FSE:** Deleting the active FSE in `ManageUsersModal` must not leave a stale `activeUserId` — it updates cleanly to a valid remaining FSE (or clears selection). *(Tested in Task 3 — `tests/ui.smoke.test.tsx`)*
5. **`POST /api/users` missing region:** Because RRC users no longer exist, omitting `region` must always return `400`, and valid payloads produce an `fse-*` id with no `role` property. *(Tested in Task 1 — `tests/api.test.ts`)*

---

### Task 1: Remove `UserRole` and RRC Users from Types, DataService, Seed, Store, and API

**Files:**
- Modify: `src/types/tracker.ts`
- Modify: `src/services/DataService.ts`
- Modify: `server/seed.ts`
- Modify: `server/store.ts`
- Modify: `server/app.ts`
- Test: `tests/store.test.ts`
- Test: `tests/api.test.ts`

**Interfaces:**
- Produces:
  - `src/types/tracker.ts`:
    - `export interface UserProfile { id: string; name: string; region: string; email: string; }` (no `UserRole`, no `role`)
    - `export interface CreateUserInput { name: string; region: string; email: string; }`
    - `export type ActorContext = Pick<UserProfile, 'id' | 'name'>;`
  - `src/services/DataService.ts`: `actorHeaders(actor)` sends only `x-actor-id` and `x-actor-name`.
  - `server/store.ts`: `JsonStore.loadOrSeed()` strips any legacy `role === 'RRC'` users and drops `role` from remaining users; `createUser(input)` requires `name`, `region`, `email` and always creates `fse-<slug>` ids.
  - `server/app.ts`: `extractActor(req, store)` returns `{ id, name }` without `role`.

- [ ] **Step 1: Update `tests/store.test.ts` and `tests/api.test.ts` with failing tests for FSE-only users and legacy store migration**

In `tests/store.test.ts`:
- Remove `role: 'FSE'` from `aliceActor`.
- Update the auto-seed test to assert `expect(users).toHaveLength(30)`, every user has `id.startsWith('fse-')`, and `'role' in users[0]` is `false`.
- Add test: `'migrates legacy store.json by stripping RRC users and role properties on load'` — write a JSON file containing one `{ id: 'rrc-carol', name: 'Carol Davies', role: 'RRC', region: '', email: 'rrc-carol@example.test' }` and one `{ id: 'fse-alice', name: 'Alice Carter', role: 'FSE', region: 'South East', email: 'fse-alice@example.test' }`, construct `new JsonStore(storePath, fixedNow)`, and assert `store.getUsers()` equals `[{ id: 'fse-alice', name: 'Alice Carter', region: 'South East', email: 'fse-alice@example.test' }]`.

In `tests/api.test.ts`:
- Remove all `.set('x-actor-role', ...)` calls.
- Update the MOT renewal & edit attribution test so Bob Singh (`fse-bob`) edits Alice's or another FSE's timer and audit log attributes `loggedByName` to `'Bob Singh'` (no `rrc-carol`).
- Update `POST /api/users` test: assert creating `{ name, region, email }` returns `201` with `id` matching `/^fse-/`, no `role` property, and omitting `region` returns `400`.
- Update `DELETE /api/users/:id` test to use an FSE actor (`fse-alice`) and delete another FSE (e.g. `fse-03`) instead of `rrc-carol`/`rrc-dave`.

- [ ] **Step 2: Run store & API tests to verify they fail**

Run: `npx vitest run tests/store.test.ts tests/api.test.ts`
Expected: FAIL (auto-seed still returns 34 users with `role`, legacy migration not implemented, `POST /api/users` still expects `role`).

- [ ] **Step 3: Implement backend and shared contract changes**

- `src/types/tracker.ts`: Remove `UserRole`, remove `role` from `UserProfile` and `CreateUserInput` (make `region: string` required on `CreateUserInput`), and change `ActorContext` to `Pick<UserProfile, 'id' | 'name'>`.
- `src/services/DataService.ts`: Remove `'x-actor-role'` from `actorHeaders`.
- `server/seed.ts`: Delete `RRC_ROSTER` and its spread in `buildSeedStore()`; remove `role: 'FSE' as const`; on line 244–245 attribute backdated seed visits to `fse.id` / `fse.name`.
- `server/store.ts`:
  - In `loadOrSeed()`, when reading an existing file, normalize `parsed.users` by filtering out entries where `(u as { role?: string }).role === 'RRC'` and mapping each remaining user to `{ id: u.id, name: u.name, region: u.region ?? '', email: u.email }`.
  - In `createUser(input)`, remove all `role` checks/branching; always require `region`, always use `prefix = 'fse'`, construct `{ id, name, region, email }`.
  - In `deleteUser(id, actor)`, change audit note to ``Archived because user ${removed.name} was deleted.``.
- `server/app.ts`: Remove `UserRole` import and `headerRole` / `role` handling in `extractActor()`.

- [ ] **Step 4: Run store & API tests and re-seed `server/data/store.json`**

Run: `npx vitest run tests/store.test.ts tests/api.test.ts && npm run seed:reset`
Expected: All tests in `store.test.ts` and `api.test.ts` PASS; `server/data/store.json` re-seeded with 30 FSEs and zero RRC users.

- [ ] **Step 5: Commit**

```bash
git add src/types/tracker.ts src/services/DataService.ts server/seed.ts server/store.ts server/app.ts server/data/store.json tests/store.test.ts tests/api.test.ts
git commit -m "refactor(backend): remove UserRole and RRC users from types, seed, store, and API"
```

---

### Task 2: Make `RrcMatrixPage` Read-Only and Strip RRC Logic from `MyTimersPage`, `ActivityLogPage`, and Modals

**Files:**
- Modify: `src/pages/RrcMatrixPage.tsx`
- Modify: `src/pages/MyTimersPage.tsx`
- Modify: `src/pages/ActivityLogPage.tsx`
- Modify: `src/components/ManageUsersModal.tsx`
- Modify: `src/components/TimerFormModal.tsx`
- Modify: `src/components/VisitModal.tsx`
- Modify: `src/components/RenewModal.tsx`

**Interfaces:**
- Consumes: `UserProfile` (`{ id, name, region, email }`), `CreateUserInput` (`{ name, region, email }`) from Task 1.
- Produces:
  - `RrcMatrixPageProps`: `{ users: UserProfile[]; templates: TimerTemplate[]; timers: TrackerItemWithStatus[]; quickFilter?: MatrixQuickFilter | null }` (all mutation callbacks removed).
  - `MyTimersPageProps`: `{ activeUser: UserProfile; timers: TrackerItemWithStatus[]; onLogVisitToday; onOpenVisitModal; onOpenRenewModal; onOpenAddModal; onOpenEditModal }` (no `users` prop or `inspectedFseId` needed).
  - `ManageUsersModalProps`: unchanged props, FSE-only form (`name`, `region`, `email`) and list without role selector/filter/badges.

- [ ] **Step 1: Convert `RrcMatrixPage.tsx` to strictly read-only**

- Remove `onLogVisitToday`, `onOpenVisitModal`, `onOpenRenewModal`, `onOpenEditModal`, `onOpenAddModal` from `RrcMatrixPageProps` and remove `busyId`, `confirmVisitId`, `handleQuickVisit`, `openFor`, and unused `Plus` import.
- Remove the `Add Timer` header button.
- Replace `.filter((u) => u.role === 'FSE')` with `[...users].sort(...)`.
- In `priorityList`, render each item as a static `<div>` row instead of a clickable `<button>` (no modal trigger).
- In the Dispatch Table, remove the `Actions` `<th>` and `<td>` column (and update empty-row `colSpan` from `6` to `5`).
- In the Airport × FSE Grid, render pass badges as static `<span>`/`<div>` elements with their descriptive `title` tooltip instead of `<button>` triggers, and render empty cells as a muted `·` `<span>` instead of an "Add pass" `<button>`.

- [ ] **Step 2: Simplify `MyTimersPage.tsx` and `ActivityLogPage.tsx` for FSE-only users**

- `MyTimersPage.tsx`: Remove `users` prop, `fseUsers`, `inspectedFseId`, the RRC banner branch, and the RRC `"Inspect Engineer"` `<select>`. Always render `activeUser`'s timers (`targetEngineerId = activeUser.id`), heading `"My Timers"`, and green identity banner showing `activeUser.name` and `activeUser.region`.
- `ActivityLogPage.tsx`: Replace `users.filter((u) => u.role === 'FSE')` with `[...users]`.

- [ ] **Step 3: Remove role UI from `ManageUsersModal.tsx`, `TimerFormModal.tsx`, `VisitModal.tsx`, and `RenewModal.tsx`**

- `ManageUsersModal.tsx`: Remove `UserRole` import, `role` state, `roleFilter` state, Role `<select>` in Add tab, Role filter `<select>` in Delete tab, and role badge pill in user list. Update subtitle to `"Add or remove FSE team members"`, always show the Region input as required, and pass `{ name: name.trim(), region: region.trim(), email: email.trim() }` to `onCreate`.
- `TimerFormModal.tsx`: Replace `users.filter((u) => u.role === 'FSE')` with `users`; change `Editing as {activeUser.name} ({activeUser.role})` to `Editing as {activeUser.name}`.
- `VisitModal.tsx` & `RenewModal.tsx`: Change `Logged by ${activeUser.name} (${activeUser.role})` to `Logged by ${activeUser.name}`.

- [ ] **Step 4: Commit**

```bash
git add src/pages/RrcMatrixPage.tsx src/pages/MyTimersPage.tsx src/pages/ActivityLogPage.tsx src/components/ManageUsersModal.tsx src/components/TimerFormModal.tsx src/components/VisitModal.tsx src/components/RenewModal.tsx
git commit -m "refactor(ui): make RRC Matrix read-only and remove RRC role UI from pages and modals"
```

---

### Task 3: Wire Nullable FSE Identity in `App.tsx`, `TopBar.tsx`, and `UserPickerModal.tsx`, Update UI Tests & Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/TopBar.tsx`
- Modify: `src/components/UserPickerModal.tsx`
- Test: `tests/ui.smoke.test.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: `RrcMatrixPage` (read-only props) and `MyTimersPage` (no `users` prop) from Task 2; `UserProfile` and `ActorContext` from Task 1.
- Produces:
  - `TopBarProps`: `activeUser: UserProfile | null` (shows `"Select FSE..."` placeholder when `null`, flat FSE options without optgroups).
  - `UserPickerModalProps`: `{ users: UserProfile[]; onSelect: (userId: string) => void; onClose: () => void }` (FSE-only searchable list, dismissible via close/cancel button).
  - `App.tsx`: starts on `'my-timers'` when a saved valid FSE exists in `localStorage`, otherwise starts on `'rrc-matrix'` with `activeUser = null` and no startup modal; clicking `My Timers` with `activeUser === null` opens `UserPickerModal` and switches to `'my-timers'` upon selection (or stays on `'rrc-matrix'` if closed).

- [ ] **Step 1: Update `tests/ui.smoke.test.tsx` with failing tests for the new startup, read-only RRC Matrix, and FSE-only flows**

- Update `MockDataService.createUser` to drop `role` and always prefix `fse-`.
- Remove RRC user assertions (`RRC Coordinators` optgroup, `rrc-carol` selection, RRC-attributed edits from RRC Matrix).
- Add/update tests covering:
  1. **Startup with no saved user (or stale `localStorage` id `'rrc-carol'`):** lands directly on **RRC Matrix** with NO `UserPickerModal` dialog shown; `Active User` dropdown has empty value (`"Select FSE..."`); **RRC Matrix** has no `Add Timer`, `Log Visit Today`, `Edit`, `Renew`, or `Add LHR pass` buttons in either Dispatch Table or Airport × FSE Grid.
  2. **Switching to My Timers without an FSE selected:** opens `UserPickerModal` (FSEs only, no RRC section); clicking Close/Cancel dismisses the modal and stays on RRC Matrix; selecting Alice Carter closes the modal, activates `'my-timers'`, and shows Alice's timers.
  3. **FSE workflow on My Timers:** Alice can log visits, backdate, unpark, renew, and add/edit timers, and the Activity Log records `Alice Carter`.
  4. **Manage Users modal (FSE-only):** no Role dropdown or Role filter; creating a new FSE works with Name + Region + Email; deleting the currently active FSE updates `activeUserId` cleanly without crashing.

- [ ] **Step 2: Run UI smoke tests to verify they fail**

Run: `npx vitest run tests/ui.smoke.test.tsx`
Expected: FAIL (startup still shows `UserPickerModal`, `RrcMatrixPage` props mismatch, `TopBar` still expects non-null `activeUser`).

- [ ] **Step 3: Update `UserPickerModal.tsx`, `TopBar.tsx`, `App.tsx`, and `README.md`**

- `UserPickerModal.tsx`:
  - Add `onClose: () => void` prop and a close (`X`) / `"Back to RRC Matrix"` button so viewers can dismiss it.
  - Remove `rrcUsers` and the RRC Coordinators section; show all `users` sorted by name with search by name/region.
- `TopBar.tsx`:
  - Change `activeUser: UserProfile | null`.
  - Remove `rrcUsers` / `fseUsers` split and `<optgroup>` wrappers; render `<option value="">Select FSE...</option>` followed by flat sorted `users` (`{u.name} ({u.region})`).
  - Update Users button title to `"Add or delete FSE users"` and logo button title to `"Return to RRC Matrix"`.
- `App.tsx`:
  - Track `userPickerOpen: boolean` (default `false`) and `pendingTabAfterPick: AppTab | null`.
  - Compute `activeUser: UserProfile | null = users.find((u) => u.id === activeUserId) ?? null`.
  - After initial data load (when `loading` finishes): if `activeUserId` matches a loaded user, keep `'my-timers'`; otherwise clear invalid `activeUserId` and set `activeTab` to `'rrc-matrix'` (do NOT auto-open `UserPickerModal`).
  - `handleTabChange(tab)`: if `tab === 'my-timers'` and `!activeUser`, open `UserPickerModal` and remember `pendingTabAfterPick = 'my-timers'`; otherwise `setActiveTab(tab)`.
  - `handleSelectActiveUser(userId)`: if `userId === ''`, clear saved user id, set `activeUserId('')`, and if `activeTab === 'my-timers'` switch to `'rrc-matrix'`; otherwise save and set `activeUserId(userId)`, close `UserPickerModal`, and if `pendingTabAfterPick` is set switch to it and clear `pendingTabAfterPick`.
  - `handleResetSession`: clear saved user id, set `activeUserId('')`, set `activeTab('rrc-matrix')`, close modals.
  - Guard all timer-mutation handlers (`actor` built from `activeUser`; if `!activeUser`, open `UserPickerModal` and return).
  - For `handleDeleteUser`: if `!activeUser`, pass `{ id: 'system', name: 'System' }` or require active FSE; if the deleted user was the active user, select the first remaining user or clear `activeUserId` and switch to `'rrc-matrix'`.
  - Pass only `{ users, templates, timers, quickFilter }` to `RrcMatrixPage`, and render `MyTimersPage` only when `activeTab === 'my-timers' && activeUser`.
  - Simplify `existingRegions` to `users.filter((u) => u.region).map((u) => u.region)`.
- `README.md`: Update description/features/seed-reset row to reflect FSE-only users and read-only RRC Matrix.

- [ ] **Step 4: Run full verification (typecheck, all tests, production build)**

Run: `npx tsc --noEmit && npm test && npm run build`
Expected: Zero TypeScript errors, all Vitest test files PASS, Vite production build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx src/components/TopBar.tsx src/components/UserPickerModal.tsx tests/ui.smoke.test.tsx README.md
git commit -m "feat(ui): default to read-only RRC Matrix and prompt FSE picker only for My Timers"
```
