import type {
  LogVisitInput,
  RenewTimerInput,
  TimerStatus,
  TrackerItem,
  TrackerItemWithStatus,
  UrgencyTier,
} from '../types/tracker';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

export function todayIso(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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
  return todayIso(new Date(ms));
}

export function diffDays(targetIsoDate: string, baseIsoDate: string): number {
  const targetMs = parseIsoDateToUtcMs(targetIsoDate);
  const baseMs = parseIsoDateToUtcMs(baseIsoDate);
  return Math.round((targetMs - baseMs) / MS_PER_DAY);
}

export function computeUrgencyTier(daysRemaining: number, warningDays: number): UrgencyTier {
  if (daysRemaining < 0) return 'overdue';
  if (daysRemaining === 0) return 'flashing';
  if (daysRemaining > warningDays) return 'green';
  if (daysRemaining <= 5) return 'red';
  if (daysRemaining <= 12) return 'orange';
  return 'yellow';
}

export function computeTimerStatus(
  item: TrackerItem,
  today: string = todayIso()
): TrackerItemWithStatus {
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
    if (input.auditOnly) {
      return {
        updatedFields: {
          lastActivityDate: item.lastActivityDate,
          expiryDate: item.expiryDate,
        },
        actionType: 'Visit',
      };
    }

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

  return {
    lastActivityDate: completionDate,
    expiryDate: input.newExpiryDate,
  };
}
