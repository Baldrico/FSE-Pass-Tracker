import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Car,
  Clock,
  GraduationCap,
  Pencil,
  Plus,
  RefreshCw,
  Truck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { StatusBadge, TIER_BAR_CLASSES } from '../components/StatusBadge';
import {
  isAirsideCategory,
  type TrackerItemWithStatus,
  type UrgencyTier,
  type UserProfile,
} from '../types/tracker';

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

type GroupId = 'action' | 'soon' | 'active';

const GROUPS: Array<{ id: GroupId; title: string; tiers: UrgencyTier[]; tone: string }> = [
  { id: 'action', title: 'Needs action', tiers: ['flashing', 'overdue'], tone: 'text-danger' },
  { id: 'soon', title: 'Coming up', tiers: ['red', 'orange', 'yellow'], tone: 'text-ink-2' },
  { id: 'active', title: 'Active', tiers: ['green'], tone: 'text-[var(--tier-green-fg)]' },
];

const btnBase =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm transition disabled:opacity-50';
const btnPrimary = `${btnBase} bg-primary font-semibold text-primary-fg hover:bg-primary-hover`;
const btnConfirm = `${btnBase} bg-amber-600 font-semibold text-white hover:bg-amber-700`;
const btnDanger = `${btnBase} bg-danger font-semibold text-danger-fg hover:bg-danger-hover`;
const btnGhost = `${btnBase} border border-line-strong bg-surface font-medium text-ink hover:bg-sunken`;

function CodeTile({ item }: { item: TrackerItemWithStatus }) {
  const Icon =
    item.category === 'Airside Driving Permit'
      ? Car
      : item.category === 'Airside Van Pass' || item.category === 'Vehicle'
        ? Truck
        : item.category === 'Training'
          ? GraduationCap
          : Wrench;
  return (
    <div
      className="flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-sunken font-mono text-sm font-bold text-ink"
      aria-hidden="true"
    >
      {item.airportCode ? (
        <>
          <span>{item.airportCode}</span>
          {item.category === 'Airside Driving Permit' && (
            <span className="text-[9px] font-semibold tracking-wider text-muted">ADP</span>
          )}
          {item.category === 'Airside Van Pass' && (
            <span className="text-[9px] font-semibold tracking-wider text-muted">VAN</span>
          )}
        </>
      ) : (
        <Icon className="h-5 w-5 text-ink-2" />
      )}
    </div>
  );
}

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

  const owned = useMemo(
    () => timers.filter((t) => t.engineerId === targetEngineerId),
    [timers, targetEngineerId]
  );

  const engineerTimers = useMemo(() => {
    return owned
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
  }, [owned, categoryTab]);

  const counts = useMemo(() => {
    const dueToday = owned.filter((t) => t.urgencyTier === 'flashing').length;
    const overdue = owned.filter((t) => t.urgencyTier === 'overdue').length;
    const soon = owned
      .filter((t) => ['red', 'orange', 'yellow'].includes(t.urgencyTier))
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    const active = owned
      .filter((t) => t.urgencyTier === 'green')
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    return {
      total: owned.length,
      airports: owned.filter((t) => isAirsideCategory(t.category)).length,
      compliance: owned.filter((t) => !isAirsideCategory(t.category)).length,
      dueToday,
      overdue,
      soon,
      active,
    };
  }, [owned]);

  const handleQuickVisit = async (item: TrackerItemWithStatus) => {
    setBusyId(item.id);
    setConfirmVisitId(null);
    try {
      await onLogVisitToday(item);
    } finally {
      setBusyId(null);
    }
  };

  const shortName = (t: TrackerItemWithStatus) => t.airportCode ?? t.title;
  const needsAction = counts.dueToday + counts.overdue;

  return (
    <section className="space-y-6">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
          activeUser.role === 'RRC'
            ? 'border-line bg-sunken text-ink'
            : 'tier-green border-line'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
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
        <span className="text-[11px] opacity-85">
          All visits &amp; edits here apply to <strong>{targetEngineer?.name ?? 'Engineer'}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-ink">
            {activeUser.role === 'FSE' ? 'My Timers' : `Inspecting ${targetEngineer?.name ?? 'FSE'}`}
          </h2>
          <p className="mt-1 text-[15px] text-muted">
            {targetEngineer ? `${targetEngineer.name} · ${targetEngineer.region} · ` : ''}
            {counts.airports} airport passes, {counts.compliance} compliance timers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeUser.role === 'RRC' && (
            <select
              aria-label="Inspect Engineer"
              value={targetEngineerId}
              onChange={(e) => setInspectedFseId(e.target.value)}
              className="min-h-[44px] rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
            >
              {fseUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.region})
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => onOpenAddModal(targetEngineerId)} className={btnPrimary}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Timer
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface px-5 py-4">
          <div className="text-[13px] text-muted">Needs action</div>
          <div className={`text-3xl leading-10 font-bold ${needsAction > 0 ? 'text-danger' : 'text-ink'}`}>
            {needsAction}
          </div>
          <div className="text-[13px] text-muted">
            {needsAction === 0
              ? 'Nothing parked or expired'
              : `${counts.overdue} parked or expired · ${counts.dueToday} due today`}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface px-5 py-4">
          <div className="text-[13px] text-muted">Coming up</div>
          <div className="text-3xl leading-10 font-bold text-ink">{counts.soon.length}</div>
          <div className="text-[13px] text-muted">
            {counts.soon[0]
              ? `Next: ${shortName(counts.soon[0])} in ${counts.soon[0].daysRemaining} days`
              : 'Nothing inside its warning window'}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface px-5 py-4">
          <div className="text-[13px] text-muted">Active</div>
          <div className="text-3xl leading-10 font-bold text-[var(--tier-green-fg)]">
            {counts.active.length}
          </div>
          <div className="text-[13px] text-muted">
            {counts.active[0]
              ? `Soonest: ${shortName(counts.active[0])} in ${counts.active[0].daysRemaining} days`
              : 'No timers comfortably in date'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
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
            aria-pressed={categoryTab === tab.id}
            onClick={() => setCategoryTab(tab.id)}
            className={`min-h-[40px] rounded-full px-4 text-sm transition ${
              categoryTab === tab.id
                ? 'bg-primary font-semibold text-primary-fg'
                : 'border border-line-strong bg-surface font-medium text-ink hover:bg-sunken'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {engineerTimers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-muted">
          No timers in this category yet. Click <strong className="text-ink">Add Timer</strong> to add
          an airport pass or compliance renewal.
        </div>
      ) : (
        GROUPS.map((group) => {
          const items = engineerTimers.filter((t) => group.tiers.includes(t.urgencyTier));
          if (items.length === 0) return null;
          return (
            <div key={group.id} className="space-y-2" aria-labelledby={`group-${group.id}`}>
              <h3
                id={`group-${group.id}`}
                className={`text-sm font-semibold tracking-wider uppercase ${group.tone}`}
              >
                {group.title} · {items.length}
              </h3>

              {items.map((item) => {
                const isInactivity = item.mode === 'Inactivity';
                const isParked = item.status === 'Parked';
                const showBar =
                  isInactivity && item.intervalDays && item.daysRemaining > 0;
                const pct = showBar
                  ? Math.max(4, Math.min(100, (item.daysRemaining / item.intervalDays!) * 100))
                  : 0;

                return (
                  <article
                    key={item.id}
                    className={`flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border bg-surface px-4 py-3.5 ${
                      item.urgencyTier === 'flashing' ? 'border-danger' : 'border-line'
                    }`}
                  >
                    <CodeTile item={item} />

                    <div className="min-w-0 flex-[1_1_220px]">
                      <h4 className="text-[15px] font-semibold text-ink">{item.title}</h4>
                      <p className="text-[13px] text-muted">
                        {isAirsideCategory(item.category)
                          ? item.category
                          : `${item.category} · compliance`}
                        {` · ${item.engineerName}`}
                        {item.notes ? ` · ${item.notes}` : ''}
                      </p>
                      {showBar && (
                        <div className="mt-2 h-1.5 max-w-[280px] rounded-full bg-sunken" aria-hidden="true">
                          <div
                            className={`h-1.5 rounded-full ${TIER_BAR_CLASSES[item.urgencyTier]}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="w-[170px] shrink-0">
                      <StatusBadge item={item} />
                    </div>

                    <dl className="flex shrink-0 gap-5 text-[13px]">
                      <div className="w-[104px]">
                        <dt className="text-xs text-muted">
                          {isInactivity ? 'Last swipe' : 'Last renewed'}
                        </dt>
                        <dd className="font-mono text-ink">{item.lastActivityDate ?? '—'}</dd>
                      </div>
                      <div className="w-[104px]">
                        <dt className="text-xs text-muted">
                          {isInactivity
                            ? isParked
                              ? 'Parked since'
                              : 'Parks after'
                            : item.status === 'Expired'
                              ? 'Expired on'
                              : 'Expires'}
                        </dt>
                        <dd className="font-mono text-ink">{item.effectiveExpiryDate}</dd>
                      </div>
                    </dl>

                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      {isInactivity && !isParked && (
                        confirmVisitId === item.id ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleQuickVisit(item)}
                              className={btnConfirm}
                            >
                              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                              {busyId === item.id ? 'Logging...' : `Confirm for ${item.engineerName}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmVisitId(null)}
                              className={btnGhost}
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
                              className={btnPrimary}
                            >
                              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                              {busyId === item.id ? 'Logging...' : 'Log Visit Today'}
                            </button>
                            <button type="button" onClick={() => onOpenVisitModal(item)} className={btnGhost}>
                              <Clock className="h-4 w-4" aria-hidden="true" />
                              Backdate
                            </button>
                          </>
                        )
                      )}

                      {isInactivity && isParked && (
                        <button type="button" onClick={() => onOpenVisitModal(item)} className={btnDanger}>
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          Log Unpark Visit
                        </button>
                      )}

                      {!isInactivity && (
                        <button
                          type="button"
                          onClick={() => onOpenRenewModal(item)}
                          className={item.status === 'Expired' ? btnDanger : btnPrimary}
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          Renew
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenEditModal(item)}
                        aria-label={`Edit ${item.title}`}
                        title="Edit"
                        className={`${btnGhost} w-11 px-0`}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })
      )}
    </section>
  );
}
