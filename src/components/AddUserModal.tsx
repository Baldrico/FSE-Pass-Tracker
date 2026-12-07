import { UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import type { CreateUserInput, UserRole } from '../types/tracker';

interface AddUserModalProps {
  existingRegions: string[];
  onClose: () => void;
  onSubmit: (input: CreateUserInput) => Promise<void>;
}

export function AddUserModal({ existingRegions, onClose, onSubmit }: AddUserModalProps) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('FSE');
  const [region, setRegion] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        role,
        region: region.trim(),
        email: email.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add user.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-user-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 id="add-user-modal-title" className="text-base font-bold text-slate-900">
                Add Team Member
              </h2>
              <p className="text-xs text-slate-500">Add a new FSE or RRC user to this POC</p>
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

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div>
            <label htmlFor="new-user-name" className="block text-sm font-medium text-slate-700">
              Full Name
            </label>
            <input
              id="new-user-name"
              type="text"
              required
              placeholder="e.g. Matt Thomson"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-user-role" className="block text-sm font-medium text-slate-700">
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

            <div>
              <label htmlFor="new-user-region" className="block text-sm font-medium text-slate-700">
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
          </div>

          <div>
            <label htmlFor="new-user-email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="new-user-email"
              type="email"
              required
              placeholder="name@fieldops.uk"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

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
              {submitting ? 'Adding...' : 'Add User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
