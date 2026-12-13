// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, JsonStore } from '../server/store';
import { DomainValidationError } from '../src/domain/statusEngine';
import type { ActorContext } from '../src/types/tracker';

const admin: ActorContext = { id: 'admin', name: 'Admin' };
const alice: ActorContext = { id: 'fse-alice', name: 'Alice Carter' };
const fixedNow = () => new Date('2026-12-07T12:00:00.000Z');

describe('managed locations', () => {
  let tmpDir: string;
  let storePath: string;
  let store: JsonStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-locations-'));
    storePath = path.join(tmpDir, 'store.json');
    store = new JsonStore(storePath, fixedNow);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds the built-in airports as active Airport locations with a region', () => {
    const locs = store.getLocations();
    expect(locs.length).toBe(16);
    const lhr = locs.find((l) => l.code === 'LHR');
    expect(lhr).toMatchObject({ kind: 'Airport', region: 'South', isArchived: false, passCount: expect.any(Number) });
    expect(locs.find((l) => l.code === 'MAN')?.region).toBe('North');
  });

  it('creates, validates and rejects duplicate or malformed codes', () => {
    const created = store.createLocation(
      { code: ' ttt ', name: 'Test Depot', region: 'South', kind: 'Depot' },
      admin
    );
    expect(created.code).toBe('TTT');
    expect(() =>
      store.createLocation({ code: 'TTT', name: 'Again', region: 'South', kind: 'Depot' }, admin)
    ).toThrow(DomainValidationError);
    expect(() =>
      store.createLocation({ code: 'TOOLONG', name: 'Bad', region: 'South', kind: 'Airport' }, admin)
    ).toThrow(/3 or 4/);
    expect(() =>
      store.createLocation({ code: 'ABC', name: 'Bad type', region: 'South', kind: 'Hangar' as never }, admin)
    ).toThrow(/type/);
  });

  it('only lets airside passes sit at active Airport locations', () => {
    store.createLocation({ code: 'DEP', name: 'North Depot', region: 'North', kind: 'Depot' }, admin);
    expect(() =>
      store.createTimer(
        {
          title: 'Depot airside pass',
          category: 'Airport Pass',
          airportCode: 'DEP',
          engineerId: alice.id,
          mode: 'Inactivity',
          intervalDays: 60,
          warningDays: 21,
          lastActivityDate: '2026-12-01',
        },
        alice
      )
    ).toThrow(/Airport locations/);

    store.updateLocation(store.getLocations().find((l) => l.code === 'NWI')!.id, { isArchived: true }, admin);
    expect(() =>
      store.createTimer(
        {
          title: 'Norwich pass',
          category: 'Airport Pass',
          airportCode: 'NWI',
          engineerId: alice.id,
          mode: 'Inactivity',
          intervalDays: 60,
          warningDays: 21,
          lastActivityDate: '2026-12-01',
        },
        alice
      )
    ).toThrow(/not an active location/);
  });

  it('takes the airport name from the managed location when a pass is created', () => {
    store.createLocation({ code: 'zet', name: 'Zetland Field', region: 'South', kind: 'Airport' }, admin);
    const item = store.createTimer(
      {
        title: 'Zetland pass',
        category: 'Airport Pass',
        airportCode: 'zet',
        airportName: 'Something else',
        engineerId: alice.id,
        mode: 'Inactivity',
        intervalDays: 60,
        warningDays: 21,
        lastActivityDate: '2026-12-01',
      },
      alice
    );
    expect(item.airportCode).toBe('ZET');
    expect(item.airportName).toBe('Zetland Field');
  });

  it('blocks removal of a location that has passes, but allows removal once unused', () => {
    const lhr = store.getLocations().find((l) => l.code === 'LHR')!;
    expect(lhr.passCount).toBeGreaterThan(0);
    expect(() => store.deleteLocation(lhr.id, admin)).toThrow(ConflictError);

    const spare = store.createLocation({ code: 'SPR', name: 'Spare', region: 'South', kind: 'Other' }, admin);
    expect(store.deleteLocation(spare.id, admin)).toEqual({ ok: true });
    expect(store.getLocations({ includeArchived: true }).some((l) => l.code === 'SPR')).toBe(false);
  });

  it('archives and restores locations, keeping them out of the active list while archived', () => {
    const loc = store.getLocations().find((l) => l.code === 'CWL')!;
    store.updateLocation(loc.id, { isArchived: true }, admin);
    expect(store.getLocations().some((l) => l.code === 'CWL')).toBe(false);
    expect(store.getLocations({ includeArchived: true }).some((l) => l.code === 'CWL')).toBe(true);
    store.updateLocation(loc.id, { isArchived: false }, admin);
    expect(store.getLocations().some((l) => l.code === 'CWL')).toBe(true);

    const actions = store.getAuditLog().filter((e) => e.trackerItemId === 'location:CWL').map((e) => e.notes.split('.')[0]);
    expect(actions).toEqual(['Restored', 'Archived']);
  });

  it('will not change an airport with airside passes to another type', () => {
    const lhr = store.getLocations().find((l) => l.code === 'LHR')!;
    expect(() => store.updateLocation(lhr.id, { kind: 'Depot' }, admin)).toThrow(/must stay an Airport/);
  });

  it('migrates an older store without locations, adding codes already used by timers', () => {
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    delete raw.locations;
    delete raw.locationLog;
    raw.items.push({
      ...raw.items[0],
      id: 'legacy-1',
      airportCode: 'XYZ',
      airportName: 'Legacy Field',
      category: 'Airport Pass',
    });
    fs.writeFileSync(storePath, JSON.stringify(raw), 'utf8');

    const migrated = new JsonStore(storePath, fixedNow);
    const xyz = migrated.getLocations({ includeArchived: true }).find((l) => l.code === 'XYZ');
    expect(xyz).toMatchObject({ name: 'Legacy Field', kind: 'Airport' });
    expect(migrated.getLocations().some((l) => l.code === 'LHR')).toBe(true);
  });
});
