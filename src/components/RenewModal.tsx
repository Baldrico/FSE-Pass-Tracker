/**
 * Modal dialog for renewing a FixedExpiry compliance timer with a new completion
 * date and next expiry date.
 */
import { useState, type FormEvent } from 'react';
import { RefreshCw, UserCheck, X } from 'lucide-react';
import { addDays, isValidIsoDate, todayIso } from '../domain/statusEngine';
import type { RenewTimerInput, TrackerItemWithStatus } from '../types/tracker';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface RenewModalProps {
  item: TrackerItemWithStatus;
  onClose: () => void;
  onSubmit: (input: RenewTimerInput) => Promise<void>;
}

export function RenewModal({ item, onClose, onSubmit }: RenewModalProps) {
  useEscapeKey(onClose);
  const today = todayIso();
  const intervalDays = item.intervalDays ?? 365;
  const defaultNewExpiry = addDays(today, intervalDays);
  const firstName = item.engineerName.split(' ')[0] || item.engineerName;

  const [completionDate, setCompletionDate] = useState(today);
  const [newExpiryDate, setNewExpiryDate] = useState(defaultNewExpiry);
  const [expiryManuallyEdited, setExpiryManuallyEdited] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A renewal that moves the expiry earlier needs a second press, so a typo can't shorten a timer silently. */
  const [confirmShorter, setConfirmShorter] = useState(false);

  const shortensExpiry =
    isValidIsoDate(newExpiryDate) && newExpiryDate < item.effectiveExpiryDate;

  const handleCompletionDateChange = (nextCompletion: string) => {
    setCompletionDate(nextCompletion);
    if (!expiryManuallyEdited && isValidIsoDate(nextCompletion)) {
      setNewExpiryDate(addDays(nextCompletion, intervalDays));
    }
  };

  const minExpiryDate = isValidIsoDate(completionDate) ? addDays(completionDate, 1) : undefined;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (shortensExpiry && !confirmShorter) {
      setConfirmShorter(true);
      return;
    }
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
      <div className="w-full max-w-md rounded-xl bg-surface shadow-2xl ring-1 ring-line">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 text-blue-600" />
            <h2 id="renew-modal-title" className="text-base font-bold text-ink">
              Renew Compliance Timer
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
            <p className="mt-0.5 text-xs text-muted">
              Current expiry: {item.effectiveExpiryDate}
            </p>
          </div>

          <div>
            <label htmlFor="renew-completion" className="block text-sm font-medium text-ink-2">
              Renewal / Completion Date
            </label>
            <input
              id="renew-completion"
              type="date"
              required
              max={today}
              value={completionDate}
              onChange={(e) => handleCompletionDateChange(e.target.value)}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div>
            <label htmlFor="renew-expiry" className="block text-sm font-medium text-ink-2">
              New Expiry Date
            </label>
            <input
              id="renew-expiry"
              type="date"
              required
              min={minExpiryDate}
              value={newExpiryDate}
              onChange={(e) => {
                setExpiryManuallyEdited(true);
                setConfirmShorter(false);
                setNewExpiryDate(e.target.value);
              }}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div>
            <label htmlFor="renew-notes" className="block text-sm font-medium text-ink-2">
              Notes (optional)
            </label>
            <textarea
              id="renew-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Passed annual MOT, certificate uploaded"
              className="mt-1 block w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <p className="text-xs text-muted" aria-live="polite">
            Expiry will change from <b>{item.effectiveExpiryDate}</b> to <b>{newExpiryDate}</b>
            {shortensExpiry && ' (earlier than the current expiry)'}.
          </p>

          {confirmShorter && (
            <div
              role="alert"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              This new expiry is earlier than the current one. Press the button again to confirm.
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
              className={`min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                confirmShorter ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {submitting
                ? 'Saving...'
                : confirmShorter
                  ? 'Confirm shorter expiry'
                  : `Save Renewal for ${firstName}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
