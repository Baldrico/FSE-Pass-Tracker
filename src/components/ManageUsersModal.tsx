import { Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CreateUserInput,
  TrackerItemWithStatus,
  UserProfile,
  UserRole,
} from '../types/tracker';

interface ManageUsersModalProps {
  users: UserProfile[];
  timers: TrackerItemWithStatus[];
  existingRegions: string[];
  onClose: () => void;
  onCreate: (input: CreateUserInput) => Promise<void>;
  onDelete: (user: UserProfile) => Promise<void>;
}

type ModalTab = 'add' | 'delete';

export function ManageUsersModal({
  users,
  timers,
  existingRegions,
  onClose,
  onCreate,
  onDelete,
}: ManageUsersModalProps) {
  const [tab, setTab] = useState<ModalTab>('add');

  // Add user state
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('FSE');
  const [region, setRegion] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Delete users state
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const timerCountByUser = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of timers) {
      counts.set(t.engineerId, (counts.get(t.engineerId) ?? 0) + 1);
    }
    return counts;
  }, [timers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => (roleFilter === 'All' ? true : u.role === roleFilter))
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.region.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'RRC' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [users, roleFilter, search]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        role,
        region: role === 'RRC' ? '' : region.trim(),
        email: email.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (target: UserProfile) => {
    setError(null);
    setDeletingId(target.id);
    try {
      await onDelete(target);
      setConfirmingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-users-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 id="manage-users-modal-title" className="text-base font-bold text-slate-900">
                Manage Users
              </h2>
              <p className="text-xs text-slate-500">Add or remove FSE &amp; RRC team members</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-slate-100 bg-slate-50 px-5 py-2">
          <button
            type="button"
            onClick={() => {
              setTab('add');
              setError(null);
            }}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              tab === 'add'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>Add User</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('delete');
              setError(null);
            }}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              tab === 'delete'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete Users ({users.length})</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {tab === 'add' ? (
          <form onSubmit={handleAddSubmit} className="space-y-4 overflow-y-auto px-5 py-4">
            <div>
              <label htmlFor="new-user-name" className="block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="new-user-name"
                type="text"
                required
                placeholder="Name Surname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 block w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className={role === 'FSE' ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : ''}>
              <div>
                <label
                  htmlFor="new-user-role"
                  className="block text-sm font-medium text-slate-700"
                >
                  Role
                </label>
                <select
                  id="new-user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="mt-1 block w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  <option value="FSE">FSE (Field Engineer)</option>
                  <option value="RRC">RRC (Coordinator)</option>
                </select>
              </div>

              {role === 'FSE' && (
                <div>
                  <label
                    htmlFor="new-user-region"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Region
                  </label>
                  <input
                    id="new-user-region"
                    type="text"
                    required
                    list="existing-regions-list"
                    placeholder="e.g. South East"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="mt-1 block w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <datalist id="existing-regions-list">
                    {existingRegions.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="new-user-email" className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                id="new-user-email"
                type="email"
                required
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  aria-label="Filter users"
                  placeholder="Search name, region, or email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'All' | UserRole)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="All">All Roles</option>
                <option value="RRC">RRC Only</option>
                <option value="FSE">FSE Only</option>
              </select>
            </div>

            <p className="mb-2 text-xs text-slate-500">
              Deleting a user archives their active timers while preserving Activity Log history.
            </p>

            <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {filteredUsers.map((u) => {
                const count = timerCountByUser.get(u.id) ?? 0;
                const isConfirming = confirmingId === u.id;
                const isDeleting = deletingId === u.id;
                return (
                  <li
                    key={u.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            u.role === 'RRC'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {u.role}
                        </span>
                        <span className="truncate font-semibold text-slate-900">{u.name}</span>
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {u.role === 'FSE' && u.region ? `${u.region} · ` : ''}
                        {u.email}
                        {count > 0 ? ` · ${count} timer${count === 1 ? '' : 's'}` : ''}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleConfirmDelete(u)}
                            className="min-h-[34px] rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmingId(null)}
                            className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={users.length <= 1}
                          onClick={() => setConfirmingId(u.id)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
              {filteredUsers.length === 0 && (
                <li className="px-4 py-6 text-center text-xs text-slate-500">
                  No matching users found.
                </li>
              )}
            </ul>

            <div className="mt-3 flex justify-end border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
