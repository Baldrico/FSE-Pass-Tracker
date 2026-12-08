import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { apiDataService, type IDataService } from './services/DataService';
import type {
  ActivityLogEntry,
  ActorContext,
  CreateTimerInput,
  CreateUserInput,
  LogVisitInput,
  RenewTimerInput,
  TimerTemplate,
  TrackerItemWithStatus,
  UpdateTimerInput,
  UserProfile,
} from './types/tracker';

interface AppProps {
  dataService?: IDataService;
}

interface FormModalState {
  existingItem: TrackerItemWithStatus | null;
  defaultEngineerId: string;
  prefillAirportCode?: string | null;
}

const ACTIVE_USER_STORAGE_KEY = 'fse-active-user';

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
    // ignore storage errors
  }
}

function clearSavedUserId(): void {
  try {
    localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function App({ dataService = apiDataService }: AppProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [templates, setTemplates] = useState<TimerTemplate[]>([]);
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
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [visitModalItem, setVisitModalItem] = useState<TrackerItemWithStatus | null>(null);
  const [renewModalItem, setRenewModalItem] = useState<TrackerItemWithStatus | null>(null);
  const [formModal, setFormModal] = useState<FormModalState | null>(null);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [matrixQuickFilter, setMatrixQuickFilter] = useState<MatrixQuickFilter | null>(null);

  const handleSummaryPillClick = useCallback((status: SummaryPillStatus) => {
    setActiveTab('rrc-matrix');
    setMatrixQuickFilter((prev) => ({ status, token: (prev?.token ?? 0) + 1 }));
  }, []);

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
    setAddUserModalOpen(false);
    setActionError(null);
    setToast(null);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4000);
  }, []);

  const refreshData = useCallback(async () => {
    const [u, tpl, t, log] = await Promise.all([
      dataService.getUsers(),
      dataService.getTemplates(),
      dataService.getTimers(),
      dataService.getAuditLog(),
    ]);
    setUsers(u);
    setTemplates(tpl);
    setTimers(t);
    setAuditLog(log);
    return u;
  }, [dataService]);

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

  const handleLogVisitToday = async (item: TrackerItemWithStatus) => {
    if (!actor) {
      setUserPickerOpen(true);
      return;
    }
    setActionError(null);
    try {
      await dataService.logVisit(
        item.id,
        { activityDate: todayIso(), notes: 'One-tap visit logged today' },
        actor
      );
      await refreshData();
      showToast(`Logged today's visit for ${item.title} (${item.engineerName})`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to log visit.');
    }
  };

  const handleSubmitVisitModal = async (input: LogVisitInput) => {
    if (!visitModalItem || !actor) return;
    await dataService.logVisit(visitModalItem.id, input, actor);
    await refreshData();
    showToast(
      input.isUnpark
        ? `Unparked ${visitModalItem.title}`
        : `Recorded visit on ${input.activityDate} for ${visitModalItem.title}`
    );
  };

  const handleSubmitRenewModal = async (input: RenewTimerInput) => {
    if (!renewModalItem || !actor) return;
    await dataService.renewTimer(renewModalItem.id, input, actor);
    await refreshData();
    showToast(`Renewed ${renewModalItem.title} until ${input.newExpiryDate}`);
  };

  const handleCreateTimer = async (input: CreateTimerInput) => {
    if (!actor) return;
    await dataService.createTimer(input, actor);
    await refreshData();
    showToast(`Added ${input.title}`);
  };

  const handleUpdateTimer = async (id: string, input: UpdateTimerInput) => {
    if (!actor) return;
    await dataService.updateTimer(id, input, actor);
    await refreshData();
    showToast('Timer updated');
  };

  const handleArchiveTimer = async (id: string) => {
    if (!actor) return;
    await dataService.archiveTimer(id, actor);
    await refreshData();
    showToast('Timer archived');
  };

  const handleCreateUser = async (input: CreateUserInput) => {
    const created = await dataService.createUser(input);
    const updatedUsers = await dataService.getUsers();
    setUsers(updatedUsers);
    handleSelectActiveUser(created.id);
    showToast(`Added ${created.name}`);
  };

  const handleDeleteUser = async (target: UserProfile) => {
    const deleteActor: ActorContext = actor ?? { id: 'system', name: 'System' };
    const res = await dataService.deleteUser(target.id, deleteActor);
    const updatedUsers = await dataService.getUsers();
    setUsers(updatedUsers);
    if (activeUserId === target.id) {
      clearSavedUserId();
      setActiveUserId('');
      setActiveTab((current) => (current === 'my-timers' ? 'rrc-matrix' : current));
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
        onOpenAddUser={() => setAddUserModalOpen(true)}
        onSummaryPillClick={handleSummaryPillClick}
        onResetSession={handleResetSession}
        allTimers={timers}
      />

      <main className="mx-auto max-w-7xl px-4 pt-8 pb-12">
        {actionError && (
          <div
            role="alert"
            className="tier-red mb-4 flex items-center justify-between rounded-lg px-4 py-2.5 text-sm font-medium"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="ml-4 min-h-[44px] text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="tier-green mb-4 rounded-lg px-4 py-2.5 text-sm font-medium"
          >
            {toast}
          </div>
        )}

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

      {visitModalItem && activeUser && (
        <VisitModal
          item={visitModalItem}
          activeUser={activeUser}
          onClose={() => setVisitModalItem(null)}
          onSubmit={handleSubmitVisitModal}
        />
      )}

      {renewModalItem && activeUser && (
        <RenewModal
          item={renewModalItem}
          activeUser={activeUser}
          onClose={() => setRenewModalItem(null)}
          onSubmit={handleSubmitRenewModal}
        />
      )}

      {formModal && activeUser && (
        <TimerFormModal
          existingItem={formModal.existingItem}
          templates={templates}
          users={users}
          activeUser={activeUser}
          defaultEngineerId={formModal.defaultEngineerId}
          prefillAirportCode={formModal.prefillAirportCode}
          onClose={() => setFormModal(null)}
          onCreate={handleCreateTimer}
          onUpdate={handleUpdateTimer}
          onArchive={handleArchiveTimer}
        />
      )}

      {addUserModalOpen && (
        <ManageUsersModal
          users={users}
          timers={timers}
          existingRegions={existingRegions}
          onClose={() => setAddUserModalOpen(false)}
          onCreate={handleCreateUser}
          onDelete={handleDeleteUser}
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

export default App;
