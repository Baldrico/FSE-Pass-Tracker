import { useState, type FormEvent } from 'react';
import { AlertTriangle, PlusCircle, Trash2, UserCheck, X } from 'lucide-react';
import { addDays, todayIso } from '../domain/statusEngine';
import {
  isAirsideCategory,
  type CreateTimerInput,
  type TimerCategory,
  type TimerMode,
  type TimerTemplate,
  type TrackerItemWithStatus,
  type UpdateTimerInput,
  type UserProfile,
} from '../types/tracker';

interface TimerFormModalProps {
  existingItem?: TrackerItemWithStatus | null;
  templates: TimerTemplate[];
  users: UserProfile[];
  activeUser?: UserProfile;
  defaultEngineerId: string;
  prefillAirportCode?: string | null;
  onClose: () => void;
  onCreate: (input: CreateTimerInput) => Promise<void>;
  onUpdate?: (id: string, input: UpdateTimerInput) => Promise<void>;
  onArchive?: (id: string) => Promise<void>;
}

export function TimerFormModal({
  existingItem,
  templates,
  users,
  activeUser,
  defaultEngineerId,
  prefillAirportCode,
  onClose,
  onCreate,
  onUpdate,
  onArchive,
}: TimerFormModalProps) {
  const today = todayIso();
  const isEdit = Boolean(existingItem);
  const fseUsers = users;
  const airportTemplates = templates.filter(
    (t) => t.category === 'Airport Pass' && Boolean(t.airportCode)
  );

  const initialTemplate = !isEdit && prefillAirportCode
    ? templates.find((t) => t.airportCode === prefillAirportCode)
    : undefined;

  const [title, setTitle] = useState(existingItem?.title ?? initialTemplate?.name ?? '');
  const [category, setCategory] = useState<TimerCategory>(
    existingItem?.category ?? initialTemplate?.category ?? 'Airport Pass'
  );
  const [airportCode, setAirportCode] = useState(
    existingItem?.airportCode ?? initialTemplate?.airportCode ?? ''
  );
  const [airportName, setAirportName] = useState(
    existingItem?.airportName ?? initialTemplate?.airportName ?? ''
  );
  const [engineerId, setEngineerId] = useState(existingItem?.engineerId ?? defaultEngineerId);
  const [mode, setMode] = useState<TimerMode>(
    existingItem?.mode ?? initialTemplate?.mode ?? 'Inactivity'
  );
  const [intervalDays, setIntervalDays] = useState<number>(
    existingItem?.intervalDays ?? initialTemplate?.defaultIntervalDays ?? 60
  );
  const [warningDays, setWarningDays] = useState<number>(
    existingItem?.warningDays ?? initialTemplate?.defaultWarningDays ?? 21
  );
  const [lastActivityDate, setLastActivityDate] = useState(
    existingItem?.lastActivityDate ?? today
  );
  const [expiryDate, setExpiryDate] = useState(
    existingItem?.expiryDate ?? addDays(today, initialTemplate?.defaultIntervalDays ?? 365)
  );
  const [issueDate, setIssueDate] = useState(today);
  const [notes, setNotes] = useState(existingItem?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buildDefaultAirsideTitle = (cat: TimerCategory, code: string, name: string): string => {
    if (!code) {
      if (cat === 'Airside Driving Permit') return 'Airside Driving Permit';
      if (cat === 'Airside Van Pass') return 'Airside Van Pass';
      return '';
    }
    const label = name ? `${name} (${code})` : code;
    if (cat === 'Airside Driving Permit') return `${label} Airside Driving Permit`;
    if (cat === 'Airside Van Pass') return `${label} Airside Van Pass`;
    return `${label} Airside Pass`;
  };

  const handleCategoryChange = (nextCategory: TimerCategory) => {
    setCategory(nextCategory);
    if (isEdit) return;
    if (nextCategory === 'Airside Driving Permit') {
      setMode('FixedExpiry');
      setIntervalDays(1095);
      setWarningDays(60);
      setExpiryDate(addDays(issueDate || today, 1095));
      setTitle(buildDefaultAirsideTitle(nextCategory, airportCode, airportName));
    } else if (nextCategory === 'Airside Van Pass') {
      setMode('FixedExpiry');
      setIntervalDays(365);
      setWarningDays(30);
      setExpiryDate(addDays(issueDate || today, 365));
      setTitle(buildDefaultAirsideTitle(nextCategory, airportCode, airportName));
    } else if (nextCategory === 'Airport Pass') {
      const tpl = airportTemplates.find((t) => t.airportCode === airportCode);
      setMode('Inactivity');
      setIntervalDays(tpl?.defaultIntervalDays ?? 60);
      setWarningDays(tpl?.defaultWarningDays ?? 21);
      if (airportCode) {
        setTitle(buildDefaultAirsideTitle(nextCategory, airportCode, airportName));
      }
    }
  };

  const handleAirportPick = (code: string) => {
    const tpl = airportTemplates.find((t) => t.airportCode === code);
    setAirportCode(code);
    setAirportName(tpl?.airportName ?? '');
    if (!isEdit && tpl) {
      setTitle(buildDefaultAirsideTitle(category, tpl.airportCode ?? code, tpl.airportName ?? ''));
      if (category === 'Airport Pass') {
        setIntervalDays(tpl.defaultIntervalDays);
        setWarningDays(tpl.defaultWarningDays);
      }
    }
  };

  const handleIssueDateChange = (nextIssue: string) => {
    setIssueDate(nextIssue);
    if (nextIssue && intervalDays > 0) {
      setExpiryDate(addDays(nextIssue, intervalDays));
    }
  };

  const applyTemplate = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    setCategory(tpl.category);
    if (tpl.airportCode) {
      setAirportCode(tpl.airportCode);
      setAirportName(tpl.airportName ?? '');
      setTitle(tpl.name);
    } else if (isAirsideCategory(tpl.category) && airportCode) {
      setTitle(buildDefaultAirsideTitle(tpl.category, airportCode, airportName));
    } else {
      setAirportCode('');
      setAirportName('');
      setTitle(tpl.name);
    }
    setMode(tpl.mode);
    setIntervalDays(tpl.defaultIntervalDays);
    setWarningDays(tpl.defaultWarningDays);
    if (tpl.mode === 'FixedExpiry') {
      const baseDate = isAirsideCategory(tpl.category) ? issueDate || today : today;
      setExpiryDate(addDays(baseDate, tpl.defaultIntervalDays));
    } else {
      setLastActivityDate(today);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const airside = isAirsideCategory(category);
      const payload = {
        title: title.trim(),
        category,
        airportCode: airside && airportCode.trim() ? airportCode.trim().toUpperCase() : null,
        airportName: airside && airportName.trim() ? airportName.trim() : null,
        engineerId,
        mode,
        intervalDays: intervalDays > 0 ? Number(intervalDays) : null,
        warningDays: Number(warningDays),
        lastActivityDate:
          mode === 'Inactivity'
            ? lastActivityDate || null
            : !isEdit && (category === 'Airside Driving Permit' || category === 'Airside Van Pass')
              ? issueDate || null
              : lastActivityDate || null,
        expiryDate: mode === 'FixedExpiry' ? expiryDate : undefined,
        notes: notes.trim(),
      };

      if (isEdit && existingItem && onUpdate) {
        await onUpdate(existingItem.id, payload);
      } else {
        await onCreate(payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save timer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchive = async () => {
    if (!existingItem || !onArchive) return;
    setError(null);
    setSubmitting(true);
    try {
      await onArchive(existingItem.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive timer.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedEngineer = fseUsers.find((u) => u.id === engineerId);
  const actingOnBehalf = Boolean(activeUser && selectedEngineer && activeUser.id !== selectedEngineer.id);
  const isReassigning = Boolean(isEdit && existingItem && engineerId !== existingItem.engineerId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="timer-form-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-emerald-600" />
            <h2 id="timer-form-modal-title" className="text-base font-bold text-slate-900">
              {isEdit ? 'Edit Timer' : 'Add Timer / Airport Pass'}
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
          {selectedEngineer && (
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs ${
                isReassigning
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : actingOnBehalf
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                {isReassigning ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                ) : (
                  <UserCheck className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {isReassigning && existingItem
                    ? `Reassigning timer from ${existingItem.engineerName} to ${selectedEngineer.name}`
                    : `Timer for: ${selectedEngineer.name} (${selectedEngineer.region})`}
                </span>
              </div>
              {actingOnBehalf && activeUser && (
                <p className="mt-0.5 opacity-85">
                  Editing as {activeUser.name}
                </p>
              )}
            </div>
          )}

          {!isEdit && (
            <div>
              <label htmlFor="template-pick" className="block text-sm font-medium text-slate-700">
                Quick-Fill from Template
              </label>
              <select
                id="template-pick"
                defaultValue={initialTemplate?.id ?? ''}
                onChange={(e) => applyTemplate(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="">-- Choose an Airport or Compliance Template --</option>
                <optgroup label="UK Airports (Inactivity Passes)">
                  {templates
                    .filter((t) => t.category === 'Airport Pass')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.airportCode} — {t.airportName} ({t.defaultIntervalDays}d window)
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Airside Permits & Security Clearance">
                  {templates
                    .filter(
                      (t) =>
                        t.category === 'Airside Driving Permit' ||
                        t.category === 'Airside Van Pass' ||
                        t.category === 'Security Clearance'
                    )
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.defaultIntervalDays}d / {t.defaultWarningDays}d warn)
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Vehicle & Fleet">
                  {templates
                    .filter((t) => t.category === 'Vehicle')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.defaultIntervalDays}d / {t.defaultWarningDays}d warn)
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Health, Safety & Training">
                  {templates
                    .filter((t) => t.category === 'Training')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.defaultIntervalDays}d / {t.defaultWarningDays}d warn)
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Tools, Calibration & Van Kit">
                  {templates
                    .filter((t) => t.category === 'Tools & Calibration')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.defaultIntervalDays}d / {t.defaultWarningDays}d warn)
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="timer-title" className="block text-sm font-medium text-slate-700">
                Title
              </label>
              <input
                id="timer-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. London Gatwick (LGW) Airside Pass"
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="timer-engineer" className="block text-sm font-medium text-slate-700">
                Field Service Engineer
              </label>
              <select
                id="timer-engineer"
                value={engineerId}
                onChange={(e) => setEngineerId(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {fseUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.region})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="timer-category" className="block text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                id="timer-category"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as TimerCategory)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="Airport Pass">Airport Pass</option>
                <option value="Airside Driving Permit">Airside Driving Permit (3-Year)</option>
                <option value="Airside Van Pass">Airside Van Pass (1-Year)</option>
                <option value="Security Clearance">Security Clearance</option>
                <option value="Vehicle">Vehicle</option>
                <option value="Training">Training</option>
                <option value="Tools & Calibration">Tools &amp; Calibration</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {isAirsideCategory(category) && (
              <>
                <div className="sm:col-span-2">
                  <label htmlFor="timer-airport-select" className="block text-sm font-medium text-slate-700">
                    Airport / Site
                  </label>
                  <select
                    id="timer-airport-select"
                    value={airportTemplates.some((t) => t.airportCode === airportCode) ? airportCode : ''}
                    onChange={(e) => {
                      if (e.target.value) handleAirportPick(e.target.value);
                    }}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">-- Select airport or enter code below --</option>
                    {airportTemplates.map((t) => (
                      <option key={t.airportCode} value={t.airportCode!}>
                        {t.airportCode} — {t.airportName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="timer-airport-code" className="block text-sm font-medium text-slate-700">
                    Airport Code
                  </label>
                  <input
                    id="timer-airport-code"
                    type="text"
                    maxLength={4}
                    required={category !== 'Airport Pass'}
                    value={airportCode}
                    onChange={(e) => setAirportCode(e.target.value.toUpperCase())}
                    placeholder="LHR"
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="timer-airport-name" className="block text-sm font-medium text-slate-700">
                    Airport Name
                  </label>
                  <input
                    id="timer-airport-name"
                    type="text"
                    value={airportName}
                    onChange={(e) => setAirportName(e.target.value)}
                    placeholder="Heathrow"
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="timer-mode" className="block text-sm font-medium text-slate-700">
                Tracking Mode
              </label>
              <select
                id="timer-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as TimerMode)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="Inactivity">Inactivity (Airside Swipe)</option>
                <option value="FixedExpiry">Fixed Expiry (Renewal Date)</option>
              </select>
            </div>

            <div>
              <label htmlFor="timer-interval" className="block text-sm font-medium text-slate-700">
                {mode === 'Inactivity' ? 'Inactivity Window (days)' : 'Renewal Interval (days)'}
              </label>
              <input
                id="timer-interval"
                type="number"
                min={1}
                required={mode === 'Inactivity'}
                value={intervalDays}
                onChange={(e) => setIntervalDays(Number(e.target.value))}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="timer-warning" className="block text-sm font-medium text-slate-700">
                Yellow Warning (days)
              </label>
              <input
                id="timer-warning"
                type="number"
                min={0}
                required
                value={warningDays}
                onChange={(e) => setWarningDays(Number(e.target.value))}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {mode === 'Inactivity' ? (
              <div>
                <label htmlFor="timer-last-activity" className="block text-sm font-medium text-slate-700">
                  Last Airside Swipe
                </label>
                <input
                  id="timer-last-activity"
                  type="date"
                  required
                  value={lastActivityDate}
                  onChange={(e) => setLastActivityDate(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            ) : (
              <>
                {!isEdit &&
                  (category === 'Airside Driving Permit' || category === 'Airside Van Pass') && (
                    <div>
                      <label htmlFor="timer-issue-date" className="block text-sm font-medium text-slate-700">
                        Pass Issue Date
                      </label>
                      <input
                        id="timer-issue-date"
                        type="date"
                        value={issueDate}
                        onChange={(e) => handleIssueDateChange(e.target.value)}
                        className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  )}
                <div>
                  <label htmlFor="timer-expiry" className="block text-sm font-medium text-slate-700">
                    Expiry Date
                  </label>
                  <input
                    id="timer-expiry"
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label htmlFor="timer-notes" className="block text-sm font-medium text-slate-700">
                Notes
              </label>
              <textarea
                id="timer-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {isEdit && onArchive ? (
              <button
                type="button"
                onClick={handleArchive}
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" />
                Archive
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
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
                className="min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Timer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
