import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
  CreateLocationInput,
  CreateTemplateInput,
  CreateTimerInput,
  CreateUserInput,
  LogVisitInput,
  RenewTimerInput,
  TimerFilter,
  TrackerItem,
  UndoVisitInput,
  UpdateLocationInput,
  UpdateTemplateInput,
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
        id: `fse-${slug}`,
        name: input.name.trim(),
        region: input.region.trim(),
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
    getTemplates: async (includeArchived = false) =>
      data.templates.filter((t) => includeArchived || !t.isArchived),
    createTemplate: async (input: CreateTemplateInput) => {
      const tpl = {
        id: `tpl-custom-${input.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name: input.name.trim(),
        category: input.category,
        airportCode: null,
        airportName: null,
        mode: input.mode,
        defaultIntervalDays: input.defaultIntervalDays,
        defaultWarningDays: input.defaultWarningDays,
        description: input.description ?? '',
        isArchived: false,
        isCustom: true,
      };
      data.templates.push(tpl);
      return tpl;
    },
    updateTemplate: async (id: string, input: UpdateTemplateInput) => {
      const tpl = data.templates.find((t) => t.id === id)!;
      Object.assign(tpl, input);
      return tpl;
    },
    getLocations: async (includeArchived = false) =>
      data.locations
        .filter((l) => includeArchived || !l.isArchived)
        .map((l) => ({
          ...l,
          passCount: data.items.filter((i) => i.airportCode === l.code).length,
        })),
    createLocation: async (input: CreateLocationInput) => {
      const loc = {
        id: `loc-${input.code.toLowerCase()}`,
        code: input.code.toUpperCase(),
        name: input.name,
        region: input.region,
        kind: input.kind,
        isArchived: false,
        updatedAt: new Date().toISOString(),
        updatedBy: 'Test',
      };
      data.locations.push(loc);
      return loc;
    },
    updateLocation: async (id: string, input: UpdateLocationInput) => {
      const loc = data.locations.find((l) => l.id === id)!;
      Object.assign(loc, input);
      return loc;
    },
    deleteLocation: async (id: string) => {
      const idx = data.locations.findIndex((l) => l.id === id);
      if (idx !== -1) data.locations.splice(idx, 1);
      return { ok: true as const };
    },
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
    undoVisit: async (id: string, input: UndoVisitInput, actor: ActorContext) => {
      const item = data.items.find((i) => i.id === id)!;
      item.lastActivityDate = input.restoreLastActivityDate;
      item.expiryDate = addDays(input.restoreLastActivityDate, item.intervalDays ?? 0);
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
        previousExpiryDate: null,
        newExpiryDate: item.expiryDate,
        notes: `Undo of airside visit dated ${input.visitDate}.`,
      });
      return computeTimerStatus(item, today);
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
    expect(userSelect.querySelectorAll('optgroup')).toHaveLength(0);
    const optionValues = Array.from(userSelect.options).map((o) => o.value);
    expect(new Set(optionValues).size).toBe(optionValues.length);
    expect(optionValues).toContain('');
    expect(optionValues.some((v) => v.startsWith('rrc-'))).toBe(false);
    const aliceOption = Array.from(userSelect.options).find((o) => o.value === 'fse-alice');
    expect(aliceOption?.textContent).toBe('Alice Carter (South)');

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
    expect(within(manCard).getByRole('button', { name: /^Log Visit$/i })).toBeInTheDocument();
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

  it('logs a visit on a Parked pass with the normal visit modal, reactivating it', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    const manHeading = await screen.findByRole('heading', {
      name: /Cardiff \(CWL\) Airside Pass/i,
    });
    const manCard = manHeading.closest('article')!;
    expect(within(manCard).getByText(/PARKED · 8d ago/)).toBeInTheDocument();

    await user.click(within(manCard).getByRole('button', { name: /^Log Visit$/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Save Visit for Alice/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      const updatedMan = screen
        .getByRole('heading', { name: /Cardiff \(CWL\) Airside Pass/i })
        .closest('article')!;
      expect(within(updatedMan).getByText(/Active · 60d left/i)).toBeInTheDocument();
    });
  });
  it('keeps RRC Matrix strictly read-only across Dispatch Table and Airport x FSE Grid and logs FSE edits from FSE Timers', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));

    const airportFilter = await screen.findByLabelText(/Airport Filter/i);
    await user.click(screen.getByRole('button', { name: /Dispatch Table/i }));
    await user.selectOptions(airportFilter, 'LGW');

    await waitFor(() => {
      const rows = screen.getAllByRole('row');
      expect(rows.length).toBeGreaterThan(2);
    });

    // Dispatch Table is read-only: no Add Timer, Log Visit Today, Edit, or Renew buttons
    expect(screen.queryByRole('button', { name: /Add Timer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Log Visit Today/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Renew$/i })).not.toBeInTheDocument();

    // Airport x FSE Grid is also read-only: no interactive buttons inside the grid table
    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));
    const grid = await screen.findByTestId('airport-fse-grid');
    expect(within(grid).queryAllByRole('button')).toHaveLength(0);

    // Editing happens on FSE Timers and attributes to the active FSE
    await user.click(screen.getByRole('button', { name: /FSE Timers/i }));
    const editBtn = (await screen.findAllByRole('button', { name: /^Edit /i }))[0];
    await user.click(editBtn);

    const dialog = await screen.findByRole('dialog');
    const notesBox = within(dialog).getByLabelText(/Notes/i);
    await user.clear(notesBox);
    await user.type(notesBox, 'Alice Gatwick note verified');
    await user.click(within(dialog).getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Activity Log/i }));
    await waitFor(() => {
      expect(screen.getByText(/Alice Gatwick note verified/i)).toBeInTheDocument();
    });
    const logRow = screen.getByText(/Alice Gatwick note verified/i).closest('tr')!;
    expect(within(logRow).getAllByText(/Alice Carter/i).length).toBeGreaterThanOrEqual(1);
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
        throw new Error('Pass is now Parked — please retry.');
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

  it('lands directly on read-only RRC Matrix when no FSE is saved (or stale RRC id), prompts FSE picker only for FSE Timers, and allows cancelling back', async () => {
    const user = userEvent.setup();
    localStorage.setItem('fse-active-user', 'rrc-carol');

    render(<App dataService={dataService} />);

    // Lands straight on RRC Matrix with no blocking picker modal
    expect(await screen.findByRole('heading', { name: /RRC Matrix/i })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Who are you\?/i })).not.toBeInTheDocument();
    const userSelect = screen.getByLabelText(/Active User/i) as HTMLSelectElement;
    expect(userSelect.value).toBe('');

    // Clicking FSE Timers opens FSE-only picker; cancelling keeps user on RRC Matrix
    await user.click(screen.getByRole('button', { name: /FSE Timers/i }));
    const picker = await screen.findByRole('dialog', { name: /Who are you\?/i });
    expect(within(picker).queryByText(/RRC Coordinators/i)).not.toBeInTheDocument();

    await user.click(within(picker).getByRole('button', { name: /Back to RRC Matrix/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Who are you\?/i })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: /RRC Matrix/i })).toBeInTheDocument();
    expect(userSelect.value).toBe('');

    // Clicking FSE Timers again and picking Bob Singh switches to FSE Timers and persists
    await user.click(screen.getByRole('button', { name: /FSE Timers/i }));
    const picker2 = await screen.findByRole('dialog', { name: /Who are you\?/i });
    await user.type(within(picker2).getByLabelText(/Search engineers/i), 'Bob');
    await user.click(within(picker2).getByRole('button', { name: /Bob Singh/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Who are you\?/i })).not.toBeInTheDocument();
    });
    expect(localStorage.getItem('fse-active-user')).toBe('fse-bob');
    expect(userSelect.value).toBe('fse-bob');
    expect(await screen.findByRole('heading', { name: /FSE Timers/i })).toBeInTheDocument();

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

  it('applies airport/status filters in read-only RRC Grid view', async () => {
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
      { id: 'fse-alice', name: 'Alice Carter' }
    );

    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));
    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));

    // Filter to CWL only — grid should only show the CWL airport column header and read-only badge
    await user.selectOptions(screen.getByLabelText(/Airport Filter/i), 'CWL');
    const grid = screen.getByTestId('airport-fse-grid');
    expect(within(grid).getByText('CWL')).toBeInTheDocument();
    expect(within(grid).queryByText('LHR')).not.toBeInTheDocument();

    const aliceRow = within(grid).getByText('Alice Carter').closest('tr')!;
    expect(within(aliceRow).queryAllByRole('button')).toHaveLength(0);
    expect(within(aliceRow).getByText(/20d/i)).toBeInTheDocument();
  });

  it('adds and archives a pass template from the Manage Templates screen', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    await user.click(screen.getByRole('menuitem', { name: /Manage Templates/i }));
    const dialog = await screen.findByRole('dialog', { name: /Pass Templates/i });
    await user.type(within(dialog).getByLabelText(/^Name$/i), 'Fire Marshal Training');
    await user.clear(within(dialog).getByLabelText(/Interval \(days\)/i));
    await user.type(within(dialog).getByLabelText(/Interval \(days\)/i), '365');
    await user.clear(within(dialog).getByLabelText(/Warning \(days\)/i));
    await user.type(within(dialog).getByLabelText(/Warning \(days\)/i), '30');
    await user.click(within(dialog).getByRole('button', { name: /^Add$/i }));

    const row = (await within(dialog).findByText('Fire Marshal Training')).closest('tr')!;
    expect(within(row).getByText('Active')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: /Archive/i }));
    expect(within(row).getByText('Archived')).toBeInTheDocument();
  });

  it('closes admin dialogs with the Escape key', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    await user.click(screen.getByRole('menuitem', { name: /Manage Templates/i }));
    expect(await screen.findByRole('dialog', { name: /Pass Templates/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('adds a location from the Locations modal and blocks removing one that has passes', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    await user.click(screen.getByRole('menuitem', { name: /Manage Locations/i }));
    const dialog = await screen.findByRole('dialog', { name: /Locations/i });
    await user.type(within(dialog).getByLabelText(/^Code$/i), 'tst');
    await user.type(within(dialog).getByLabelText(/^Name$/i), 'Test Field');
    await user.click(within(dialog).getByRole('button', { name: /Add location/i }));

    const newRow = (await within(dialog).findByText('TST')).closest('tr')!;
    expect(within(newRow).getByText('Test Field')).toBeInTheDocument();
    expect(within(newRow).getByRole('button', { name: /Remove/i })).not.toBeDisabled();

    const lhrRow = within(dialog).getByText('LHR').closest('tr')!;
    expect(within(lhrRow).getByRole('button', { name: /Remove/i })).toBeDisabled();
  });

  it('allows adding and deleting FSE users via the Users modal without role controls', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    // Add a new FSE user (no Role select)
    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    await user.click(screen.getByRole('menuitem', { name: /Manage Users/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText(/Role/i)).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Full Name/i), 'Alex Taylor');
    await user.type(within(dialog).getByLabelText(/Region/i), 'South East');
    await user.type(within(dialog).getByLabelText(/Email/i), 'alex.taylor@example.test');
    await user.click(within(dialog).getByRole('button', { name: /^Create User$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // F10: creating a user leaves the active user unchanged
    const userSelect = screen.getByLabelText(/Active User/i) as HTMLSelectElement;
    expect(userSelect.value).toBe('fse-alice');

    // Delete Alex Taylor via Delete Users tab (no Role filter)
    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    await user.click(screen.getByRole('menuitem', { name: /Manage Users/i }));
    const manageDialog = await screen.findByRole('dialog');
    await user.click(within(manageDialog).getByRole('button', { name: /Delete Users/i }));
    expect(within(manageDialog).queryByLabelText(/Filter by role/i)).not.toBeInTheDocument();

    const alexRow = within(manageDialog).getByText('Alex Taylor').closest('li')!;
    await user.click(within(alexRow).getByRole('button', { name: /^Delete$/i }));
    await user.click(within(alexRow).getByRole('button', { name: /Confirm/i }));

    await waitFor(() => {
      expect(within(manageDialog).queryByText('Alex Taylor')).not.toBeInTheDocument();
    });
    expect(userSelect.value).toBe('fse-alice');
  });

  it('follows OS/browser colour scheme automatically without a manual light/dark toggle button', async () => {
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    expect(screen.queryByRole('button', { name: /Switch to dark mode/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Switch to light mode/i })).not.toBeInTheDocument();

    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('color-scheme: light dark;');
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain('--canvas: #edf3f7;');
    expect(css).toContain('--canvas: #121a21;');
    expect(css).toContain('--primary: #1f4e78;');
    expect(css).toContain('.text-red-700');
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
      { id: 'fse-alice', name: 'Alice Carter' }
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
      { id: 'fse-alice', name: 'Alice Carter' }
    );

    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));
    await user.click(screen.getByRole('button', { name: /Dispatch Table/i }));
    await user.selectOptions(screen.getByLabelText(/Airport Filter/i), 'LHR');

    // Both ADP and Van Pass appear in Dispatch Table under default All Airside Passes
    // Other South FSEs also hold Heathrow van permits now, so check for presence rather than uniqueness
    expect(screen.getAllByText(/Heathrow \(LHR\) Airside Driving Permit/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Heathrow \(LHR\) Airside Van Pass/i).length).toBeGreaterThan(0);

    // Switch to Airport x FSE Grid and verify stacked Pass / ADP / Van tags for Alice at LHR
    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));
    const grid = screen.getByTestId('airport-fse-grid');
    expect(within(grid).getAllByText('ADP').length).toBeGreaterThan(0);
    expect(within(grid).getAllByText('Van').length).toBeGreaterThan(0);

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
    expect(screen.getByRole('heading', { name: /RRC Matrix/i })).toBeInTheDocument();
    expect((screen.getByLabelText(/Status Filter/i) as HTMLSelectElement).value).toBe('Due Today');
    expect((screen.getByLabelText(/Category Filter/i) as HTMLSelectElement).value).toBe('All');

    // Click "Parked / Expired" pill -> switches filter to Overdue
    await user.click(screen.getByRole('button', { name: /Parked \/ Expired:/i }));
    expect((screen.getByLabelText(/Status Filter/i) as HTMLSelectElement).value).toBe('Overdue');
    expect(screen.getAllByText(/Cardiff \(CWL\) Airside Pass/i).length).toBeGreaterThan(0);

    // Click "Expiring Soon" pill -> switches filter to Expiring Soon
    await user.click(screen.getByRole('button', { name: /Expiring Soon:/i }));
    expect((screen.getByLabelText(/Status Filter/i) as HTMLSelectElement).value).toBe('Expiring Soon');

    // Click top-left brand title/icon -> resets app fresh to read-only RRC Matrix with no blocking picker
    await user.click(screen.getByRole('button', { name: /FSE Pass Tracker/i }));
    expect(localStorage.getItem('fse-active-user')).toBeNull();
    expect(screen.getByRole('heading', { name: /RRC Matrix/i })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Who are you\?/i })).not.toBeInTheDocument();
    expect((screen.getByLabelText(/Active User/i) as HTMLSelectElement).value).toBe('');
  });

  it('requires two-tap confirmation before archiving a timer (F2)', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await screen.findByText(/Heathrow \(LHR\) Airside Pass/i);

    await user.click(screen.getByRole('button', { name: /Edit Heathrow \(LHR\) Airside Pass/i }));
    const dialog = await screen.findByRole('dialog');

    // First tap arms confirmation without closing or archiving
    await user.click(within(dialog).getByRole('button', { name: /^Archive$/i }));
    expect(within(dialog).getByRole('button', { name: /Confirm Archive/i })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Cancel disarm works
    await user.click(within(dialog).getByRole('button', { name: /^Keep$/i }));
    expect(within(dialog).getByRole('button', { name: /^Archive$/i })).toBeInTheDocument();

    // Second tap confirms archive
    await user.click(within(dialog).getByRole('button', { name: /^Archive$/i }));
    await user.click(within(dialog).getByRole('button', { name: /Confirm Archive/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/Heathrow \(LHR\) Airside Pass/i)).not.toBeInTheDocument();
  });

  it('includes custom airport codes in RRC Matrix filter and Airport x FSE Grid, and does not flag Created entries as Backdated (F6, F14)', async () => {
    const user = userEvent.setup();
    await dataService.createTimer(
      {
        title: 'Exeter (EXT) Airside Pass',
        category: 'Airport Pass',
        airportCode: 'EXT',
        airportName: 'Exeter',
        engineerId: 'fse-alice',
        mode: 'Inactivity',
        intervalDays: 60,
        warningDays: 21,
        lastActivityDate: addDays(todayIso(), -10),
      },
      { id: 'fse-alice', name: 'Alice Carter' }
    );

    render(<App dataService={dataService} />);
    await screen.findByText(/Exeter \(EXT\) Airside Pass/i);

    // Custom airport EXT appears in RRC Matrix filter and grid
    await user.click(screen.getByRole('button', { name: /RRC Matrix/i }));
    await user.click(screen.getByRole('button', { name: /Dispatch Table/i }));
    const airportFilter = await screen.findByLabelText(/Airport Filter/i);
    await user.selectOptions(airportFilter, 'EXT');
    expect(screen.getByText(/Exeter \(EXT\) Airside Pass/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));
    const grid = screen.getByTestId('airport-fse-grid');
    expect(within(grid).getByText('EXT')).toBeInTheDocument();

    // F14: Created entry with earlier lastActivityDate is NOT flagged "Backdated"
    await user.click(screen.getByRole('button', { name: /Activity Log/i }));
    const createdRow = (await screen.findByText(/Exeter \(EXT\) Airside Pass/i)).closest('tr')!;
    expect(within(createdRow).getByText(/^Created$/i)).toBeInTheDocument();
    expect(within(createdRow).queryByText(/Backdated/i)).not.toBeInTheDocument();
  });
  it('offers Undo after a one-tap visit and reverts it through the toast', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    const stnHeading = await screen.findByRole('heading', {
      name: /Stansted \(STN\) Airside Pass/i,
    });
    const stnCard = stnHeading.closest('article')!;
    await user.click(within(stnCard).getByRole('button', { name: /Log Visit Today/i }));
    await user.click(within(stnCard).getByRole('button', { name: /Confirm for Alice Carter/i }));

    const toast = await screen.findByRole('status');
    expect(toast).toHaveTextContent(/Logged today's visit/i);
    await user.click(within(toast).getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText(/Undid visit for Stansted/i)).toBeInTheDocument();
  });

  it('requires a second press to save a visit dated more than 14 days ago', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    const stnHeading = await screen.findByRole('heading', {
      name: /Stansted \(STN\) Airside Pass/i,
    });
    const stnCard = stnHeading.closest('article')!;
    await user.click(within(stnCard).getByRole('button', { name: /^Backdate$/i }));

    const dateInput = document.getElementById('visit-date') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: addDays(todayIso(), -30) } });
    await user.click(screen.getByRole('button', { name: /Save Visit for Alice/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/more than 14 days ago/i);
    await user.click(screen.getByRole('button', { name: /Confirm older visit date/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sorts Dispatch Table columns, groups rows by engineer and exports the visible rows as CSV', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('fse-active-user');
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:mock-csv');
    const revokeObjectURL = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    // jsdom cannot navigate to blob URLs; stub the synthetic download click.
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      render(<App dataService={dataService} />);
      await screen.findByRole('heading', { name: /RRC Matrix/i });
      await user.click(screen.getByRole('button', { name: /Dispatch Table/i }));

      const engineerHeader = screen.getByRole('button', { name: /^Engineer/i }).closest('th')!;
      await user.click(screen.getByRole('button', { name: /^Engineer/i }));
      expect(engineerHeader).toHaveAttribute('aria-sort', 'ascending');
      await user.click(screen.getByRole('button', { name: /^Engineer/i }));
      expect(engineerHeader).toHaveAttribute('aria-sort', 'descending');

      await user.selectOptions(screen.getByLabelText('Group by'), 'engineer');
      expect(document.querySelectorAll('th[scope="colgroup"]').length).toBeGreaterThan(0);

      await user.click(screen.getByRole('button', { name: /Export CSV/i }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      clickSpy.mockRestore();
    }
  });

  it('filters the Activity Log by activity date range and clears it', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);
    await user.click(await screen.findByRole('button', { name: /Activity Log/i }));

    const counter = await screen.findByText(/Showing \d+ of \d+ entries/i);
    const total = counter.textContent;

    fireEvent.change(screen.getByLabelText('Activity from'), { target: { value: '2999-01-01' } });
    expect(await screen.findByText(/Showing 0 of \d+ entries/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear dates/i }));
    expect(await screen.findByText(total!)).toBeInTheDocument();
  });

  it('asks for a second press before a renewal shortens the current expiry', async () => {
    const user = userEvent.setup();
    render(<App dataService={dataService} />);

    const renewButtons = await screen.findAllByRole('button', { name: /^Renew$/i });
    await user.click(renewButtons[0]);

    const currentExpiry = /Current expiry: (\d{4}-\d{2}-\d{2})/.exec(
      document.querySelector('#renew-expiry')!.closest('form')!.textContent ?? ''
    );
    // Move the completion date back so the shorter expiry still satisfies the form's min constraint.
    fireEvent.change(document.getElementById('renew-completion') as HTMLInputElement, {
      target: { value: addDays(todayIso(), -400) },
    });
    const expiryInput = document.getElementById('renew-expiry') as HTMLInputElement;
    fireEvent.change(expiryInput, { target: { value: addDays(currentExpiry![1], -1) } });
    expect(screen.getByText(/earlier than the current expiry/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Save Renewal for/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/earlier than the current one/i);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Confirm shorter expiry/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the RRC Matrix on the Airport x FSE Grid and shows Export CSV only in the Dispatch Table', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('fse-active-user');
    render(<App dataService={dataService} />);

    expect(await screen.findByTestId('airport-fse-grid')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export CSV/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Dispatch Table/i }));
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Airport × FSE Grid/i }));
    expect(screen.queryByRole('button', { name: /Export CSV/i })).not.toBeInTheDocument();
  });

  it('filters the RRC Matrix by FSE region across the grid and dispatch table', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('fse-active-user');
    render(<App dataService={dataService} />);

    const grid = await screen.findByTestId('airport-fse-grid');
    expect(within(grid).getByText('Alice Carter')).toBeInTheDocument();
    expect(within(grid).getByText('Callum Reid')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Region Filter'), 'North');
    expect(within(grid).queryByText('Alice Carter')).not.toBeInTheDocument();
    expect(within(grid).getByText('Callum Reid')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Dispatch Table/i }));
    const table = screen.getByRole('table');
    expect(within(table).queryByText('Alice Carter')).not.toBeInTheDocument();
    expect(within(table).getAllByText('Callum Reid').length).toBeGreaterThan(0);
  });

  it('limits Airport x FSE Grid columns to the selected region\'s airports', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('fse-active-user');
    render(<App dataService={dataService} />);

    const grid = await screen.findByTestId('airport-fse-grid');
    expect(within(grid).getByText('LHR')).toBeInTheDocument();
    expect(within(grid).getByText('MAN')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Region Filter'), 'North');
    expect(within(grid).queryByText('LHR')).not.toBeInTheDocument();
    expect(within(grid).queryByText('LGW')).not.toBeInTheDocument();
    expect(within(grid).getByText('MAN')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Region Filter'), 'All');
    expect(within(grid).getByText('LHR')).toBeInTheDocument();
  });
});
