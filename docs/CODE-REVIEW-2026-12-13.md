# FSE Pass Tracker — Functional & Security Review

**Date:** 2026-12-13
**Scope:** Entire repository (`server/`, `src/`, `tests/`, `Dockerfile`, `docker-compose.yml`, `package.json`, docs), at commit `d29a337`.
**Context:** Proof of concept. No real data has been entered. The app will be ported to SharePoint Online before go-live, so findings are split into what must be fixed **before any real data is entered** and what the SharePoint port should replace.

---

## 1. Summary

| # | Severity | Finding | Verified by |
|---|----------|---------|-------------|
| 1 | **High** | One bad interval (e.g. `intervalDays` > ~100 million) corrupts the store. `GET /api/timers` then fails on every request and survives restarts. | Probe |
| 2 | **High** | `POST /api/seed/reset` is unauthenticated and replaces all live data with demo data. | Probe |
| 3 | **High** | No authentication or authorisation. The acting user is taken from client-supplied headers, so the "Immutable Activity Log" can be forged. | Probe |
| 4 | **Medium** | Requests with no identity are silently attributed to `Alice Carter` (`fse-alice`). | Code reading |
| 5 | **Medium** | CORS is wildcard (`Access-Control-Allow-Origin: *`) with no CSRF protection. Any web page open in a LAN user's browser can call the write API. | Probe |
| 6 | **Medium** | Service binds `0.0.0.0` over plain HTTP, with no TLS, rate limiting or security headers. | Code reading |
| 7 | **Medium** | Data at rest is plain JSON, file mode `644` (world-readable), with full-copy `.bak` files accumulating and no retention policy. | `ls -la` |
| 8 | Low | `PATCH` without `expectedUpdatedAt` silently overwrites concurrent edits (the UI always sends it, so the UI is protected). | Probe |
| 9 | Low | Archived timers can still be edited through `PATCH`. Re-archiving writes duplicate audit entries. | Code reading |
| 10 | Low | Mutations change in-memory state before persisting and before the response is built. A failed `persist` or a failed response leaves memory ahead of disk. | Code reading |
| 11 | Low | Validation gaps: `warningDays` has no upper bound. Text fields have no length limits (bounded only by the 1 MB body limit). | Probe / code |
| 12 | Low | Docker runtime image ships dev dependencies and runs TypeScript via `tsx` at runtime. | Code reading |
| 13 | Low | `npm run seed:reset` ignores `DATA_PATH` and always writes to `cwd/server/data/store.json`. | Code reading |
| 14 | Info | No XSS, injection or unsafe-link vectors found in the frontend. `npm audit --omit=dev`: 0 vulnerabilities. | Grep / audit |

**Test status:** `tsc --noEmit` passes. `npm test` passes (37/37). None of the existing tests cover findings 1–3 or 8.

**Bottom line:** The domain logic and UI behave as the README describes. The main risks are data integrity (finding 1) and the absence of any access control (findings 2, 3, 5). Findings 1 and 2 should be fixed before any real data is entered, even for the POC. Access control can wait for the SharePoint port, provided the Pi is not reachable beyond a trusted LAN in the meantime.

---

## 2. Verified Findings (detail)

### F1 — Store corruption via out-of-range intervals (High)

**Where:** `src/domain/statusEngine.ts:75-81` (`addDays` has no range check), `server/store.ts:80-85` (`assertValidOptionalInterval` has no upper bound), `server/store.ts:355` (`warningDays` has no upper bound).

**What happens:** `addDays` converts the result to a `Date`. Beyond about ±100,000,000 days, `Date` becomes invalid, so the function returns the string `"NaN-NaN-NaN"`. `createTimer`, `updateTimer`, `logVisit` and `renewTimer` all `persist()` the poisoned record **before** `computeTimerStatus()` re-parses it. That re-parse throws `DomainValidationError`, so the client gets a 400, but the bad record is already on disk.

**Reproduced:**
```
POST /api/timers  {intervalDays: 1e12, mode: "Inactivity", ...}  -> 400 "Invalid ISO calendar date: \"NaN-NaN-NaN\""
GET  /api/timers                                                  -> 400 (same error)
-- restart the server against the same store file --
GET  /api/timers                                                  -> 400 (still failing)
PATCH /api/timers/:id {intervalDays: 1e12, ...}                   -> 400, but the record was changed and is still poisoned
GET  /api/health                                                  -> 200 (masks the fault)
```

**Impact:** `refreshData()` in `src/App.tsx` calls `getTimers()` on load, so the whole UI shows "Unable to load FSE Pass Tracker". The only recovery is hand-editing `store.json` or using the reset endpoint (finding F2), which deletes all data. A single mistyped number in the form can trigger this, since the form's interval input has `min=1` and no `max`.

**Fix:**
- Bound `intervalDays` (e.g. 1–3650) and `warningDays` (e.g. 0–365). Reject anything else.
- Validate computed dates before mutating state. Compute into locals, check with `isValidIsoDate`, and only then assign to `item`.
- Make `loadOrSeed()` validate records, or quarantine bad ones, so one bad record cannot take the list endpoint down.
- Add regression tests for these cases (none exist today).

### F2 — Unauthenticated destructive reset (High)

**Where:** `server/app.ts:139-141`.

**Reproduced:** A custom timer was created, then `POST /api/seed/reset` with no credentials returned 200 and the custom timer was gone from the store file.

**Impact:** Anyone who can reach the port can wipe all data, with no confirmation, backup or audit entry. The `README` and `Dockerfile` do not flag this endpoint as dev-only.

**Fix:** Remove the route before real data is entered. If it is kept for demos, gate it behind an explicit environment flag that defaults to off (`ENABLE_SEED_RESET=true`), and require a confirmation header or body token. Writing a backup before reset would also help.

### F3 — No authentication; audit trail is forgeable (High)

**Where:** `server/app.ts:43-62` (`extractActor`), `server/app.ts:84-141` (all routes), `server/store.ts:183-210` (`appendAudit`).

**Reproduced:** A `POST /api/timers` with `x-actor-id: fse-bob` and `x-actor-name: "Totally Someone Else"` returned 201 and recorded `loggedByName: "Totally Someone Else"` in the audit log.

**Impact:** The Activity Log is presented as an immutable compliance record (`README.md`). Anyone can write any name into it, and users can be created or deleted by anyone. Note that the handoff document records "open team access, no RBAC" as a deliberate PoC decision. That decision is reasonable for a PoC, but it means the audit log cannot currently be relied on as evidence of who did what.

**Fix (for the SharePoint port):** Take the actor from the Entra ID token, not from the request. Restrict the SharePoint `ActivityLog` list to append-only for editors, with no delete or edit rights. Until then, document that the audit log is advisory only.

### F4 — Unidentified requests attributed to Alice (Medium)

**Where:** `server/app.ts:56-61` falls back to `fse-alice` (or `users[0]`) when no actor headers or body are sent. `src/App.tsx:330` falls back to `{ id: 'system', name: 'System' }` for user deletion. Those two fallbacks produce different attributions for the same operation.

**Impact:** Any write without identity is recorded against a real person's name. That is misleading in an audit trail.

**Fix:** Require actor headers on all mutations and return 400 when they are missing. Remove the default-user fallback.

### F5 — Wildcard CORS and no CSRF protection (Medium)

**Where:** `server/app.ts:71` (`app.use(cors())`).

**Reproduced:** Response header `Access-Control-Allow-Origin: *`.

**Impact:** Any web page the user visits in a browser on the same LAN can issue requests to the API. Simple `POST`s (such as `/api/seed/reset`, which has no body) are sent without a preflight, so CORS does not stop them. Other writes that need JSON trigger a preflight, which the wildcard allows. Browsers' Private Network Access rules reduce this risk for public websites, but do not remove it for pages served from the LAN.

**Fix:** The SPA is served from the same origin as the API, so CORS is not needed. Remove `cors()`, or restrict it to the exact origin. Pair this with the auth work in F3.

### F6 — Network exposure (Medium)

**Where:** `server/index.ts:15` (`listen(port, '0.0.0.0')`), `docker-compose.yml` (`"8082:3001"`, published on all host interfaces).

**Impact:** The service listens on every interface over plain HTTP. There is no TLS, no rate limiting, no `helmet`-style headers, and `X-Powered-By` is still sent.

**Fix:** Bind to `127.0.0.1` and reach it through a trusted tunnel or reverse proxy, or bind the Docker mapping to a specific LAN address (`"192.168.x.x:8082:3001"`). Add `helmet` (or set equivalent headers manually) and `app.disable('x-powered-by')`. If the Pi is ever reachable from outside the LAN, authentication becomes mandatory first.

### F7 — Data at rest (Medium)

**Where:** `server/store.ts:139-153` (`persist`), `server/data/` (gitignored, but present on disk).

**Observed:** `store.json` is `-rw-r--r--` (world-readable). Three copies of the full store sit in `server/data/` (`store.json.bak_2026-12-07`, `store.json.bak_2026-12-08_084713`, plus the live file), and there is no retention policy. Data is unencrypted. The seed data uses `@example.test` emails, which is correct for the POC, but the schema holds names, emails, region and free-text notes, and real entries will be personal data.

**Fix:** `chmod 600 server/data/store.json` and enforce it in `persist()` (`fs.writeFileSync(..., { mode: 0o600 })`). Delete old backups and keep a rolling limit. Before real data, decide retention and whether free-text notes may contain personal information.

---

## 3. Low-severity and functional findings

### F8 — `PATCH` lost update when `expectedUpdatedAt` is omitted (Low)
`server/store.ts:410` only checks `expectedUpdatedAt` if it is supplied. Probe: a `PATCH` without it silently replaced the title. The UI always sends it (`src/components/TimerFormModal.tsx:227`), so the UI is protected. **Fix:** make the field required on `PATCH`.

### F9 — Archived timers remain editable; re-archiving duplicates audit entries (Low, from reading)
- `server/store.ts:405` uses `find` without `!i.isArchived`, so `updateTimer` can modify an archived record. `logVisit` and `renewTimer` correctly exclude archived items.
- `server/store.ts:503-523` (`archiveTimer`) does not check whether the item is already archived, so it writes another `Archived` audit entry.
**Fix:** Exclude archived items in `updateTimer`, and make `archiveTimer` idempotent or return 409.

### F10 — Memory ahead of disk on failure (Low, from reading)
Every mutation in `store.ts` changes `this.data` and then calls `persist()`. Where `persist()` throws (disk full, permissions), the response is 500 but the change is already visible to later requests, and it will be written on the next successful persist. Similarly, `computeTimerStatus()` after `persist()` can throw (see F1). **Fix:** Clone the data, mutate the clone, persist, then swap. This also addresses F1.

### F11 — Validation gaps (Low)
- `warningDays` accepts any non-negative integer, including `1e12` (probe: 201).
- Expiry dates up to year 9999 are accepted (probe: 201). Likely acceptable, but worth bounding.
- `title`, `notes`, `name` and `region` have no length limits. Bounded only by the 1 MB body limit.
- The audit log grows without bound and the whole file is rewritten on each write. Fine at this scale, but it should be noted.

### F12 — Docker runtime image (Low)
`Dockerfile` runtime stage runs `npm ci --include=dev` and `npm start` (`tsx server/index.ts`). The image therefore ships the TypeScript compiler, Vite, test tools and `tsx`. It runs as the non-root `node` user, which is good. **Fix:** compile the server to JS in the builder stage and install `--omit=dev` in the runtime stage.

### F13 — Seed CLI ignores `DATA_PATH` (Low)
`server/seed.ts:765-770` always writes to `process.cwd()/server/data/store.json`. Inside the container this matches the volume by coincidence. Anywhere else it can write to the wrong file. **Fix:** reuse the `DATA_PATH` resolution from `server/index.ts`.

### F14 — Frontend and dependencies (Info)
- No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` in `src/` or `server/`. React escapes all rendered data.
- No user-controlled `href` values, so no `javascript:` link injection.
- `localStorage` holds only the active user ID (`fse-active-user`). No tokens or secrets are stored in the browser.
- `npm audit --omit=dev`: 0 vulnerabilities. `express` is 4.22.3; 5.x is available but is a major upgrade.
- Error responses do not leak stack traces. Unknown errors return a generic 500.
- Express static serving and the SPA fallback use `express.static`/`sendFile`, so path traversal is not a concern.

---

## 4. Functional review

Behaviour checked against the README and the test suite:

- **Status engine (`src/domain/statusEngine.ts`):** The six urgency tiers match the README (green > `warningDays`; yellow 13–`warningDays`; orange 6–12; red 1–5; flashing at 0; overdue below 0). Filters partition correctly: "Expiring Soon" excludes "Due Today", and "Live" excludes "Parked"/"Expired". Date arithmetic is UTC-based on `YYYY-MM-DD` strings, and "today" is always Europe/London, so server and client agree.
- **Visits:** Backdating never shortens an active window (`max(existing, input)`). Parked passes require the unpark flow, and stale unpark dates are rejected. Both behave as designed.
- **Renewals:** Require a completion date that is not in the future and a new expiry after it. Renewal is limited to `FixedExpiry` timers.
- **Duplicates:** One active airside pass per engineer per airport per category. Archived timers are excluded from the check. Correct.
- **Optimistic concurrency:** A stale edit returns 409 and the UI reloads. Covered by the test "rejects stale PATCH with 409". Working as designed, subject to F8.
- **User deletion:** Archives that user's active timers and keeps audit history. Works as designed.
- **Read-only RRC view:** "Read-only" is a UI behaviour only. The API lets any client make any change. This matches the handoff decision to have no roles, but the README's wording could be misread as a permission control.

Not reviewed line-by-line: `TopBar.tsx`, `UserPickerModal.tsx`, `CategoryIcon.tsx`, `StatusBadge.tsx`, `MyTimersPage.tsx`, `ActivityLogPage.tsx`, and most of `RrcMatrixPage.tsx` and `TimerFormModal.tsx`. These were skimmed for risky patterns (none found), not read in full.

---

## 5. Recommended order of work

**Before any real data is entered (POC):**
1. F2 — remove or gate `/api/seed/reset`.
2. F1 — bound intervals and warnings, validate before mutating, and make `loadOrSeed` tolerant of bad records. Add regression tests.
3. F4 — require actor identity on mutations.
4. F5 and F6 — remove wildcard CORS; bind to the LAN or localhost only; disable `X-Powered-By`.
5. F7 — `chmod 600` the store, delete stale backups, and decide on retention.
6. F8, F9, F10 — concurrency, archive guard and persist-before-swap.

**For the SharePoint port (replace rather than patch):**
- F3: identity from Entra ID; append-only audit list.
- F11: validation can live in the SharePoint column settings (ranges, required fields) as well as in whatever server layer remains.
- Retire the JSON store, the reset route and the seed CLI.

---

## 6. Method and limits

- Read all server code (`server/index.ts`, `server/app.ts`, `server/store.ts`), the domain module, types, the `DataService` client, `App.tsx`, and the Dockerfile/compose files. Read the main modals and grepped the rest.
- Ran `tsc --noEmit` (pass) and `npm test` (37/37 pass).
- Ran `npm audit --omit=dev` (0 vulnerabilities).
- Wrote throwaway probes against `createApp()` using a temporary store file (`os.tmpdir()`, deleted afterwards). The live `server/data/store.json` was not touched.
- Not done: running the app in a browser, building or running the Docker image, network scanning of the Pi, and any check of SharePoint-side behaviour.
