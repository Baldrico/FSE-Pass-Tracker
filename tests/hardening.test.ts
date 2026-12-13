// @vitest-environment node
/** Regression tests for review findings F1 (store corruption) and F2 (unauthenticated reset). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { JsonStore } from '../server/store';

const fixedNow = () => new Date('2026-12-07T12:00:00.000Z');
const actor = { 'x-actor-id': 'fse-alice', 'x-actor-name': 'Alice Carter' };

describe('review hardening', () => {
  let tmpDir: string;
  let storePath: string;
  let store: JsonStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-hard-'));
    storePath = path.join(tmpDir, 'store.json');
    store = new JsonStore(storePath, fixedNow);
  });

  afterEach(() => {
    delete process.env.ENABLE_SEED_RESET;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const engineerId = () => store.getUsers()[0].id;

  describe('F1: out-of-range schedules are rejected and never stored', () => {
    it('rejects an absurd intervalDays on create and leaves the list working', async () => {
      const app = createApp(store, {});
      const before = store.getTimers().length;
      const res = await request(app).post('/api/timers').set(actor).send({
        title: 'Huge',
        category: 'Airport Pass',
        airportCode: 'ZZZ',
        engineerId: engineerId(),
        mode: 'Inactivity',
        intervalDays: 1e12,
        warningDays: 21,
        lastActivityDate: '2026-12-01',
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/intervalDays/);

      const list = await request(app).get('/api/timers');
      expect(list.status).toBe(200);
      expect(store.getTimers().length).toBe(before);
      expect(fs.readFileSync(storePath, 'utf8')).not.toContain('NaN');
    });

    it('rejects an absurd intervalDays on PATCH without mutating the stored timer', async () => {
      const app = createApp(store, {});
      const target = store.getTimers()[0];
      const res = await request(app)
        .patch(`/api/timers/${target.id}`)
        .set(actor)
        .send({ intervalDays: 1e12 });
      expect(res.status).toBe(400);

      const after = store.getTimers({ includeArchived: true }).find((t) => t.id === target.id);
      expect(after?.intervalDays).toBe(target.intervalDays);
      expect(after?.expiryDate).toBe(target.expiryDate);
      expect((await request(app).get('/api/timers')).status).toBe(200);
    });

    it('rejects warningDays above the maximum', async () => {
      const app = createApp(store, {});
      const res = await request(app).post('/api/timers').set(actor).send({
        title: 'Far warning',
        category: 'Training',
        engineerId: engineerId(),
        mode: 'FixedExpiry',
        warningDays: 1e12,
        expiryDate: '2030-01-01',
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/warningDays/);
    });

    it('still accepts intervals at the boundary', async () => {
      store.createLocation({ code: 'QQQ', name: 'Test Airport', region: 'South', kind: 'Airport' }, { id: 'test', name: 'Test' });
      const app = createApp(store, {});
      const res = await request(app).post('/api/timers').set(actor).send({
        title: 'Max window',
        category: 'Airport Pass',
        airportCode: 'QQQ',
        engineerId: engineerId(),
        mode: 'Inactivity',
        intervalDays: 3650,
        warningDays: 365,
        lastActivityDate: '2026-12-01',
      });
      expect(res.status).toBe(201);
    });

    it('loads a store that already contains a bad record and keeps the other timers visible', () => {
      const good = store.getTimers().length;
      const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      raw.items[0].expiryDate = 'NaN-NaN-NaN';
      raw.items[0].mode = 'FixedExpiry';
      fs.writeFileSync(storePath, JSON.stringify(raw));

      const reloaded = new JsonStore(storePath, fixedNow);
      expect(reloaded.getTimers().length).toBe(good - 1);
    });
  });

  describe('F2: reset is disabled by default and needs confirmation when enabled', () => {
    it('returns 404 when ENABLE_SEED_RESET is not set and leaves data intact', async () => {
      const app = createApp(store, {});
      const before = fs.readFileSync(storePath, 'utf8');
      const res = await request(app)
        .post('/api/seed/reset')
        .set('x-confirm-reset', 'RESET-ALL-DATA');
      expect(res.status).toBe(404);
      expect(fs.readFileSync(storePath, 'utf8')).toBe(before);
    });

    it('requires the confirmation header when enabled', async () => {
      process.env.ENABLE_SEED_RESET = 'true';
      const app = createApp(store, {});
      const res = await request(app).post('/api/seed/reset');
      expect(res.status).toBe(400);
    });

    it('backs up the store before resetting when enabled and confirmed', async () => {
      process.env.ENABLE_SEED_RESET = 'true';
      const app = createApp(store, {});
      await request(app)
        .post('/api/timers')
        .set(actor)
        .send({
          title: 'Keep me',
          category: 'Training',
          engineerId: engineerId(),
          mode: 'FixedExpiry',
          warningDays: 30,
          expiryDate: '2031-01-01',
        });
      const res = await request(app)
        .post('/api/seed/reset')
        .set('x-confirm-reset', 'RESET-ALL-DATA');
      expect(res.status).toBe(200);
      expect(fs.existsSync(res.body.backupPath)).toBe(true);
      expect(fs.readFileSync(res.body.backupPath, 'utf8')).toContain('Keep me');
      expect(fs.readFileSync(storePath, 'utf8')).not.toContain('Keep me');
    });
  });
});
