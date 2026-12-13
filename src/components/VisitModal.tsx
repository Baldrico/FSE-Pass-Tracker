/**
 * Modal dialog for logging an airside visit, including backdating. Used for every visit,
 * including visits on a Parked airport pass (which reactivates it).
 */
import { useState, type FormEvent } from 'react';
import { CalendarCheck, UserCheck, X } from 'lucide-react';
import { addDays, todayIso } from '../domain/statusEngine';
import type { LogVisitInput, TrackerItemWithStatus } from '../types/tracker';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface VisitModalProps {
  item: TrackerItemWithStatus;
  onClose: () => void;
  onSubmit: (input: LogVisitInput) => Promise<void>;
}

export function VisitModal({ item, onClose, onSubmit }: VisitModalProps) {
  useEscapeKey(onClose);
  const isParked = item.status === 'Parked';
  const today = todayIso();
  const firstName = item.engineerName.split(' ')[0] || item.engineerName;

  const [activityDate, setActivityDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [confirmBackdate, setConfirmBackdate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Visits older than two weeks are easy to mistype, so they need a second press to save. */
  const isOldVisit = activityDate < addDays(today, -14);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isOldVisit && !confirmBackdate) {
      setConfirmBackdate(true);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        activityDate,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log visit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visit-modal-title"
    >
      <div className="w-full max-w-md rounded-xl bg-surface shadow-2xl ring-1 ring-line">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-emerald-600" />
            <h2 id="visit-modal-title" className="text-base font-bold text-ink">
              Log Airside Visit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-2">
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Engineer: {item.engineerName}</span>
            </div>
            <p className="mt-1 font-semibold text-ink">{item.title}</p>
            <p className="mt-0.5 text-xs text-muted">Window: {item.intervalDays}d</p>
            {isParked && (
              <p className="mt-1 text-xs font-semibold text-rose-700">
                This pass is Parked. Saving a visit reactivates it.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="visit-date" className="block text-sm font-medium text-ink-2">
              Airside Visit Date
            </label>
            <input
              id="visit-date"
              type="date"
              required
              max={today}
              value={activityDate}
              onChange={(e) => {
                setConfirmBackdate(false);
                setActivityDate(e.target.value);
              }}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <p className="mt-1 text-xs text-muted">
              Today or earlier. Recording an older historical visit will not shorten your current
              expiry date.
            </p>
          </div>

          <div>
            <label htmlFor="visit-notes" className="block text-sm font-medium text-ink-2">
              Notes (optional)
            </label>
            <textarea
              id="visit-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Routine callout at Terminal 5"
              className="mt-1 block w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          {confirmBackdate && (
            <div
              role="alert"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              This visit is more than 14 days ago. Check the date, then press the button again to confirm.
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink-2 hover:bg-sunken"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : confirmBackdate
                  ? 'Confirm older visit date'
                  : `Save Visit for ${firstName}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
