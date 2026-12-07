export type UserRole = 'FSE' | 'RRC';

export type TimerCategory =
  | 'Airport Pass'
  | 'Airside Driving Permit'
  | 'Airside Van Pass'
  | 'Vehicle'
  | 'Training'
  | 'Other';

export const AIRSIDE_CATEGORIES: readonly TimerCategory[] = [
  'Airport Pass',
  'Airside Driving Permit',
  'Airside Van Pass',
];

export function isAirsideCategory(category: TimerCategory): boolean {
  return (
    category === 'Airport Pass' ||
    category === 'Airside Driving Permit' ||
    category === 'Airside Van Pass'
  );
}

export type TimerMode = 'Inactivity' | 'FixedExpiry';

export type TimerStatus = 'Active' | 'Expiring Soon' | 'Parked' | 'Expired';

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
  role: UserRole;
  region: string;
  email: string;
}

export interface CreateUserInput {
  name: string;
  role: UserRole;
  region?: string;
  email: string;
}

export type ActorContext = Pick<UserProfile, 'id' | 'name' | 'role'>;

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
  status?: TimerStatus | 'Live' | 'Overdue' | 'All';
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

export interface UpdateTimerInput {
  title?: string;
  category?: TimerCategory;
  airportCode?: string | null;
  airportName?: string | null;
  engineerId?: string;
  mode?: TimerMode;
  intervalDays?: number | null;
  warningDays?: number;
  lastActivityDate?: string | null;
  expiryDate?: string;
  notes?: string;
}

export interface LogVisitInput {
  activityDate: string;
  isUnpark?: boolean;
  auditOnly?: boolean;
  notes?: string;
}

export interface RenewTimerInput {
  newExpiryDate: string;
  completionDate?: string;
  notes?: string;
}
