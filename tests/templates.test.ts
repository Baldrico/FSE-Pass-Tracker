// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonStore } from '../server/store';
import { DomainValidationError } from '../src/domain/statusEngine';
import type { ActorContext } from '../src/types/tracker';

const admin: ActorContext = { id: 'admin', name: 'Admin' };
const fixedNow = () => new Date('2026-12-07T12:00:00.000Z');

describe('pass templates', () => {
  let tmpDir: string;
  let storePath: string;
  let store: JsonStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-templates-'));
    storePath = path.join(tmpDir, 'store.json');
    store = new JsonStore(storePath, fixedNow);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const validInput = {
    name: 'Fire Marshal Training',
    category: 'Training' as const,
    mode: 'FixedExpiry' as const,
    defaultIntervalDays: 365,
    defaultWarningDays: 30,
    description: 'Annual refresher',
  };

  it('adds a compliance template that survives a restart', () => {
    const created = store.createTemplate(validInput, admin);
    expect(created).toMatchObject({ category: 'Training', isCustom: true, isArchived: false });
    expect(created.id.startsWith('tpl-custom-fire-marshal-training')).toBe(true);

    const reloaded = new JsonStore(storePath, fixedNow);
    expect(reloaded.getTemplates().some((t) => t.id === created.id)).toBe(true);
  });

  it('rejects airside and airport categories, bad intervals, and warnings not shorter than the interval', () => {
    expect(() => store.createTemplate({ ...validInput, category: 'Airport Pass' }, admin)).toThrow(DomainValidationError);
    expect(() => store.createTemplate({ ...validInput, category: 'Airside Van Pass' }, admin)).toThrow(/Under Locations|Locations/);
    expect(() => store.createTemplate({ ...validInput, defaultIntervalDays: 0 }, admin)).toThrow(/interval/);
    expect(() => store.createTemplate({ ...validInput, defaultWarningDays: 365 }, admin)).toThrow(/less than the default interval/);
    expect(() => store.createTemplate({ ...validInput, name: '   ' }, admin)).toThrow(/name/);
  });

  it('edits a template, keeps the change after restart, and logs it', () => {
    const tpl = store.getTemplates().find((t) => t.id === 'tpl-gsat')!;
    store.updateTemplate(tpl.id, { name: 'GSAT Renewal', defaultIntervalDays: 1000, defaultWarningDays: 50 }, admin);

    const reloaded = new JsonStore(storePath, fixedNow);
    const after = reloaded.getTemplates().find((t) => t.id === 'tpl-gsat')!;
    expect(after).toMatchObject({ name: 'GSAT Renewal', defaultIntervalDays: 1000, defaultWarningDays: 50 });
    const entry = reloaded.getAuditLog().find((e) => e.trackerItemId === 'template:tpl-gsat')!;
    expect(entry).toMatchObject({ actionType: 'Template', notes: expect.stringMatching(/^Updated\./) });
    expect(entry.notes).toMatch(/interval to 1000d \(was 1825d\)/);
  });

  it('archives a template out of the picker but keeps it in the admin list', () => {
    const tpl = store.getTemplates().find((t) => t.id === 'tpl-first-aid')!;
    store.updateTemplate(tpl.id, { isArchived: true }, admin);

    expect(store.getTemplates().some((t) => t.id === tpl.id)).toBe(false);
    expect(store.getTemplates({ includeArchived: true }).some((t) => t.id === tpl.id)).toBe(true);
    store.updateTemplate(tpl.id, { isArchived: false }, admin);
    expect(store.getTemplates().some((t) => t.id === tpl.id)).toBe(true);
  });

  it('does not change existing passes when a template changes', () => {
    const item = store.createTimer(
      {
        title: 'Training pass',
        category: 'Training',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 365,
        warningDays: 30,
        expiryDate: '2027-06-01',
      },
      admin
    );
    store.updateTemplate('tpl-first-aid', { defaultIntervalDays: 400, defaultWarningDays: 40 }, admin);
    const after = store.getTimers().find((t) => t.id === item.id)!;
    expect(after.intervalDays).toBe(365);
    expect(after.expiryDate).toBe('2027-06-01');
  });

  it('keeps admin-added and edited templates when an older store is loaded', () => {
    const custom = store.createTemplate(validInput, admin);
    store.updateTemplate('tpl-gsat', { name: 'GSAT Edited' }, admin);

    const reloaded = new JsonStore(storePath, fixedNow);
    expect(reloaded.getTemplates().some((t) => t.id === custom.id)).toBe(true);
    expect(reloaded.getTemplates().find((t) => t.id === 'tpl-gsat')?.name).toBe('GSAT Edited');
  });
});
