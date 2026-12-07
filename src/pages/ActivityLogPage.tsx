import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import type { ActivityActionType, ActivityLogEntry, UserProfile } from '../types/tracker';

interface ActivityLogPageProps {
  entries: ActivityLogEntry[];
  users: UserProfile[];
}

const ACTION_BADGE: Record<ActivityActionType, string> = {
  Visit: 'bg-emerald-100 text-emerald-800',
  Unpark: 'bg-amber-100 text-amber-900',
  Renewal: 'bg-blue-100 text-blue-800',
  Created: 'bg-slate-100 text-slate-800',
  Updated: 'bg-indigo-100 text-indigo-800',
  Archived: 'bg-rose-100 text-rose-800',
};

export function ActivityLogPage({ entries, users }: ActivityLogPageProps) {
  const [engineerFilter, setEngineerFilter] = useState('');
  const [actionFilter, setActionFilter] = useState<ActivityActionType | 'All'>('All');
  const [search, setSearch] = useState('');

  const fseUsers = useMemo(
    () => users.filter((u) => u.role === 'FSE').sort((a, b) => a.name.localeCompare(b.name)),
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((e) => (engineerFilter ? e.engineerId === engineerFilter : true))
      .filter((e) => (actionFilter === 'All' ? true : e.actionType === actionFilter))
      .filter((e) => {
        if (!q) return true;
        return (
          e.itemTitle.toLowerCase().includes(q) ||
          e.engineerName.toLowerCase().includes(q) ||
          e.loggedByName.toLowerCase().includes(q) ||
          (e.airportCode?.toLowerCase().includes(q) ?? false) ||
          e.notes.toLowerCase().includes(q)
        );
      });
  }, [entries, engineerFilter, actionFilter, search]);

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-slate-700" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">Activity Log</h2>
            <p className="text-xs text-slate-600">
              Immutable audit trail showing actual visit/renewal date vs. when it was logged and by
              whom.
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search activity log"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search airport, engineer, notes..."
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by Engineer"
            value={engineerFilter}
            onChange={(e) => setEngineerFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="">All Engineers</option>
            {fseUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Action Type"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as ActivityActionType | 'All')}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="All">All Actions</option>
            <option value="Visit">Visit</option>
            <option value="Unpark">Unpark</option>
            <option value="Renewal">Renewal</option>
            <option value="Created">Created</option>
            <option value="Updated">Updated</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <tr>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Engineer &amp; Item</th>
              <th className="px-4 py-3">Activity Date</th>
              <th className="px-4 py-3">Logged At / By</th>
              <th className="px-4 py-3">Expiry Change</th>
              <th className="px-4 py-3">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No activity entries match your filters.
                </td>
              </tr>
            ) : (
              filtered.map((entry) => {
                const loggedDate = entry.loggedTimestamp.slice(0, 10);
                const isBackdated = entry.activityDate !== loggedDate;
                return (
                  <tr
                    key={entry.id}
                    className={isBackdated ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50'}
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${ACTION_BADGE[entry.actionType]}`}
                      >
                        {entry.actionType}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{entry.engineerName}</div>
                      <div className="text-xs text-slate-600">{entry.itemTitle}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{entry.activityDate}</div>
                      {isBackdated && (
                        <span className="inline-flex rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                          Backdated
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-xs font-medium text-slate-900">{entry.loggedByName}</div>
                      <div className="text-xs text-slate-500">
                        {entry.loggedTimestamp.replace('T', ' ').slice(0, 16)} UTC
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {entry.previousExpiryDate ?? '—'} → {entry.newExpiryDate ?? 'Archived'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{entry.notes}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
