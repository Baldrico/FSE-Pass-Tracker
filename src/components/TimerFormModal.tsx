import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, ChevronDown, PlusCircle, Trash2, UserCheck, X } from 'lucide-react';
import { CATEGORY_OPTIONS, getCategoryIcon } from './CategoryIcon';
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
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplate?.id ?? '');
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!categoryMenuOpen && !templateMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (categoryMenuOpen && categoryMenuRef.current && !categoryMenuRef.current.contains(target)) {
        setCategoryMenuOpen(false);
      }
      if (templateMenuOpen && templateMenuRef.current && !templateMenuRef.current.contains(target)) {
        setTemplateMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCategoryMenuOpen(false);
        setTemplateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [categoryMenuOpen, templateMenuOpen]);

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
            <div ref={templateMenuRef} className="relative">
              <label
                id="template-pick-label"
                htmlFor="template-pick"
                className="block text-sm font-medium text-slate-700"
              >
                Quick-Fill from Template
              </label>
              {(() => {
                const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;
                const SelectedTplIcon = selectedTemplate
                  ? getCategoryIcon(selectedTemplate.category)
                  : null;
                const templateGroups: Array<{
                  label: string;
                  iconCategory: TimerCategory;
                  items: TimerTemplate[];
                }> = [
                  {
                    label: 'UK Airports (Inactivity Passes)',
                    iconCategory: 'Airport Pass',
                    items: templates.filter((t) => t.category === 'Airport Pass'),
                  },
                  {
                    label: 'Airside Permits & Security Clearance',
                    iconCategory: 'Security Clearance',
                    items: templates.filter(
                      (t) =>
                        t.category === 'Airside Driving Permit' ||
                        t.category === 'Airside Van Pass' ||
                        t.category === 'Security Clearance'
                    ),
                  },
                  {
                    label: 'Vehicle & Fleet',
                    iconCategory: 'Vehicle',
                    items: templates.filter((t) => t.category === 'Vehicle'),
                  },
                  {
                    label: 'Health, Safety & Training',
                    iconCategory: 'Training',
                    items: templates.filter((t) => t.category === 'Training'),
                  },
                  {
                    label: 'Tools, Calibration & Van Kit',
                    iconCategory: 'Tools & Calibration',
                    items: templates.filter((t) => t.category === 'Tools & Calibration'),
                  },
                ];

                return (
                  <>
                    <button
                      id="template-pick"
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={templateMenuOpen}
                      aria-labelledby="template-pick-label template-pick"
                      onClick={() => setTemplateMenuOpen((open) => !open)}
                      className="mt-1 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {SelectedTplIcon && (
                          <SelectedTplIcon
                            className="h-4 w-4 shrink-0 text-slate-600"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">
                          {selectedTemplate
                            ? selectedTemplate.airportCode
                              ? `${selectedTemplate.airportCode} — ${selectedTemplate.airportName} (${selectedTemplate.defaultIntervalDays}d window)`
                              : `${selectedTemplate.name} (${selectedTemplate.defaultIntervalDays}d / ${selectedTemplate.defaultWarningDays}d warn)`
                            : '-- Choose an Airport or Compliance Template --'}
                        </span>
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                          templateMenuOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {templateMenuOpen && (
                      <div
                        role="listbox"
                        aria-labelledby="template-pick-label"
                        className="absolute right-0 left-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg ring-1 ring-slate-900/5"
                      >
                        {templateGroups
                          .filter((g) => g.items.length > 0)
                          .map((group) => {
                            const GroupIcon = getCategoryIcon(group.iconCategory);
                            return (
                              <div key={group.label} className="py-1 first:pt-0">
                                <div className="sticky top-0 flex items-center gap-1.5 border-y border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                                  <GroupIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{group.label}</span>
                                </div>
                                <ul>
                                  {group.items.map((t) => {
                                    const ItemIcon = getCategoryIcon(t.category);
                                    const isSelected = t.id === selectedTemplateId;
                                    const optionLabel = t.airportCode
                                      ? `${t.airportCode} — ${t.airportName} (${t.defaultIntervalDays}d window)`
                                      : `${t.name} (${t.defaultIntervalDays}d / ${t.defaultWarningDays}d warn)`;
                                    return (
                                      <li key={t.id} role="option" aria-selected={isSelected}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedTemplateId(t.id);
                                            applyTemplate(t.id);
                                            setTemplateMenuOpen(false);
                                          }}
                                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition ${
                                            isSelected
                                              ? 'bg-emerald-50 font-semibold text-emerald-900'
                                              : 'text-slate-700 hover:bg-slate-100'
                                          }`}
                                        >
                                          <span className="flex min-w-0 items-center gap-2.5">
                                            <ItemIcon
                                              className={`h-4 w-4 shrink-0 ${
                                                isSelected ? 'text-emerald-700' : 'text-slate-500'
                                              }`}
                                              aria-hidden="true"
                                            />
                                            <span className="truncate">{optionLabel}</span>
                                          </span>
                                          {isSelected && (
                                            <Check
                                              className="h-4 w-4 shrink-0 text-emerald-700"
                                              aria-hidden="true"
                                            />
                                          )}
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </>
                );
              })()}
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

            <div ref={categoryMenuRef} className="relative">
              <label
                id="timer-category-label"
                htmlFor="timer-category"
                className="block text-sm font-medium text-slate-700"
              >
                Category
              </label>
              {(() => {
                const SelectedIcon = getCategoryIcon(category);
                const selectedOption =
                  CATEGORY_OPTIONS.find((opt) => opt.value === category) ?? CATEGORY_OPTIONS[0];
                return (
                  <button
                    id="timer-category"
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={categoryMenuOpen}
                    aria-labelledby="timer-category-label timer-category"
                    onClick={() => setCategoryMenuOpen((open) => !open)}
                    className="mt-1 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <SelectedIcon className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
                      <span className="truncate">{selectedOption.label}</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                        categoryMenuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })()}
              {categoryMenuOpen && (
                <ul
                  role="listbox"
                  aria-labelledby="timer-category-label"
                  className="absolute right-0 left-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg ring-1 ring-slate-900/5"
                >
                  {CATEGORY_OPTIONS.map((opt) => {
                    const OptionIcon = getCategoryIcon(opt.value);
                    const isSelected = opt.value === category;
                    return (
                      <li key={opt.value} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          onClick={() => {
                            handleCategoryChange(opt.value);
                            setCategoryMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition ${
                            isSelected
                              ? 'bg-emerald-50 font-semibold text-emerald-900'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <OptionIcon
                              className={`h-4 w-4 shrink-0 ${
                                isSelected ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{opt.label}</span>
                          </span>
                          {isSelected && (
                            <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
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
