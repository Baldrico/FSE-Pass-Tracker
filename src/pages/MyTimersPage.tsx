import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Car,
  Clock,
  Pencil,
  Plane,
  Plus,
  RefreshCw,
  Truck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { isAirsideCategory, type TrackerItemWithStatus, type UrgencyTier, type UserProfile } from '../types/tracker';

interface MyTimersPageProps {
  activeUser: UserProfile;
  users: UserProfile[];
  timers: TrackerItemWithStatus[];
  onLogVisitToday: (item: TrackerItemWithStatus) => Promise<void>;
  onOpenVisitModal: (item: TrackerItemWithStatus) => void;
  onOpenRenewModal: (item: TrackerItemWithStatus) => void;
  onOpenAddModal: (engineerId: string) => void;
  onOpenEditModal: (item: TrackerItemWithStatus) => void;
}

const URGENCY_ORDER: Record<UrgencyTier, number> = {
  flashing: 0,
  overdue: 1,
  red: 2,
  orange: 3,
  yellow: 4,
  green: 5,
};

type CategoryTab = 'all' | 'airports' | 'compliance';

export function MyTimersPage({
  activeUser,
  users,
  timers,
  onLogVisitToday,
  onOpenVisitModal,
  onOpenRenewModal,
  onOpenAddModal,
  onOpenEditModal,
}: MyTimersPageProps) {
  const fseUsers = useMemo(() => users.filter((u) => u.role === 'FSE'), [users]);
  const [inspectedFseId, setInspectedFseId] = useState<string>(
    activeUser.role === 'FSE' ? activeUser.id : fseUsers[0]?.id ?? 'fse-alice'
  );
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmVisitId, setConfirmVisitId] = useState<string | null>(null);

  const targetEngineerId = activeUser.role === 'FSE' ? activeUser.id : inspectedFseId;
  const targetEngineer = users.find((u) => u.id === targetEngineerId) ?? fseUsers[0];

  useEffect(() => {
    setConfirmVisitId(null);
  }, [targetEngineerId, activeUser.id]);

  const engineerTimers = useMemo(() => {
    return timers
      .filter((t) => t.engineerId === targetEngineerId)
      .filter((t) => {
        if (categoryTab === 'airports') return isAirsideCategory(t.category);
        if (categoryTab === 'compliance') return !isAirsideCategory(t.category);
        return true;
      })
      .sort((a, b) => {
        const tierDiff = URGENCY_ORDER[a.urgencyTier] - URGENCY_ORDER[b.urgencyTier];
        if (tierDiff !== 0) return tierDiff;
        return a.daysRemaining - b.daysRemaining;
      });
  }, [timers, targetEngineerId, categoryTab]);

  const counts = useMemo(() => {
    const owned = timers.filter((t) => t.engineerId === targetEngineerId);
    return {
      total: owned.length,
      airports: owned.filter((t) => isAirsideCategory(t.category)).length,
      compliance: owned.filter((t) => !isAirsideCategory(t.category)).length,
      attention: owned.filter((t) => t.status !== 'Active').length,
    };
  }, [timers, targetEngineerId]);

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
    <section className="space-y-5">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
          activeUser.role === 'RRC'
            ? 'border-indigo-200 bg-indigo-50 text-indigo-900'
            : 'border-emerald-200 bg-emerald-50 text-emerald-900'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <UserCheck className="h-4 w-4 shrink-0" />
          {activeUser.role === 'RRC' ? (
            <span>
              Acting as <strong>RRC: {activeUser.name}</strong> → Viewing{' '}
              <strong>
                {targetEngineer?.name ?? 'Engineer'}
                {targetEngineer?.region ? ` (${targetEngineer.region})` : ''}
              </strong>
            </span>
          ) : (
            <span>
              Viewing your timers ·{' '}
              <strong>
                {targetEngineer?.name ?? activeUser.name}
                {targetEngineer?.region ? ` (${targetEngineer.region})` : ''}
              </strong>
            </span>
          )}
        </div>
        <span className="text-[11px] opacity-80">
          All visits &amp; edits here apply to <strong>{targetEngineer?.name ?? 'Engineer'}</strong>
        </span>
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              {activeUser.role === 'FSE'
                ? `${targetEngineer?.name ?? 'Engineer'} — My Timers`
                : `Inspecting FSE: ${targetEngineer?.name ?? 'Engineer'}`}
            </h2>
            {targetEngineer && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {targetEngineer.region}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {counts.airports} airport passes · {counts.compliance} compliance timers ·{' '}
            <span className={counts.attention > 0 ? 'font-semibold text-rose-700' : 'text-emerald-700'}>
              {counts.attention} needing attention
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeUser.role === 'RRC' && (
            <select
              aria-label="Inspect Engineer"
              value={targetEngineerId}
              onChange={(e) => setInspectedFseId(e.target.value)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              {fseUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.region})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onOpenAddModal(targetEngineerId)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Add Timer
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${counts.total})` },
            { id: 'airports', label: `Airport Passes (${counts.airports})` },
            { id: 'compliance', label: `Compliance (${counts.compliance})` },
          ] as Array<{ id: CategoryTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategoryTab(tab.id)}
            className={`min-h-[40px] rounded-full px-4 py-1.5 text-sm font-medium transition ${
              categoryTab === tab.id
                ? 'bg-slate-900 text-white shadow-sm dark:bg-emerald-600 dark:text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {engineerTimers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No timers in this category yet. Click <strong>+ Add Timer</strong> to add an airport pass
          or compliance renewal.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {engineerTimers.map((item) => {
            const isInactivity = item.mode === 'Inactivity';
            const isParked = item.status === 'Parked';
            const cardBorder =
              item.urgencyTier === 'flashing'
                ? 'border-red-600 ring-2 ring-red-500/30'
                : item.urgencyTier === 'overdue'
                  ? 'border-red-700 bg-rose-50/30 ring-2 ring-red-600/25'
                  : item.urgencyTier === 'red'
                    ? 'border-red-300'
                    : item.urgencyTier === 'orange'
                      ? 'border-orange-300'
                      : item.urgencyTier === 'yellow'
                        ? 'border-yellow-300'
                        : 'border-slate-200';

            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-sm transition hover:shadow-md ${cardBorder}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {item.category === 'Airport Pass' ? (
                          <Plane className="h-3.5 w-3.5 text-sky-600" />
                        ) : item.category === 'Airside Driving Permit' ? (
                          <Car className="h-3.5 w-3.5 text-emerald-700" />
                        ) : item.category === 'Airside Van Pass' ? (
                          <Truck className="h-3.5 w-3.5 text-amber-700" />
                        ) : (
                          <Wrench className="h-3.5 w-3.5 text-indigo-600" />
                        )}
                        <span>{item.airportCode ? `${item.airportCode} · ${item.category}` : item.category}</span>
                      </div>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-0.5 text-xs font-medium text-slate-500">
                        Engineer: <span className="text-slate-700">{item.engineerName}</span>
                      </p>
                    </div>
                    <StatusBadge item={item} />
                  </div>

                  <dl className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                    <div>
                      <dt className="text-slate-500">
                        {isInactivity ? 'Last Airside Swipe' : 'Last Renewed'}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {item.lastActivityDate ?? '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">
                        {isInactivity ? 'Parks After' : 'Expiry Date'}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {item.effectiveExpiryDate}
                      </dd>
                    </div>
                  </dl>

                  {item.notes && (
                    <p className="text-xs text-slate-600 line-clamp-2">{item.notes}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {isInactivity && !isParked && (
                    confirmVisitId === item.id ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleQuickVisit(item)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                          <CalendarCheck className="h-4 w-4" />
                          {busyId === item.id ? 'Logging...' : `Confirm for ${item.engineerName}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmVisitId(null)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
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
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CalendarCheck className="h-4 w-4" />
                          {busyId === item.id ? 'Logging...' : 'Log Visit Today'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenVisitModal(item)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Clock className="h-4 w-4" />
                          Backdate
                        </button>
                      </>
                    )
                  )}

                  {isInactivity && isParked && (
                    <button
                      type="button"
                      onClick={() => onOpenVisitModal(item)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Log Unpark Visit
                    </button>
                  )}

                  {!isInactivity && (
                    <button
                      type="button"
                      onClick={() => onOpenRenewModal(item)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Renew
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenEditModal(item)}
                    aria-label={`Edit ${item.title}`}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
