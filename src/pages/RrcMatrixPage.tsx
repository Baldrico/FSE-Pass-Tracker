import { useEffect, useMemo, useState } from 'react';
import { Grid3X3, List, Plus, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import type { SummaryPillStatus } from '../components/TopBar';
import {
  isAirsideCategory,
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
  timers: TrackerItemWithStatus[];
  quickFilter?: MatrixQuickFilter | null;
  onLogVisitToday: (item: TrackerItemWithStatus) => Promise<void>;
  onOpenVisitModal: (item: TrackerItemWithStatus) => void;
  onOpenRenewModal: (item: TrackerItemWithStatus) => void;
  onOpenEditModal: (item: TrackerItemWithStatus) => void;
  onOpenAddModal: (engineerId: string, airportCode?: string) => void;
}

type ViewMode = 'table' | 'grid';
type StatusOption = 'All' | 'Live' | 'Expiring Soon' | 'Due Today' | 'Overdue';
type MatrixCategoryOption = 'Airside All' | TimerCategory | 'All';

const AIRSIDE_ORDER: Record<string, number> = {
  'Airport Pass': 0,
  'Airside Driving Permit': 1,
  'Airside Van Pass': 2,
};

function shortPassTag(category: TimerCategory): string {
  if (category === 'Airside Driving Permit') return 'ADP';
  if (category === 'Airside Van Pass') return 'Van';
  return 'Pass';
}

export function RrcMatrixPage({
  users,
  templates,
  timers,
  quickFilter,
  onLogVisitToday,
  onOpenVisitModal,
  onOpenRenewModal,
  onOpenEditModal,
  onOpenAddModal,
}: RrcMatrixPageProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [airportFilter, setAirportFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<MatrixCategoryOption>(
    quickFilter ? 'All' : 'Airside All'
  );
  const [statusFilter, setStatusFilter] = useState<StatusOption>(
    quickFilter?.status ?? 'All'
  );
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmVisitId, setConfirmVisitId] = useState<string | null>(null);

  useEffect(() => {
    if (!quickFilter) return;
    setViewMode('table');
    setAirportFilter('All');
    setCategoryFilter('All');
    setStatusFilter(quickFilter.status);
    setSearch('');
  }, [quickFilter]);

  const airportTemplates = useMemo(
    () => templates.filter((t) => t.category === 'Airport Pass' && t.airportCode),
    [templates]
  );

  const fseUsers = useMemo(
    () =>
      users
        .filter((u) => u.role === 'FSE')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users]
  );

  const gridCategoryScope: 'Airside All' | 'Airport Pass' | 'Airside Driving Permit' | 'Airside Van Pass' =
    categoryFilter === 'Airport Pass' ||
    categoryFilter === 'Airside Driving Permit' ||
    categoryFilter === 'Airside Van Pass'
      ? categoryFilter
      : 'Airside All';

  const matchesCategoryFilter = (cat: TimerCategory, filter: MatrixCategoryOption): boolean => {
    if (filter === 'All') return true;
    if (filter === 'Airside All') return isAirsideCategory(cat);
    return cat === filter;
  };

  const liveCountsByAirport = useMemo(() => {
    const map = new Map<string, number>();
    const scope = viewMode === 'grid' ? gridCategoryScope : categoryFilter;
    for (const t of timers) {
      if (
        isAirsideCategory(t.category) &&
        matchesCategoryFilter(t.category, scope) &&
        t.airportCode &&
        (t.status === 'Active' || t.status === 'Expiring Soon')
      ) {
        map.set(t.airportCode, (map.get(t.airportCode) ?? 0) + 1);
      }
    }
    return map;
  }, [timers, viewMode, gridCategoryScope, categoryFilter]);

  const filteredTimers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return timers
      .filter((t) => matchesCategoryFilter(t.category, categoryFilter))
      .filter((t) => (airportFilter === 'All' ? true : t.airportCode === airportFilter))
      .filter((t) => {
        if (statusFilter === 'All') return true;
        if (statusFilter === 'Live') return t.status === 'Active' || t.status === 'Expiring Soon';
        if (statusFilter === 'Due Today') return t.urgencyTier === 'flashing';
        if (statusFilter === 'Expiring Soon') {
          return t.status === 'Expiring Soon' && t.urgencyTier !== 'flashing';
        }
        if (statusFilter === 'Overdue') return t.status === 'Parked' || t.status === 'Expired';
        return t.status === statusFilter;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          t.engineerName.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.airportCode?.toLowerCase().includes(q) ?? false) ||
          t.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate));
  }, [timers, categoryFilter, airportFilter, statusFilter, search]);

  const visibleAirportTemplates = useMemo(
    () =>
      airportFilter === 'All'
        ? airportTemplates
        : airportTemplates.filter((t) => t.airportCode === airportFilter),
    [airportTemplates, airportFilter]
  );

  const passLookup = useMemo(() => {
    const map = new Map<string, TrackerItemWithStatus[]>();
    for (const t of timers) {
      if (!isAirsideCategory(t.category) || !t.airportCode) continue;
      if (!matchesCategoryFilter(t.category, gridCategoryScope)) continue;
      if (statusFilter === 'Live' && t.status !== 'Active' && t.status !== 'Expiring Soon') {
        continue;
      }
      if (statusFilter === 'Overdue' && t.status !== 'Parked' && t.status !== 'Expired') {
        continue;
      }
      if (statusFilter === 'Due Today' && t.urgencyTier !== 'flashing') {
        continue;
      }
      if (
        statusFilter === 'Expiring Soon' &&
        (t.status !== 'Expiring Soon' || t.urgencyTier === 'flashing')
      ) {
        continue;
      }
      const key = `${t.engineerId}:${t.airportCode}`;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (AIRSIDE_ORDER[a.category] ?? 9) - (AIRSIDE_ORDER[b.category] ?? 9));
    }
    return map;
  }, [timers, gridCategoryScope, statusFilter]);

  const filteredFsesForGrid = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fseUsers;
    return fseUsers.filter(
      (u) => u.name.toLowerCase().includes(q) || u.region.toLowerCase().includes(q)
    );
  }, [fseUsers, search]);

  const handleQuickVisit = async (item: TrackerItemWithStatus) => {
    setBusyId(item.id);
    setConfirmVisitId(null);
    try {
      await onLogVisitToday(item);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">RRC Dispatch Matrix</h2>
            <p className="text-xs text-slate-600">
              Live airside pass visibility across {fseUsers.length} FSEs and{' '}
              {airportTemplates.length} UK airports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="h-4 w-4" />
                Dispatch Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Grid3X3 className="h-4 w-4" />
                Airport × FSE Grid
              </button>
            </div>
            <button
              type="button"
              onClick={() => onOpenAddModal(fseUsers[0]?.id ?? 'fse-alice')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Add Timer
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search engineer or pass"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search engineer, airport, notes..."
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Airport Filter"
            value={airportFilter}
            onChange={(e) => setAirportFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="All">All Airports ({airportTemplates.length})</option>
            {airportTemplates.map((t) => (
              <option key={t.airportCode} value={t.airportCode!}>
                {t.airportCode} — {t.airportName} ({liveCountsByAirport.get(t.airportCode!) ?? 0}{' '}
                live)
              </option>
            ))}
          </select>

          <select
            aria-label="Category Filter"
            value={viewMode === 'grid' ? gridCategoryScope : categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as MatrixCategoryOption)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="Airside All">All Airside Passes (Pass + Driving + Van)</option>
            <option value="Airport Pass">Airport Passes Only</option>
            <option value="Airside Driving Permit">Airside Driving Permits (3-Year)</option>
            <option value="Airside Van Pass">Airside Van Passes (1-Year)</option>
            {viewMode === 'table' && (
              <>
                <option value="All">All Categories</option>
                <option value="Vehicle">Vehicle (MOT)</option>
                <option value="Training">Training</option>
                <option value="Other">Other</option>
              </>
            )}
          </select>

          <select
            aria-label="Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusOption)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Live">Live Only (Active + Expiring Soon)</option>
            <option value="Expiring Soon">Expiring Soon Only</option>
            <option value="Due Today">Due Today Only (0d)</option>
            <option value="Overdue">Parked / Expired Only</option>
          </select>
        </div>
      </div>

      {viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-4 py-3">Engineer</th>
                <th className="px-4 py-3">Pass / Timer</th>
                <th className="px-4 py-3">Status &amp; Countdown</th>
                <th className="px-4 py-3">Last Swipe / Renewal</th>
                <th className="px-4 py-3">Parks / Expires</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTimers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No timers match the current filters.
                  </td>
                </tr>
              ) : (
                filteredTimers.map((item) => {
                  const isInactivity = item.mode === 'Inactivity';
                  const isParked = item.status === 'Parked';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                        {item.engineerName}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-900">{item.title}</span>
                          {item.category === 'Airside Driving Permit' && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
                              ADP
                            </span>
                          )}
                          {item.category === 'Airside Van Pass' && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                              Van
                            </span>
                          )}
                        </div>
                        {item.notes && (
                          <div className="text-xs text-slate-500 line-clamp-1">{item.notes}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge item={item} />
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {item.lastActivityDate ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                        {item.effectiveExpiryDate}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isInactivity && !isParked && (
                            confirmVisitId === item.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => handleQuickVisit(item)}
                                  className="rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                >
                                  Confirm for {item.engineerName}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmVisitId(null)}
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => setConfirmVisitId(item.id)}
                                  className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Log Visit Today
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenVisitModal(item)}
                                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Backdate
                                </button>
                              </>
                            )
                          )}
                          {isInactivity && isParked && (
                            <button
                              type="button"
                              onClick={() => onOpenVisitModal(item)}
                              className="rounded-md bg-rose-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                            >
                              Log Unpark
                            </button>
                          )}
                          {!isInactivity && (
                            <button
                              type="button"
                              onClick={() => onOpenRenewModal(item)}
                              className="rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              Renew
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenEditModal(item)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          data-testid="airport-fse-grid"
          className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-700">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 text-left">
                  FSE ({filteredFsesForGrid.length})
                </th>
                {visibleAirportTemplates.map((tpl) => (
                  <th key={tpl.airportCode} className="px-2 py-2.5 text-center whitespace-nowrap">
                    <div>{tpl.airportCode}</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      {tpl.defaultIntervalDays}d
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredFsesForGrid.map((fse) => (
                <tr key={fse.id} className="group hover:bg-slate-50">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-900 whitespace-nowrap group-hover:bg-slate-50 dark:group-hover:bg-slate-800">
                    <div>{fse.name}</div>
                    <div className="text-[10px] text-slate-500">{fse.region}</div>
                  </td>
                  {visibleAirportTemplates.map((tpl) => {
                    const cellPasses = passLookup.get(`${fse.id}:${tpl.airportCode}`) ?? [];
                    const showTypePrefix =
                      gridCategoryScope === 'Airside All' &&
                      (cellPasses.length > 1 ||
                        cellPasses.some((p) => p.category !== 'Airport Pass'));
                    return (
                      <td key={tpl.airportCode} className="px-1.5 py-1.5 text-center align-middle">
                        {cellPasses.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {cellPasses.map((pass) => (
                              <button
                                key={pass.id}
                                type="button"
                                onClick={() =>
                                  pass.mode === 'Inactivity'
                                    ? onOpenVisitModal(pass)
                                    : onOpenRenewModal(pass)
                                }
                                title={`${fse.name} — ${pass.title} (${pass.category}, expires ${pass.effectiveExpiryDate})`}
                                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                {showTypePrefix && (
                                  <span className="text-[10px] font-bold uppercase text-slate-500">
                                    {shortPassTag(pass.category)}
                                  </span>
                                )}
                                <StatusBadge item={pass} compact />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenAddModal(fse.id, tpl.airportCode!)}
                            title={`Add ${tpl.airportCode} pass for ${fse.name}`}
                            className="inline-flex h-7 w-10 items-center justify-center rounded text-slate-300 hover:bg-slate-100 hover:text-slate-600"
                          >
                            —
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
