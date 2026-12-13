/**
 * Immutable audit log view: filters and groups every visit, renewal, create, update,
 * archive and settings change by London day, highlighting backdated entries.
 */
import { Fragment, useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { todayIso } from '../domain/statusEngine';
import type { ActivityActionType, ActivityLogEntry, UserProfile } from '../types/tracker';

const BACKDATABLE_ACTIONS = new Set<ActivityActionType>(['Visit', 'Unpark', 'Renewal']);

function isBackdatedEntry(entry: ActivityLogEntry, loggedDay: string): boolean {
  return BACKDATABLE_ACTIONS.has(entry.actionType) && entry.activityDate !== loggedDay;
}

function loggedDayIso(loggedTimestamp: string): string {
  const parsed = new Date(loggedTimestamp);
  return Number.isNaN(parsed.getTime()) ? loggedTimestamp.slice(0, 10) : todayIso(parsed);
}

interface ActivityLogPageProps {
  entries: ActivityLogEntry[];
  users: UserProfile[];
}

const ACTION_BADGE: Record<ActivityActionType, string> = {
  Visit: 'tier-green',
  Unpark: 'tier-orange',
  Location: 'bg-sunken text-ink-2',
  Template: 'bg-sunken text-ink-2',
  Renewal: 'tier-green',
  Created: 'bg-sunken text-ink',
  Updated: 'bg-sunken text-ink-2',
  Archived: 'tier-red',
};

const CONTROL_CLASS =
  'min-h-[44px] rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink';

/** Clock time in London, matching the day headings (legacy "Unpark" rows keep their badge). */
function formatLondonTime(timestamp: string): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return timestamp.slice(11, 16);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function formatDayHeading(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function ActivityLogPage({ entries, users }: ActivityLogPageProps) {
  const [engineerFilter, setEngineerFilter] = useState('');
  const [actionFilter, setActionFilter] = useState<ActivityActionType | 'All'>('All');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (engineerFilter && e.engineerId !== engineerFilter) return false;
      if (actionFilter !== 'All' && e.actionType !== actionFilter) return false;
      // Filter on the date the activity happened, not the date it was logged.
      if (dateFrom && e.activityDate < dateFrom) return false;
      if (dateTo && e.activityDate > dateTo) return false;
      if (!q) return true;
      return (
        e.itemTitle.toLowerCase().includes(q) ||
        e.engineerName.toLowerCase().includes(q) ||
        e.loggedByName.toLowerCase().includes(q) ||
        (e.airportCode?.toLowerCase().includes(q) ?? false) ||
        e.notes.toLowerCase().includes(q)
      );
    });
  }, [entries, engineerFilter, actionFilter, search, dateFrom, dateTo]);

  const groups = useMemo(() => {
    const map = new Map<string, ActivityLogEntry[]>();
    for (const e of filtered) {
      const day = loggedDayIso(e.loggedTimestamp);
      const list = map.get(day);
      if (list) list.push(e);
      else map.set(day, [e]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight text-ink">
          <History className="h-7 w-7 text-ink-2" aria-hidden="true" />
          Activity Log
        </h2>
        <p className="mt-1 text-[15px] text-muted">
          Every visit, renewal and edit, with the date it happened and when it was logged. Entries
          can&apos;t be changed.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-[1_1_280px]">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search activity log"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search airport, engineer or notes"
            className={`${CONTROL_CLASS} w-full pl-9`}
          />
        </div>

        <select
          aria-label="Filter by Engineer"
          value={engineerFilter}
          onChange={(e) => setEngineerFilter(e.target.value)}
          className={CONTROL_CLASS}
        >
          <option value="">All engineers</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Action Type"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as ActivityActionType | 'All')}
          className={CONTROL_CLASS}
        >
          <option value="All">All actions</option>
          <option value="Visit">Visit</option>
          <option value="Location">Location</option>
          <option value="Template">Template</option>
          <option value="Renewal">Renewal</option>
          <option value="Created">Created</option>
          <option value="Updated">Updated</option>
          <option value="Archived">Archived</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="log-date-from" className="font-medium text-ink-2">
          Activity from
        </label>
        <input
          id="log-date-from"
          type="date"
          value={dateFrom}
          max={dateTo || undefined}
          onChange={(e) => setDateFrom(e.target.value)}
          className={CONTROL_CLASS}
        />
        <label htmlFor="log-date-to" className="font-medium text-ink-2">
          to
        </label>
        <input
          id="log-date-to"
          type="date"
          value={dateTo}
          min={dateFrom || undefined}
          onChange={(e) => setDateTo(e.target.value)}
          className={CONTROL_CLASS}
        />
        {(dateFrom || dateTo) && (
          <button
            type="button"
            onClick={() => {
              setDateFrom('');
              setDateTo('');
            }}
            className={`${CONTROL_CLASS} font-medium hover:bg-sunken`}
          >
            Clear dates
          </button>
        )}
        <span className="ml-auto text-xs text-muted" aria-live="polite">
          Showing {filtered.length} of {entries.length} entries
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs font-semibold text-muted">
            <tr>
              <th className="px-5 py-3">Logged</th>
              <th className="px-3 py-3">Action</th>
              <th className="px-3 py-3">Pass &amp; engineer</th>
              <th className="px-3 py-3">Activity date</th>
              <th className="px-3 py-3">Expiry change</th>
              <th className="px-3 py-3">By</th>
              <th className="px-5 py-3">Notes</th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr className="border-t border-line">
                <td colSpan={7} className="px-4 py-8 text-center text-muted">
                  No activity entries match your filters.
                </td>
              </tr>
            ) : (
              groups.map(([day, dayEntries]) => {
                const backdatedCount = dayEntries.filter((e) => isBackdatedEntry(e, day)).length;
                return (
                  <Fragment key={day}>
                    <tr className="border-t border-line bg-sunken/60">
                      <th colSpan={7} scope="colgroup" className="px-5 py-2.5 text-left">
                        <span className="text-sm font-semibold text-ink">{formatDayHeading(day)}</span>
                        <span className="ml-3 text-xs font-normal text-muted">
                          {dayEntries.length} {dayEntries.length === 1 ? 'entry' : 'entries'}
                          {backdatedCount > 0 ? ` · ${backdatedCount} backdated` : ''}
                        </span>
                      </th>
                    </tr>
                    {dayEntries.map((entry) => {
                      const isBackdated = isBackdatedEntry(entry, day);
                      return (
                        <tr key={entry.id} className="border-t border-line align-top hover:bg-sunken/50">
                          <td className="px-5 py-3 font-mono text-[13px] whitespace-nowrap text-ink-2">
                            {formatLondonTime(entry.loggedTimestamp)}
                            <span className="ml-1 text-[11px] text-muted">London</span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${ACTION_BADGE[entry.actionType]}`}
                            >
                              {entry.actionType}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-medium text-ink">{entry.itemTitle}</div>
                            <div className="text-xs text-muted">{entry.engineerName}</div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="font-mono text-[13px] text-ink">{entry.activityDate}</span>
                            {isBackdated && (
                              <span className="tier-yellow ml-2 inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
                                Backdated
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono text-[13px] whitespace-nowrap">
                            <span className="text-muted">{entry.previousExpiryDate ?? '—'}</span>
                            <span className="mx-1 text-muted" aria-hidden="true">→</span>
                            <span className="sr-only"> to </span>
                            <b className="font-semibold text-ink">{entry.newExpiryDate ?? 'Archived'}</b>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-ink-2">{entry.loggedByName}</td>
                          <td className="px-5 py-3 text-xs text-muted">{entry.notes}</td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
