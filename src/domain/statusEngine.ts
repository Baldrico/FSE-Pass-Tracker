/**
 * Pure domain logic for UTC calendar date math, timer urgency/status evaluation,
 * visit/renewal state transitions, and shared filter/schedule helpers.
 */
import type {
  LogVisitInput,
  RenewTimerInput,
  StatusFilterOption,
  TimerMode,
  TimerStatus,
  TrackerItem,
  TrackerItemWithStatus,
  UrgencyTier,
} from '../types/tracker';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LONDON_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const URGENCY_ORDER: Record<UrgencyTier, number> = {
  overdue: 0,
  flashing: 1,
  red: 2,
  orange: 3,
  yellow: 4,
  green: 5,
};

export class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

function formatUtcIsoDate(d: Date): string {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayIso(now: Date = new Date()): string {
  return LONDON_DATE_FORMATTER.format(now);
}

export function isValidIsoDate(dateStr: string): boolean {
  const match = ISO_DATE_RE.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function parseIsoDateToUtcMs(isoDate: string): number {
  if (!isValidIsoDate(isoDate)) {
    throw new DomainValidationError(`Invalid ISO calendar date: "${isoDate}". Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function addDays(isoDate: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new DomainValidationError(`Days offset must be an integer, received ${days}.`);
  }
  const ms = parseIsoDateToUtcMs(isoDate) + days * MS_PER_DAY;
  const result = new Date(ms);
  // Dates outside JS Date range (or years outside 0001–9999) cannot be stored as YYYY-MM-DD.
  if (!Number.isFinite(ms) || Number.isNaN(result.getTime()) || result.getUTCFullYear() > 9999 || result.getUTCFullYear() < 1) {
    throw new DomainValidationError(`Date arithmetic from ${isoDate} by ${days} days is out of range.`);
  }
  return formatUtcIsoDate(result);
}

export function diffDays(targetIsoDate: string, baseIsoDate: string): number {
  const targetMs = parseIsoDateToUtcMs(targetIsoDate);
  const baseMs = parseIsoDateToUtcMs(baseIsoDate);
  return Math.round((targetMs - baseMs) / MS_PER_DAY);
}

export function computeUrgencyTier(daysRemaining: number, warningDays: number): UrgencyTier {
  if (daysRemaining < 0) return 'overdue';
  if (daysRemaining === 0) return 'flashing';
  // warningDays gates when any pre-expiry warning starts; 5d/12d are fixed sub-bands within it.
  if (daysRemaining > warningDays) return 'green';
  if (daysRemaining <= 5) return 'red';
  if (daysRemaining <= 12) return 'orange';
  return 'yellow';
}

export function computeTimerStatus(
  item: TrackerItem,
  today: string = todayIso()
): TrackerItemWithStatus {
  // Recompute inactivity expiry from lastActivityDate + intervalDays so stored expiryDate cannot drift.
  const effectiveExpiryDate =
    item.mode === 'Inactivity' && item.lastActivityDate && item.intervalDays != null
      ? addDays(item.lastActivityDate, item.intervalDays)
      : item.expiryDate;

  const daysRemaining = diffDays(effectiveExpiryDate, today);
  const urgencyTier = computeUrgencyTier(daysRemaining, item.warningDays);

  let status: TimerStatus;
  if (urgencyTier === 'overdue') {
    status = item.mode === 'Inactivity' ? 'Parked' : 'Expired';
  } else if (urgencyTier === 'green') {
    status = 'Active';
  } else {
    status = 'Expiring Soon';
  }

  return {
    ...item,
    effectiveExpiryDate,
    daysRemaining,
    status,
    urgencyTier,
  };
}

/**
 * Evaluates a timer against UI/API status filter buckets.
 * Note: "Expiring Soon" excludes 0d "Due Today" (flashing) so the TopBar pills
 * and RRC Matrix filters partition timers into mutually exclusive buckets.
 */
export function matchesStatusFilter(
  item: Pick<TrackerItemWithStatus, 'status' | 'urgencyTier'>,
  statusFilter: StatusFilterOption
): boolean {
  if (statusFilter === 'All') return true;
  if (statusFilter === 'Live') {
    return item.status !== 'Parked' && item.status !== 'Expired';
  }
  if (statusFilter === 'Due Today') {
    return item.urgencyTier === 'flashing';
  }
  if (statusFilter === 'Expiring Soon') {
    return item.status === 'Expiring Soon' && item.urgencyTier !== 'flashing';
  }
  if (statusFilter === 'Overdue') {
    return item.status === 'Parked' || item.status === 'Expired';
  }
  return item.status === statusFilter;
}

/** Single-pass summary counts for the TopBar urgency pills. */
export function summarizeTimerBuckets(
  timers: ReadonlyArray<Pick<TrackerItemWithStatus, 'status' | 'urgencyTier'>>
): { expiringSoon: number; dueToday: number; overdue: number } {
  let expiringSoon = 0;
  let dueToday = 0;
  let overdue = 0;
  for (const t of timers) {
    if (t.urgencyTier === 'flashing') {
      dueToday += 1;
    } else if (t.status === 'Expiring Soon') {
      expiringSoon += 1;
    } else if (t.status === 'Parked' || t.status === 'Expired') {
      overdue += 1;
    }
  }
  return { expiringSoon, dueToday, overdue };
}

/**
 * Validates mode-specific schedule fields (intervalDays, lastActivityDate, expiryDate)
 * and resolves the stored expiryDate for both create and update operations.
 */
export function resolveTimerSchedule(
  input: {
    mode: TimerMode;
    intervalDays: number | null;
    lastActivityDate: string | null;
    expiryDate?: string;
  },
  today: string = todayIso()
): { lastActivityDate: string | null; expiryDate: string } {
  if (input.mode === 'Inactivity') {
    if (input.intervalDays == null) {
      throw new DomainValidationError('Inactivity timers require a positive intervalDays.');
    }
    if (!input.lastActivityDate || !isValidIsoDate(input.lastActivityDate)) {
      throw new DomainValidationError('Inactivity timers require a valid lastActivityDate (YYYY-MM-DD).');
    }
    if (diffDays(input.lastActivityDate, today) > 0) {
      throw new DomainValidationError('Last activity date cannot be in the future.');
    }
    return {
      lastActivityDate: input.lastActivityDate,
      expiryDate: addDays(input.lastActivityDate, input.intervalDays),
    };
  }

  if (!input.expiryDate || !isValidIsoDate(input.expiryDate)) {
    throw new DomainValidationError('FixedExpiry timers require a valid expiryDate (YYYY-MM-DD).');
  }
  if (input.lastActivityDate && !isValidIsoDate(input.lastActivityDate)) {
    throw new DomainValidationError('lastActivityDate must be a valid YYYY-MM-DD date.');
  }
  return {
    lastActivityDate: input.lastActivityDate ?? null,
    expiryDate: input.expiryDate,
  };
}

export function applyVisitToTimer(
  item: TrackerItem,
  input: LogVisitInput,
  today: string = todayIso()
): {
  updatedFields: Pick<TrackerItem, 'lastActivityDate' | 'expiryDate'>;
  actionType: 'Visit' | 'Unpark';
} {
  if (item.mode !== 'Inactivity') {
    throw new DomainValidationError('Visit logging is only supported for Inactivity timers.');
  }
  if (!item.intervalDays || item.intervalDays <= 0) {
    throw new DomainValidationError('Inactivity timer must have a positive intervalDays.');
  }
  if (!isValidIsoDate(input.activityDate)) {
    throw new DomainValidationError('Visit date must be a valid YYYY-MM-DD calendar date.');
  }
  if (diffDays(input.activityDate, today) > 0) {
    throw new DomainValidationError('Visit date cannot be in the future.');
  }

  const current = computeTimerStatus(item, today);

  if (current.status === 'Parked') {
    if (!input.isUnpark) {
      throw new DomainValidationError(
        'This pass is Parked. Arrange an airport unpark with the Pass Department, swipe airside on site, and use Log Unpark Visit.'
      );
    }

    const candidateExpiry = addDays(input.activityDate, item.intervalDays);
    if (diffDays(candidateExpiry, today) < 0) {
      throw new DomainValidationError(
        `Unpark visit date ${input.activityDate} is too old — with a ${item.intervalDays}-day window it would already be parked again today.`
      );
    }

    return {
      updatedFields: {
        lastActivityDate: input.activityDate,
        expiryDate: candidateExpiry,
      },
      actionType: 'Unpark',
    };
  }

  // Keep max(existing, input) so backdating an older swipe never shortens the active window.
  const effectiveLastActivity =
    item.lastActivityDate && diffDays(item.lastActivityDate, input.activityDate) > 0
      ? item.lastActivityDate
      : input.activityDate;

  const newExpiryDate = addDays(effectiveLastActivity, item.intervalDays);

  return {
    updatedFields: {
      lastActivityDate: effectiveLastActivity,
      expiryDate: newExpiryDate,
    },
    actionType: 'Visit',
  };
}

export function applyRenewalToTimer(
  item: TrackerItem,
  input: RenewTimerInput,
  today: string = todayIso()
): Pick<TrackerItem, 'lastActivityDate' | 'expiryDate'> {
  if (item.mode !== 'FixedExpiry') {
    throw new DomainValidationError('Renewal is only supported for FixedExpiry timers.');
  }
  if (!isValidIsoDate(input.newExpiryDate)) {
    throw new DomainValidationError('New expiry date must be a valid YYYY-MM-DD calendar date.');
  }
  const completionDate = input.completionDate ?? today;
  if (!isValidIsoDate(completionDate)) {
    throw new DomainValidationError('Completion date must be a valid YYYY-MM-DD calendar date.');
  }
  if (diffDays(completionDate, today) > 0) {
    throw new DomainValidationError('Completion date cannot be in the future.');
  }
  if (diffDays(input.newExpiryDate, completionDate) <= 0) {
    throw new DomainValidationError('New expiry date must be after the completion date.');
  }

  return {
    lastActivityDate: completionDate,
    expiryDate: input.newExpiryDate,
  };
}
