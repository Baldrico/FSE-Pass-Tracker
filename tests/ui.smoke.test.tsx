import fs from 'node:fs';
import path from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeedStore } from '../server/seed';
import { App } from '../src/App';
import {
  addDays,
  applyRenewalToTimer,
  applyVisitToTimer,
  computeTimerStatus,
  todayIso,
} from '../src/domain/statusEngine';
import type { IDataService } from '../src/services/DataService';
import type {
  ActorContext,
  AuditFilter,
  CreateTimerInput,
  CreateUserInput,
  LogVisitInput,
  RenewTimerInput,
  TimerFilter,
  TrackerItem,
  UpdateTimerInput,
  UserProfile,
} from '../src/types/tracker';

function createInMemoryDataService(): IDataService {
  const today = todayIso();
  const data = buildSeedStore(today);
  let seq = 1;

  return {
    getUsers: async () => [...data.users],
    createUser: async (input: CreateUserInput) => {
      const slug = input.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const user: UserProfile = {
        id: `${input.role === 'RRC' ? 'rrc' : 'fse'}-${slug}`,
        name: input.name.trim(),
        role: input.role,
        region: input.role === 'RRC' ? '' : (input.region ?? '').trim(),
        email: input.email.trim().toLowerCase(),
      };
      data.users.push(user);
      return user;
    },
    deleteUser: async (id: string, actor: ActorContext) => {
      const idx = data.users.findIndex((u) => u.id === id);
      if (idx !== -1) data.users.splice(idx, 1);
      let archivedTimers = 0;
      for (const item of data.items) {
        if (item.engineerId === id && !item.isArchived) {
          item.isArchived = true;
          item.updatedBy = actor.name;
          archivedTimers += 1;
        }
      }
      return { ok: true, archivedTimers };
    },
    getTemplates: async () => [...data.templates],
    getTimers: async (filters: TimerFilter = {}) =>
      data.items
        .filter((item) => (filters.includeArchived ? true : !item.isArchived))
        .filter((item) => (filters.engineerId ? item.engineerId === filters.engineerId : true))
        .map((item) => computeTimerStatus(item, today))
        .sort((a, b) => a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate)),
    createTimer: async (input: CreateTimerInput, actor: ActorContext) => {
      const engineer = data.users.find((u) => u.id === input.engineerId)!;
      const lastActivityDate = input.lastActivityDate ?? today;
      const expiryDate =
        input.mode === 'Inactivity' && input.intervalDays
          ? addDays(lastActivityDate, input.intervalDays)
          : input.expiryDate ?? today;
      const item: TrackerItem = {
        id: `mem-item-${seq++}`,
        title: input.title,
        category: input.category,
        airportCode: input.airportCode ?? null,
        airportName: input.airportName ?? null,
        engineerId: engineer.id,
        engineerName: engineer.name,
        mode: input.mode,
        intervalDays: input.intervalDays ?? null,
        warningDays: input.warningDays,
        lastActivityDate,
        expiryDate,
        notes: input.notes ?? '',
        isArchived: false,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.name,
      };
      data.items.push(item);
      data.auditLog.unshift({
        id: `mem-audit-${seq++}`,
        trackerItemId: item.id,
        itemTitle: item.title,
        category: item.category,
        airportCode: item.airportCode,
        engineerId: item.engineerId,
        engineerName: item.engineerName,
        actionType: 'Created',
        activityDate: lastActivityDate,
        loggedTimestamp: new Date().toISOString(),
        loggedById: actor.id,
        loggedByName: actor.name,
        previousExpiryDate: null,
        newExpiryDate: item.expiryDate,
        notes: item.notes,
      });
      return computeTimerStatus(item, today);
    },
    updateTimer: async (id: string, input: UpdateTimerInput, actor: ActorContext) => {
      const item = data.items.find((i) => i.id === id)!;
      const prev = item.expiryDate;
      if (input.title !== undefined) item.title = input.title;
      if (input.notes !== undefined) item.notes = input.notes;
      item.updatedAt = new Date().toISOString();
      item.updatedBy = actor.name;
      data.auditLog.unshift({
        id: `mem-audit-${seq++}`,
        trackerItemId: item.id,
        itemTitle: item.title,
        category: item.category,
        airportCode: item.airportCode,
        engineerId: item.engineerId,
        engineerName: item.engineerName,
        actionType: 'Updated',
        activityDate: today,
        loggedTimestamp: new Date().toISOString(),
        loggedById: actor.id,
        loggedByName: actor.name,
        previousExpiryDate: prev,
        newExpiryDate: item.expiryDate,
        notes: item.notes,
      });
      return computeTimerStatus(item, today);
    },
    archiveTimer: async (id: string, actor: ActorContext) => {
      const item = data.items.find((i) => i.id === id)!;
      item.isArchived = true;
      item.updatedBy = actor.name;
    },
    logVisit: async (id: string, input: LogVisitInput, actor: ActorContext) => {
      const item = data.items.find((i) => i.id === id)!;
      const prev = item.expiryDate;
      const { updatedFields, actionType } = applyVisitToTimer(item, input, today);
      item.lastActivityDate = updatedFields.lastActivityDate;
      item.expiryDate = updatedFields.expiryDate;
      item.updatedBy = actor.name;
      data.auditLog.unshift({
        id: `mem-audit-${seq++}`,
        trackerItemId: item.id,
        itemTitle: item.title,
        category: item.category,
        airportCode: item.airportCode,
        engineerId: item.engineerId,
        engineerName: item.engineerName,
        actionType,
        activityDate: input.activityDate,
        loggedTimestamp: new Date().toISOString(),
        loggedById: actor.id,
        loggedByName: actor.name,
        previousExpiryDate: prev,
        newExpiryDate: item.expiryDate,
        notes: input.notes ?? '',
      });
      return computeTimerStatus(item, today);
    },
    renewTimer: async (id: string, input: RenewTimerInput, actor: ActorContext) => {
      const item = data.items.find((i) => i.id === id)!;
      const prev = item.expiryDate;
      const updatedFields = applyRenewalToTimer(item, input, today);
      item.lastActivityDate = updatedFields.lastActivityDate;
      item.expiryDate = updatedFields.expiryDate;
      item.updatedBy = actor.name;
      data.auditLog.unshift({
        id: `mem-audit-${seq++}`,
        trackerItemId: item.id,
        itemTitle: item.title,
        category: item.category,
        airportCode: item.airportCode,
        engineerId: item.engineerId,
        engineerName: item.engineerName,
        actionType: 'Renewal',
        activityDate: updatedFields.lastActivityDate ?? today,
        loggedTimestamp: new Date().toISOString(),
        loggedById: actor.id,
        loggedByName: actor.name,
        previousExpiryDate: prev,
        newExpiryDate: item.expiryDate,
        notes: input.notes ?? '',
      });
      return computeTimerStatus(item, today);
    },
    getAuditLog: async (_filters?: AuditFilter) => [...data.auditLog],
    resetSeed: async () => ({ ok: true, count: data.items.length }),
  };
}

describe('FSE Pass Tracker UI smoke tests', () => {
  let dataService: IDataService;

  beforeEach(() => {
    localStorage.setItem('fse-active-user', 'fse-alice');
    dataService = createInMemoryDataService();
  });

  it('renders Alice Carter timers with all 6 visual urgency tiers and dark-red pulsing on both 0d and overdue', async () => {
    render(<App dataService={dataService} />);

    await waitFor(() => {
      expect(screen.getByText(/Heathrow \(LHR\) Airside Pass/i)).toBeInTheDocument();
    });

    const userSelect = screen.getByLabelText(/Active User/i) as HTMLSelectElement;
    expect(userSelect.value).toBe('fse-alice');
    const optgroupLabels = Array.from(userSelect.querySelectorAll('optgroup')).map((g) => g.label);
    expect(optgroupLabels).not.toContain('Quick Personas');
    expect(optgroupLabels).toEqual([
      expect.stringMatching(/^RRC Coordinators/),
      expect.stringMatching(/^Field Service Engineers/),
    ]);
    const optionValues = Array.from(userSelect.options).map((o) => o.value);
    expect(new Set(optionValues).size).toBe(optionValues.length);
    const carolOption = Array.from(userSelect.options).find((o) => o.value === 'rrc-carol');
    expect(carolOption?.textContent).toBe('RRC: Carol Davies');
    const aliceOption = Array.from(userSelect.options).find((o) => o.value === 'fse-alice');
    expect(aliceOption?.textContent).toBe('FSE: Alice Carter (South East)');

    const green = document.querySelector('[data-urgency="green"]');
    const yellow = document.querySelector('[data-urgency="yellow"]');
    const orange = document.querySelector('[data-urgency="orange"]');
    const red = document.querySelector('[data-urgency="red"]');
    const flashing = document.querySelector('[data-urgency="flashing"]');
    const overdue = document.querySelector('[data-urgency="overdue"]');

    expect(green).toBeInTheDocument();
    expect(yellow?.textContent).toMatch(/Warning · 16d left/i);
    expect(orange?.textContent).toMatch(/Soon · 8d left/i);
    expect(red?.textContent).toMatch(/Urgent · 2d left/i);

    expect(flashing).toBeInTheDocument();
    expect(flashing).toHaveClass('urgency-pulsing');
    expect(flashing?.textContent).toMatch(/PARKS TODAY/i);
    const bhxCard = flashing!.closest('article')!;
    expect(within(bhxCard).getByRole('button', { name: /Log Visit Today/i })).toBeInTheDocument();

    expect(overdue).toBeInTheDocument();
    expect(overdue).toHaveClass('urgency-pulsing');
    expect(overdue?.textContent).toMatch(/PARKED · 8d ago/i);
    const manCard = overdue!.closest('article')!;
    expect(within(manCard).getByRole('button', { name: /Log Unpark Visit/i })).toBeInTheDocument();
  });

  it('requires two-tap confirmation on Log Visit Today and resets an expiring pass to Active (green)', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    const stnHeading = await screen.findByText(/Stansted \(STN\) Airside Pass/i);
    const stnCard = stnHeading.closest('article')!;
    expect(within(stnCard).getByText(/Urgent · 2d left/i)).toBeInTheDocument();

    // Tap 1 arms confirmation without logging
    await user.click(within(stnCard).getByRole('button', { name: /Log Visit Today/i }));
    expect(within(stnCard).getByRole('button', { name: /Confirm for Alice Carter/i })).toBeInTheDocument();
    expect(within(stnCard).getByText(/Urgent · 2d left/i)).toBeInTheDocument();

    // Cancel disarms
    await user.click(within(stnCard).getByRole('button', { name: /^Cancel$/i }));
    expect(within(stnCard).getByRole('button', { name: /Log Visit Today/i })).toBeInTheDocument();

    // Tap 1 + Tap 2 logs the visit
    await user.click(within(stnCard).getByRole('button', { name: /Log Visit Today/i }));
    await user.click(within(stnCard).getByRole('button', { name: /Confirm for Alice Carter/i }));

    await waitFor(() => {
      const updatedHeading = screen.getByRole('heading', {
        name: /Stansted \(STN\) Airside Pass/i,
      });
      const updatedCard = updatedHeading.closest('article')!;
      expect(within(updatedCard).getByText(/Active · 60d left/i)).toBeInTheDocument();
    });
  });

  it('requires Pass Dept checkbox confirmation to unpark a Parked pass', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    const manHeading = await screen.findByRole('heading', {
      name: /Manchester \(MAN\) Airside Pass/i,
    });
    const manCard = manHeading.closest('article')!;
    expect(within(manCard).getByText(/PARKED · 8d ago/)).toBeInTheDocument();

    await user.click(within(manCard).getByRole('button', { name: /Log Unpark Visit/i }));

    const dialog = await screen.findByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: /Confirm Unpark for Alice/i });
    expect(confirmBtn).toBeDisabled();

    const checkbox = within(dialog).getByRole('checkbox');
    await user.click(checkbox);
    expect(confirmBtn).toBeEnabled();

    await user.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      const updatedMan = screen
        .getByRole('heading', { name: /Manchester \(MAN\) Airside Pass/i })
        .closest('article')!;
      expect(within(updatedMan).getByText(/Active · 60d left/i)).toBeInTheDocument();
    });
  });

  it('lets RRC Carol filter LGW, toggle Airport x FSE Grid, and logs RRC-attributed edits in Activity Log', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.selectOptions(screen.getByLabelText(/Active User/i), 'rrc-carol');
    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));

    const airportFilter = await screen.findByLabelText(/Airport Filter/i);
    await user.selectOptions(airportFilter, 'LGW');

    await waitFor(() => {
      const rows = screen.getAllByRole('row');
      expect(rows.length).toBeGreaterThan(2);
    });

    const editButtons = screen.getAllByRole('button', { name: /^Edit$/i });
    await user.click(editButtons[0]);

    const dialog = await screen.findByRole('dialog');
    const notesBox = within(dialog).getByLabelText(/Notes/i);
    await user.clear(notesBox);
    await user.type(notesBox, 'RRC Gatwick dispatch verified');
    await user.click(within(dialog).getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));
    await waitFor(() => {
      expect(screen.getByTestId('airport-fse-grid')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Activity Log/i }));
    await waitFor(() => {
      expect(screen.getByText(/RRC Gatwick dispatch verified/i)).toBeInTheDocument();
    });
    const logRow = screen.getByText(/RRC Gatwick dispatch verified/i).closest('tr')!;
    expect(within(logRow).getByText(/Carol Davies/i)).toBeInTheDocument();
  });

  it('contains zero direct fetch() calls outside src/services/DataService.ts', () => {
    const rawSources = import.meta.glob('../src/**/*.{ts,tsx}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;

    const offenders: string[] = [];
    for (const [filePath, content] of Object.entries(rawSources)) {
      if (filePath.endsWith('/services/DataService.ts')) continue;
      if (/\bfetch\s*\(/.test(content)) {
        offenders.push(filePath);
      }
    }

    expect(Object.keys(rawSources).length).toBeGreaterThan(5);
    expect(offenders).toEqual([]);
  });

  it('shows an error alert when one-tap Log Visit Today fails instead of failing silently', async () => {
    const user = userEvent.setup();
    const failingService: IDataService = {
      ...dataService,
      logVisit: async () => {
        throw new Error('Pass is now Parked — use Log Unpark Visit.');
      },
    };
    render(<App dataService={failingService} />);

    const stnHeading = await screen.findByRole('heading', {
      name: /Stansted \(STN\) Airside Pass/i,
    });
    const stnCard = stnHeading.closest('article')!;
    await user.click(within(stnCard).getByRole('button', { name: /Log Visit Today/i }));
    await user.click(within(stnCard).getByRole('button', { name: /Confirm for Alice Carter/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Pass is now Parked/i);
  });

  it('prompts "Who are you?" picker on first visit, persists selection, and warns when reassigning timer engineer', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('fse-active-user');

    render(<App dataService={dataService} />);

    const picker = await screen.findByRole('dialog', { name: /Who are you\?/i });
    await user.type(within(picker).getByLabelText(/Search engineers/i), 'Bob');
    await user.click(within(picker).getByRole('button', { name: /Bob Singh/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Who are you\?/i })).not.toBeInTheDocument();
    });
    expect(localStorage.getItem('fse-active-user')).toBe('fse-bob');
    const userSelect = screen.getByLabelText(/Active User/i) as HTMLSelectElement;
    expect(userSelect.value).toBe('fse-bob');

    // Open Edit modal on one of Bob's timers and reassign to Alice -> warning appears
    const editBtn = screen.getAllByRole('button', { name: /^Edit /i })[0];
    await user.click(editBtn);
    const editDialog = await screen.findByRole('dialog');
    expect(within(editDialog).getByText(/Timer for: Bob Singh/i)).toBeInTheDocument();

    await user.selectOptions(within(editDialog).getByLabelText(/Field Service Engineer/i), 'fse-alice');
    expect(
      within(editDialog).getByText(/Reassigning timer from Bob Singh to Alice Carter/i)
    ).toBeInTheDocument();
  });

  it('applies airport/status filters in RRC Grid view and opens RenewModal for FixedExpiry airport passes', async () => {
    const user = userEvent.setup();
    await dataService.createTimer(
      {
        title: 'Cardiff (CWL) Fixed Expiry Badge',
        category: 'Airport Pass',
        airportCode: 'CWL',
        airportName: 'Cardiff',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 365,
        warningDays: 30,
        expiryDate: addDays(todayIso(), 20),
      },
      { id: 'rrc-carol', name: 'Carol Davies', role: 'RRC' }
    );

    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));
    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));

    // Filter to CWL only — grid should only show the CWL airport column header
    await user.selectOptions(screen.getByLabelText(/Airport Filter/i), 'CWL');
    const grid = screen.getByTestId('airport-fse-grid');
    expect(within(grid).getByText('CWL')).toBeInTheDocument();
    expect(within(grid).queryByText('LHR')).not.toBeInTheDocument();

    // Click Alice's FixedExpiry CWL badge -> should open Renew Compliance Timer modal
    const aliceRow = within(grid).getByText('Alice Carter').closest('tr')!;
    const cellBtn = within(aliceRow).getByRole('button');
    await user.click(cellBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Renew Compliance Timer/i)).toBeInTheDocument();
  });

  it('allows adding and deleting users (FSE & RRC) via the Users modal', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    // Add a new FSE user
    await user.click(screen.getByRole('button', { name: /Manage Users/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/Full Name/i), 'Alex Taylor');
    await user.selectOptions(within(dialog).getByLabelText(/Role/i), 'FSE');
    await user.type(within(dialog).getByLabelText(/Region/i), 'South East');
    await user.type(within(dialog).getByLabelText(/Email/i), 'alex.taylor@example.test');
    await user.click(within(dialog).getByRole('button', { name: /^Create User$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const userSelect = screen.getByLabelText(/Active User/i) as HTMLSelectElement;
    expect(userSelect.value).toMatch(/^fse-alex-taylor/);

    // Add a new RRC user (Region field should be hidden)
    await user.click(screen.getByRole('button', { name: /Manage Users/i }));
    const rrcDialog = await screen.findByRole('dialog');
    await user.type(within(rrcDialog).getByLabelText(/Full Name/i), 'Sam Coordinator');
    await user.selectOptions(within(rrcDialog).getByLabelText(/Role/i), 'RRC');
    expect(within(rrcDialog).queryByLabelText(/Region/i)).not.toBeInTheDocument();
    await user.type(within(rrcDialog).getByLabelText(/Email/i), 'sam.rrc@example.test');
    await user.click(within(rrcDialog).getByRole('button', { name: /^Create User$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(userSelect.value).toMatch(/^rrc-sam-coordinator/);
    const samOption = Array.from(userSelect.options).find((o) => o.value === userSelect.value);
    expect(samOption?.textContent).toBe('RRC: Sam Coordinator');

    // Delete an RRC user via the Delete Users tab
    await user.click(screen.getByRole('button', { name: /Manage Users/i }));
    const manageDialog = await screen.findByRole('dialog');
    await user.click(within(manageDialog).getByRole('button', { name: /Delete Users/i }));

    const daveRow = within(manageDialog).getByText('Dave Evans').closest('li')!;
    await user.click(within(daveRow).getByRole('button', { name: /^Delete$/i }));
    await user.click(within(daveRow).getByRole('button', { name: /Confirm/i }));

    await waitFor(() => {
      expect(within(manageDialog).queryByText('Dave Evans')).not.toBeInTheDocument();
    });
  });

  it('follows OS/browser colour scheme automatically without a manual light/dark toggle button', async () => {
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    expect(screen.queryByRole('button', { name: /Switch to dark mode/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Switch to light mode/i })).not.toBeInTheDocument();

    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('color-scheme: light dark;');
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain('--navy:          #1f4e78;');
    expect(css).toContain('--page-bg:       #edf3f7;');
    expect(css).toContain('--page-bg:       #121a21;');
    expect(css).toContain('--card-bg:       #1b252e;');
    expect(css).toContain('.text-red-700');
    expect(css).toContain('.hover\\:text-slate-700:hover');
    expect(css).toContain('.hover\\:text-slate-600:hover');
  });

  it('tracks 3-year Airside Driving Permits and 1-year Airside Van Passes in RRC Matrix table and grid', async () => {
    const user = userEvent.setup();
    await dataService.createTimer(
      {
        title: 'Heathrow (LHR) Airside Driving Permit',
        category: 'Airside Driving Permit',
        airportCode: 'LHR',
        airportName: 'Heathrow',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 1095,
        warningDays: 60,
        expiryDate: addDays(todayIso(), 1095),
      },
      { id: 'rrc-carol', name: 'Carol Davies', role: 'RRC' }
    );
    await dataService.createTimer(
      {
        title: 'Heathrow (LHR) Airside Van Pass',
        category: 'Airside Van Pass',
        airportCode: 'LHR',
        airportName: 'Heathrow',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 365,
        warningDays: 30,
        expiryDate: addDays(todayIso(), 365),
      },
      { id: 'rrc-carol', name: 'Carol Davies', role: 'RRC' }
    );

    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));
    await user.selectOptions(screen.getByLabelText(/Airport Filter/i), 'LHR');

    // Both ADP and Van Pass appear in Dispatch Table under default All Airside Passes
    expect(screen.getByText(/Heathrow \(LHR\) Airside Driving Permit/i)).toBeInTheDocument();
    expect(screen.getByText(/Heathrow \(LHR\) Airside Van Pass/i)).toBeInTheDocument();

    // Switch to Airport x FSE Grid and verify stacked Pass / ADP / Van tags for Alice at LHR
    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));
    const grid = screen.getByTestId('airport-fse-grid');
    expect(within(grid).getByText('ADP')).toBeInTheDocument();
    expect(within(grid).getByText('Van')).toBeInTheDocument();

    // Category filter works in Grid view to isolate Airside Driving Permits
    await user.selectOptions(screen.getByLabelText(/Category Filter/i), 'Airside Driving Permit');
    expect(within(grid).queryByText('Van')).not.toBeInTheDocument();
    expect(within(grid).getByText(/1095d/i)).toBeInTheDocument();
  });

  it('opens RRC Dispatch Table pre-filtered when clicking TopBar summary pills', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    // Click "Due Today" pill -> opens RRC Matrix Dispatch Table filtered to Due Today & All Categories
    await user.click(screen.getByRole('button', { name: /Due Today:/i }));
    expect(screen.getByRole('heading', { name: /RRC Dispatch Matrix/i })).toBeInTheDocument();
    expect((screen.getByLabelText(/Status Filter/i) as HTMLSelectElement).value).toBe('Due Today');
    expect((screen.getByLabelText(/Category Filter/i) as HTMLSelectElement).value).toBe('All');

    // Click "Parked / Expired" pill -> switches filter to Overdue
    await user.click(screen.getByRole('button', { name: /Parked \/ Expired:/i }));
    expect((screen.getByLabelText(/Status Filter/i) as HTMLSelectElement).value).toBe('Overdue');
    expect(screen.getAllByText(/Manchester \(MAN\) Airside Pass/i).length).toBeGreaterThan(0);

    // Click "Expiring Soon" pill -> switches filter to Expiring Soon
    await user.click(screen.getByRole('button', { name: /Expiring Soon:/i }));
    expect((screen.getByLabelText(/Status Filter/i) as HTMLSelectElement).value).toBe('Expiring Soon');

    // Click top-left brand title/icon -> resets app fresh and opens "Who are you?" picker
    await user.click(screen.getByRole('button', { name: /FSE Pass Tracker/i }));
    expect(localStorage.getItem('fse-active-user')).toBeNull();
    expect(await screen.findByRole('dialog', { name: /Who are you\?/i })).toBeInTheDocument();
  });
});
