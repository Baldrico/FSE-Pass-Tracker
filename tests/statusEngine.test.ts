import { describe, expect, it } from 'vitest';
import {
  addDays,
  applyRenewalToTimer,
  applyVisitToTimer,
  computeTimerStatus,
  computeUrgencyTier,
  diffDays,
  DomainValidationError,
  isValidIsoDate,
  resolveTimerSchedule,
  todayIso,
} from '../src/domain/statusEngine';
import type { TrackerItem } from '../src/types/tracker';

const basePass: TrackerItem = {
  id: 'item-1',
  title: 'Heathrow (LHR) Airside Pass',
  category: 'Airport Pass',
  airportCode: 'LHR',
  airportName: 'London Heathrow',
  engineerId: 'fse-alice',
  engineerName: 'Alice Carter',
  mode: 'Inactivity',
  intervalDays: 60,
  warningDays: 21,
  lastActivityDate: '2026-10-23',
  expiryDate: '2026-12-22',
  notes: '',
  isArchived: false,
  updatedAt: '2026-10-23T10:00:00.000Z',
  updatedBy: 'Alice Carter',
};

describe('statusEngine', () => {
  it('rejects impossible rollover dates and preserves exact UTC day math across UK DST', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('not-a-date')).toBe(false);
    expect(isValidIsoDate('2026-12-07')).toBe(true);
    expect(addDays('2026-03-01', 60)).toBe('2026-04-30');
    expect(diffDays('2026-04-30', '2026-03-01')).toBe(60);
  });

  it('maps exact urgency tiers: >21 green, 21..13 yellow, 12..6 orange, 5..1 red, 0 flashing, <0 overdue', () => {
    expect(computeUrgencyTier(22, 21)).toBe('green');
    expect(computeUrgencyTier(21, 21)).toBe('yellow');
    expect(computeUrgencyTier(13, 21)).toBe('yellow');
    expect(computeUrgencyTier(12, 21)).toBe('orange');
    expect(computeUrgencyTier(6, 21)).toBe('orange');
    expect(computeUrgencyTier(5, 21)).toBe('red');
    expect(computeUrgencyTier(1, 21)).toBe('red');
    expect(computeUrgencyTier(0, 21)).toBe('flashing');
    expect(computeUrgencyTier(-1, 21)).toBe('overdue');
  });

  it('respects extended warningDays > 21 and short warningDays < 12 or < 5', () => {
    expect(computeUrgencyTier(30, 30)).toBe('yellow');
    expect(computeUrgencyTier(31, 30)).toBe('green');
    expect(computeUrgencyTier(9, 8)).toBe('green');
    expect(computeUrgencyTier(8, 8)).toBe('orange');
    expect(computeUrgencyTier(4, 3)).toBe('green');
    expect(computeUrgencyTier(3, 3)).toBe('red');
  });

  it('computes Active, Expiring Soon (including day 0 flashing), Parked, and Expired statuses', () => {
    expect(computeTimerStatus(basePass, '2026-11-30')).toMatchObject({
      daysRemaining: 22,
      status: 'Active',
      urgencyTier: 'green',
    });
    expect(computeTimerStatus(basePass, '2026-12-07')).toMatchObject({
      daysRemaining: 15,
      status: 'Expiring Soon',
      urgencyTier: 'yellow',
    });
    expect(computeTimerStatus(basePass, '2026-12-17')).toMatchObject({
      daysRemaining: 5,
      status: 'Expiring Soon',
      urgencyTier: 'red',
    });
    expect(computeTimerStatus(basePass, '2026-12-22')).toMatchObject({
      daysRemaining: 0,
      status: 'Expiring Soon',
      urgencyTier: 'flashing',
    });
    expect(computeTimerStatus(basePass, '2026-12-23')).toMatchObject({
      daysRemaining: -1,
      status: 'Parked',
      urgencyTier: 'overdue',
    });
  });

  it('keeps newer lastActivityDate when logging an older backdated swipe on an active pass', () => {
    const res = applyVisitToTimer(
      { ...basePass, lastActivityDate: '2026-12-05', expiryDate: '2027-02-03' },
      { activityDate: '2026-11-20' },
      '2026-12-07'
    );
    expect(res.actionType).toBe('Visit');
    expect(res.updatedFields.lastActivityDate).toBe('2026-12-05');
    expect(res.updatedFields.expiryDate).toBe('2027-02-03');
  });

  it('blocks regular visits on Parked passes and validates unpark visit dates', () => {
    const parked = { ...basePass, lastActivityDate: '2026-09-01', expiryDate: '2026-10-31' };
    expect(() =>
      applyVisitToTimer(parked, { activityDate: '2026-12-07', isUnpark: false }, '2026-12-07')
    ).toThrow(DomainValidationError);
    expect(() =>
      applyVisitToTimer(parked, { activityDate: '2026-09-15', isUnpark: true }, '2026-12-07')
    ).toThrow(DomainValidationError);
    expect(() =>
      applyVisitToTimer(parked, { activityDate: '2026-12-08', isUnpark: true }, '2026-12-07')
    ).toThrow(DomainValidationError);

    const unparked = applyVisitToTimer(
      parked,
      { activityDate: '2026-12-06', isUnpark: true },
      '2026-12-07'
    );
    expect(unparked).toEqual({
      actionType: 'Unpark',
      updatedFields: { lastActivityDate: '2026-12-06', expiryDate: '2027-02-04' },
    });
  });

  it('allows renewing an Expired FixedExpiry compliance item directly', () => {
    const expiredMot: TrackerItem = {
      ...basePass,
      title: 'Van MOT — AB24 FSE',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      intervalDays: 365,
      warningDays: 30,
      lastActivityDate: '2025-11-01',
      expiryDate: '2026-11-01',
    };
    expect(computeTimerStatus(expiredMot, '2026-12-07').status).toBe('Expired');
    const renewed = applyRenewalToTimer(
      expiredMot,
      { newExpiryDate: '2027-12-07', completionDate: '2026-12-07' },
      '2026-12-07'
    );
    expect(renewed).toEqual({ lastActivityDate: '2026-12-07', expiryDate: '2027-12-07' });
  });

  it('rejects future lastActivityDate for Inactivity timers in resolveTimerSchedule (F4)', () => {
    expect(() =>
      resolveTimerSchedule(
        {
          mode: 'Inactivity',
          intervalDays: 90,
          lastActivityDate: '2027-06-01',
        },
        '2026-12-07'
      )
    ).toThrow(DomainValidationError);

    expect(
      resolveTimerSchedule(
        {
          mode: 'Inactivity',
          intervalDays: 90,
          lastActivityDate: '2026-12-07',
        },
        '2026-12-07'
      )
    ).toEqual({ lastActivityDate: '2026-12-07', expiryDate: '2027-03-07' });
  });

  it('rejects renewal with newExpiryDate on or before completionDate (F5)', () => {
    const fixedTimer: TrackerItem = {
      ...basePass,
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      intervalDays: 365,
      warningDays: 30,
      lastActivityDate: '2025-12-07',
      expiryDate: '2026-12-07',
    };

    expect(() =>
      applyRenewalToTimer(
        fixedTimer,
        { newExpiryDate: '2020-01-01', completionDate: '2026-12-07' },
        '2026-12-07'
      )
    ).toThrow(DomainValidationError);

    expect(() =>
      applyRenewalToTimer(
        fixedTimer,
        { newExpiryDate: '2026-12-07', completionDate: '2026-12-07' },
        '2026-12-07'
      )
    ).toThrow(DomainValidationError);
  });

  it('computes todayIso in Europe/London during BST without affecting UTC addDays math (F7)', () => {
    // 23:30 UTC on 30 June is 00:30 BST on 1 July in London
    expect(todayIso(new Date('2027-06-30T23:30:00.000Z'))).toBe('2027-07-01');
    // GMT winter time remains identical to UTC
    expect(todayIso(new Date('2026-12-07T23:30:00.000Z'))).toBe('2026-12-07');
    // Calendar date math stays pure UTC across UK BST transitions
    expect(addDays('2027-06-30', 1)).toBe('2027-07-01');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
  });
});
