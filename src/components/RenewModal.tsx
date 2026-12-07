import { useState, type FormEvent } from 'react';
import { RefreshCw, UserCheck, X } from 'lucide-react';
import { addDays, todayIso } from '../domain/statusEngine';
import type { RenewTimerInput, TrackerItemWithStatus, UserProfile } from '../types/tracker';

interface RenewModalProps {
  item: TrackerItemWithStatus;
  activeUser?: UserProfile;
  onClose: () => void;
  onSubmit: (input: RenewTimerInput) => Promise<void>;
}

export function RenewModal({ item, activeUser, onClose, onSubmit }: RenewModalProps) {
  const today = todayIso();
  const defaultNewExpiry = addDays(today, item.intervalDays ?? 365);
  const firstName = item.engineerName.split(' ')[0] || item.engineerName;
  const actingOnBehalf = Boolean(activeUser && activeUser.id !== item.engineerId);

  const [completionDate, setCompletionDate] = useState(today);
  const [newExpiryDate, setNewExpiryDate] = useState(defaultNewExpiry);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        newExpiryDate,
        completionDate,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to renew timer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="renew-modal-title"
    >
      <div className="w-full max-w-md rounded-xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 text-blue-600" />
            <h2 id="renew-modal-title" className="text-base font-bold text-slate-900">
              Renew Compliance Timer
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div
            className={`rounded-lg border p-3 text-sm ${
              actingOnBehalf
                ? 'border-indigo-200 bg-indigo-50'
                : 'border-emerald-200 bg-emerald-50'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Engineer: {item.engineerName}</span>
            </div>
            <p className="mt-1 font-semibold text-slate-900">{item.title}</p>
            <p className="mt-0.5 text-xs text-slate-600">
              Current expiry: {item.effectiveExpiryDate}
              {actingOnBehalf && activeUser
                ? ` · Logged by ${activeUser.name} (${activeUser.role})`
                : ''}
            </p>
          </div>

          <div>
            <label htmlFor="renew-completion" className="block text-sm font-medium text-slate-700">
              Renewal / Completion Date
            </label>
            <input
              id="renew-completion"
              type="date"
              required
              max={today}
              value={completionDate}
              onChange={(e) => setCompletionDate(e.target.value)}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div>
            <label htmlFor="renew-expiry" className="block text-sm font-medium text-slate-700">
              New Expiry Date
            </label>
            <input
              id="renew-expiry"
              type="date"
              required
              value={newExpiryDate}
              onChange={(e) => setNewExpiryDate(e.target.value)}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div>
            <label htmlFor="renew-notes" className="block text-sm font-medium text-slate-700">
              Notes (optional)
            </label>
            <textarea
              id="renew-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Passed annual MOT, certificate uploaded"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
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
              className="min-h-[44px] rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : `Save Renewal for ${firstName}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
