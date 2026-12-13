/**
 * Read-only RRC Dispatch dashboard: priority triage lists ("Due today", "Next 5 days",
 * "Parked / expired") plus filterable Dispatch Table and Airport x FSE coverage Grid.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Grid3X3,
  List,
  Printer,
  Search,
} from 'lucide-react';
import {
  getAirportTemplates,
  getAirsideShortTag,
  getCategoryIcon,
} from '../components/CategoryIcon';
import { StatusBadge } from '../components/StatusBadge';
import type { SummaryPillStatus } from '../components/TopBar';
import { downloadCsv, toCsv } from '../domain/csv';
import { matchesStatusFilter, todayIso, URGENCY_ORDER } from '../domain/statusEngine';
import {
  isAirsideCategory,
  type AirsideCategory,
  type SiteLocationSummary,
  type StatusFilterOption,
  type TimerCategory,
  type TimerTemplate,
  type TrackerItemWithStatus,
  type UserProfile,
} from '../types/tracker';

export interface MatrixQuickFilter {
  status: SummaryPillStatus;
  token: number;
}

interface RrcMatrixPageProps {
  users: UserProfile[];
  templates: TimerTemplate[];
  locations: SiteLocationSummary[];
  timers: TrackerItemWithStatus[];
  quickFilter?: MatrixQuickFilter | null;
}

type ViewMode = 'table' | 'grid';
type SortKey = 'expiry' | 'engineer' | 'pass' | 'status' | 'last';
type SortDir = 'asc' | 'desc';
type GroupBy = 'none' | 'engineer' | 'airport';

const SORT_COMPARATORS: Record<SortKey, (a: TrackerItemWithStatus, b: TrackerItemWithStatus) => number> = {
  expiry: (a, b) => a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate),
  engineer: (a, b) => a.engineerName.localeCompare(b.engineerName),
  pass: (a, b) => a.title.localeCompare(b.title),
  status: (a, b) =>
    URGENCY_ORDER[a.urgencyTier] - URGENCY_ORDER[b.urgencyTier] || a.daysRemaining - b.daysRemaining,
  last: (a, b) => (a.lastActivityDate ?? '').localeCompare(b.lastActivityDate ?? ''),
};

const CSV_HEADER = [
  'Engineer',
  'Region',
  'Pass / timer',
  'Category',
  'Airport',
  'Status',
  'Days remaining',
  'Last swipe / renewal',
  'Parks / expires',
  'Notes',
];

const TABLE_COLUMNS = 5;

/** Search across the fields the Dispatch Table shows. */
function matchesTimerSearch(t: TrackerItemWithStatus, q: string): boolean {
  if (!q) return true;
  return (
    t.engineerName.toLowerCase().includes(q) ||
    t.title.toLowerCase().includes(q) ||
    t.category.toLowerCase().includes(q) ||
    (t.airportCode?.toLowerCase().includes(q) ?? false) ||
    t.notes.toLowerCase().includes(q)
  );
}
type MatrixStatusOption = Extract<
  StatusFilterOption,
  'All' | 'Live' | 'Expiring Soon' | 'Due Today' | 'Overdue'
>;
type MatrixCategoryOption = 'Airside All' | TimerCategory | 'All';
type GridCategoryScope = 'Airside All' | AirsideCategory;

const AIRSIDE_ORDER: Record<AirsideCategory, number> = {
  'Airport Pass': 0,
  'Airside Driving Permit': 1,
  'Airside Van Pass': 2,
};

const CONTROL_CLASS =
  'min-h-[44px] rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60';

function matchesCategoryFilter(cat: TimerCategory, filter: MatrixCategoryOption): boolean {
  if (filter === 'All') return true;
  if (filter === 'Airside All') return isAirsideCategory(cat);
  return cat === filter;
}

function PriorityCard({
  title,
  tone,
  items,
  empty,
  detail,
}: {
  title: string;
  tone: string;
  items: TrackerItemWithStatus[];
  empty: string;
  detail: (t: TrackerItemWithStatus) => string;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface px-5 py-4">
      <h3 className={`mb-2 text-[13px] font-semibold tracking-wider uppercase ${tone}`}>
        {title} · {items.length}
      </h3>
      {items.length === 0 ? (
        <p className="py-1.5 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]">
          {items.slice(0, 5).map((t) => (
            <li key={t.id}>
              <div className="flex min-h-[40px] w-full items-center justify-between gap-3 text-left text-sm text-ink">
                <span className="min-w-0 truncate">
                  {t.engineerName} · <b className="font-mono">{t.airportCode ?? t.category}</b>
                </span>
                <span className="shrink-0 text-muted">{detail(t)}</span>
              </div>
            </li>
          ))}
          {items.length > 5 && (
            <li className="pt-2 text-xs text-muted">+ {items.length - 5} more in the table below</li>
          )}
        </ul>
      )}
    </div>
  );
}

function SortHeader({
  label,
  sortKey: key,
  active,
  dir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  active: SortKey;
  dir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const isActive = active === key;
  return (
    <th
      scope="col"
      aria-sort={isActive ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className="px-4 py-3"
    >
      <button
        type="button"
        onClick={() => onSort(key)}
        className={`inline-flex min-h-[32px] items-center gap-1 font-semibold hover:text-ink ${
          isActive ? 'text-ink' : ''
        }`}
      >
        {label}
        {isActive ? (
          dir === 'asc' ? (
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 opacity-40" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

export function RrcMatrixPage({
  users,
  templates,
  locations,
  timers,
  quickFilter,
}: RrcMatrixPageProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [airportFilter, setAirportFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<MatrixCategoryOption>(
    quickFilter ? 'All' : 'Airside All'
  );
  const [statusFilter, setStatusFilter] = useState<MatrixStatusOption>(
    quickFilter?.status ?? 'All'
  );
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('expiry');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [groupBy, setGroupBy] = useState<GroupBy>('none');

  useEffect(() => {
    if (!quickFilter) return;
    setViewMode('table');
    setAirportFilter('All');
    setRegionFilter('All');
    setCategoryFilter('All');
    setStatusFilter(quickFilter.status);
    setSearch('');
  }, [quickFilter]);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const airportTemplates = useMemo(() => getAirportTemplates(templates), [templates]);

  /**
   * Airport columns come from the managed location list (active Airport locations only).
   * Codes still used by timers but no longer active are included so their passes stay visible.
   */
  const airportOptions = useMemo(() => {
    const byCode = new Map<
      string,
      { code: string; name: string; defaultIntervalDays: number | null }
    >();
    for (const loc of locations) {
      if (loc.kind !== 'Airport' || loc.isArchived) continue;
      const tpl = airportTemplates.find((t) => t.airportCode?.toUpperCase() === loc.code);
      byCode.set(loc.code, {
        code: loc.code,
        name: loc.name,
        defaultIntervalDays: tpl?.defaultIntervalDays ?? null,
      });
    }
    for (const t of timers) {
      if (!t.airportCode) continue;
      const code = t.airportCode.toUpperCase();
      if (!byCode.has(code)) {
        byCode.set(code, {
          code,
          name: t.airportName?.trim() || code,
          defaultIntervalDays: t.mode === 'Inactivity' ? t.intervalDays : null,
        });
      }
    }
    return Array.from(byCode.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [airportTemplates, locations, timers]);

  /** Region filter: applies to the FSEs, their passes and the priority cards together. */
  const regionOptions = useMemo(
    () =>
      Array.from(new Set(users.map((u) => u.region).filter(Boolean)))
        .sort()
        .map((region) => ({
          region,
          count: users.filter((u) => u.region === region).length,
        })),
    [users]
  );

  const scopedUsers = useMemo(
    () => (regionFilter === 'All' ? users : users.filter((u) => u.region === regionFilter)),
    [users, regionFilter]
  );

  const scopedTimers = useMemo(() => {
    if (regionFilter === 'All') return timers;
    const engineerIds = new Set(scopedUsers.map((u) => u.id));
    return timers.filter((t) => engineerIds.has(t.engineerId));
  }, [timers, scopedUsers, regionFilter]);

  // The Airport x FSE grid only displays airside categories; clamp non-airside table filters back to "Airside All".
  const gridCategoryScope: GridCategoryScope =
    categoryFilter !== 'All' &&
    categoryFilter !== 'Airside All' &&
    isAirsideCategory(categoryFilter)
      ? categoryFilter
      : 'Airside All';

  const liveCountsByAirport = useMemo(() => {
    const map = new Map<string, number>();
    const scope = viewMode === 'grid' ? gridCategoryScope : categoryFilter;
    for (const t of scopedTimers) {
      if (
        isAirsideCategory(t.category) &&
        matchesCategoryFilter(t.category, scope) &&
        t.airportCode &&
        matchesStatusFilter(t, 'Live')
      ) {
        const code = t.airportCode.toUpperCase();
        map.set(code, (map.get(code) ?? 0) + 1);
      }
    }
    return map;
  }, [scopedTimers, viewMode, gridCategoryScope, categoryFilter]);

  const filteredTimers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const compare = SORT_COMPARATORS[sortKey];
    const direction = sortDir === 'asc' ? 1 : -1;
    return scopedTimers
      .filter((t) => {
        if (!matchesCategoryFilter(t.category, categoryFilter)) return false;
        if (airportFilter !== 'All' && t.airportCode?.toUpperCase() !== airportFilter) return false;
        if (!matchesStatusFilter(t, statusFilter)) return false;
        return matchesTimerSearch(t, q);
      })
      .sort(
        (a, b) =>
          direction * compare(a, b) ||
          a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate) ||
          a.engineerName.localeCompare(b.engineerName)
      );
  }, [scopedTimers, categoryFilter, airportFilter, statusFilter, search, sortKey, sortDir]);

  /** Rows bucketed for the Dispatch Table when grouping is on; groups are alphabetical. */
  const tableGroups = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'all', label: '', items: filteredTimers }];
    }
    const map = new Map<string, { label: string; items: TrackerItemWithStatus[] }>();
    for (const t of filteredTimers) {
      const key =
        groupBy === 'engineer' ? t.engineerId : (t.airportCode?.toUpperCase() ?? '');
      const label =
        groupBy === 'engineer'
          ? t.engineerName
          : t.airportCode
            ? `${t.airportCode.toUpperCase()}${t.airportName ? ` — ${t.airportName}` : ''}`
            : 'No airport';
      const bucket = map.get(key) ?? { label, items: [] };
      bucket.items.push(t);
      map.set(key, bucket);
    }
    return Array.from(map.entries())
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredTimers, groupBy]);

  const handleExportCsv = () => {
    const regionById = new Map(users.map((u) => [u.id, u.region]));
    const rows = filteredTimers.map((t) => [
      t.engineerName,
      regionById.get(t.engineerId) ?? '',
      t.title,
      t.category,
      t.airportCode ?? '',
      t.status,
      t.daysRemaining,
      t.lastActivityDate ?? '',
      t.effectiveExpiryDate,
      t.notes,
    ]);
    downloadCsv(`fse-dispatch-${todayIso()}.csv`, toCsv([CSV_HEADER, ...rows]));
  };

  /**
   * Grid columns: all airports, or just the airports where the selected region holds airside
   * passes, so a North view doesn't show empty South columns.
   */
  const regionAirportCodes = useMemo(() => {
    if (regionFilter === 'All') return null;
    return new Set(
      scopedTimers
        .filter((t) => isAirsideCategory(t.category) && t.airportCode)
        .map((t) => t.airportCode!.toUpperCase())
    );
  }, [scopedTimers, regionFilter]);

  const visibleAirports = useMemo(
    () =>
      airportOptions.filter(
        (a) =>
          (airportFilter === 'All' || a.code === airportFilter) &&
          (regionAirportCodes === null || regionAirportCodes.has(a.code))
      ),
    [airportOptions, airportFilter, regionAirportCodes]
  );

  const passLookup = useMemo(() => {
    const map = new Map<string, TrackerItemWithStatus[]>();
    for (const t of scopedTimers) {
      if (!isAirsideCategory(t.category) || !t.airportCode) continue;
      if (!matchesCategoryFilter(t.category, gridCategoryScope)) continue;
      if (!matchesStatusFilter(t, statusFilter)) continue;

      const key = `${t.engineerId}:${t.airportCode.toUpperCase()}`;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (AIRSIDE_ORDER[a.category as AirsideCategory] ?? 9) -
          (AIRSIDE_ORDER[b.category as AirsideCategory] ?? 9)
      );
    }
    return map;
  }, [scopedTimers, gridCategoryScope, statusFilter]);

  /** Grid rows: FSEs whose name or region matches, or who hold a pass that matches the search. */
  const filteredFsesForGrid = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopedUsers;
    const withMatchingPass = new Set(
      scopedTimers.filter((t) => matchesTimerSearch(t, q)).map((t) => t.engineerId)
    );
    return scopedUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.region.toLowerCase().includes(q) ||
        withMatchingPass.has(u.id)
    );
  }, [scopedUsers, scopedTimers, search]);

  const priority = useMemo(() => {
    const byDays = (a: TrackerItemWithStatus, b: TrackerItemWithStatus) =>
      a.daysRemaining - b.daysRemaining;
    const today: TrackerItemWithStatus[] = [];
    const urgent: TrackerItemWithStatus[] = [];
    const overdue: TrackerItemWithStatus[] = [];
    for (const t of scopedTimers) {
      if (t.urgencyTier === 'flashing') today.push(t);
      else if (t.urgencyTier === 'red') urgent.push(t);
      else if (t.urgencyTier === 'overdue') overdue.push(t);
    }
    today.sort(byDays);
    urgent.sort(byDays);
    overdue.sort(byDays);
    return { today, urgent, overdue };
  }, [scopedTimers]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-ink">RRC Dispatch</h2>
          <p className="mt-1 text-[15px] text-muted">
            Airside pass cover across {users.length} FSEs and {airportOptions.length} UK airports
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 print:hidden">
        <PriorityCard
          title="Due today"
          tone="text-danger"
          items={priority.today}
          empty="Nothing parks or expires today."
          detail={(t) => (t.mode === 'Inactivity' ? 'parks today' : 'expires today')}
        />
        <PriorityCard
          title="Next 5 days"
          tone="text-[var(--tier-orange-fg)]"
          items={priority.urgent}
          empty="Nothing due in the next 5 days."
          detail={(t) => `${t.daysRemaining} day${t.daysRemaining === 1 ? '' : 's'}`}
        />
        <PriorityCard
          title="Parked / expired"
          tone="text-ink-2"
          items={priority.overdue}
          empty="No parked or expired passes."
          detail={(t) => `${Math.abs(t.daysRemaining)}d ago`}
        />
      </div>

      <div className="rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <div className="relative min-w-[220px] flex-[1_1_240px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search engineer or pass"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                viewMode === 'grid'
                  ? 'Search engineer, region or pass'
                  : 'Search engineer, airport, notes'
              }
              className={`${CONTROL_CLASS} w-full pl-9`}
            />
          </div>

          <select
            aria-label="Region Filter"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className={CONTROL_CLASS}
          >
            <option value="All">All regions ({users.length})</option>
            {regionOptions.map(({ region, count }) => (
              <option key={region} value={region}>
                {region} ({count})
              </option>
            ))}
          </select>

          <select
            aria-label="Airport Filter"
            value={airportFilter}
            onChange={(e) => setAirportFilter(e.target.value)}
            className={CONTROL_CLASS}
          >
            <option value="All">All airports ({airportOptions.length})</option>
            {airportOptions.map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} — {a.name} ({liveCountsByAirport.get(a.code) ?? 0} live)
              </option>
            ))}
          </select>

          <select
            aria-label="Category Filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as MatrixCategoryOption)}
            className={CONTROL_CLASS}
          >
            <option value="Airside All">All Airside Passes (Pass + Driving + Van)</option>
            <option value="Airport Pass">Airport Passes Only</option>
            <option value="Airside Driving Permit">Airside Driving Permits (3-Year)</option>
            <option value="Airside Van Pass">Airside Van Passes (1-Year)</option>
            <option value="All">All Categories</option>
            <option value="Security Clearance">Security Clearance</option>
            <option value="Vehicle">Vehicle &amp; Fleet</option>
            <option value="Training">Training</option>
            <option value="Tools & Calibration">Tools &amp; Calibration</option>
            <option value="Other">Other</option>
          </select>

          <select
            aria-label="Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as MatrixStatusOption)}
            className={CONTROL_CLASS}
          >
            <option value="All">All Statuses</option>
            <option value="Live">Live Only (Active + Expiring Soon)</option>
            <option value="Expiring Soon">Expiring Soon Only</option>
            <option value="Due Today">Due Today Only (0d)</option>
            <option value="Overdue">Parked / Expired Only</option>
          </select>

          {viewMode === 'table' && (
            <select
              aria-label="Group by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupBy)}
              className={`${CONTROL_CLASS} print:hidden`}
            >
              <option value="none">No grouping</option>
              <option value="engineer">Group by engineer</option>
              <option value="airport">Group by airport</option>
            </select>
          )}

          {viewMode === 'table' && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredTimers.length === 0}
              title="Download the rows currently shown as a CSV spreadsheet"
              className={`${CONTROL_CLASS} inline-flex items-center gap-1.5 font-medium hover:bg-sunken print:hidden`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export CSV
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className={`${CONTROL_CLASS} inline-flex items-center gap-1.5 font-medium hover:bg-sunken print:hidden`}
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print
          </button>

          <div
            className="inline-flex overflow-hidden rounded-lg border border-line-strong print:hidden"
            role="group"
            aria-label="View"
          >
            {(
              [
                { id: 'table', label: 'Dispatch Table', Icon: List },
                { id: 'grid', label: 'Airport × FSE Grid', Icon: Grid3X3 },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={viewMode === id}
                onClick={() => setViewMode(id)}
                className={`inline-flex min-h-[42px] items-center gap-1.5 px-3 text-sm ${
                  viewMode === id
                    ? 'bg-primary font-semibold text-primary-fg'
                    : 'bg-surface font-medium text-ink hover:bg-sunken'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs font-semibold text-muted">
                <tr>
                  <SortHeader label="Engineer" sortKey="engineer" active={sortKey} dir={sortDir} onSort={toggleSort} />
                  <SortHeader label="Pass / timer" sortKey="pass" active={sortKey} dir={sortDir} onSort={toggleSort} />
                  <SortHeader label="Status" sortKey="status" active={sortKey} dir={sortDir} onSort={toggleSort} />
                  <SortHeader label="Last swipe / renewal" sortKey="last" active={sortKey} dir={sortDir} onSort={toggleSort} />
                  <SortHeader label="Parks / expires" sortKey="expiry" active={sortKey} dir={sortDir} onSort={toggleSort} />
                </tr>
              </thead>
              <tbody>
                {filteredTimers.length === 0 ? (
                  <tr className="border-t border-line">
                    <td colSpan={TABLE_COLUMNS} className="px-4 py-8 text-center text-muted">
                      No timers match the current filters.
                    </td>
                  </tr>
                ) : (
                  tableGroups.map((group) => (
                    <Fragment key={group.key}>
                      {groupBy !== 'none' && (
                        <tr className="border-t border-line bg-sunken">
                          <th
                            scope="colgroup"
                            colSpan={TABLE_COLUMNS}
                            className="px-4 py-2 text-left text-xs font-bold tracking-wide text-ink-2 uppercase"
                          >
                            {group.label} · {group.items.length}
                          </th>
                        </tr>
                      )}
                      {group.items.map((item) => {
                        const CategoryIcon = getCategoryIcon(item.category);
                        return (
                          <tr key={item.id} className="border-t border-line hover:bg-sunken/60">
                            <td className="px-4 py-3 font-semibold whitespace-nowrap text-ink">
                              {item.engineerName}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <CategoryIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                                <span className="font-medium text-ink">{item.title}</span>
                                {item.category === 'Airside Driving Permit' && (
                                  <span className="tier-green rounded px-1.5 py-0.5 text-[10px] font-bold uppercase">
                                    ADP
                                  </span>
                                )}
                                {item.category === 'Airside Van Pass' && (
                                  <span className="tier-yellow rounded px-1.5 py-0.5 text-[10px] font-bold uppercase">
                                    Van
                                  </span>
                                )}
                              </div>
                              {item.notes && <div className="line-clamp-1 text-xs text-muted">{item.notes}</div>}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <StatusBadge item={item} />
                            </td>
                            <td className="px-4 py-3 font-mono text-[13px] whitespace-nowrap text-ink-2">
                              {item.lastActivityDate ?? '—'}
                            </td>
                            <td className="px-4 py-3 font-mono text-[13px] whitespace-nowrap text-ink">
                              {item.effectiveExpiryDate}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div data-testid="airport-fse-grid" className="overflow-x-auto px-2 pb-4">
            {!isAirsideCategory(categoryFilter as TimerCategory) && categoryFilter !== 'Airside All' && (
              <p className="px-3 pt-2 pb-1 text-xs text-ink-2">
                The grid shows airside passes only. Switch to the Dispatch Table to filter by other categories.
              </p>
            )}
            <table className="min-w-full text-xs">
              <thead className="text-ink">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface px-3 py-3 text-left font-semibold text-muted">
                    FSE ({filteredFsesForGrid.length})
                  </th>
                  {visibleAirports.map((airport) => (
                    <th key={airport.code} className="px-1 py-3 text-center whitespace-nowrap">
                      <div className="font-mono font-bold">{airport.code}</div>
                      <div className="text-[11px] font-normal text-muted">
                        {airport.defaultIntervalDays ? `${airport.defaultIntervalDays}d` : 'Custom'}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredFsesForGrid.map((fse) => (
                  <tr key={fse.id} className="group border-t border-line">
                    <td className="sticky left-0 z-10 bg-surface px-3 py-2 whitespace-nowrap group-hover:bg-sunken">
                      <div className="text-sm font-semibold text-ink">{fse.name}</div>
                      <div className="text-xs text-muted">{fse.region}</div>
                    </td>
                    {visibleAirports.map((airport) => {
                      const cellPasses = passLookup.get(`${fse.id}:${airport.code}`) ?? [];
                      const showTypePrefix =
                        gridCategoryScope === 'Airside All' &&
                        (cellPasses.length > 1 ||
                          cellPasses.some((p) => p.category !== 'Airport Pass'));
                      return (
                        <td key={airport.code} className="px-1 py-1.5 text-center align-middle">
                          {cellPasses.length > 0 ? (
                            <div className="flex flex-col items-center gap-1">
                              {cellPasses.map((pass) => (
                                <span
                                  key={pass.id}
                                  title={`${fse.name} — ${pass.title} (${pass.category}, expires ${pass.effectiveExpiryDate})`}
                                  className="inline-flex items-center justify-center gap-1 rounded-md"
                                >
                                  {showTypePrefix && (
                                    <span className="font-mono text-[10px] font-bold uppercase text-muted">
                                      {getAirsideShortTag(pass.category)}
                                    </span>
                                  )}
                                  <StatusBadge item={pass} compact />
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span
                              className="inline-flex h-7 w-11 items-center justify-center text-line-strong"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap gap-4 px-3 pt-4 text-xs text-ink-2" aria-label="Key">
              <span className="inline-flex items-center gap-1.5"><span className="urgency-pulsing inline-block h-3 w-3 rounded-sm" /> Today / parked</span>
              <span className="inline-flex items-center gap-1.5"><span className="tier-red inline-block h-3 w-3 rounded-sm" /> 1–5 days</span>
              <span className="inline-flex items-center gap-1.5"><span className="tier-orange inline-block h-3 w-3 rounded-sm" /> 6–12 days</span>
              <span className="inline-flex items-center gap-1.5"><span className="tier-yellow inline-block h-3 w-3 rounded-sm" /> Warning window</span>
              <span className="inline-flex items-center gap-1.5"><span className="tier-green inline-block h-3 w-3 rounded-sm" /> Active</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
