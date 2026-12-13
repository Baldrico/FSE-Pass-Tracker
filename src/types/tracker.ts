/**
 * Canonical domain types, category/mode constants, and API payload contracts
 * shared across the React frontend and Express/JSON backend.
 */

export const TIMER_CATEGORIES = [
  'Airport Pass',
  'Airside Driving Permit',
  'Airside Van Pass',
  'Security Clearance',
  'Vehicle',
  'Training',
  'Tools & Calibration',
  'Other',
] as const;

export type TimerCategory = (typeof TIMER_CATEGORIES)[number];

export const AIRSIDE_CATEGORIES = [
  'Airport Pass',
  'Airside Driving Permit',
  'Airside Van Pass',
] as const;

export type AirsideCategory = (typeof AIRSIDE_CATEGORIES)[number];

export function isAirsideCategory(category: TimerCategory): category is AirsideCategory {
  return (AIRSIDE_CATEGORIES as readonly TimerCategory[]).includes(category);
}

/** Fixed-expiry airside permits (3-year ADP and 1-year Van Pass) derive expiry from issue date. */
export function isFixedAirsidePermit(category: TimerCategory): boolean {
  return category === 'Airside Driving Permit' || category === 'Airside Van Pass';
}

export const TIMER_MODES = ['Inactivity', 'FixedExpiry'] as const;

export type TimerMode = (typeof TIMER_MODES)[number];

export type TimerStatus = 'Active' | 'Expiring Soon' | 'Parked' | 'Expired';

export type StatusFilterOption = TimerStatus | 'Live' | 'Due Today' | 'Overdue' | 'All';

export type UrgencyTier = 'green' | 'yellow' | 'orange' | 'red' | 'flashing' | 'overdue';

export type ActivityActionType =
  | 'Created'
  | 'Updated'
  | 'Visit'
  | 'Unpark'
  | 'Renewal'
  | 'Archived';

export interface UserProfile {
  id: string;
  name: string;
  region: string;
  email: string;
}

export interface CreateUserInput {
  name: string;
  region: string;
  email: string;
}

export type ActorContext = Pick<UserProfile, 'id' | 'name'>;

export interface TimerTemplate {
  id: string;
  name: string;
  category: TimerCategory;
  airportCode: string | null;
  airportName: string | null;
  mode: TimerMode;
  defaultIntervalDays: number;
  defaultWarningDays: number;
  description: string;
  /** Archived templates are hidden from the add-pass picker but kept for reference. */
  isArchived?: boolean;
  /** True for templates added by an admin (built-in templates come from code). */
  isCustom?: boolean;
}

export interface CreateTemplateInput {
  name: string;
  category: TimerCategory;
  mode: TimerMode;
  defaultIntervalDays: number;
  defaultWarningDays: number;
  description?: string;
}

export interface UpdateTemplateInput {
  name?: string;
  description?: string;
  defaultIntervalDays?: number;
  defaultWarningDays?: number;
  isArchived?: boolean;
}

export interface TemplateLogEntry {
  id: string;
  action: 'Created' | 'Updated' | 'Archived' | 'Restored';
  templateId: string;
  templateName: string;
  notes: string;
  actorName: string;
  timestamp: string;
}

export interface TrackerItem {
  id: string;
  title: string;
  category: TimerCategory;
  airportCode: string | null;
  airportName: string | null;
  engineerId: string;
  engineerName: string;
  mode: TimerMode;
  intervalDays: number | null;
  warningDays: number;
  lastActivityDate: string | null;
  expiryDate: string;
  notes: string;
  isArchived: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface TrackerItemWithStatus extends TrackerItem {
  effectiveExpiryDate: string;
  daysRemaining: number;
  status: TimerStatus;
  urgencyTier: UrgencyTier;
}

export interface ActivityLogEntry {
  id: string;
  trackerItemId: string;
  itemTitle: string;
  category: TimerCategory;
  airportCode: string | null;
  engineerId: string;
  engineerName: string;
  actionType: ActivityActionType;
  activityDate: string;
  loggedTimestamp: string;
  loggedById: string;
  loggedByName: string;
  previousExpiryDate: string | null;
  newExpiryDate: string | null;
  notes: string;
}

export interface TimerFilter {
  engineerId?: string;
  airportCode?: string;
  category?: TimerCategory | 'All';
  status?: StatusFilterOption;
  search?: string;
  includeArchived?: boolean;
}

export interface AuditFilter {
  engineerId?: string;
  trackerItemId?: string;
  actionType?: ActivityActionType | 'All';
  search?: string;
}

export interface CreateTimerInput {
  title: string;
  category: TimerCategory;
  airportCode?: string | null;
  airportName?: string | null;
  engineerId: string;
  mode: TimerMode;
  intervalDays?: number | null;
  warningDays: number;
  lastActivityDate?: string | null;
  expiryDate?: string;
  notes?: string;
}

export interface UpdateTimerInput extends Partial<CreateTimerInput> {
  /** Optimistic concurrency guard: must match the item's current updatedAt if supplied. */
  expectedUpdatedAt?: string;
}

export interface LogVisitInput {
  activityDate: string;
  notes?: string;
}

/** Reverses a mistakenly logged visit. The server only accepts it if the timer is unchanged since. */
export interface UndoVisitInput {
  /** updatedAt of the timer as it stood right after the visit was logged. */
  expectedUpdatedAt: string;
  /** Date of the visit being undone (YYYY-MM-DD), recorded in the audit note. */
  visitDate: string;
  /** Last-activity date to restore (the value before the visit). */
  restoreLastActivityDate: string;
}

export interface RenewTimerInput {
  newExpiryDate: string;
  completionDate?: string;
  notes?: string;
}

export const LOCATION_KINDS = ['Airport', 'Depot', 'Office', 'Other'] as const;

export type LocationKind = (typeof LOCATION_KINDS)[number];

/** A managed location (airport or other site). Airside passes may only use an active Airport location. */
export interface SiteLocation {
  id: string;
  /** 3–4 letter code, uppercase. Immutable after creation. */
  code: string;
  name: string;
  region: string;
  kind: LocationKind;
  isArchived: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface SiteLocationSummary extends SiteLocation {
  /** Number of timers (including archived ones) that reference this code. */
  passCount: number;
}

export interface CreateLocationInput {
  code: string;
  name: string;
  region: string;
  kind: LocationKind;
}

export interface UpdateLocationInput {
  name?: string;
  region?: string;
  kind?: LocationKind;
  isArchived?: boolean;
}

export interface LocationLogEntry {
  id: string;
  action: 'Created' | 'Updated' | 'Archived' | 'Restored' | 'Removed';
  code: string;
  notes: string;
  actorName: string;
  timestamp: string;
}
