import { Search, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { UserProfile } from '../types/tracker';

interface UserPickerModalProps {
  users: UserProfile[];
  onSelect: (userId: string) => void;
  onClose: () => void;
}

export function UserPickerModal({ users, onSelect, onClose }: UserPickerModalProps) {
  const [search, setSearch] = useState('');

  const filteredFseUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.region.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, search]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-picker-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="user-picker-title" className="text-base font-bold text-slate-900">
                Who are you?
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Select your name to view and edit your timers. You can switch anytime from the top
                bar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Field Service Engineers ({filteredFseUsers.length})
              </h3>
            </div>
            <div className="relative mb-2.5">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Search engineers"
                placeholder="Search your name or region..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
                className="min-h-[42px] w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-9 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {filteredFseUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onSelect(u.id)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition hover:bg-emerald-50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span className="truncate font-semibold text-slate-900">{u.name}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {u.region}
                  </span>
                </button>
              ))}
              {filteredFseUsers.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-slate-500">
                  No engineers match &ldquo;{search}&rdquo;.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to RRC Matrix
          </button>
        </div>
      </div>
    </div>
  );
}
