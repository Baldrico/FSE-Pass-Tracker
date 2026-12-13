/**
 * Modal for managing the location list (airports and other sites). Locations can be added,
 * renamed, re-typed, archived/restored, and removed only while no pass or permit uses them.
 */
import { Archive, ArchiveRestore, MapPin, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { LOCATION_KINDS, type CreateLocationInput, type SiteLocationSummary, type UpdateLocationInput } from '../types/tracker';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface ManageLocationsModalProps {
  locations: SiteLocationSummary[];
  existingRegions: string[];
  onClose: () => void;
  onCreate: (input: CreateLocationInput) => Promise<void>;
  onUpdate: (target: SiteLocationSummary, input: UpdateLocationInput) => Promise<void>;
  onDelete: (target: SiteLocationSummary) => Promise<void>;
}

const INPUT_CLASS =
  'mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none';

const BTN_SMALL =
  'inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line-strong px-2.5 py-1 text-xs font-medium text-ink-2 hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50';

export function ManageLocationsModal({
  locations,
  existingRegions,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: ManageLocationsModalProps) {
  useEscapeKey(onClose);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [region, setRegion] = useState(existingRegions[0] ?? '');
  const [kind, setKind] = useState<(typeof LOCATION_KINDS)[number]>('Airport');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const regionChoices = Array.from(new Set([...existingRegions, region].filter(Boolean)));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreate({ code: code.trim().toUpperCase(), name: name.trim(), region, kind });
      setCode('');
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add location.');
    } finally {
      setSubmitting(false);
    }
  };

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="locations-title">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="locations-title" className="flex items-center gap-2 text-lg font-semibold text-ink">
            <MapPin className="h-5 w-5" aria-hidden="true" /> Locations
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-muted hover:bg-sunken">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <p className="text-sm text-muted">
            Airside passes can only be placed at active Airport locations. A location with passes on it can be archived,
            but not removed.
          </p>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleAdd} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-5" aria-label="Add location">
            <div>
              <label htmlFor="loc-code" className="block text-sm font-medium text-ink-2">Code</label>
              <input id="loc-code" type="text" maxLength={4} required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="LHR" className={`${INPUT_CLASS} uppercase`} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="loc-name" className="block text-sm font-medium text-ink-2">Name</label>
              <input id="loc-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Heathrow" className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="loc-region" className="block text-sm font-medium text-ink-2">Region</label>
              <select id="loc-region" required value={region} onChange={(e) => setRegion(e.target.value)} className={INPUT_CLASS}>
                {regionChoices.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="loc-kind" className="block text-sm font-medium text-ink-2">Type</label>
              <select id="loc-kind" value={kind} onChange={(e) => setKind(e.target.value as (typeof LOCATION_KINDS)[number])} className={INPUT_CLASS}>
                {LOCATION_KINDS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-5">
              <button type="submit" disabled={submitting} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
                <Plus className="h-4 w-4" aria-hidden="true" /> Add location
              </button>
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="py-2 pr-3">Code</th>
                  <th scope="col" className="py-2 pr-3">Name</th>
                  <th scope="col" className="py-2 pr-3">Region</th>
                  <th scope="col" className="py-2 pr-3">Type</th>
                  <th scope="col" className="py-2 pr-3">Passes</th>
                  <th scope="col" className="py-2 pr-3">Status</th>
                  <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {locations.map((loc) => (
                  <tr key={loc.id} className={loc.isArchived ? 'text-muted' : ''}>
                    <td className="py-2 pr-3 font-mono font-semibold">{loc.code}</td>
                    <td className="py-2 pr-3">{loc.name}</td>
                    <td className="py-2 pr-3">{loc.region}</td>
                    <td className="py-2 pr-3">{loc.kind}</td>
                    <td className="py-2 pr-3">{loc.passCount}</td>
                    <td className="py-2 pr-3">{loc.isArchived ? 'Archived' : 'Active'}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        className={BTN_SMALL}
                        onClick={() => run(() => onUpdate(loc, { isArchived: !loc.isArchived }))}
                      >
                        {loc.isArchived ? <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" /> : <Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                        {loc.isArchived ? 'Restore' : 'Archive'}
                      </button>{' '}
                      <button
                        type="button"
                        className={`${BTN_SMALL} text-red-700`}
                        disabled={loc.passCount > 0}
                        title={loc.passCount > 0 ? 'Archive instead: this location has passes' : `Remove ${loc.code}`}
                        onClick={() => run(() => onDelete(loc))}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
