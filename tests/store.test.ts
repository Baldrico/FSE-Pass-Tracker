// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, JsonStore } from '../server/store';
import { DomainValidationError } from '../src/domain/statusEngine';
import type { ActorContext, UrgencyTier } from '../src/types/tracker';

const aliceActor: ActorContext = { id: 'fse-alice', name: 'Alice Carter' };
const fixedNow = () => new Date('2026-12-07T12:00:00.000Z');

describe('JsonStore & dynamic seed', () => {
  let tmpDir: string;
  let storePath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-store-'));
    storePath = path.join(tmpDir, 'store.json');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-seeds when store.json does not exist with 20 FSEs, 39 templates (16 UK airports), and all 6 urgency tiers', () => {
    expect(fs.existsSync(storePath)).toBe(false);
    const store = new JsonStore(storePath, fixedNow);

    expect(fs.existsSync(storePath)).toBe(true);
    const users = store.getUsers();
    expect(users).toHaveLength(20);
    expect(users.every((u) => u.id.startsWith('fse-'))).toBe(true);
    expect('role' in users[0]).toBe(false);

    const templates = store.getTemplates();
    expect(templates).toHaveLength(39);
    expect(templates.filter((t) => t.category === 'Airport Pass')).toHaveLength(16);
    expect(templates.filter((t) => t.category === 'Airside Driving Permit')).toHaveLength(1);
    expect(templates.filter((t) => t.category === 'Airside Van Pass')).toHaveLength(1);
    expect(templates.filter((t) => t.category === 'Security Clearance')).toHaveLength(5);
    expect(templates.filter((t) => t.category === 'Vehicle')).toHaveLength(5);
    expect(templates.filter((t) => t.category === 'Training')).toHaveLength(8);
    expect(templates.filter((t) => t.category === 'Tools & Calibration')).toHaveLength(3);
    expect(templates.filter((t) => t.category !== 'Airport Pass')).toHaveLength(23);

    const timers = store.getTimers();
    expect(timers.length).toBeGreaterThanOrEqual(110);

    const tiers = new Set<UrgencyTier>(timers.map((t) => t.urgencyTier));
    expect(tiers.has('green')).toBe(true);
    expect(tiers.has('yellow')).toBe(true);
    expect(tiers.has('orange')).toBe(true);
    expect(tiers.has('red')).toBe(true);
    expect(tiers.has('flashing')).toBe(true);
    expect(tiers.has('overdue')).toBe(true);

    const aliceTiers = new Set<UrgencyTier>(
      store.getTimers({ engineerId: 'fse-alice' }).map((t) => t.urgencyTier)
    );
    expect(aliceTiers).toEqual(
      new Set<UrgencyTier>(['green', 'yellow', 'orange', 'red', 'flashing', 'overdue'])
    );

    expect(timers.some((t) => t.status === 'Parked')).toBe(true);
    expect(timers.some((t) => t.status === 'Expired')).toBe(true);
  });

  it('rejects duplicate active airport passes for the same engineer+airport, then allows creation after archiving', () => {
    const store = new JsonStore(storePath, fixedNow);
    const alicePasses = store.getTimers({ engineerId: 'fse-alice', category: 'Airport Pass' });
    const existing = alicePasses[0];
    expect(existing.airportCode).toBeTruthy();

    expect(() =>
      store.createTimer(
        {
          title: `${existing.airportName} (${existing.airportCode}) Duplicate Pass`,
          category: 'Airport Pass',
          airportCode: existing.airportCode,
          airportName: existing.airportName,
          engineerId: 'fse-alice',
          mode: 'Inactivity',
          intervalDays: 60,
          warningDays: 14,
          lastActivityDate: '2026-12-01',
        },
        aliceActor
      )
    ).toThrow(DomainValidationError);

    store.archiveTimer(existing.id, aliceActor);

    const recreated = store.createTimer(
      {
        title: `${existing.airportName} (${existing.airportCode}) Reissued Pass`,
        category: 'Airport Pass',
        airportCode: existing.airportCode,
        airportName: existing.airportName,
        engineerId: 'fse-alice',
        mode: 'Inactivity',
        intervalDays: 60,
        warningDays: 14,
        lastActivityDate: '2026-12-07',
      },
      aliceActor
    );
    expect(recreated.airportCode).toBe(existing.airportCode);
    expect(recreated.status).toBe('Active');
  });

  it('handles 10 parallel logVisit mutations without corrupting JSON and records 10 distinct audit entries', async () => {
    const store = new JsonStore(storePath, fixedNow);
    const activePasses = store
      .getTimers({ category: 'Airport Pass', status: 'Live' })
      .slice(0, 10);
    expect(activePasses).toHaveLength(10);

    const beforeAuditCount = store.getAuditLog().length;

    await Promise.all(
      activePasses.map((pass, idx) =>
        Promise.resolve().then(() =>
          store.logVisit(
            pass.id,
            { activityDate: '2026-12-07', notes: `Parallel swipe #${idx + 1}` },
            aliceActor
          )
        )
      )
    );

    const rawOnDisk = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(rawOnDisk) as { auditLog: unknown[] };
    expect(parsed.auditLog.length).toBe(beforeAuditCount + 10);

    const freshReader = new JsonStore(storePath, fixedNow);
    const recentAudits = freshReader
      .getAuditLog()
      .filter((e) => e.notes.startsWith('Parallel swipe #'));
    expect(recentAudits).toHaveLength(10);
  });

  it('migrates legacy store.json by stripping RRC users and role properties on load', () => {
    const legacy = {
      users: [
        {
          id: 'rrc-carol',
          name: 'Carol Davies',
          role: 'RRC',
          region: '',
          email: 'rrc-carol@example.test',
        },
        {
          id: 'fse-alice',
          name: 'Alice Carter',
          role: 'FSE',
          region: 'South East',
          email: 'fse-alice@example.test',
        },
      ],
      templates: [
        {
          id: 'tpl-retired-site',
          name: 'Retired Site (XXX) Airside Pass',
          category: 'Airport Pass',
          airportCode: 'XXX',
          airportName: 'Retired Site',
          mode: 'Inactivity',
          defaultIntervalDays: 60,
          defaultWarningDays: 21,
          description: 'Retired',
        },
      ],
      items: [],
      auditLog: [],
    };
    fs.writeFileSync(storePath, JSON.stringify(legacy), 'utf8');

    const store = new JsonStore(storePath, fixedNow);
    expect(store.getUsers()).toEqual([
      {
        id: 'fse-alice',
        name: 'Alice Carter',
        region: 'South East',
        email: 'fse-alice@example.test',
      },
    ]);
    expect(store.getTemplates().some((t) => t.id === 'tpl-retired-site')).toBe(false);
    expect(store.getTemplates()).toHaveLength(39);
  });
});

describe('JsonStore.undoVisit', () => {
  let tmpDir: string;
  let storePath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-undo-'));
    storePath = path.join(tmpDir, 'store.json');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function findVisitableTimer(store: JsonStore) {
    const today = '2026-12-07';
    const item = store
      .getTimers()
      .find((t) => t.mode === 'Inactivity' && t.status !== 'Parked' && (t.lastActivityDate ?? '') < today);
    expect(item).toBeDefined();
    return item!;
  }

  it('restores the previous last-activity date and expiry, and keeps the visit in the audit log', () => {
    const store = new JsonStore(storePath, fixedNow);
    const before = findVisitableTimer(store);
    const afterVisit = store.logVisit(before.id, { activityDate: '2026-12-07' }, aliceActor);

    const restored = store.undoVisit(
      before.id,
      {
        expectedUpdatedAt: afterVisit.updatedAt,
        visitDate: '2026-12-07',
        restoreLastActivityDate: before.lastActivityDate!,
      },
      aliceActor
    );

    expect(restored.lastActivityDate).toBe(before.lastActivityDate);
    expect(restored.expiryDate).toBe(before.expiryDate);

    const log = store.getAuditLog({ trackerItemId: before.id });
    expect(log[0].actionType).toBe('Updated');
    expect(log[0].notes).toContain('2026-12-07');
    expect(log.some((e) => e.actionType === 'Visit')).toBe(true);
  });

  it('refuses to undo when the timer changed after the visit', () => {
    // A ticking clock so the later edit gets a distinct updatedAt from the visit.
    let tick = 0;
    const ticking = () => new Date(Date.parse('2026-12-07T12:00:00.000Z') + tick++ * 1000);
    const store = new JsonStore(storePath, ticking);
    const before = findVisitableTimer(store);
    const afterVisit = store.logVisit(before.id, { activityDate: '2026-12-07' }, aliceActor);
    store.updateTimer(
      before.id,
      { notes: 'edited later', expectedUpdatedAt: afterVisit.updatedAt },
      aliceActor
    );

    expect(() =>
      store.undoVisit(
        before.id,
        {
          expectedUpdatedAt: afterVisit.updatedAt,
          visitDate: '2026-12-07',
          restoreLastActivityDate: before.lastActivityDate!,
        },
        aliceActor
      )
    ).toThrow(ConflictError);
  });

  it('rejects a restore date in the future', () => {
    const store = new JsonStore(storePath, fixedNow);
    const before = findVisitableTimer(store);
    const afterVisit = store.logVisit(before.id, { activityDate: '2026-12-07' }, aliceActor);

    expect(() =>
      store.undoVisit(
        before.id,
        {
          expectedUpdatedAt: afterVisit.updatedAt,
          visitDate: '2026-12-07',
          restoreLastActivityDate: '2027-01-01',
        },
        aliceActor
      )
    ).toThrow(DomainValidationError);
  });
});
