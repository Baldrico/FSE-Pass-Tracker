import { ClipboardList, Grid3X3, Moon, ShieldCheck, Sun, Users } from 'lucide-react';
import type { TrackerItemWithStatus, UserProfile } from '../types/tracker';

export type AppTab = 'my-timers' | 'rrc-matrix' | 'activity-log';
export type ThemeMode = 'light' | 'dark';

interface TopBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  users: UserProfile[];
  activeUser: UserProfile;
  onUserChange: (userId: string) => void;
  onOpenAddUser: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  allTimers: TrackerItemWithStatus[];
}

export function TopBar({
  activeTab,
  onTabChange,
  users,
  activeUser,
  onUserChange,
  onOpenAddUser,
  theme,
  onToggleTheme,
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

  const ghostButton =
    'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition hover:bg-sunken';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#15191e] ring-1 ring-line">
            <ShieldCheck className="h-5 w-5 text-brand" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base font-bold leading-tight tracking-tight text-ink">
              FSE Pass Tracker
            </h1>
            <p className="text-xs text-muted">Airside passes &amp; compliance</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1" aria-label="Main views">
          {navItems.map(({ id, label, icon: Icon }) => {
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

        <div className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Status summary">
          {overdueCount > 0 && (
            <span className="tier-red rounded-full px-2.5 py-1 font-semibold">
              Parked / Expired: {overdueCount}
            </span>
          )}
          {dueTodayCount > 0 && (
            <span className="urgency-pulsing rounded-full px-2.5 py-1">
              Due Today: {dueTodayCount}
            </span>
          )}
          <span className="tier-yellow rounded-full px-2.5 py-1 font-semibold">
            Expiring Soon: {expiringSoonCount}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label
            htmlFor="active-user-select"
            className="text-xs font-medium whitespace-nowrap text-muted"
          >
            Active User
          </label>
          <select
            id="active-user-select"
            aria-label="Active User"
            value={activeUser.id}
            onChange={(e) => onUserChange(e.target.value)}
            className="min-h-[44px] max-w-[260px] rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
          >
            <optgroup label={`RRC Coordinators (${rrcUsers.length})`}>
              {rrcUsers.map((u) => (
                <option key={`rrc-${u.id}`} value={u.id}>
                  RRC: {u.name} ({u.region})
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
            className={ghostButton}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Users</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`${ghostButton} w-11 px-0`}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-brand" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
