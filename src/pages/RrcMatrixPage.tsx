import { useMemo, useState } from 'react';
import { Grid3X3, List, Plus, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import type {
  TimerCategory,
  TimerTemplate,
  TrackerItemWithStatus,
  UserProfile,
} from '../types/tracker';

interface RrcMatrixPageProps {
  users: UserProfile[];
  templates: TimerTemplate[];
  timers: TrackerItemWithStatus[];
  onLogVisitToday: (item: TrackerItemWithStatus) => Promise<void>;
  onOpenVisitModal: (item: TrackerItemWithStatus) => void;
  onOpenRenewModal: (item: TrackerItemWithStatus) => void;
  onOpenEditModal: (item: TrackerItemWithStatus) => void;
  onOpenAddModal: (engineerId: string, airportCode?: string) => void;
}

type ViewMode = 'table' | 'grid';
type StatusOption = 'All' | 'Live' | 'Expiring Soon' | 'Overdue';

export function RrcMatrixPage({
  users,
  templates,
  timers,
  onLogVisitToday,
  onOpenVisitModal,
  onOpenRenewModal,
  onOpenEditModal,
  onOpenAddModal,
}: RrcMatrixPageProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [airportFilter, setAirportFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<TimerCategory | 'All'>('Airport Pass');
  const [statusFilter, setStatusFilter] = useState<StatusOption>('All');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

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

  const liveCountsByAirport = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of timers) {
      if (t.category === 'Airport Pass' && t.airportCode && (t.status === 'Active' || t.status === 'Expiring Soon')) {
        map.set(t.airportCode, (map.get(t.airportCode) ?? 0) + 1);
      }
    }
    return map;
  }, [timers]);

  const filteredTimers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return timers
      .filter((t) => (categoryFilter === 'All' ? true : t.category === categoryFilter))
      .filter((t) => (airportFilter === 'All' ? true : t.airportCode === airportFilter))
      .filter((t) => {
        if (statusFilter === 'All') return true;
        if (statusFilter === 'Live') return t.status === 'Active' || t.status === 'Expiring Soon';
        if (statusFilter === 'Overdue') return t.status === 'Parked' || t.status === 'Expired';
        return t.status === statusFilter;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          t.engineerName.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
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
    const map = new Map<string, TrackerItemWithStatus>();
    for (const t of timers) {
      if (t.category !== 'Airport Pass' || !t.airportCode) continue;
      if (statusFilter === 'Live' && t.status !== 'Active' && t.status !== 'Expiring Soon') {
        continue;
      }
      if (statusFilter === 'Overdue' && t.status !== 'Parked' && t.status !== 'Expired') {
        continue;
      }
      if (statusFilter === 'Expiring Soon' && t.status !== 'Expiring Soon') {
        continue;
      }
      map.set(`${t.engineerId}:${t.airportCode}`, t);
    }
    return map;
  }, [timers, statusFilter]);

  const filteredFsesForGrid = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fseUsers;
    return fseUsers.filter(
      (u) => u.name.toLowerCase().includes(q) || u.region.toLowerCase().includes(q)
    );
  }, [fseUsers, search]);

  const priority = useMemo(() => {
    const byDays = (a: TrackerItemWithStatus, b: TrackerItemWithStatus) =>
      a.daysRemaining - b.daysRemaining;
    return {
      today: timers.filter((t) => t.urgencyTier === 'flashing').sort(byDays),
      urgent: timers.filter((t) => t.urgencyTier === 'red').sort(byDays),
      overdue: timers.filter((t) => t.urgencyTier === 'overdue').sort(byDays),
    };
  }, [timers]);

  const handleQuickVisit = async (item: TrackerItemWithStatus) => {
    setBusyId(item.id);
    try {
      await onLogVisitToday(item);
    } finally {
      setBusyId(null);
    }
  };

  const openFor = (item: TrackerItemWithStatus) =>
    item.mode === 'Inactivity' ? onOpenVisitModal(item) : onOpenRenewModal(item);

  const control =
    'min-h-[44px] rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60';
  const smBtn = 'inline-flex min-h-[36px] items-center rounded-md px-2.5 text-xs transition disabled:opacity-50';

  const priorityList = ({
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
  }) => (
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
              <button
                type="button"
                onClick={() => openFor(t)}
                className="flex min-h-[40px] w-full items-center justify-between gap-3 text-left text-sm text-ink hover:underline"
              >
                <span className="min-w-0 truncate">
                  {t.engineerName} · <b className="font-mono">{t.airportCode ?? t.category}</b>
                </span>
                <span className="shrink-0 text-muted">{detail(t)}</span>
              </button>
            </li>
          ))}
          {items.length > 5 && (
            <li className="pt-2 text-xs text-muted">+ {items.length - 5} more in the table below</li>
          )}
        </ul>
      )}
    </div>
  );

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-ink">RRC Dispatch</h2>
          <p className="mt-1 text-[15px] text-muted">
            Airside pass cover across {fseUsers.length} FSEs and {airportTemplates.length} UK airports
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenAddModal(fseUsers[0]?.id ?? 'fse-alice')}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Timer
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {priorityList({
          title: 'Due today',
          tone: 'text-danger',
          items: priority.today,
          empty: 'Nothing parks or expires today.',
          detail: (t) => (t.mode === 'Inactivity' ? 'parks today' : 'expires today'),
        })}
        {priorityList({
          title: 'Next 5 days',
          tone: 'text-[var(--tier-orange-fg)]',
          items: priority.urgent,
          empty: 'Nothing due in the next 5 days.',
          detail: (t) => `${t.daysRemaining} day${t.daysRemaining === 1 ? '' : 's'}`,
        })}
        {priorityList({
          title: 'Parked / expired',
          tone: 'text-ink-2',
          items: priority.overdue,
          empty: 'No parked or expired passes.',
          detail: (t) => `${Math.abs(t.daysRemaining)}d ago`,
        })}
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
              placeholder="Search engineer, airport, notes"
              className={`${control} w-full pl-9`}
            />
          </div>

          <select
            aria-label="Airport Filter"
            value={airportFilter}
            onChange={(e) => setAirportFilter(e.target.value)}
            className={control}
          >
            <option value="All">All airports ({airportTemplates.length})</option>
            {airportTemplates.map((t) => (
              <option key={t.airportCode} value={t.airportCode!}>
                {t.airportCode} — {t.airportName} ({liveCountsByAirport.get(t.airportCode!) ?? 0} live)
              </option>
            ))}
          </select>

          <select
            aria-label="Category Filter"
            value={viewMode === 'grid' ? 'Airport Pass' : categoryFilter}
            disabled={viewMode === 'grid'}
            title={viewMode === 'grid' ? 'Airport × FSE Grid always shows Airport Passes' : undefined}
            onChange={(e) => setCategoryFilter(e.target.value as TimerCategory | 'All')}
            className={control}
          >
            <option value="Airport Pass">Airport passes only</option>
            <option value="All">All categories</option>
            <option value="Vehicle">Vehicle (MOT)</option>
            <option value="Training">Training</option>
            <option value="Other">Other</option>
          </select>

          <select
            aria-label="Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusOption)}
            className={control}
          >
            <option value="All">All statuses</option>
            <option value="Live">Live only (active + expiring soon)</option>
            <option value="Expiring Soon">Expiring soon only</option>
            <option value="Overdue">Parked / expired only</option>
          </select>

          <div className="inline-flex overflow-hidden rounded-lg border border-line-strong" role="group" aria-label="View">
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
                  <th className="px-4 py-3">Engineer</th>
                  <th className="px-4 py-3">Pass / timer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last swipe / renewal</th>
                  <th className="px-4 py-3">Parks / expires</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTimers.length === 0 ? (
                  <tr className="border-t border-line">
                    <td colSpan={6} className="px-4 py-8 text-center text-muted">
                      No timers match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredTimers.map((item) => {
                    const isInactivity = item.mode === 'Inactivity';
                    const isParked = item.status === 'Parked';
                    return (
                      <tr key={item.id} className="border-t border-line hover:bg-sunken/60">
                        <td className="px-4 py-3 font-semibold whitespace-nowrap text-ink">
                          {item.engineerName}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-ink">{item.title}</div>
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
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isInactivity && !isParked && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => handleQuickVisit(item)}
                                  className={`${smBtn} bg-primary font-semibold text-primary-fg hover:bg-primary-hover`}
                                >
                                  Log Visit Today
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenVisitModal(item)}
                                  className={`${smBtn} border border-line-strong bg-surface font-medium text-ink hover:bg-sunken`}
                                >
                                  Backdate
                                </button>
                              </>
                            )}
                            {isInactivity && isParked && (
                              <button
                                type="button"
                                onClick={() => onOpenVisitModal(item)}
                                className={`${smBtn} bg-danger font-semibold text-danger-fg hover:bg-danger-hover`}
                              >
                                Log Unpark
                              </button>
                            )}
                            {!isInactivity && (
                              <button
                                type="button"
                                onClick={() => onOpenRenewModal(item)}
                                className={`${smBtn} bg-primary font-semibold text-primary-fg hover:bg-primary-hover`}
                              >
                                Renew
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenEditModal(item)}
                              className={`${smBtn} border border-line-strong bg-surface font-medium text-ink hover:bg-sunken`}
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
          <div data-testid="airport-fse-grid" className="overflow-x-auto px-2 pb-4">
            <table className="min-w-full text-xs">
              <thead className="text-ink">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface px-3 py-3 text-left font-semibold text-muted">
                    FSE ({filteredFsesForGrid.length})
                  </th>
                  {visibleAirportTemplates.map((tpl) => (
                    <th key={tpl.airportCode} className="px-1 py-3 text-center whitespace-nowrap">
                      <div className="font-mono font-bold">{tpl.airportCode}</div>
                      <div className="text-[11px] font-normal text-muted">{tpl.defaultIntervalDays}d</div>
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
                    {visibleAirportTemplates.map((tpl) => {
                      const pass = passLookup.get(`${fse.id}:${tpl.airportCode}`);
                      return (
                        <td key={tpl.airportCode} className="px-1 py-1.5 text-center">
                          {pass ? (
                            <button
                              type="button"
                              onClick={() => openFor(pass)}
                              title={`${fse.name} — ${pass.title} (expires ${pass.effectiveExpiryDate})`}
                              className="inline-flex cursor-pointer items-center justify-center rounded-md"
                            >
                              <StatusBadge item={pass} compact />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenAddModal(fse.id, tpl.airportCode!)}
                              title={`Add ${tpl.airportCode} pass for ${fse.name}`}
                              aria-label={`Add ${tpl.airportCode} pass for ${fse.name}`}
                              className="inline-flex h-7 w-11 items-center justify-center rounded-md text-line-strong hover:bg-sunken hover:text-ink"
                            >
                              ·
                            </button>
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
