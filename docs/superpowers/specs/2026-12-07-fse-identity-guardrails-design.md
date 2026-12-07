# FSE Identity Guardrails & Confirmation UX — Design

**Date:** 2026-12-07  
**Size:** Small change  
**Scope:** Prevent accidental edits or visit logs on the wrong FSE while keeping daily mobile/desktop updates fast.

## Intent & Why
Today the app silently defaults to Alice Carter (`fse-alice`) on every load, `Log Visit Today` writes immediately with zero confirmation, and modals/cards show the target FSE in small muted text. Users can easily log a swipe or edit a pass against the wrong engineer.

## Goals / Non-Goals
- **Goals:**
  - Prompt on first visit ("Who are you?") when no saved user exists in `localStorage`, and persist the chosen user across reloads.
  - Make who you are acting as and which FSE you are editing unmistakable at all times.
  - Turn one-tap `Log Visit Today` into an inline two-tap confirmation naming the target FSE.
  - Highlight the target FSE prominently in every modal (`VisitModal`, `RenewModal`, `TimerFormModal`) and in submit button labels.
- **Non-Goals:**
  - No authentication/passwords (remains open team access, SharePoint-ready).
  - No locking FSEs out of switching users or viewing the RRC Matrix.

## Approaches Considered
- **Option A (Selected): First-visit picker + persisted user + inline two-tap confirm + prominent FSE callouts.** Best balance of mobile speed and mistake prevention.
- **Option B: Full confirmation dialog + checkbox on every write.** Too slow for routine daily airside visits.
- **Option C: Hard-lock FSEs to their own timers.** Adds friction when covering for a colleague or testing on a shared device.

## Design
1. **First-Visit "Who Are You?" Picker & Persistence (`App.tsx`, new `UserPickerModal.tsx`):**
   - Persist `activeUserId` in `localStorage` under `fse-active-user` (with safe `try/catch` fallback).
   - If no saved user exists (or the saved ID was deleted), show a clean blocking modal listing RRC Coordinators and searchable FSEs (name + region). Selecting a user saves to `localStorage` and closes the modal.
   - Note: In automated tests, if `fse-active-user` is absent, tests can either seed it or click through the picker; or we can keep the modal skippable only by choosing a user so real users can't bypass it.
2. **Clear Context Banner (`MyTimersPage.tsx`):**
   - When an **FSE** is active, show a clear emerald-accented header badge (`Viewing your timers · <Name> (<Region>)`) and include `<Name>` on each card's metadata row.
   - When an **RRC** is active on `My Timers`, show a distinct indigo/amber banner (`Acting as RRC: <RRC Name> → Viewing FSE: <FSE Name> (<Region>)`) so the two dropdowns (`Active User` vs. `Inspect Engineer`) are visually unmistakable.
3. **Inline Two-Tap Confirm on `Log Visit Today` (`MyTimersPage.tsx`, `RrcMatrixPage.tsx`):**
   - First click on `Log Visit Today` arms that row/card for confirmation: button switches to `Confirm for <FSE Name>` (amber/emerald highlight) + a `Cancel` button (and auto-clears if another card is clicked or user switches).
   - Second click executes the visit log and shows the toast including the engineer's name (`Logged today's visit for <Title> (<Engineer Name>)`).
4. **Prominent Target-FSE Callout in Modals (`VisitModal.tsx`, `RenewModal.tsx`, `TimerFormModal.tsx`):**
   - Replace small muted `Holder: ...` text with a prominent highlighted banner showing **Engineer: `<Name>`** (and **Logged by: `<Active User>`** when acting on behalf of another user).
   - Update submit buttons to name the engineer where helpful (e.g., `Save Visit for <First Name>` / `Save Renewal for <First Name>`).
   - In `TimerFormModal`, when editing an existing timer, show a clear notice if the user changes the `Field Service Engineer` dropdown away from the original owner.
