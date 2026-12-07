import { ClipboardList, Grid3X3, ShieldCheck, UserCheck, Users } from 'lucide-react';
import type { TrackerItemWithStatus, UserProfile } from '../types/tracker';

export type AppTab = 'my-timers' | 'rrc-matrix' | 'activity-log';
export type SummaryPillStatus = 'Expiring Soon' | 'Due Today' | 'Overdue';

interface TopBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  users: UserProfile[];
  activeUser: UserProfile;
  onUserChange: (userId: string) => void;
  onOpenAddUser: () => void;
  onSummaryPillClick: (status: SummaryPillStatus) => void;
  onResetSession: () => void;
  allTimers: TrackerItemWithStatus[];
}

export function TopBar({
  activeTab,
  onTabChange,
  users,
  activeUser,
  onUserChange,
  onOpenAddUser,
  onSummaryPillClick,
  onResetSession,
  allTimers,
}: TopBarProps) {
  const expiringSoonCount = allTimers.filter(
    (t) => t.status === 'Expiring Soon' && t.urgencyTier !== 'flashing'
  ).length;
  const dueTodayCount = allTimers.filter((t) => t.urgencyTier === 'flashing').length;
  const overdueCount = allTimers.filter(
    (t) => t.status === 'Parked' || t.status === 'Expired'
  ).length;

  const rrcUsers = users.filter((u) => u.role === 'RRC');
  const fseUsers = users.filter((u) => u.role === 'FSE');

  const navItems: Array<{ id: AppTab; label: string; icon: typeof ShieldCheck }> = [
    { id: 'my-timers', label: 'My Timers', icon: ShieldCheck },
    { id: 'rrc-matrix', label: 'RRC Matrix', icon: Grid3X3 },
    { id: 'activity-log', label: 'Activity Log', icon: ClipboardList },
  ];

  return (
    <header className="app-banner sticky top-0 z-30 text-white shadow-sm">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onResetSession}
              title="Start fresh and choose user"
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/60"
            >
              <div className="app-banner-icon flex h-9 w-9 items-center justify-center rounded-lg">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold leading-tight tracking-tight text-white">
                  FSE Pass Tracker
                </h1>
                <p className="text-xs text-white/75">Airside Passes &amp; Compliance</p>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => onSummaryPillClick('Expiring Soon')}
                title="Open Dispatch Table filtered to Expiring Soon"
                className="cursor-pointer rounded-full bg-white/15 px-2.5 py-1 font-semibold text-amber-200 ring-1 ring-white/25 transition hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/70"
              >
                Expiring Soon: {expiringSoonCount}
              </button>
              {dueTodayCount > 0 && (
                <button
                  type="button"
                  onClick={() => onSummaryPillClick('Due Today')}
                  title="Open Dispatch Table filtered to Due Today"
                  className="urgency-pulsing cursor-pointer rounded-full px-2.5 py-1 text-xs transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-white/70"
                >
                  Due Today: {dueTodayCount}
                </button>
              )}
              <button
                type="button"
                onClick={() => onSummaryPillClick('Overdue')}
                title="Open Dispatch Table filtered to Parked / Expired"
                className={
                  overdueCount > 0
                    ? 'urgency-pulsing cursor-pointer rounded-full px-2.5 py-1 text-xs transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-white/70'
                    : 'cursor-pointer rounded-full bg-white/15 px-2.5 py-1 font-semibold text-white/85 ring-1 ring-white/25 transition hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/70'
                }
              >
                Parked / Expired: {overdueCount}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:gap-4">
            <nav className="app-banner-nav flex items-center gap-1 rounded-lg p-1" aria-label="Main views">
              {navItems.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onTabChange(id)}
                    className={`app-banner-tab inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                      active ? 'app-banner-tab-active shadow-sm' : ''
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2">
              <label
                htmlFor="active-user-select"
                className="flex items-center gap-1 text-xs font-medium text-white/85 whitespace-nowrap"
              >
                <UserCheck className="h-4 w-4 text-[#cfe9da]" />
                <span>Active User</span>
              </label>
              <select
                id="active-user-select"
                aria-label="Active User"
                value={activeUser.id}
                onChange={(e) => onUserChange(e.target.value)}
                className="app-banner-select min-h-[40px] rounded-lg px-3 py-1.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#cfe9da]/60"
              >
                <optgroup label={`RRC Coordinators (${rrcUsers.length})`}>
                  {rrcUsers.map((u) => (
                    <option key={`rrc-${u.id}`} value={u.id}>
                      RRC: {u.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={`Field Service Engineers (${fseUsers.length})`}>
                  {fseUsers.map((u) => (
                    <option key={`fse-${u.id}`} value={u.id}>
                      FSE: {u.name} ({u.region})
                    </option>
                  ))}
                </optgroup>
              </select>
              <button
                type="button"
                onClick={onOpenAddUser}
                aria-label="Manage Users"
                title="Add or delete FSE/RRC users"
                className="app-banner-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white transition whitespace-nowrap"
              >
                <Users className="h-4 w-4" />
                <span>Users</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
