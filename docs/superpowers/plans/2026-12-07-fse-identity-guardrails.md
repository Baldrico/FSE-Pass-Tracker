# FSE Identity Guardrails & Confirmation UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent accidental edits/visit logs on the wrong FSE by adding first-visit user selection with persistence, clear role/target banners, inline two-tap confirmation on quick visits, and prominent target-FSE callouts in every edit modal.

**Architecture:** All changes are client-side React/TypeScript inside `src/`, keeping the Express API and `IDataService` boundary unchanged. A new `UserPickerModal` handles first-visit selection backed by `localStorage` (`fse-active-user`), while `MyTimersPage`, `RrcMatrixPage`, `VisitModal`, `RenewModal`, and `TimerFormModal` surface unmistakable target-FSE identity and confirmation states.

**Tech Stack:** React 18, TypeScript, Tailwind CSS v4, Lucide Icons, Vitest + React Testing Library, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-07-fse-identity-guardrails-design.md`

## Global Constraints
- Keep open team access (no passwords/auth).
- Keep all `localStorage` access wrapped in `try/catch` (handles `SecurityError` in strict browsers/tests).
- Never include personal names, emails, or homelab domains in placeholders or tests.
- Keep dark mode (`src/index.css` `.dark` rules) legible on any new banners/modals.

## Review Focus
- `localStorage` throwing `SecurityError` when reading/writing `fse-active-user` -> app must not crash; falls back gracefully.
- Saved `fse-active-user` ID no longer exists (user was deleted) -> prompt `UserPickerModal` instead of silently selecting an arbitrary user.
- Clicking `Log Visit Today` on item A, then clicking `Log Visit Today` on item B -> disarms A and arms B (only one armed confirmation at a time).
- Switching `Active User` or `Inspect Engineer` while a quick-visit confirmation is armed -> clears the armed state.
- Editing an existing timer in `TimerFormModal` and reassigning `Field Service Engineer` -> shows an explicit reassignment warning naming original and new engineer.

---

### Task 1: First-Visit `UserPickerModal` & `localStorage` Persistence (`fse-active-user`)

**Files:**
- Create: `src/components/UserPickerModal.tsx`
- Modify: `src/App.tsx`
- Test: `tests/ui.smoke.test.tsx`

**Interfaces:**
- Produces: `UserPickerModal({ users, onSelect }: { users: UserProfile[]; onSelect: (userId: string) => void })`
- Produces: `App` reads/writes `localStorage.getItem('fse-active-user')` / `setItem('fse-active-user', id)`.

- [ ] **Step 1: Implement `UserPickerModal.tsx`**
  - Blocking modal (`role="dialog"`, `aria-modal="true"`, heading `"Who are you?"`) with:
    - RRC Coordinators section (buttons showing `RRC` badge + `u.name`)
    - Searchable Field Service Engineers section (search input filtering by name or region; buttons showing `FSE` badge + `u.name` + `u.region`)
- [ ] **Step 2: Wire `UserPickerModal` & persistence in `App.tsx`**
  - Initialize `activeUserId` from `localStorage.getItem('fse-active-user')` (wrapped in `try/catch`); if missing or not found in `users` after load, display `UserPickerModal`.
  - When user is selected (from `UserPickerModal`, `TopBar`, or `handleCreateUser`), save to `localStorage` (`fse-active-user`).
  - Update `handleLogVisitToday` toast to include `(${item.engineerName})`.
- [ ] **Step 3: Update existing UI smoke tests** to seed `localStorage.setItem('fse-active-user', 'fse-alice')` in `beforeEach`, and add a dedicated test verifying first-visit `UserPickerModal` appears when `fse-active-user` is empty/invalid and persists the chosen user.

---

### Task 2: Context Banner, Card Engineer Name, and Inline Two-Tap `Log Visit Today`

**Files:**
- Modify: `src/pages/MyTimersPage.tsx`
- Modify: `src/pages/RrcMatrixPage.tsx`
- Test: `tests/ui.smoke.test.tsx`

**Interfaces:**
- Consumes: existing `MyTimersPageProps` and `RrcMatrixPageProps`.

- [ ] **Step 1: Enhance `MyTimersPage.tsx`**
  - Show a distinct identity banner at the top of the header card:
    - FSE mode: emerald badge/strip `Viewing your timers · <Name> (<Region>)`
    - RRC mode: indigo/amber strip `Acting as RRC: <activeUser.name> → Viewing FSE: <targetEngineer.name> (<targetEngineer.region>)`
  - Display `item.engineerName` on each timer card's subtitle/header metadata.
  - Add `confirmVisitId` state (cleared when `targetEngineerId` changes or another item is clicked):
    - Tap 1 on `Log Visit Today` sets `confirmVisitId = item.id`.
    - When `confirmVisitId === item.id`, render `Confirm for <item.engineerName>` button + `Cancel` button.
    - Tap 2 calls `handleQuickVisit(item)` and clears `confirmVisitId`.
- [ ] **Step 2: Enhance `RrcMatrixPage.tsx`**
  - Add the same `confirmVisitId` inline two-tap confirmation (`Log Visit Today` → `Confirm for <item.engineerName>` + `Cancel`) in the Dispatch Table rows.
- [ ] **Step 3: Update & add UI tests** covering two-tap confirmation (tap 1 arms without calling API, Cancel disarms, tap 2 logs visit) on both `MyTimersPage` and `RrcMatrixPage`.

---

### Task 3: Prominent Target-FSE Callouts in Modals (`VisitModal`, `RenewModal`, `TimerFormModal`)

**Files:**
- Modify: `src/components/VisitModal.tsx`
- Modify: `src/components/RenewModal.tsx`
- Modify: `src/components/TimerFormModal.tsx`
- Modify: `src/App.tsx` (pass `activeUser` to `VisitModal`, `RenewModal`, `TimerFormModal`)
- Test: `tests/ui.smoke.test.tsx`

**Interfaces:**
- Produces: optional `activeUser?: UserProfile` prop on `VisitModalProps`, `RenewModalProps`, `TimerFormModalProps`.

- [ ] **Step 1: Update `VisitModal.tsx` & `RenewModal.tsx`**
  - Replace muted `Holder: ...` line with a prominent highlighted identity card:
    - **Engineer:** `{item.engineerName}` (bold, high-contrast)
    - If `activeUser && activeUser.id !== item.engineerId`, show `Logged by: {activeUser.name} ({activeUser.role})` badge/note.
  - Update submit button text to include engineer first name (`Save Visit for <FirstName>`, `Confirm Unpark for <FirstName>`, `Save Renewal for <FirstName>`).
- [ ] **Step 2: Update `TimerFormModal.tsx`**
  - Show a prominent target-FSE banner naming the currently selected engineer (`Timer for: <Name> (<Region>)`).
  - When `isEdit && existingItem && engineerId !== existingItem.engineerId`, display an amber warning banner: `Reassigning timer from <existingItem.engineerName> to <selectedEngineer.name>`.
- [ ] **Step 3: Run full test suite, build, and rebuild Docker container**
  - Run `npm test && npm run build && docker compose build`
  - Recreate container with `docker compose up -d --force-recreate` and verify `/api/health`.
