/**
 * Active FSE's personal timer view: groups airside passes and compliance renewals
 * by urgency ("Needs action", "Coming up", "Active") with one-tap visit logging,
 * backdating, unpark, and renewal actions.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { getAirsideShortTag, getCategoryIcon } from '../components/CategoryIcon';
import { StatusBadge, TIER_BAR_CLASSES } from '../components/StatusBadge';
import {
  isAirsideCategory,
  isFixedAirsidePermit,
  type TrackerItemWithStatus,
  type UrgencyTier,
  type UserProfile,
} from '../types/tracker';

interface MyTimersPageProps {
  activeUser: UserProfile;
  timers: TrackerItemWithStatus[];
  onLogVisitToday: (item: TrackerItemWithStatus) => Promise<void>;
  onOpenVisitModal: (item: TrackerItemWithStatus) => void;
  onOpenRenewModal: (item: TrackerItemWithStatus) => void;
  onOpenAddModal: (engineerId: string) => void;
  onOpenEditModal: (item: TrackerItemWithStatus) => void;
}

/** Due Today (0d) surfaces above already-parked/expired items so the FSE can still save a pass today. */
const MY_TIMERS_URGENCY_ORDER: Record<UrgencyTier, number> = {
  flashing: 0,
  overdue: 1,
  red: 2,
  orange: 3,
  yellow: 4,
  green: 5,
};

type CategoryTab = 'all' | 'airports' | 'compliance';
type GroupId = 'action' | 'soon' | 'active';

const GROUPS: ReadonlyArray<{ id: GroupId; title: string; tone: string }> = [
  { id: 'action', title: 'Needs action', tone: 'text-danger' },
  { id: 'soon', title: 'Coming up', tone: 'text-ink-2' },
  { id: 'active', title: 'Active', tone: 'text-[var(--tier-green-fg)]' },
];

const BTN_BASE =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm transition disabled:opacity-50';
const BTN_PRIMARY = `${BTN_BASE} bg-primary font-semibold text-primary-fg hover:bg-primary-hover`;
const BTN_CONFIRM = `${BTN_BASE} bg-amber-600 font-semibold text-white hover:bg-amber-700`;
const BTN_DANGER = `${BTN_BASE} bg-danger font-semibold text-danger-fg hover:bg-danger-hover`;
const BTN_GHOST = `${BTN_BASE} border border-line-strong bg-surface font-medium text-ink hover:bg-sunken`;

function tierToGroupId(tier: UrgencyTier): GroupId {
  if (tier === 'flashing' || tier === 'overdue') return 'action';
  if (tier === 'green') return 'active';
  return 'soon';
}

function CodeTile({ item }: { item: TrackerItemWithStatus }) {
  const Icon = getCategoryIcon(item.category);
  return (
    <div
      className="flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-sunken font-mono text-sm font-bold text-ink"
      aria-hidden="true"
    >
      {item.airportCode ? (
        <>
          <span>{item.airportCode}</span>
          {isFixedAirsidePermit(item.category) && (
            <span className="text-[9px] font-semibold tracking-wider text-muted uppercase">
              {getAirsideShortTag(item.category)}
            </span>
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
  timers,
  onLogVisitToday,
  onOpenVisitModal,
  onOpenRenewModal,
  onOpenAddModal,
  onOpenEditModal,
}: MyTimersPageProps) {
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmVisitId, setConfirmVisitId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmVisitId(null);
  }, [activeUser.id]);

  const owned = useMemo(
    () => timers.filter((t) => t.engineerId === activeUser.id),
    [timers, activeUser.id]
  );

  const counts = useMemo(() => {
    let airports = 0;
    let compliance = 0;
    let dueToday = 0;
    let overdue = 0;
    let soonCount = 0;
    let activeCount = 0;
    let nextSoon: TrackerItemWithStatus | null = null;
    let nextActive: TrackerItemWithStatus | null = null;

    for (const t of owned) {
      if (isAirsideCategory(t.category)) airports += 1;
      else compliance += 1;

      if (t.urgencyTier === 'flashing') {
        dueToday += 1;
      } else if (t.urgencyTier === 'overdue') {
        overdue += 1;
      } else if (t.urgencyTier === 'green') {
        activeCount += 1;
        if (!nextActive || t.daysRemaining < nextActive.daysRemaining) nextActive = t;
      } else {
        soonCount += 1;
        if (!nextSoon || t.daysRemaining < nextSoon.daysRemaining) nextSoon = t;
      }
    }

    return {
      total: owned.length,
      airports,
      compliance,
      dueToday,
      overdue,
      soonCount,
      activeCount,
      nextSoon,
      nextActive,
    };
  }, [owned]);

  const groupedTimers = useMemo(() => {
    const filtered = owned
      .filter((t) => {
        if (categoryTab === 'airports') return isAirsideCategory(t.category);
        if (categoryTab === 'compliance') return !isAirsideCategory(t.category);
        return true;
      })
      .sort((a, b) => {
        const tierDiff =
          MY_TIMERS_URGENCY_ORDER[a.urgencyTier] - MY_TIMERS_URGENCY_ORDER[b.urgencyTier];
        if (tierDiff !== 0) return tierDiff;
        return a.daysRemaining - b.daysRemaining;
      });

    const buckets: Record<GroupId, TrackerItemWithStatus[]> = {
      action: [],
      soon: [],
      active: [],
    };
    for (const item of filtered) {
      buckets[tierToGroupId(item.urgencyTier)].push(item);
    }
    return { total: filtered.length, buckets };
  }, [owned, categoryTab]);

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
      <div className="tier-green flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-4 py-2.5 text-xs font-medium">
        <div className="flex flex-wrap items-center gap-2">
          <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Viewing your timers ·{' '}
            <strong>
              {activeUser.name}
              {activeUser.region ? ` (${activeUser.region})` : ''}
            </strong>
          </span>
        </div>
        <span className="text-[11px] opacity-85">
          All visits &amp; edits here apply to <strong>{activeUser.name}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-ink">FSE Timers</h2>
          <p className="mt-1 text-[15px] text-muted">
            {activeUser.name}
            {activeUser.region ? ` · ${activeUser.region}` : ''} · {counts.airports} airport passes,{' '}
            {counts.compliance} compliance timers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onOpenAddModal(activeUser.id)} className={BTN_PRIMARY}>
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
          <div className="text-3xl leading-10 font-bold text-ink">{counts.soonCount}</div>
          <div className="text-[13px] text-muted">
            {counts.nextSoon
              ? `Next: ${shortName(counts.nextSoon)} in ${counts.nextSoon.daysRemaining} ${
                  counts.nextSoon.daysRemaining === 1 ? 'day' : 'days'
                }`
              : 'Nothing inside its warning window'}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface px-5 py-4">
          <div className="text-[13px] text-muted">Active</div>
          <div className="text-3xl leading-10 font-bold text-[var(--tier-green-fg)]">
            {counts.activeCount}
          </div>
          <div className="text-[13px] text-muted">
            {counts.nextActive
              ? `Soonest: ${shortName(counts.nextActive)} in ${counts.nextActive.daysRemaining} ${
                  counts.nextActive.daysRemaining === 1 ? 'day' : 'days'
                }`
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

      {groupedTimers.total === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-muted">
          No timers in this category yet. Click <strong className="text-ink">Add Timer</strong> to add
          an airport pass or compliance renewal.
        </div>
      ) : (
        GROUPS.map((group) => {
          const items = groupedTimers.buckets[group.id];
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
                const showBar = isInactivity && item.intervalDays && item.daysRemaining > 0;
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
                              className={BTN_CONFIRM}
                            >
                              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                              {busyId === item.id ? 'Logging...' : `Confirm for ${item.engineerName}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmVisitId(null)}
                              className={BTN_GHOST}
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
                              className={BTN_PRIMARY}
                            >
                              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                              {busyId === item.id ? 'Logging...' : 'Log Visit Today'}
                            </button>
                            <button type="button" onClick={() => onOpenVisitModal(item)} className={BTN_GHOST}>
                              <Clock className="h-4 w-4" aria-hidden="true" />
                              Backdate
                            </button>
                          </>
                        )
                      )}

                      {isInactivity && isParked && (
                        <button type="button" onClick={() => onOpenVisitModal(item)} className={BTN_DANGER}>
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          Log Unpark Visit
                        </button>
                      )}

                      {!isInactivity && (
                        <button
                          type="button"
                          onClick={() => onOpenRenewModal(item)}
                          className={item.status === 'Expired' ? BTN_DANGER : BTN_PRIMARY}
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
                        className={`${BTN_GHOST} w-11 px-0`}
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
