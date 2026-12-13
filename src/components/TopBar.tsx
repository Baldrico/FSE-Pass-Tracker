/**
 * Sticky application header with view tabs, active FSE selector, Manage Users trigger,
 * and clickable urgency summary pills that jump to pre-filtered RRC Matrix views.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, Grid3X3, MapPin, Settings, ShieldCheck, Users } from 'lucide-react';
import { summarizeTimerBuckets } from '../domain/statusEngine';
import type { TrackerItemWithStatus, UserProfile } from '../types/tracker';

export type AppTab = 'my-timers' | 'rrc-matrix' | 'activity-log';
export type SummaryPillStatus = 'Expiring Soon' | 'Due Today' | 'Overdue';

interface TopBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  users: UserProfile[];
  activeUser: UserProfile | null;
  onUserChange: (userId: string) => void;
  onOpenAddUser: () => void;
  onOpenLocations: () => void;
  onSummaryPillClick: (status: SummaryPillStatus) => void;
  onResetSession: () => void;
  allTimers: TrackerItemWithStatus[];
}

const NAV_ITEMS: ReadonlyArray<{ id: AppTab; label: string; icon: typeof ShieldCheck }> = [
  { id: 'my-timers', label: 'FSE Timers', icon: ShieldCheck },
  { id: 'rrc-matrix', label: 'RRC Matrix', icon: Grid3X3 },
  { id: 'activity-log', label: 'Activity Log', icon: ClipboardList },
];

const GHOST_BUTTON_CLASS =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition hover:bg-sunken';

export function TopBar({
  activeTab,
  onTabChange,
  users,
  activeUser,
  onUserChange,
  onOpenAddUser,
  onOpenLocations,
  onSummaryPillClick,
  onResetSession,
  allTimers,
}: TopBarProps) {
  const { expiringSoon, dueToday, overdue } = useMemo(
    () => summarizeTimerBuckets(allTimers),
    [allTimers]
  );

  return (
    <header className="print:hidden sticky top-0 z-30 border-t-[3px] border-t-primary border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <button
            type="button"
            onClick={onResetSession}
            title="Return to RRC Matrix"
            className="flex cursor-pointer items-center gap-3 rounded-lg px-1 py-0.5 text-left transition hover:bg-sunken"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary ring-1 ring-line">
              <ShieldCheck className="h-5 w-5 text-brand" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight text-ink">
                FSE Pass Tracker
              </h1>
              <p className="text-xs text-muted">Airside passes &amp; compliance</p>
            </div>
          </button>

          <nav className="flex flex-wrap items-center gap-1" aria-label="Main views">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTabChange(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3.5 text-sm transition ${
                    active
                      ? 'bg-primary font-semibold text-primary-fg'
                      : 'font-medium text-ink-2 hover:bg-sunken hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span
              data-testid="view-mode-chip"
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-full px-3 text-sm font-semibold ${
                activeUser ? 'bg-sunken text-ink ring-1 ring-line' : 'text-muted ring-1 ring-line-strong'
              }`}
            >
              {activeUser ? (
                <>
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-fg"
                  >
                    {activeUser.name
                      .split(' ')
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </span>
                  <span>
                    Viewing as <b>{activeUser.name}</b>
                    {activeUser.region && <span className="font-normal text-muted"> · {activeUser.region}</span>}
                  </span>
                </>
              ) : (
                <span>RRC view · read-only</span>
              )}
            </span>
            <label
              htmlFor="active-user-select"
              className="text-xs font-medium whitespace-nowrap text-muted"
            >
              Switch FSE
            </label>
            <select
              id="active-user-select"
              aria-label="Active User"
              value={activeUser?.id ?? ''}
              onChange={(e) => onUserChange(e.target.value)}
              className="min-h-[44px] max-w-[260px] rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
            >
              <option value="">Select FSE...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.region ? `${u.name} (${u.region})` : u.name}
                </option>
              ))}
            </select>
            <SettingsMenu
              onManageUsers={onOpenAddUser}
              onManageLocations={onOpenLocations}
            />
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs" aria-label="Status summary">
          <button
            type="button"
            onClick={() => onSummaryPillClick('Expiring Soon')}
            title="Open Dispatch Table filtered to Expiring Soon"
            className="tier-yellow cursor-pointer rounded-full px-2.5 py-1 font-semibold transition hover:brightness-95"
          >
            Expiring Soon: {expiringSoon}
          </button>
          {dueToday > 0 && (
            <button
              type="button"
              onClick={() => onSummaryPillClick('Due Today')}
              title="Open Dispatch Table filtered to Due Today"
              className="urgency-pulsing cursor-pointer rounded-full px-2.5 py-1 transition hover:brightness-110"
            >
              Due Today: {dueToday}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSummaryPillClick('Overdue')}
            title="Open Dispatch Table filtered to Parked / Expired"
            className={
              overdue > 0
                ? 'tier-red cursor-pointer rounded-full px-2.5 py-1 font-semibold transition hover:brightness-95'
                : 'cursor-pointer rounded-full border border-line bg-sunken px-2.5 py-1 font-semibold text-muted transition hover:bg-line/40'
            }
          >
            Parked / Expired: {overdue}
          </button>
        </div>
      </div>
    </header>
  );
}

/** Single header entry point for admin screens, so the top bar stays narrow. */
function SettingsMenu({
  onManageUsers,
  onManageLocations,
}: {
  onManageUsers: () => void;
  onManageLocations: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Settings"
        title="Manage users and locations"
        className={GHOST_BUTTON_CLASS}
      >
        <Settings className="h-4 w-4" aria-hidden="true" />
        <span>Settings</span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Settings"
          className="absolute right-0 z-30 mt-1 w-52 overflow-hidden rounded-lg border border-line-strong bg-surface py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => choose(onManageUsers)}
            className="flex min-h-[44px] w-full items-center gap-2 px-3 text-left text-sm text-ink hover:bg-sunken"
          >
            <Users className="h-4 w-4" aria-hidden="true" /> Manage Users
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => choose(onManageLocations)}
            className="flex min-h-[44px] w-full items-center gap-2 px-3 text-left text-sm text-ink hover:bg-sunken"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" /> Manage Locations
          </button>
        </div>
      )}
    </div>
  );
}
