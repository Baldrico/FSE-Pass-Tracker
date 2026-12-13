/**
 * Modal for managing compliance and airport pass templates. Admins can add compliance templates,
 * edit names, descriptions and default intervals, and archive or restore templates. Changes apply to
 * new passes only; existing passes keep their own dates.
 */
import { Archive, ArchiveRestore, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import {
  isAirsideCategory,
  TIMER_CATEGORIES,
  TIMER_MODES,
  type CreateTemplateInput,
  type TimerCategory,
  type TimerMode,
  type TimerTemplate,
  type UpdateTemplateInput,
} from '../types/tracker';

interface ManageTemplatesModalProps {
  templates: TimerTemplate[];
  onClose: () => void;
  onCreate: (input: CreateTemplateInput) => Promise<void>;
  onUpdate: (target: TimerTemplate, input: UpdateTemplateInput) => Promise<void>;
}

/** Compliance categories a new template can use. Airside passes are set up per airport instead. */
const COMPLIANCE_CATEGORIES = TIMER_CATEGORIES.filter(
  (c) => c !== 'Airport Pass' && !isAirsideCategory(c)
) as TimerCategory[];

const INPUT_CLASS =
  'mt-1 block min-h-[40px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none';

const BTN_SMALL =
  'inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50';

interface EditDraft {
  name: string;
  description: string;
  defaultIntervalDays: string;
  defaultWarningDays: string;
}

export function ManageTemplatesModal({ templates, onClose, onCreate, onUpdate }: ManageTemplatesModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<TimerCategory>(COMPLIANCE_CATEGORIES[0]);
  const [mode, setMode] = useState<TimerMode>('FixedExpiry');
  const [interval, setInterval] = useState('365');
  const [warning, setWarning] = useState('30');
  const [description, setDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        category,
        mode,
        defaultIntervalDays: Number(interval),
        defaultWarningDays: Number(warning),
        description: description.trim(),
      });
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add template.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (t: TimerTemplate) => {
    setError(null);
    setEditingId(t.id);
    setDraft({
      name: t.name,
      description: t.description,
      defaultIntervalDays: String(t.defaultIntervalDays),
      defaultWarningDays: String(t.defaultWarningDays),
    });
  };

  const saveEdit = async (t: TimerTemplate) => {
    if (!draft) return;
    setError(null);
    try {
      await onUpdate(t, {
        name: draft.name.trim(),
        description: draft.description.trim(),
        defaultIntervalDays: Number(draft.defaultIntervalDays),
        defaultWarningDays: Number(draft.defaultWarningDays),
      });
      setEditingId(null);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template.');
    }
  };

  const toggleArchived = async (t: TimerTemplate) => {
    setError(null);
    try {
      await onUpdate(t, { isArchived: !t.isArchived });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change template.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="templates-title">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 id="templates-title" className="text-lg font-semibold text-slate-900">Pass Templates</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <p className="text-sm text-slate-600">
            Templates set the defaults for new passes. Changing a template does not change passes that already exist.
          </p>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleAdd} className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-6" aria-label="Add template">
            <div className="sm:col-span-2">
              <label htmlFor="tpl-name" className="block text-sm font-medium text-slate-700">Name</label>
              <input id="tpl-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Fire Marshal Training" className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tpl-category" className="block text-sm font-medium text-slate-700">Category</label>
              <select id="tpl-category" value={category} onChange={(e) => setCategory(e.target.value as TimerCategory)} className={INPUT_CLASS}>
                {COMPLIANCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tpl-mode" className="block text-sm font-medium text-slate-700">Expiry mode</label>
              <select id="tpl-mode" value={mode} onChange={(e) => setMode(e.target.value as TimerMode)} className={INPUT_CLASS}>
                {TIMER_MODES.map((m) => (
                  <option key={m} value={m}>{m === 'FixedExpiry' ? 'Fixed expiry' : 'Inactivity'}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tpl-interval" className="block text-sm font-medium text-slate-700">Interval (days)</label>
              <input id="tpl-interval" type="number" min={1} required value={interval} onChange={(e) => setInterval(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="tpl-warning" className="block text-sm font-medium text-slate-700">Warning (days)</label>
              <input id="tpl-warning" type="number" min={0} required value={warning} onChange={(e) => setWarning(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="tpl-description" className="block text-sm font-medium text-slate-700">Description</label>
              <input id="tpl-description" type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={submitting} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                <Plus className="h-4 w-4" aria-hidden="true" /> Add
              </button>
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="py-2 pr-3">Name</th>
                  <th scope="col" className="py-2 pr-3">Category</th>
                  <th scope="col" className="py-2 pr-3">Mode</th>
                  <th scope="col" className="py-2 pr-3">Interval / warning</th>
                  <th scope="col" className="py-2 pr-3">Status</th>
                  <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {templates.map((t) => {
                  const isEditing = editingId === t.id && draft !== null;
                  return (
                    <tr key={t.id} className={t.isArchived ? 'text-slate-400' : ''}>
                      <td className="py-2 pr-3">
                        {isEditing ? (
                          <>
                            <label className="sr-only" htmlFor={`edit-name-${t.id}`}>Name</label>
                            <input id={`edit-name-${t.id}`} type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={INPUT_CLASS} />
                            <label className="sr-only" htmlFor={`edit-desc-${t.id}`}>Description</label>
                            <input id={`edit-desc-${t.id}`} type="text" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Description" className={`${INPUT_CLASS} mt-1`} />
                          </>
                        ) : (
                          <>
                            <div className="font-medium">{t.name}</div>
                            {t.description && <div className="text-xs text-slate-500">{t.description}</div>}
                          </>
                        )}
                      </td>
                      <td className="py-2 pr-3">{t.category}</td>
                      <td className="py-2 pr-3">{t.mode === 'FixedExpiry' ? 'Fixed expiry' : 'Inactivity'}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {isEditing ? (
                          <div className="flex gap-2">
                            <label className="sr-only" htmlFor={`edit-interval-${t.id}`}>Interval days</label>
                            <input id={`edit-interval-${t.id}`} type="number" min={1} value={draft.defaultIntervalDays} onChange={(e) => setDraft({ ...draft, defaultIntervalDays: e.target.value })} className="w-20 rounded-lg border border-slate-300 px-2 py-1" />
                            <label className="sr-only" htmlFor={`edit-warning-${t.id}`}>Warning days</label>
                            <input id={`edit-warning-${t.id}`} type="number" min={0} value={draft.defaultWarningDays} onChange={(e) => setDraft({ ...draft, defaultWarningDays: e.target.value })} className="w-20 rounded-lg border border-slate-300 px-2 py-1" />
                          </div>
                        ) : (
                          `${t.defaultIntervalDays}d / ${t.defaultWarningDays}d`
                        )}
                      </td>
                      <td className="py-2 pr-3">{t.isArchived ? 'Archived' : 'Active'}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <>
                            <button type="button" className={BTN_SMALL} onClick={() => saveEdit(t)}>Save</button>{' '}
                            <button type="button" className={BTN_SMALL} onClick={() => { setEditingId(null); setDraft(null); }}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <button type="button" className={BTN_SMALL} onClick={() => startEdit(t)} aria-label={`Edit ${t.name}`}>
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                            </button>{' '}
                            <button type="button" className={BTN_SMALL} onClick={() => toggleArchived(t)}>
                              {t.isArchived ? <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" /> : <Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                              {t.isArchived ? 'Restore' : 'Archive'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
