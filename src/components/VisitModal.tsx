/**
 * Modal dialog for logging an airside swipe (including backdating) or confirming
 * an airport Pass Department unpark on a Parked inactivity timer.
 */
import { useState, type FormEvent } from 'react';
import { AlertTriangle, CalendarCheck, UserCheck, X } from 'lucide-react';
import { addDays, todayIso } from '../domain/statusEngine';
import type { LogVisitInput, TrackerItemWithStatus } from '../types/tracker';

interface VisitModalProps {
  item: TrackerItemWithStatus;
  onClose: () => void;
  onSubmit: (input: LogVisitInput) => Promise<void>;
}

export function VisitModal({ item, onClose, onSubmit }: VisitModalProps) {
  const isParked = item.status === 'Parked';
  const today = todayIso();
  const firstName = item.engineerName.split(' ')[0] || item.engineerName;

  const [activityDate, setActivityDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [unparkConfirmed, setUnparkConfirmed] = useState(false);
  const [confirmBackdate, setConfirmBackdate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Visits older than two weeks are easy to mistype, so they need a second press to save. */
  const isOldVisit = !isParked && activityDate < addDays(today, -14);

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
        isUnpark: isParked,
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
      <div className="w-full max-w-md rounded-xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            {isParked ? (
              <AlertTriangle className="h-5 w-5 text-rose-600" />
            ) : (
              <CalendarCheck className="h-5 w-5 text-emerald-600" />
            )}
            <h2 id="visit-modal-title" className="text-base font-bold text-slate-900">
              {isParked ? 'Log Unpark Visit' : 'Backdate / Log Airside Visit'}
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
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Engineer: {item.engineerName}</span>
            </div>
            <p className="mt-1 font-semibold text-slate-900">{item.title}</p>
            <p className="mt-0.5 text-xs text-slate-600">Window: {item.intervalDays}d</p>
          </div>

          {isParked && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
              <p className="font-semibold">Pass is currently Parked</p>
              <p className="mt-1">
                Parked airport passes must be unparked externally via the Pass Department for a
                specific visit day and physically swiped airside on site.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="visit-date" className="block text-sm font-medium text-slate-700">
              {isParked ? 'Unpark Airside Swipe Date' : 'Airside Visit Date'}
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
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <p className="mt-1 text-xs text-slate-500">
              Today or earlier. Recording an older historical visit will not shorten your current
              expiry date.
            </p>
          </div>

          <div>
            <label htmlFor="visit-notes" className="block text-sm font-medium text-slate-700">
              Notes (optional)
            </label>
            <textarea
              id="visit-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isParked
                  ? 'e.g. Unparked via Pass Dept, swiped at Terminal 2 airside gate'
                  : 'e.g. Routine callout at Terminal 5'
              }
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          {isParked && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={unparkConfirmed}
                onChange={(e) => setUnparkConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                Pass Dept arranged the airport unpark and pass was swiped airside on this date
              </span>
            </label>
          )}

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
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (isParked && !unparkConfirmed)}
              className="min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : isParked
                  ? `Confirm Unpark for ${firstName}`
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
