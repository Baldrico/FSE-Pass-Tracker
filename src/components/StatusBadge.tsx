import type { TrackerItemWithStatus, UrgencyTier } from '../types/tracker';

interface StatusBadgeProps {
  item: Pick<TrackerItemWithStatus, 'mode' | 'daysRemaining' | 'status' | 'urgencyTier'>;
  compact?: boolean;
}

const TIER_CLASSES: Record<UrgencyTier, string> = {
  green: 'bg-emerald-600 text-white border border-emerald-700',
  yellow: 'bg-yellow-400 text-slate-950 border border-yellow-500',
  orange: 'bg-orange-500 text-white border border-orange-600',
  red: 'bg-red-600 text-white border border-red-700',
  flashing: 'urgency-flashing text-white border border-red-700',
  overdue: 'bg-rose-950 text-rose-100 border border-rose-800',
};

export function formatCountdownLabel(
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
      return `1w Warning · ${daysRemaining}d left`;
    case 'yellow':
      return `2w Warning · ${daysRemaining}d left`;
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
      className={`inline-flex items-center justify-center rounded-full font-semibold tracking-tight whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
      } ${TIER_CLASSES[item.urgencyTier]}`}
    >
      {label}
    </span>
  );
}
