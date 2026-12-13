// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { JsonStore } from '../server/store';
import type { ActivityLogEntry, TrackerItemWithStatus } from '../src/types/tracker';

const fixedNow = () => new Date('2026-12-07T12:00:00.000Z');

describe('Express REST API', () => {
  let tmpDir: string;
  let store: JsonStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fse-pass-api-'));
    store = new JsonStore(path.join(tmpDir, 'store.json'), fixedNow);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('responds to GET and HEAD /api/health and returns 404 JSON for unknown /api routes', async () => {
    const app = createApp(store);

    const getRes = await request(app).get('/api/health');
    expect(getRes.status).toBe(200);
    expect(getRes.body).toEqual({ status: 'ok', today: '2026-12-07' });

    const headRes = await request(app).head('/api/health');
    expect(headRes.status).toBe(200);

    const missingRes = await request(app).get('/api/does-not-exist');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body).toEqual({ error: 'API route not found' });
  });

  it('filters timers by category and rejects duplicate airport pass creation', async () => {
    const app = createApp(store);

    const listRes = await request(app).get('/api/timers?category=Airport%20Pass');
    expect(listRes.status).toBe(200);
    const passes = listRes.body as TrackerItemWithStatus[];
    expect(passes.length).toBeGreaterThan(50);
    expect(passes.every((p) => p.category === 'Airport Pass')).toBe(true);

    // Create new airport pass for Alice at CWL (she doesn't hold CWL in seed)
    const createRes = await request(app)
      .post('/api/timers')
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        title: 'Cardiff (CWL) Airside Pass',
        category: 'Airport Pass',
        airportCode: 'CWL',
        airportName: 'Cardiff',
        engineerId: 'fse-alice',
        mode: 'Inactivity',
        intervalDays: 60,
        warningDays: 21,
        lastActivityDate: '2026-12-07',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.airportCode).toBe('CWL');

    // Duplicate airport pass rejected with 400
    const dupRes = await request(app)
      .post('/api/timers')
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        title: 'Cardiff (CWL) Duplicate',
        category: 'Airport Pass',
        airportCode: 'CWL',
        airportName: 'Cardiff',
        engineerId: 'fse-alice',
        mode: 'Inactivity',
        intervalDays: 60,
        warningDays: 21,
        lastActivityDate: '2026-12-07',
      });
    expect(dupRes.status).toBe(400);
    expect(dupRes.body.error).toMatch(/already holds an active CWL/i);

    // Same engineer CAN hold a 3-year Airside Driving Permit and 1-year Airside Van Pass at CWL
    const adpRes = await request(app)
      .post('/api/timers')
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        title: 'Cardiff (CWL) Airside Driving Permit',
        category: 'Airside Driving Permit',
        airportCode: 'CWL',
        airportName: 'Cardiff',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 1095,
        warningDays: 60,
        expiryDate: '2029-12-06',
      });
    expect(adpRes.status).toBe(201);
    expect(adpRes.body.category).toBe('Airside Driving Permit');

    const vanRes = await request(app)
      .post('/api/timers')
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        title: 'Cardiff (CWL) Airside Van Pass',
        category: 'Airside Van Pass',
        airportCode: 'CWL',
        airportName: 'Cardiff',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 365,
        warningDays: 30,
        expiryDate: '2027-12-07',
      });
    expect(vanRes.status).toBe(201);
    expect(vanRes.body.category).toBe('Airside Van Pass');

    // Duplicate Airside Driving Permit at CWL is rejected
    const dupAdpRes = await request(app)
      .post('/api/timers')
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        title: 'Cardiff (CWL) Duplicate ADP',
        category: 'Airside Driving Permit',
        airportCode: 'CWL',
        airportName: 'Cardiff',
        engineerId: 'fse-alice',
        mode: 'FixedExpiry',
        intervalDays: 1095,
        warningDays: 60,
        expiryDate: '2029-12-06',
      });
    expect(dupAdpRes.status).toBe(400);
    expect(dupAdpRes.body.error).toMatch(/already holds an active CWL airside driving permit/i);
  });

  it('handles active swipe, older backdated swipe, parked visit rejection, and confirmed unpark', async () => {
    const app = createApp(store);

    const alicePasses = store.getTimers({ engineerId: 'fse-alice', category: 'Airport Pass' });
    const lhr = alicePasses.find((p) => p.airportCode === 'LHR')!;
    const manParked = alicePasses.find((p) => p.airportCode === 'MAN')!;
    expect(manParked.status).toBe('Parked');

    // Active swipe today
    const visitTodayRes = await request(app)
      .post(`/api/timers/${lhr.id}/visit`)
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({ activityDate: '2026-12-07', notes: 'T5 swipe' });
    expect(visitTodayRes.status).toBe(200);
    expect(visitTodayRes.body.lastActivityDate).toBe('2026-12-07');
    expect(visitTodayRes.body.status).toBe('Active');

    // Older backdated swipe preserves newer lastActivityDate
    const backdateRes = await request(app)
      .post(`/api/timers/${lhr.id}/visit`)
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({ activityDate: '2026-11-25', notes: 'Forgotten earlier swipe' });
    expect(backdateRes.status).toBe(200);
    expect(backdateRes.body.lastActivityDate).toBe('2026-12-07');

    // Parked regular visit rejected 400
    const parkedFailRes = await request(app)
      .post(`/api/timers/${manParked.id}/visit`)
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({ activityDate: '2026-12-07', isUnpark: false });
    expect(parkedFailRes.status).toBe(400);
    expect(parkedFailRes.body.error).toMatch(/Parked/i);

    // Confirmed unpark succeeds 200
    const unparkRes = await request(app)
      .post(`/api/timers/${manParked.id}/visit`)
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        activityDate: '2026-12-06',
        isUnpark: true,
        notes: 'Pass Dept unparked + swiped gate 4',
      });
    expect(unparkRes.status).toBe(200);
    expect(unparkRes.body.status).toBe('Active');
    expect(unparkRes.body.lastActivityDate).toBe('2026-12-06');
  });

  it('allows FSE to renew an Expired MOT and attributes edits in audit log', async () => {
    const app = createApp(store);

    const bobTimers = store.getTimers({ engineerId: 'fse-bob' });
    const expiredMot = bobTimers.find((t) => t.category === 'Vehicle' && t.status === 'Expired')!;
    expect(expiredMot).toBeDefined();

    const renewRes = await request(app)
      .post(`/api/timers/${expiredMot.id}/renew`)
      .set('x-actor-id', 'fse-bob')
      .set('x-actor-name', 'Bob Singh')
      .send({
        newExpiryDate: '2027-12-07',
        completionDate: '2026-12-06',
        notes: 'Passed MOT retest',
      });
    expect(renewRes.status).toBe(200);
    expect(renewRes.body.status).toBe('Active');
    expect(renewRes.body.expiryDate).toBe('2027-12-07');

    // Bob edits his own BHX pass
    const bobBhx = bobTimers.find((t) => t.airportCode === 'BHX')!;
    const patchRes = await request(app)
      .patch(`/api/timers/${bobBhx.id}`)
      .set('x-actor-id', 'fse-bob')
      .set('x-actor-name', 'Bob Singh')
      .send({ notes: 'Confirmed on call rota for BHX' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.updatedBy).toBe('Bob Singh');

    const auditRes = await request(app).get(`/api/audit?engineerId=fse-bob`);
    expect(auditRes.status).toBe(200);
    const entries = auditRes.body as ActivityLogEntry[];

    const fseUpdate = entries.find((e) => e.actionType === 'Updated' && e.trackerItemId === bobBhx.id);
    expect(fseUpdate?.loggedByName).toBe('Bob Singh');

    const renewalEntry = entries.find(
      (e) => e.actionType === 'Renewal' && e.trackerItemId === expiredMot.id
    );
    expect(renewalEntry?.activityDate).toBe('2026-12-06');
    expect(renewalEntry?.loggedTimestamp.slice(0, 10)).toBe('2026-12-07');
  });

  it('rejects invalid category, invalid mode, and non-positive/non-integer FixedExpiry intervalDays with 400', async () => {
    const app = createApp(store);

    const badMode = await request(app).post('/api/timers').send({
      title: 'Bad Mode Timer',
      category: 'Other',
      engineerId: 'fse-alice',
      mode: 'BogusMode',
      warningDays: 14,
      expiryDate: '2027-01-01',
    });
    expect(badMode.status).toBe(400);

    const badCat = await request(app).post('/api/timers').send({
      title: 'Bad Category Timer',
      category: 'Spaceship',
      engineerId: 'fse-alice',
      mode: 'FixedExpiry',
      warningDays: 14,
      expiryDate: '2027-01-01',
    });
    expect(badCat.status).toBe(400);

    const badInterval = await request(app).post('/api/timers').send({
      title: 'Bad Fixed Interval',
      category: 'Vehicle',
      engineerId: 'fse-alice',
      mode: 'FixedExpiry',
      intervalDays: 12.5,
      warningDays: 14,
      expiryDate: '2027-01-01',
    });
    expect(badInterval.status).toBe(400);
  });

  it('creates a new FSE user via POST /api/users and rejects missing region or duplicate email', async () => {
    const app = createApp(store);

    const created = await request(app).post('/api/users').send({
      name: 'Alex Taylor',
      region: 'South East',
      email: 'alex.taylor@example.test',
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toMatch(/^fse-alex-taylor/);
    expect(created.body.name).toBe('Alex Taylor');
    expect(created.body.region).toBe('South East');
    expect('role' in created.body).toBe(false);

    const list = await request(app).get('/api/users');
    expect(list.body.some((u: { email: string }) => u.email === 'alex.taylor@example.test')).toBe(
      true
    );

    const dup = await request(app).post('/api/users').send({
      name: 'Alex Duplicate',
      region: 'South East',
      email: 'ALEX.TAYLOR@example.test',
    });
    expect(dup.status).toBe(400);

    const noRegion = await request(app).post('/api/users').send({
      name: 'No Region FSE',
      email: 'noregion@example.test',
    });
    expect(noRegion.status).toBe(400);
  });

  it('deletes a user via DELETE /api/users/:id, archives their timers, and returns 404 for unknown user', async () => {
    const app = createApp(store);

    const beforeTimers = await request(app).get('/api/timers?engineerId=fse-bob');
    expect(beforeTimers.body.length).toBeGreaterThan(0);

    const del = await request(app)
      .delete('/api/users/fse-bob')
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter');
    expect(del.status).toBe(200);
    expect(del.body.ok).toBe(true);
    expect(del.body.archivedTimers).toBe(beforeTimers.body.length);

    const usersRes = await request(app).get('/api/users');
    expect(usersRes.body.some((u: { id: string }) => u.id === 'fse-bob')).toBe(false);

    const afterTimers = await request(app).get('/api/timers?engineerId=fse-bob');
    expect(afterTimers.body).toHaveLength(0);

    const delOther = await request(app).delete('/api/users/fse-03');
    expect(delOther.status).toBe(200);

    const missing = await request(app).delete('/api/users/does-not-exist');
    expect(missing.status).toBe(404);
  });

  it('rejects stale PATCH with 409 Conflict when a visit was logged concurrently and preserves the visit (F9)', async () => {
    const alicePasses = store.getTimers({ engineerId: 'fse-alice', category: 'Airport Pass' });
    const lhr = alicePasses.find((p) => p.airportCode === 'LHR')!;
    const loadedUpdatedAt = lhr.updatedAt;

    // Advance clock slightly so the visit gets a distinct updatedAt timestamp
    const visitStore = new JsonStore(
      path.join(tmpDir, 'store.json'),
      () => new Date('2026-12-07T12:05:00.000Z')
    );
    const visitApp = createApp(visitStore);

    const visitRes = await request(visitApp)
      .post(`/api/timers/${lhr.id}/visit`)
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({ activityDate: '2026-12-07', notes: 'Fresh swipe' });
    expect(visitRes.status).toBe(200);
    expect(visitRes.body.lastActivityDate).toBe('2026-12-07');

    // Stale PATCH carrying the pre-visit expectedUpdatedAt is rejected with 409
    const stalePatch = await request(visitApp)
      .patch(`/api/timers/${lhr.id}`)
      .set('x-actor-id', 'fse-alice')
      .set('x-actor-name', 'Alice Carter')
      .send({
        notes: 'Stale note edit',
        expectedUpdatedAt: loadedUpdatedAt,
      });
    expect(stalePatch.status).toBe(409);

    // The logged visit is preserved
    const after = await request(visitApp).get('/api/timers?engineerId=fse-alice');
    const refreshedLhr = (after.body as TrackerItemWithStatus[]).find((p) => p.id === lhr.id)!;
    expect(refreshedLhr.lastActivityDate).toBe('2026-12-07');
    expect(refreshedLhr.status).toBe('Active');
  });

  it('requires airportCode for all airside categories and returns 400 for non-string fields (F6, F8)', async () => {
    const app = createApp(store);

    const missingCode = await request(app).post('/api/timers').send({
      title: 'Unnamed Airport Pass',
      category: 'Airport Pass',
      engineerId: 'fse-alice',
      mode: 'Inactivity',
      intervalDays: 60,
      warningDays: 21,
      lastActivityDate: '2026-12-07',
    });
    expect(missingCode.status).toBe(400);
    expect(missingCode.body.error).toMatch(/Airport code is required/i);

    const nonStringTitle = await request(app).post('/api/timers').send({
      title: 12345,
      category: 'Other',
      engineerId: 'fse-alice',
      mode: 'FixedExpiry',
      warningDays: 14,
      expiryDate: '2027-06-01',
    });
    expect(nonStringTitle.status).toBe(400);
    expect(nonStringTitle.body.error).toMatch(/title must be a string/i);

    const nonStringNotes = await request(app).post('/api/timers').send({
      title: 'Valid Title',
      category: 'Other',
      engineerId: 'fse-alice',
      mode: 'FixedExpiry',
      warningDays: 14,
      expiryDate: '2027-06-01',
      notes: { bad: true },
    });
    expect(nonStringNotes.status).toBe(400);
    expect(nonStringNotes.body.error).toMatch(/notes must be a string/i);
  });
});
