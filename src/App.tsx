/**
 * Root application shell: manages initial data loading, active FSE session persistence,
 * top-level navigation between FSE Timers / RRC Matrix / Activity Log, and modal orchestration.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ManageLocationsModal } from './components/ManageLocationsModal';
import { ManageTemplatesModal } from './components/ManageTemplatesModal';
import { ManageUsersModal } from './components/ManageUsersModal';
import { RenewModal } from './components/RenewModal';
import { TimerFormModal } from './components/TimerFormModal';
import { TopBar, type AppTab, type SummaryPillStatus } from './components/TopBar';
import { UserPickerModal } from './components/UserPickerModal';
import { VisitModal } from './components/VisitModal';
import { todayIso } from './domain/statusEngine';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { MyTimersPage } from './pages/MyTimersPage';
import { RrcMatrixPage, type MatrixQuickFilter } from './pages/RrcMatrixPage';
import { apiDataService, DataServiceError, type IDataService } from './services/DataService';
import type {
  ActivityLogEntry,
  ActorContext,
  CreateLocationInput,
  CreateTemplateInput,
  CreateTimerInput,
  CreateUserInput,
  LogVisitInput,
  RenewTimerInput,
  SiteLocationSummary,
  TimerTemplate,
  TrackerItemWithStatus,
  UpdateLocationInput,
  UpdateTemplateInput,
  UpdateTimerInput,
  UserProfile,
} from './types/tracker';

interface AppProps {
  dataService?: IDataService;
}

interface ToastState {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface FormModalState {
  existingItem: TrackerItemWithStatus | null;
  defaultEngineerId: string;
}

const ACTIVE_USER_STORAGE_KEY = 'fse-active-user';

function sortUsersByName(list: UserProfile[]): UserProfile[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

function readSavedUserId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveActiveUserId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

function clearSavedUserId(): void {
  try {
    localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function App({ dataService = apiDataService }: AppProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [templates, setTemplates] = useState<TimerTemplate[]>([]);
  const [locations, setLocations] = useState<SiteLocationSummary[]>([]);
  const [timers, setTimers] = useState<TrackerItemWithStatus[]>([]);
  const [auditLog, setAuditLog] = useState<ActivityLogEntry[]>([]);
  const [activeUserId, setActiveUserId] = useState<string>(() => readSavedUserId() ?? '');
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    readSavedUserId() ? 'my-timers' : 'rrc-matrix'
  );
  const [userPickerOpen, setUserPickerOpen] = useState(false);
  const [pendingTabAfterPick, setPendingTabAfterPick] = useState<AppTab | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [visitModalItem, setVisitModalItem] = useState<TrackerItemWithStatus | null>(null);
  const [renewModalItem, setRenewModalItem] = useState<TrackerItemWithStatus | null>(null);
  const [formModal, setFormModal] = useState<FormModalState | null>(null);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [locationsModalOpen, setLocationsModalOpen] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [allTemplates, setAllTemplates] = useState<TimerTemplate[]>([]);
  const [matrixQuickFilter, setMatrixQuickFilter] = useState<MatrixQuickFilter | null>(null);

  const handleSummaryPillClick = useCallback((status: SummaryPillStatus) => {
    setActiveTab('rrc-matrix');
    setMatrixQuickFilter((prev) => ({ status, token: (prev?.token ?? 0) + 1 }));
  }, []);

  const clearToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  /** Shows a transient confirmation; an optional action (e.g. Undo) stays available a little longer. */
  const showToast = useCallback((message: string, action?: { label: string; run: () => void }) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, actionLabel: action?.label, onAction: action?.run });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, action ? 8000 : 4000);
  }, []);

  useEffect(() => clearToast, [clearToast]);

  const handleResetSession = useCallback(() => {
    clearSavedUserId();
    setActiveUserId('');
    setActiveTab('rrc-matrix');
    setUserPickerOpen(false);
    setPendingTabAfterPick(null);
    setMatrixQuickFilter(null);
    setVisitModalItem(null);
    setRenewModalItem(null);
    setFormModal(null);
    setUsersModalOpen(false);
    setLocationsModalOpen(false);
    setTemplatesModalOpen(false);
    setActionError(null);
    clearToast();
  }, [clearToast]);

  const refreshData = useCallback(async () => {
    const [u, tpl, t, log, locs] = await Promise.all([
      dataService.getUsers(),
      dataService.getTemplates(),
      dataService.getTimers(),
      dataService.getAuditLog(),
      dataService.getLocations(true),
    ]);
    const sorted = sortUsersByName(u);
    setUsers(sorted);
    setTemplates(tpl);
    setTimers(t);
    setAuditLog(log);
    setLocations(locs);
    return sorted;
  }, [dataService]);

  /** Refreshes active templates (picker) and the full list including archived (admin screen). */
  const refreshTemplates = useCallback(async () => {
    const [active, everything] = await Promise.all([
      dataService.getTemplates(),
      dataService.getTemplates(true),
    ]);
    setTemplates(active);
    setAllTemplates(everything);
  }, [dataService]);

  /** Refreshes the managed location list (used after the Locations admin changes it). */
  const refreshLocations = useCallback(async () => {
    const locs = await dataService.getLocations(true);
    setLocations(locs);
    return locs;
  }, [dataService]);

  /** Refreshes only timers and audit log after timer mutations (users & templates are unchanged). */
  const refreshTimersAndAudit = useCallback(async () => {
    const [t, log] = await Promise.all([dataService.getTimers(), dataService.getAuditLog()]);
    setTimers(t);
    setAuditLog(log);
    return t;
  }, [dataService]);

  useEffect(() => {
    if (loading) return;
    const refreshSilently = () => {
      void refreshTimersAndAudit().catch(() => {
        // Ignore transient background refresh errors; next tick or interaction will retry.
      });
    };
    const intervalId = window.setInterval(refreshSilently, 60_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshSilently();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loading, refreshTimersAndAudit]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const loadedUsers = await refreshData();
        if (!mounted) return;
        setLoadError(null);
        const savedId = readSavedUserId();
        if (savedId && loadedUsers.some((u) => u.id === savedId)) {
          setActiveUserId(savedId);
          setActiveTab('my-timers');
        } else {
          if (savedId) clearSavedUserId();
          setActiveUserId('');
          setActiveTab('rrc-matrix');
        }
      } catch (err) {
        if (mounted) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load tracker data.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshData]);

  const activeUser: UserProfile | null = useMemo(
    () => users.find((u) => u.id === activeUserId) ?? null,
    [users, activeUserId]
  );

  const actor: ActorContext | null = useMemo(
    () => (activeUser ? { id: activeUser.id, name: activeUser.name } : null),
    [activeUser]
  );

  const handleTabChange = useCallback(
    (tab: AppTab) => {
      if (tab === 'my-timers' && !activeUser) {
        setPendingTabAfterPick('my-timers');
        setUserPickerOpen(true);
        return;
      }
      setActiveTab(tab);
    },
    [activeUser]
  );

  const handleSelectActiveUser = useCallback(
    (userId: string) => {
      if (!userId) {
        clearSavedUserId();
        setActiveUserId('');
        setActiveTab((current) => (current === 'my-timers' ? 'rrc-matrix' : current));
        return;
      }
      setActiveUserId(userId);
      saveActiveUserId(userId);
      setUserPickerOpen(false);
      if (pendingTabAfterPick) {
        setActiveTab(pendingTabAfterPick);
        setPendingTabAfterPick(null);
      }
    },
    [pendingTabAfterPick]
  );

  const handleCloseUserPicker = useCallback(() => {
    setUserPickerOpen(false);
    setPendingTabAfterPick(null);
  }, []);

  const handleUndoVisit = async (undo: {
    id: string;
    title: string;
    visitDate: string;
    restoreLastActivityDate: string;
    expectedUpdatedAt: string;
  }) => {
    if (!actor) return;
    setActionError(null);
    try {
      await dataService.undoVisit(
        undo.id,
        {
          expectedUpdatedAt: undo.expectedUpdatedAt,
          visitDate: undo.visitDate,
          restoreLastActivityDate: undo.restoreLastActivityDate,
        },
        actor
      );
      await refreshTimersAndAudit();
      showToast(`Undid visit for ${undo.title}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to undo visit.');
    }
  };

  const handleLogVisitToday = async (item: TrackerItemWithStatus) => {
    if (!actor) {
      setUserPickerOpen(true);
      return;
    }
    setActionError(null);
    const visitDate = todayIso();
    const restoreLastActivityDate = item.lastActivityDate;
    try {
      await dataService.logVisit(
        item.id,
        { activityDate: visitDate, notes: 'One-tap visit logged today' },
        actor
      );
      const latest = await refreshTimersAndAudit();
      const updated = latest.find((t) => t.id === item.id);
      const message = `Logged today's visit for ${item.title} (${item.engineerName})`;
      if (updated && restoreLastActivityDate && restoreLastActivityDate !== visitDate) {
        showToast(message, {
          label: 'Undo',
          run: () =>
            void handleUndoVisit({
              id: item.id,
              title: item.title,
              visitDate,
              restoreLastActivityDate,
              expectedUpdatedAt: updated.updatedAt,
            }),
        });
      } else {
        showToast(message);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to log visit.');
    }
  };

  const handleSubmitVisitModal = async (input: LogVisitInput) => {
    if (!visitModalItem || !actor) return;
    await dataService.logVisit(visitModalItem.id, input, actor);
    await refreshTimersAndAudit();
    showToast(
      `Recorded visit on ${input.activityDate} for ${visitModalItem.title}`
    );
  };

  const handleSubmitRenewModal = async (input: RenewTimerInput) => {
    if (!renewModalItem || !actor) return;
    await dataService.renewTimer(renewModalItem.id, input, actor);
    await refreshTimersAndAudit();
    showToast(`Renewed ${renewModalItem.title} until ${input.newExpiryDate}`);
  };

  const handleCreateTimer = async (input: CreateTimerInput) => {
    if (!actor) return;
    await dataService.createTimer(input, actor);
    await refreshTimersAndAudit();
    showToast(`Added ${input.title}`);
  };

  const handleUpdateTimer = async (id: string, input: UpdateTimerInput) => {
    if (!actor) return;
    try {
      await dataService.updateTimer(id, input, actor);
      await refreshTimersAndAudit();
      showToast('Timer updated');
    } catch (err) {
      if (err instanceof DataServiceError && err.status === 409) {
        void refreshTimersAndAudit().catch(() => {});
      }
      throw err;
    }
  };

  const handleArchiveTimer = async (id: string) => {
    if (!actor) return;
    await dataService.archiveTimer(id, actor);
    await refreshTimersAndAudit();
    showToast('Timer archived');
  };

  const handleCreateUser = async (input: CreateUserInput) => {
    const created = await dataService.createUser(input);
    const updatedUsers = await dataService.getUsers();
    setUsers(sortUsersByName(updatedUsers));
    showToast(`Added ${created.name}`);
  };

  const handleCreateLocation = async (input: CreateLocationInput) => {
    const created = await dataService.createLocation(input, actor ?? { id: 'system', name: 'System' });
    await refreshLocations();
    showToast(`Added location ${created.code}`);
  };

  const handleUpdateLocation = async (target: SiteLocationSummary, input: UpdateLocationInput) => {
    await dataService.updateLocation(target.id, input, actor ?? { id: 'system', name: 'System' });
    await refreshLocations();
    showToast(input.isArchived === undefined ? `Updated ${target.code}` : `${input.isArchived ? 'Archived' : 'Restored'} ${target.code}`);
  };

  const handleCreateTemplate = async (input: CreateTemplateInput) => {
    const created = await dataService.createTemplate(input, actor ?? { id: 'system', name: 'System' });
    await refreshTemplates();
    showToast(`Added template ${created.name}`);
  };

  const handleUpdateTemplate = async (target: TimerTemplate, input: UpdateTemplateInput) => {
    await dataService.updateTemplate(target.id, input, actor ?? { id: 'system', name: 'System' });
    await refreshTemplates();
    showToast(
      input.isArchived === undefined
        ? `Saved ${target.name}`
        : `${input.isArchived ? 'Archived' : 'Restored'} ${target.name}`
    );
  };

  const handleDeleteLocation = async (target: SiteLocationSummary) => {
    await dataService.deleteLocation(target.id, actor ?? { id: 'system', name: 'System' });
    await refreshLocations();
    showToast(`Removed ${target.code}`);
  };

  const handleDeleteUser = async (target: UserProfile) => {
    const deleteActor: ActorContext = actor ?? { id: 'system', name: 'System' };
    const res = await dataService.deleteUser(target.id, deleteActor);
    if (activeUserId === target.id) {
      handleSelectActiveUser('');
    }
    await refreshData();
    const archivedNote =
      res.archivedTimers > 0
        ? ` (${res.archivedTimers} timer${res.archivedTimers === 1 ? '' : 's'} archived)`
        : '';
    showToast(`Deleted ${target.name}${archivedNote}`);
  };

  const existingRegions = useMemo(
    () =>
      Array.from(new Set(users.filter((u) => u.region).map((u) => u.region))).sort(),
    [users]
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">
        Loading FSE Pass Tracker...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div className="max-w-md rounded-xl border border-line bg-surface p-6 text-center">
          <h1 className="text-base font-bold text-danger">Unable to load FSE Pass Tracker</h1>
          <p className="mt-2 text-sm text-muted">{loadError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <TopBar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        users={users}
        activeUser={activeUser}
        onUserChange={handleSelectActiveUser}
        onOpenUsers={() => setUsersModalOpen(true)}
        onOpenLocations={() => setLocationsModalOpen(true)}
        onOpenTemplates={() => {
          void refreshTemplates();
          setTemplatesModalOpen(true);
        }}
        onSummaryPillClick={handleSummaryPillClick}
        onResetSession={handleResetSession}
        allTimers={timers}
      />

      <main className="mx-auto max-w-7xl px-4 pt-8 pb-12">
        {activeTab === 'my-timers' && activeUser && (
          <MyTimersPage
            activeUser={activeUser}
            timers={timers}
            onLogVisitToday={handleLogVisitToday}
            onOpenVisitModal={setVisitModalItem}
            onOpenRenewModal={setRenewModalItem}
            onOpenAddModal={(engineerId) =>
              setFormModal({ existingItem: null, defaultEngineerId: engineerId })
            }
            onOpenEditModal={(item) =>
              setFormModal({ existingItem: item, defaultEngineerId: item.engineerId })
            }
          />
        )}

        {activeTab === 'rrc-matrix' && (
          <RrcMatrixPage
            locations={locations}
            users={users}
            templates={templates}
            timers={timers}
            quickFilter={matrixQuickFilter}
          />
        )}

        {activeTab === 'activity-log' && (
          <ActivityLogPage entries={auditLog} users={users} />
        )}
      </main>

      {/* Floating notification stack: stays in view wherever the page is scrolled. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 print:hidden">
        {actionError && (
          <div
            role="alert"
            className="tier-red pointer-events-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="min-h-[44px] shrink-0 px-2 text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="tier-green pointer-events-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg"
          >
            <span>{toast.message}</span>
            <span className="flex shrink-0 items-center gap-1">
              {toast.onAction && toast.actionLabel && (
                <button
                  type="button"
                  onClick={() => {
                    const run = toast.onAction;
                    clearToast();
                    run?.();
                  }}
                  className="min-h-[44px] rounded px-3 font-bold underline"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={clearToast}
                aria-label="Dismiss notification"
                className="min-h-[44px] px-2 text-xs font-semibold underline"
              >
                Dismiss
              </button>
            </span>
          </div>
        )}
      </div>


      {visitModalItem && activeUser && (
        <VisitModal
          item={visitModalItem}
          onClose={() => setVisitModalItem(null)}
          onSubmit={handleSubmitVisitModal}
        />
      )}

      {renewModalItem && activeUser && (
        <RenewModal
          item={renewModalItem}
          onClose={() => setRenewModalItem(null)}
          onSubmit={handleSubmitRenewModal}
        />
      )}

      {formModal && activeUser && (
        <TimerFormModal
          locations={locations}
          existingItem={formModal.existingItem}
          templates={templates}
          users={users}
          activeUser={activeUser}
          defaultEngineerId={formModal.defaultEngineerId}
          onClose={() => setFormModal(null)}
          onCreate={handleCreateTimer}
          onUpdate={handleUpdateTimer}
          onArchive={handleArchiveTimer}
        />
      )}

      {usersModalOpen && (
        <ManageUsersModal
          users={users}
          timers={timers}
          existingRegions={existingRegions}
          onClose={() => setUsersModalOpen(false)}
          onCreate={handleCreateUser}
          onDelete={handleDeleteUser}
        />
      )}

      {templatesModalOpen && (
        <ManageTemplatesModal
          templates={allTemplates}
          onClose={() => setTemplatesModalOpen(false)}
          onCreate={handleCreateTemplate}
          onUpdate={handleUpdateTemplate}
        />
      )}

      {locationsModalOpen && (
        <ManageLocationsModal
          locations={locations}
          existingRegions={existingRegions}
          onClose={() => setLocationsModalOpen(false)}
          onCreate={handleCreateLocation}
          onUpdate={handleUpdateLocation}
          onDelete={handleDeleteLocation}
        />
      )}

      {!loading && users.length > 0 && userPickerOpen && (
        <UserPickerModal
          users={users}
          onSelect={handleSelectActiveUser}
          onClose={handleCloseUserPicker}
        />
      )}
    </div>
  );
}
