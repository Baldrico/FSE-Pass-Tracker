// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { JsonStore } from '../server/store';
import { DomainValidationError } from '../src/domain/statusEngine';
import type { ActorContext } from '../src/types/tracker';

const alice: ActorContext = { id: 'fse-alice', name: 'Alice Carter' };
const fixedNow = () => new Date('2026-12-07T12:00:00.000Z');

describe('review hardening', () => {
  let tmpDir: string;
  let storePath: string;
  let store: JsonStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-hardening-'));
    storePath = path.join(tmpDir, 'store.json');
    store = new JsonStore(storePath, fixedNow);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('refuses to edit or re-archive an archived pass', () => {
    const item = store.getTimers().find((t) => t.engineerId === 'fse-alice' && !t.isArchived)!;
    store.archiveTimer(item.id, alice);
    expect(() => store.updateTimer(item.id, { notes: 'late edit' }, alice)).toThrow(/Archived passes cannot be edited/);
    expect(() => store.archiveTimer(item.id, alice)).toThrow(DomainValidationError);
  });

  it('caps free-text lengths', () => {
    expect(() =>
      store.createTimer(
        {
          title: 'x'.repeat(201),
          category: 'Training',
          engineerId: 'fse-alice',
          mode: 'FixedExpiry',
          intervalDays: 365,
          warningDays: 30,
          expiryDate: '2027-06-01',
        },
        alice
      )
    ).toThrow(/Title must be 200 characters or fewer/);
    expect(() =>
      store.createTemplate(
        {
          name: 'Ok',
          category: 'Training',
          mode: 'FixedExpiry',
          defaultIntervalDays: 365,
          defaultWarningDays: 30,
          description: 'y'.repeat(501),
        },
        alice
      )
    ).toThrow(/Description must be 500 characters or fewer/);
  });

  it('writes the store file with owner-only permissions', () => {
    const mode = fs.statSync(storePath).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  describe('API', () => {
    it('rejects writes that do not say who is making them', async () => {
      const app = createApp(store);
      const res = await request(app).post('/api/locations').send({ code: 'ZZZ', name: 'Zed', region: 'South', kind: 'Other' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/x-actor-id/);
    });

    it('does not advertise the server or allow cross-origin reads', async () => {
      const app = createApp(store);
      const res = await request(app).get('/api/health').set('Origin', 'https://example.test');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });
  });
});
