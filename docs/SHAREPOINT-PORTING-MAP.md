# SharePoint Online Porting Map — FSE Pass Tracker

This document maps the POC's flat domain model (`src/types/tracker.ts`), status engine (`src/domain/statusEngine.ts`), and `IDataService` contract (`src/services/DataService.ts`) 1:1 to **Microsoft SharePoint Online** (either as an **SPFx React web part** or **SharePoint Lists + Power Apps**).

---

## 1. SharePoint Lists Schema

All three lists use flat scalar columns—no multi-value lookup joins or nested JSON blobs—to stay well within SharePoint & Power Apps delegation limits.

### List 1: `TrackerItems`

| POC Field | SharePoint Internal Name | Column Type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `id` | `ID` | Counter (Built-in) | Auto | Yes | Cast to string in SPFx |
| `title` | `Title` | Single line of text | Yes | No | e.g. `Heathrow (LHR) Airside Pass` |
| `category` | `Category` | Choice | Yes | **Yes** | `Airport Pass`, `Airside Driving Permit`, `Airside Van Pass`, `Security Clearance`, `Vehicle`, `Training`, `Tools & Calibration`, `Other` |
| `airportCode` | `AirportCode` | Single line of text | No* | **Yes** | 3-letter IATA (`LHR`, `LGW`, …); required for `Airside Driving Permit` and `Airside Van Pass` |
| `airportName` | `AirportName` | Single line of text | No | No | Denormalized display name |
| `engineerId` | `EngineerId` | Single line of text | Yes | **Yes** | M365 UPN / email or Entra Object ID |
| `engineerName` | `EngineerName` | Single line of text | Yes | No | Denormalized display name (or Person field) |
| `mode` | `TimerMode` | Choice | Yes | No | `Inactivity`, `FixedExpiry` |
| `intervalDays` | `IntervalDays` | Number (0 dec) | No | No | Required for `Inactivity` (30/60/90); renewal interval for `FixedExpiry` (e.g. `1095` ADP, `365` Van Pass) |
| `warningDays` | `WarningDays` | Number (0 dec) | Yes | No | Default `21` for airport passes; `30`–`60` for compliance & airside permits |
| `lastActivityDate` | `LastActivityDate` | Single line of text (`YYYY-MM-DD`) or Date Only | No | No | Last swipe, renewal date, or Pass Issue Date on creation for ADP/Van Pass; `YYYY-MM-DD` avoids tenant timezone drift |
| `expiryDate` | `ExpiryDate` | Single line of text (`YYYY-MM-DD`) or Date Only | Yes | **Yes** | Materialized on every write so views sort server-side |
| `notes` | `Notes` | Multiple lines of text (Plain) | No | No | Free-form notes |
| `isArchived` | `IsArchived` | Yes/No (Boolean) | Yes | **Yes** | Default `No`; soft-delete preserves history |
| `updatedAt` | `Modified` | Date and Time (Built-in) | Auto | No | Managed by SharePoint |
| `updatedBy` | `Editor` | Person (Built-in) | Auto | No | Managed by SharePoint |

**Recommended Indexes:** `EngineerId`, `AirportCode`, `ExpiryDate`, `Category`, `IsArchived`.
**Active Uniqueness Rule:** Enforce one active (`IsArchived = No`) item per `(EngineerId, Category, AirportCode)` for airside categories (`Airport Pass`, `Airside Driving Permit`, `Airside Van Pass`), allowing an engineer to hold all three types at the same airport without duplicates.

### List 2: `ActivityLog`

| POC Field | SharePoint Internal Name | Column Type | Required | Indexed |
|---|---|---|---|---|
| `id` | `ID` | Counter (Built-in) | Auto | Yes |
| `trackerItemId` | `TrackerItemId` | Single line of text | Yes | **Yes** |
| `itemTitle` | `Title` | Single line of text | Yes | No |
| `category` | `Category` | Choice | Yes | No |
| `airportCode` | `AirportCode` | Single line of text | No | **Yes** |
| `engineerId` | `EngineerId` | Single line of text | Yes | **Yes** |
| `engineerName` | `EngineerName` | Single line of text | Yes | No |
| `actionType` | `ActionType` | Choice | Yes | **Yes** | `Created`, `Updated`, `Visit`, `Renewal`, `Archived` (`Unpark` is legacy: earlier data only) |
| `activityDate` | `ActivityDate` | Single line of text (`YYYY-MM-DD`) | Yes | **Yes** | Actual swipe / renewal date |
| `loggedTimestamp` | `LoggedTimestamp` | Date and Time (UTC) | Yes | **Yes** | When the user recorded the event |
| `loggedById` | `LoggedById` | Single line of text | Yes | No | Actor UPN / ID |
| `loggedByName` | `LoggedByName` | Single line of text | Yes | No | Actor display name |
| `previousExpiryDate` | `PreviousExpiryDate` | Single line of text (`YYYY-MM-DD`) | No | No | Expiry before mutation |
| `newExpiryDate` | `NewExpiryDate` | Single line of text (`YYYY-MM-DD`) | No | No | Expiry after mutation |
| `notes` | `Notes` | Multiple lines of text (Plain) | No | No | Visit / renewal notes |

### List 3: `TimerTemplates`

| POC Field | SharePoint Internal Name | Column Type | Required |
|---|---|---|---|
| `id` | `ID` | Counter | Auto |
| `name` | `Title` | Single line of text | Yes |
| `category` | `Category` | Choice | Yes |
| `airportCode` | `AirportCode` | Single line of text | No |
| `airportName` | `AirportName` | Single line of text | No |
| `mode` | `TimerMode` | Choice | Yes |
| `defaultIntervalDays` | `DefaultIntervalDays` | Number | Yes |
| `defaultWarningDays` | `DefaultWarningDays` | Number | Yes |
| `description` | `Description` | Multiple lines of text | No |

---

## 2. SPFx Swap Blueprint (`SharePointRestDataService`)

Because every React component talks exclusively to `IDataService` and imports `computeTimerStatus` / `applyVisitToTimer` / `applyRenewalToTimer` from `src/domain/statusEngine.ts`, porting to SPFx requires implementing **one class**:

```typescript
import { SPHttpClient } from '@microsoft/sp-http';
import {
  applyRenewalToTimer,
  applyVisitToTimer,
  computeTimerStatus,
  matchesStatusFilter,
  todayIso,
} from '../domain/statusEngine';
import type { IDataService } from './DataService';
import type {
  ActorContext,
  LogVisitInput,
  TimerFilter,
  TrackerItem,
  TrackerItemWithStatus,
} from '../types/tracker';

export class SharePointRestDataService implements IDataService {
  constructor(
    private readonly siteUrl: string,
    private readonly spHttpClient: SPHttpClient
  ) {}

  async getTimers(filters?: TimerFilter): Promise<TrackerItemWithStatus[]> {
    const clauses: string[] = [];
    if (!filters?.includeArchived) clauses.push('IsArchived eq 0');
    if (filters?.engineerId) clauses.push(`EngineerId eq '${filters.engineerId}'`);
    if (filters?.airportCode) clauses.push(`AirportCode eq '${filters.airportCode}'`);
    if (filters?.category && filters.category !== 'All') {
      clauses.push(`Category eq '${filters.category}'`);
    }
    const filterParam = clauses.length ? `&$filter=${encodeURIComponent(clauses.join(' and '))}` : '';
    const url = `${this.siteUrl}/_api/web/lists/getbytitle('TrackerItems')/items?$top=500&$orderby=ExpiryDate asc${filterParam}`;
    const res = await this.spHttpClient.get(url, SPHttpClient.configurations.v1);
    const json = await res.json();
    const today = todayIso();
    const computed = (json.value as Record<string, unknown>[])
      .map(mapSpRowToTrackerItem)
      .map((item) => computeTimerStatus(item, today));
    return filters?.status && filters.status !== 'All'
      ? computed.filter((item) => matchesStatusFilter(item, filters.status!))
      : computed;
  }

  async logVisit(
    id: string,
    input: LogVisitInput,
    actor: ActorContext
  ): Promise<TrackerItemWithStatus> {
    const today = todayIso();
    const current = await this.getTimerById(id);
    const { updatedFields, actionType } = applyVisitToTimer(current, input, today);

    // 1. MERGE update TrackerItems
    await this.spHttpClient.post(
      `${this.siteUrl}/_api/web/lists/getbytitle('TrackerItems')/items(${id})`,
      SPHttpClient.configurations.v1,
      {
        headers: { 'IF-MATCH': '*', 'X-HTTP-Method': 'MERGE' },
        body: JSON.stringify({
          LastActivityDate: updatedFields.lastActivityDate,
          ExpiryDate: updatedFields.expiryDate,
        }),
      }
    );

    // 2. POST append-only ActivityLog entry
    await this.appendAuditEntry(current, actionType, input.activityDate, updatedFields.expiryDate, actor, input.notes ?? '');

    return computeTimerStatus({ ...current, ...updatedFields }, today);
  }

  // Remaining methods follow the same 1:1 REST pattern:
  // - createTimer / updateTimer / archiveTimer / renewTimer / undoVisit / getTemplates / getAuditLog
  // - undoVisit: PATCH TrackerItem only if `updatedAt` still matches (optimistic concurrency),
  //   restoring the previous `LastActivityDate`, then write an "Updated" ActivityLog row.
  // - getUsers / createUser / deleteUser (FSE-only profiles with no role column):
  //   pull from an Entra ID security group (read-only) or back with a 4th `FseProfiles`
  //   SharePoint list (`Title`, `Region`, `Email`) if admins manage FSEs in-app;
  //   `deleteUser` soft-archives that engineer's active `TrackerItems` to preserve audit history.
}
```

---

## 3. Power Apps Delegation-Safe Formulas

### RRC Dispatch Gallery (`Items` property — zero delegation warnings)
```powerfx
SortByColumns(
    Filter(
        TrackerItems,
        IsArchived = false &&
        (ddCategory.Selected.Value = "All" || Category.Value = ddCategory.Selected.Value) &&
        (ddAirport.Selected.Value = "All" || AirportCode = ddAirport.Selected.Value) &&
        (IsBlank(txtSearch.Text) || StartsWith(EngineerName, txtSearch.Text))
    ),
    "ExpiryDate",
    SortOrder.Ascending
)
```

### 6-Tier Urgency Color (`Fill` property on countdown badge)
```powerfx
With(
    {
        daysLeft: DateDiff(Today(), DateValue(ThisItem.ExpiryDate), TimeUnit.Days),
        warnDays: Coalesce(ThisItem.WarningDays, 21)
    },
    If(
        daysLeft <= 0, If(Mod(Second(Now()), 2) = 0, ColorValue("#DC2626"), ColorValue("#450A0A")), // Pulsing Dark Red / Red (Due Today & Overdue)
        daysLeft > warnDays, ColorValue("#059669"),       // Green (Active, >21d)
        daysLeft <= 5, ColorValue("#DC2626"),             // Red (1..5d)
        daysLeft <= 12, ColorValue("#EA580C"),            // Orange (6..12d)
        ColorValue("#CA8A04")                             // Yellow (13..warningDays)
    )
)
```

### One-Tap Log Visit Today (`OnSelect` property)
```powerfx
With(
    {
        newExpiry: Text(DateAdd(Today(), ThisItem.IntervalDays, TimeUnit.Days), "yyyy-mm-dd"),
        prevExpiry: ThisItem.ExpiryDate
    },
    Patch(
        TrackerItems,
        ThisItem,
        {
            LastActivityDate: Text(Today(), "yyyy-mm-dd"),
            ExpiryDate: newExpiry
        }
    );
    Patch(
        ActivityLog,
        Defaults(ActivityLog),
        {
            TrackerItemId: Text(ThisItem.ID),
            Title: ThisItem.Title,
            Category: ThisItem.Category,
            AirportCode: ThisItem.AirportCode,
            EngineerId: ThisItem.EngineerId,
            EngineerName: ThisItem.EngineerName,
            ActionType: { Value: "Visit" },
            ActivityDate: Text(Today(), "yyyy-mm-dd"),
            LoggedTimestamp: Now(),
            LoggedById: User().Email,
            LoggedByName: User().FullName,
            PreviousExpiryDate: prevExpiry,
            NewExpiryDate: newExpiry,
            Notes: "Logged visit today"
        }
    )
)
```
