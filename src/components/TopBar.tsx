import { ClipboardList, Grid3X3, Moon, ShieldCheck, Sun, UserCheck, Users } from 'lucide-react';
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

const QUICK_PERSONA_IDS = ['fse-alice', 'fse-bob', 'rrc-carol', 'rrc-dave'];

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

  const quickUsers = QUICK_PERSONA_IDS.map((id) => users.find((u) => u.id === id)).filter(
    (u): u is UserProfile => Boolean(u)
  );
  const rrcUsers = users.filter((u) => u.role === 'RRC');
  const fseUsers = users.filter((u) => u.role === 'FSE');

  const navItems: Array<{ id: AppTab; label: string; icon: typeof ShieldCheck }> = [
    { id: 'my-timers', label: 'My Timers', icon: ShieldCheck },
    { id: 'rrc-matrix', label: 'RRC Matrix', icon: Grid3X3 },
    { id: 'activity-log', label: 'Activity Log', icon: ClipboardList },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-slate-900 text-white shadow-sm">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold leading-tight tracking-tight text-white">
                  FSE Pass Tracker
                </h1>
                <p className="text-xs text-slate-400">Airside Passes &amp; Compliance</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-300 ring-1 ring-amber-400/30">
                Expiring Soon: {expiringSoonCount}
              </span>
              {dueTodayCount > 0 && (
                <span className="urgency-pulsing rounded-full px-2.5 py-1 text-xs">
                  Due Today: {dueTodayCount}
                </span>
              )}
              <span
                className={
                  overdueCount > 0
                    ? 'urgency-pulsing rounded-full px-2.5 py-1 text-xs'
                    : 'rounded-full bg-slate-800 px-2.5 py-1 font-semibold text-slate-300 ring-1 ring-slate-700'
                }
              >
                Parked / Expired: {overdueCount}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:gap-4">
            <nav className="flex items-center gap-1 rounded-lg bg-slate-800 p-1" aria-label="Main views">
              {navItems.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onTabChange(id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-700 hover:text-white'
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
                className="flex items-center gap-1 text-xs font-medium text-slate-300 whitespace-nowrap"
              >
                <UserCheck className="h-4 w-4 text-emerald-400" />
                <span>Active User</span>
              </label>
              <select
                id="active-user-select"
                aria-label="Active User"
                value={activeUser.id}
                onChange={(e) => onUserChange(e.target.value)}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <optgroup label="Quick Personas">
                  {quickUsers.map((u) => (
                    <option key={`quick-${u.id}`} value={u.id}>
                      {u.role}: {u.name}
                    </option>
                  ))}
                </optgroup>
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
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500 hover:bg-slate-700 hover:text-white whitespace-nowrap"
              >
                <Users className="h-4 w-4" />
                <span>Users</span>
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-slate-200 transition hover:border-slate-500 hover:bg-slate-700 hover:text-white"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-300" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-300" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
