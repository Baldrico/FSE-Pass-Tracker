/**
 * Urgency status pill and progress-bar color mapping for all 6 countdown tiers
 * (green, yellow, orange, red, flashing 0d, and overdue).
 */
import type { TrackerItemWithStatus, UrgencyTier } from '../types/tracker';

interface StatusBadgeProps {
  item: Pick<TrackerItemWithStatus, 'mode' | 'daysRemaining' | 'urgencyTier'>;
  compact?: boolean;
}

const TIER_CLASSES: Record<UrgencyTier, string> = {
  green: 'tier-green',
  yellow: 'tier-yellow',
  orange: 'tier-orange',
  red: 'tier-red',
  flashing: 'urgency-pulsing text-white',
  overdue: 'urgency-pulsing text-white',
};

/** Fill colour for countdown progress bars, keyed by tier. */
export const TIER_BAR_CLASSES: Record<UrgencyTier, string> = {
  green: 'bar-green',
  yellow: 'bar-yellow',
  orange: 'bar-orange',
  red: 'bar-red',
  flashing: 'bar-red',
  overdue: 'bar-red',
};

function formatCountdownLabel(
  item: Pick<TrackerItemWithStatus, 'mode' | 'daysRemaining' | 'urgencyTier'>,
  compact = false
): string {
  const { mode, daysRemaining, urgencyTier } = item;

  if (urgencyTier === 'overdue') {
    const ago = Math.abs(daysRemaining);
    const prefix = mode === 'Inactivity' ? 'PARKED' : 'EXPIRED';
    return compact ? (mode === 'Inactivity' ? 'PKD' : 'EXP') : `${prefix} · ${ago}d ago`;
  }

  if (urgencyTier === 'flashing') {
    if (compact) return '0d!';
    return mode === 'Inactivity' ? 'PARKS TODAY' : 'EXPIRES TODAY';
  }

  if (compact) {
    return `${daysRemaining}d`;
  }

  switch (urgencyTier) {
    case 'red':
      return `Urgent · ${daysRemaining}d left`;
    case 'orange':
      return `Soon · ${daysRemaining}d left`;
    case 'yellow':
      return `Warning · ${daysRemaining}d left`;
    case 'green':
    default:
      return `Active · ${daysRemaining}d left`;
  }
}

export function StatusBadge({ item, compact = false }: StatusBadgeProps) {
  const label = formatCountdownLabel(item, compact);
  return (
    <span
      data-urgency={item.urgencyTier}
      className={`inline-flex items-center justify-center font-semibold whitespace-nowrap ${
        compact
          ? 'min-w-[44px] rounded-md px-1.5 py-1 font-mono text-[11px]'
          : 'rounded-full px-2.5 py-1 text-xs'
      } ${TIER_CLASSES[item.urgencyTier]}`}
    >
      {label}
    </span>
  );
}
