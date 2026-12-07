import { useCallback, useEffect, useMemo, useState } from 'react';
import { ManageUsersModal } from './components/ManageUsersModal';
import { RenewModal } from './components/RenewModal';
import { TimerFormModal } from './components/TimerFormModal';
import { TopBar, type AppTab, type SummaryPillStatus, type ThemeMode } from './components/TopBar';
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
  const [activeTab, setActiveTab] = useState<AppTab>('my-timers');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [visitModalItem, setVisitModalItem] = useState<TrackerItemWithStatus | null>(null);
  const [renewModalItem, setRenewModalItem] = useState<TrackerItemWithStatus | null>(null);
  const [formModal, setFormModal] = useState<FormModalState | null>(null);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [matrixQuickFilter, setMatrixQuickFilter] = useState<MatrixQuickFilter | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('fse-theme');
    } catch {
      // ignore storage errors and fall through to matchMedia
    }
    if (saved === 'dark' || saved === 'light') return saved;
    try {
      if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      ) {
        return 'dark';
      }
    } catch {
      // ignore matchMedia errors
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('fse-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const handleSummaryPillClick = useCallback((status: SummaryPillStatus) => {
    setActiveTab('rrc-matrix');
    setMatrixQuickFilter((prev) => ({ status, token: (prev?.token ?? 0) + 1 }));
  }, []);

  const handleResetSession = useCallback(() => {
    clearSavedUserId();
    setActiveUserId('');
    setActiveTab('my-timers');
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
  }, [dataService]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await refreshData();
        if (mounted) setLoadError(null);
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

  const handleSelectActiveUser = useCallback((userId: string) => {
    setActiveUserId(userId);
    saveActiveUserId(userId);
  }, []);

  const hasValidActiveUser = useMemo(
    () => Boolean(activeUserId && users.some((u) => u.id === activeUserId)),
    [users, activeUserId]
  );

  const activeUser: UserProfile = useMemo(() => {
    return (
      users.find((u) => u.id === activeUserId) ??
      users[0] ?? {
        id: 'fse-alice',
        name: 'Alice Carter',
        email: 'fse-alice@example.test',
        role: 'FSE',
        region: 'South East',
      }
    );
  }, [users, activeUserId]);

  const actor: ActorContext = useMemo(
    () => ({ id: activeUser.id, name: activeUser.name, role: activeUser.role }),
    [activeUser]
  );

  const handleLogVisitToday = async (item: TrackerItemWithStatus) => {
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
    if (!visitModalItem) return;
    await dataService.logVisit(visitModalItem.id, input, actor);
    await refreshData();
    showToast(
      input.isUnpark
        ? `Unparked ${visitModalItem.title}`
        : `Recorded visit on ${input.activityDate} for ${visitModalItem.title}`
    );
  };

  const handleSubmitRenewModal = async (input: RenewTimerInput) => {
    if (!renewModalItem) return;
    await dataService.renewTimer(renewModalItem.id, input, actor);
    await refreshData();
    showToast(`Renewed ${renewModalItem.title} until ${input.newExpiryDate}`);
  };

  const handleCreateTimer = async (input: CreateTimerInput) => {
    await dataService.createTimer(input, actor);
    await refreshData();
    showToast(`Added ${input.title}`);
  };

  const handleUpdateTimer = async (id: string, input: UpdateTimerInput) => {
    await dataService.updateTimer(id, input, actor);
    await refreshData();
    showToast('Timer updated');
  };

  const handleArchiveTimer = async (id: string) => {
    await dataService.archiveTimer(id, actor);
    await refreshData();
    showToast('Timer archived');
  };

  const handleCreateUser = async (input: CreateUserInput) => {
    const created = await dataService.createUser(input);
    const updatedUsers = await dataService.getUsers();
    setUsers(updatedUsers);
    handleSelectActiveUser(created.id);
    showToast(`Added ${created.name} (${created.role})`);
  };

  const handleDeleteUser = async (target: UserProfile) => {
    const res = await dataService.deleteUser(target.id, actor);
    const updatedUsers = await dataService.getUsers();
    setUsers(updatedUsers);
    if (activeUserId === target.id && updatedUsers.length > 0) {
      handleSelectActiveUser(updatedUsers[0].id);
    }
    await refreshData();
    const archivedNote =
      res.archivedTimers > 0
        ? ` (${res.archivedTimers} timer${res.archivedTimers === 1 ? '' : 's'} archived)`
        : '';
    showToast(`Deleted ${target.name} (${target.role})${archivedNote}`);
  };

  const existingRegions = useMemo(
    () =>
      Array.from(
        new Set(users.filter((u) => u.role === 'FSE' && u.region).map((u) => u.region))
      ).sort(),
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
        onTabChange={setActiveTab}
        users={users}
        activeUser={activeUser}
        onUserChange={handleSelectActiveUser}
        onOpenAddUser={() => setAddUserModalOpen(true)}
        onSummaryPillClick={handleSummaryPillClick}
        onResetSession={handleResetSession}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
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

        {activeTab === 'my-timers' && (
          <MyTimersPage
            activeUser={activeUser}
            users={users}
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
            onLogVisitToday={handleLogVisitToday}
            onOpenVisitModal={setVisitModalItem}
            onOpenRenewModal={setRenewModalItem}
            onOpenEditModal={(item) =>
              setFormModal({ existingItem: item, defaultEngineerId: item.engineerId })
            }
            onOpenAddModal={(engineerId, airportCode) =>
              setFormModal({
                existingItem: null,
                defaultEngineerId: engineerId,
                prefillAirportCode: airportCode ?? null,
              })
            }
          />
        )}

        {activeTab === 'activity-log' && (
          <ActivityLogPage entries={auditLog} users={users} />
        )}
      </main>

      {visitModalItem && (
        <VisitModal
          item={visitModalItem}
          activeUser={activeUser}
          onClose={() => setVisitModalItem(null)}
          onSubmit={handleSubmitVisitModal}
        />
      )}

      {renewModalItem && (
        <RenewModal
          item={renewModalItem}
          activeUser={activeUser}
          onClose={() => setRenewModalItem(null)}
          onSubmit={handleSubmitRenewModal}
        />
      )}

      {formModal && (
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

      {!loading && users.length > 0 && !hasValidActiveUser && (
        <UserPickerModal users={users} onSelect={handleSelectActiveUser} />
      )}
    </div>
  );
}

export default App;
