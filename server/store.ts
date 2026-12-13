/**
 * File-backed JSON store with atomic temp-file writes, domain validation,
 * startup migrations for legacy store files, and audit log tracking.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyRenewalToTimer,
  applyVisitToTimer,
  computeTimerStatus,
  DomainValidationError,
  diffDays,
  isValidIsoDate,
  matchesStatusFilter,
  resolveTimerSchedule,
  todayIso,
} from '../src/domain/statusEngine';
import {
  isAirsideCategory,
  LOCATION_KINDS,
  TIMER_CATEGORIES,
  TIMER_MODES,
  type ActivityActionType,
  type ActivityLogEntry,
  type ActorContext,
  type AuditFilter,
  type CreateLocationInput,
  type CreateTimerInput,
  type CreateUserInput,
  type LocationKind,
  type LogVisitInput,
  type RenewTimerInput,
  type SiteLocation,
  type SiteLocationSummary,
  type TimerCategory,
  type TimerFilter,
  type CreateTemplateInput,
  type UpdateTemplateInput,
  type TimerTemplate,
  type TrackerItem,
  type TrackerItemWithStatus,
  type UndoVisitInput,
  type UpdateLocationInput,
  type UpdateTimerInput,
  type UserProfile,
} from '../src/types/tracker';
import { buildDefaultLocations, buildDefaultTemplates, buildSeedStore, type StoreData } from './seed';

/** Activity Log entry for a location or template change (no timer involved). */
function settingsAuditEntry(
  actionType: 'Location' | 'Template',
  subjectKey: string,
  subjectTitle: string,
  airportCode: string | null,
  action: string,
  actor: ActorContext,
  notes: string,
  timestamp: string
): ActivityLogEntry {
  return {
    id: `audit-${crypto.randomUUID()}`,
    trackerItemId: subjectKey,
    itemTitle: subjectTitle,
    category: 'Other',
    airportCode,
    engineerId: 'settings',
    engineerName: 'Settings',
    actionType,
    activityDate: timestamp.slice(0, 10),
    loggedTimestamp: timestamp,
    loggedById: actor.id,
    loggedByName: actor.name,
    previousExpiryDate: null,
    newExpiryDate: null,
    notes: `${action}. ${notes}`,
  };
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** Caps free-text fields so a single write cannot store an arbitrarily large value. */
function assertMaxLength(value: string, max: number, fieldName: string): void {
  if (value.length > max) {
    throw new DomainValidationError(`${fieldName} must be ${max} characters or fewer.`);
  }
}

function assertOptionalString(value: unknown, fieldName: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new DomainValidationError(`${fieldName} must be a string.`);
  }
  return value.trim();
}

const VALID_CATEGORIES = new Set<string>(TIMER_CATEGORIES);
const VALID_MODES = new Set<string>(TIMER_MODES);

function assertValidCategory(category: unknown): void {
  if (typeof category !== 'string' || !VALID_CATEGORIES.has(category)) {
    throw new DomainValidationError(
      `Invalid category: "${String(category)}". Must be one of ${Array.from(VALID_CATEGORIES).join(', ')}.`
    );
  }
}

function assertValidMode(mode: unknown): void {
  if (typeof mode !== 'string' || !VALID_MODES.has(mode)) {
    throw new DomainValidationError(
      `Invalid mode: "${String(mode)}". Must be Inactivity or FixedExpiry.`
    );
  }
}

/** Upper bounds keep date arithmetic well inside the valid calendar range. */
export const MAX_INTERVAL_DAYS = 3650;
export const MAX_WARNING_DAYS = 365;

function assertValidOptionalInterval(intervalDays: unknown): void {
  if (intervalDays === null || intervalDays === undefined) return;
  if (
    typeof intervalDays !== 'number' ||
    !Number.isInteger(intervalDays) ||
    intervalDays <= 0 ||
    intervalDays > MAX_INTERVAL_DAYS
  ) {
    throw new DomainValidationError(
      `intervalDays must be a whole number between 1 and ${MAX_INTERVAL_DAYS} when provided.`
    );
  }
}

function assertValidWarningDays(warningDays: unknown): void {
  if (
    typeof warningDays !== 'number' ||
    !Number.isInteger(warningDays) ||
    warningDays < 0 ||
    warningDays > MAX_WARNING_DAYS
  ) {
    throw new DomainValidationError(
      `warningDays must be a whole number between 0 and ${MAX_WARNING_DAYS}.`
    );
  }
}

export class JsonStore {
  private readonly filePath: string;
  private readonly clock: () => Date;
  private data: StoreData;
  private writeSeq = 0;

  constructor(
    filePath: string = path.resolve(process.cwd(), 'server/data/store.json'),
    clock: () => Date = () => new Date()
  ) {
    this.filePath = filePath;
    this.clock = clock;
    this.data = this.loadOrSeed();
  }

  private today(): string {
    return todayIso(this.clock());
  }

  getToday(): string {
    return this.today();
  }

  private nowIso(): string {
    return this.clock().toISOString();
  }

  private loadOrSeed(): StoreData {
    if (fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoreData;
      try {
        fs.chmodSync(this.filePath, 0o600);
      } catch {
        // Not fatal: the store still works if permissions cannot be tightened.
      }

      // Migration 1: Strip deprecated `role` and drop removed RRC users from pre-FSE-only store files.
      const legacyUsers = parsed.users as Array<UserProfile & { role?: string }>;
      parsed.users = legacyUsers
        .filter((u) => u.role !== 'RRC')
        .map((u) => ({
          id: u.id,
          name: u.name,
          region: u.region ?? '',
          email: u.email,
        }));

      // Migration 2: Templates are now editable in the app, so keep the stored copy. Add any built-in
      // template missing from the store, and drop built-in ones retired from code. Admin-added templates
      // (isCustom) are always kept.
      const defaults = buildDefaultTemplates();
      const defaultIds = new Set(defaults.map((d) => d.id));
      const kept = (parsed.templates ?? []).filter((t) => t.isCustom || defaultIds.has(t.id));
      const keptIds = new Set(kept.map((t) => t.id));
      for (const d of defaults) {
        if (!keptIds.has(d.id)) kept.push(d);
      }
      parsed.templates = kept;

      // Migration 4: Location and template change logs were write-only. Fold them into the Activity Log.
      const legacy = parsed as StoreData & {
        locationLog?: Array<{ action: string; code: string; notes: string; actorName: string; timestamp: string }>;
        templateLog?: Array<{ action: string; templateId: string; templateName: string; notes: string; actorName: string; timestamp: string }>;
      };
      for (const e of legacy.locationLog ?? []) {
        parsed.auditLog.unshift(settingsAuditEntry('Location', `location:${e.code}`, `Location ${e.code}`, null, e.action, { id: 'legacy', name: e.actorName }, e.notes, e.timestamp));
      }
      for (const e of legacy.templateLog ?? []) {
        parsed.auditLog.unshift(settingsAuditEntry('Template', `template:${e.templateId}`, e.templateName, null, e.action, { id: 'legacy', name: e.actorName }, e.notes, e.timestamp));
      }
      delete legacy.locationLog;
      delete legacy.templateLog;

      // Migration 3: Introduce the managed location list. Seed it from the built-in airports, plus any
      // codes already used by timers so no existing pass is left pointing at an unknown location.
      if (!parsed.locations) {
        const nowIso = new Date().toISOString();
        parsed.locations = buildDefaultLocations(nowIso);
        for (const item of parsed.items) {
          if (!item.airportCode) continue;
          const code = item.airportCode.toUpperCase();
          if (parsed.locations.some((l) => l.code === code)) continue;
          const engineer = parsed.users.find((u) => u.id === item.engineerId);
          parsed.locations.push({
            id: `loc-${code.toLowerCase()}`,
            code,
            name: item.airportName || code,
            region: engineer?.region || 'Unassigned',
            kind: 'Airport',
            isArchived: false,
            updatedAt: nowIso,
            updatedBy: 'Migration',
          });
        }
      }
      return parsed;
    }
    const seeded = buildSeedStore(this.today());
    this.persist(seeded);
    return seeded;
  }

  private persist(data: StoreData): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp.${process.pid}.${++this.writeSeq}`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure; rethrow the original write/rename error.
      }
      // Drop in-memory changes that never reached disk, so the next read matches the file.
      try {
        if (fs.existsSync(this.filePath)) {
          this.data = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoreData;
        }
      } catch {
        // Keep the original error; the file itself may be unreadable.
      }
      throw err;
    }
  }

  /**
   * Uniqueness is scoped to (engineerId, category, airportCode) for airside categories only,
   * allowing an FSE to hold an Airport Pass, ADP, and Van Pass at the same airport simultaneously,
   * while permitting multiple non-airside compliance timers per engineer.
   */
  private assertNoDuplicateAirportPass(
    engineerId: string,
    category: TrackerItem['category'],
    airportCode: string | null,
    excludeItemId?: string
  ): void {
    if (!isAirsideCategory(category) || !airportCode) return;
    const normalized = airportCode.trim().toUpperCase();
    const conflict = this.data.items.find(
      (item) =>
        !item.isArchived &&
        item.id !== excludeItemId &&
        item.category === category &&
        item.engineerId === engineerId &&
        item.airportCode?.toUpperCase() === normalized
    );
    if (conflict) {
      throw new DomainValidationError(
        `${conflict.engineerName} already holds an active ${normalized} ${category.toLowerCase()} ("${conflict.title}"). Edit or update the existing pass instead.`
      );
    }
  }

  private appendAudit(params: {
    item: TrackerItem;
    actionType: ActivityActionType;
    activityDate: string;
    actor: ActorContext;
    previousExpiryDate: string | null;
    newExpiryDate: string | null;
    notes: string;
  }): void {
    const entry: ActivityLogEntry = {
      id: `audit-${crypto.randomUUID()}`,
      trackerItemId: params.item.id,
      itemTitle: params.item.title,
      category: params.item.category,
      airportCode: params.item.airportCode,
      engineerId: params.item.engineerId,
      engineerName: params.item.engineerName,
      actionType: params.actionType,
      activityDate: params.activityDate,
      loggedTimestamp: this.nowIso(),
      loggedById: params.actor.id,
      loggedByName: params.actor.name,
      previousExpiryDate: params.previousExpiryDate,
      newExpiryDate: params.newExpiryDate,
      notes: params.notes,
    };
    this.data.auditLog.unshift(entry);
  }

  /**
   * Airside passes must sit at an active Airport location. Other categories may name any active
   * location. Returns the matched location (or null when no code is given).
   */
  private resolvePassLocation(code: string | null, category: TimerCategory): SiteLocation | null {
    if (!code) return null;
    const location = this.data.locations.find((l) => l.code === code);
    if (!location || location.isArchived) {
      throw new DomainValidationError(
        `Location "${code}" is not an active location. Add or restore it under Locations first.`
      );
    }
    if (isAirsideCategory(category) && location.kind !== 'Airport') {
      throw new DomainValidationError(
        `Airside passes can only be held at Airport locations, and "${code}" is a ${location.kind}.`
      );
    }
    return location;
  }

  private countPassesAt(code: string): number {
    return this.data.items.filter((i) => i.airportCode?.toUpperCase() === code).length;
  }

  private appendLocationLog(
    action: 'Created' | 'Updated' | 'Archived' | 'Restored' | 'Removed',
    code: string,
    actor: ActorContext,
    notes: string
  ): void {
    this.data.auditLog.unshift(
      settingsAuditEntry('Location', `location:${code}`, `Location ${code}`, code, action, actor, notes, this.nowIso())
    );
  }

  getLocations(options: { includeArchived?: boolean } = {}): SiteLocationSummary[] {
    return this.data.locations
      .filter((l) => options.includeArchived || !l.isArchived)
      .map((l) => ({ ...l, passCount: this.countPassesAt(l.code) }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  createLocation(input: CreateLocationInput, actor: ActorContext): SiteLocation {
    const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const region = typeof input.region === 'string' ? input.region.trim() : '';
    const kind = input.kind as LocationKind;

    if (!/^[A-Z0-9]{3,4}$/.test(code)) {
      throw new DomainValidationError('Location code must be 3 or 4 letters or digits.');
    }
    assertMaxLength(name, 100, 'Name');
    assertMaxLength(region, 50, 'Region');
    if (!name) {
      throw new DomainValidationError('Location name is required.');
    }
    if (!region) {
      throw new DomainValidationError('Region is required.');
    }
    if (!(LOCATION_KINDS as readonly string[]).includes(kind)) {
      throw new DomainValidationError(`Location type must be one of: ${LOCATION_KINDS.join(', ')}.`);
    }
    if (this.data.locations.some((l) => l.code === code)) {
      throw new DomainValidationError(`A location with code "${code}" already exists.`);
    }

    const location: SiteLocation = {
      id: `loc-${code.toLowerCase()}`,
      code,
      name,
      region,
      kind,
      isArchived: false,
      updatedAt: this.nowIso(),
      updatedBy: actor.name,
    };
    this.data.locations.push(location);
    this.appendLocationLog('Created', code, actor, `Added ${name} (${kind}, ${region}).`);
    this.persist(this.data);
    return location;
  }

  updateLocation(id: string, input: UpdateLocationInput, actor: ActorContext): SiteLocation {
    const location = this.data.locations.find((l) => l.id === id);
    if (!location) {
      throw new NotFoundError(`Location "${id}" not found.`);
    }

    const nextName = input.name !== undefined ? String(input.name).trim() : location.name;
    const nextRegion = input.region !== undefined ? String(input.region).trim() : location.region;
    const nextKind = (input.kind ?? location.kind) as LocationKind;
    const nextArchived = input.isArchived ?? location.isArchived;

    assertMaxLength(nextName, 100, 'Name');
    assertMaxLength(nextRegion, 50, 'Region');
    if (!nextName) throw new DomainValidationError('Location name is required.');
    if (!nextRegion) throw new DomainValidationError('Region is required.');
    if (!(LOCATION_KINDS as readonly string[]).includes(nextKind)) {
      throw new DomainValidationError(`Location type must be one of: ${LOCATION_KINDS.join(', ')}.`);
    }
    if (nextKind !== 'Airport' && location.kind === 'Airport') {
      const airsideUsers = this.data.items.filter(
        (i) => i.airportCode?.toUpperCase() === location.code && isAirsideCategory(i.category)
      );
      if (airsideUsers.length > 0) {
        throw new DomainValidationError(
          `${airsideUsers.length} airside pass(es) are held at ${location.code}, so it must stay an Airport.`
        );
      }
    }

    const changes: string[] = [];
    if (nextName !== location.name) changes.push(`name to ${nextName}`);
    if (nextRegion !== location.region) changes.push(`region to ${nextRegion}`);
    if (nextKind !== location.kind) changes.push(`type to ${nextKind}`);

    location.name = nextName;
    location.region = nextRegion;
    location.kind = nextKind;
    location.updatedAt = this.nowIso();
    location.updatedBy = actor.name;

    if (nextArchived !== location.isArchived) {
      location.isArchived = nextArchived;
      this.appendLocationLog(
        nextArchived ? 'Archived' : 'Restored',
        location.code,
        actor,
        nextArchived ? 'Hidden from new passes and the grid.' : 'Available for passes again.'
      );
    }
    if (changes.length > 0) {
      this.appendLocationLog('Updated', location.code, actor, `Changed ${changes.join(', ')}.`);
    }
    this.persist(this.data);
    return location;
  }

  deleteLocation(id: string, actor: ActorContext): { ok: true } {
    const idx = this.data.locations.findIndex((l) => l.id === id);
    if (idx === -1) {
      throw new NotFoundError(`Location "${id}" not found.`);
    }
    const location = this.data.locations[idx];
    const passes = this.countPassesAt(location.code);
    if (passes > 0) {
      throw new ConflictError(
        `${location.code} has ${passes} pass(es) or permit(s), including archived ones, so it cannot be removed. Archive it instead.`
      );
    }
    this.data.locations.splice(idx, 1);
    this.appendLocationLog('Removed', location.code, actor, `Removed ${location.name}.`);
    this.persist(this.data);
    return { ok: true };
  }

  getUsers(): UserProfile[] {
    return [...this.data.users];
  }

  createUser(input: CreateUserInput): UserProfile {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const region = typeof input.region === 'string' ? input.region.trim() : '';

    assertMaxLength(name, 100, 'Name');
    assertMaxLength(region, 50, 'Region');
    assertMaxLength(email, 254, 'Email');
    if (!name) {
      throw new DomainValidationError('Name is required.');
    }
    if (!region) {
      throw new DomainValidationError('Region is required.');
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new DomainValidationError('A valid email address is required.');
    }
    if (this.data.users.some((u) => u.email.toLowerCase() === email)) {
      throw new DomainValidationError(`A user with email "${email}" already exists.`);
    }

    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'user';
    let id = `fse-${slug}`;
    let suffix = 2;
    while (this.data.users.some((u) => u.id === id)) {
      id = `fse-${slug}-${suffix++}`;
    }

    const user: UserProfile = { id, name, region, email };
    this.data.users.push(user);
    this.persist(this.data);
    return user;
  }

  deleteUser(id: string, actor: ActorContext): { ok: true; archivedTimers: number } {
    const idx = this.data.users.findIndex((u) => u.id === id);
    if (idx === -1) {
      throw new NotFoundError(`User "${id}" not found.`);
    }
    if (this.data.users.length <= 1) {
      throw new DomainValidationError('Cannot delete the last remaining user.');
    }

    const removed = this.data.users[idx];
    this.data.users.splice(idx, 1);

    const nowIso = this.nowIso();
    const today = this.today();
    let archivedTimers = 0;

    for (const item of this.data.items) {
      if (item.engineerId === removed.id && !item.isArchived) {
        item.isArchived = true;
        item.updatedAt = nowIso;
        item.updatedBy = actor.name;
        archivedTimers += 1;
        this.appendAudit({
          item,
          actionType: 'Archived',
          activityDate: today,
          actor,
          previousExpiryDate: item.expiryDate,
          newExpiryDate: item.expiryDate,
          notes: `Archived because user ${removed.name} was deleted.`,
        });
      }
    }

    this.persist(this.data);
    return { ok: true, archivedTimers };
  }

  getTemplates(options: { includeArchived?: boolean } = {}): TimerTemplate[] {
    return this.data.templates.filter((t) => options.includeArchived || !t.isArchived);
  }

  private appendTemplateLog(
    action: 'Created' | 'Updated' | 'Archived' | 'Restored',
    template: TimerTemplate,
    actor: ActorContext,
    notes: string
  ): void {
    this.data.auditLog.unshift(
      settingsAuditEntry('Template', `template:${template.id}`, template.name, null, action, actor, notes, this.nowIso())
    );
  }

  /** Shared checks for template name, interval and warning values. */
  private validateTemplateValues(values: {
    name: string;
    defaultIntervalDays: unknown;
    defaultWarningDays: unknown;
  }): void {
    assertMaxLength(values.name, 100, 'Name');
    if (!values.name) {
      throw new DomainValidationError('Template name is required.');
    }
    const { defaultIntervalDays, defaultWarningDays } = values;
    if (
      typeof defaultIntervalDays !== 'number' ||
      !Number.isInteger(defaultIntervalDays) ||
      defaultIntervalDays <= 0 ||
      defaultIntervalDays > MAX_INTERVAL_DAYS
    ) {
      throw new DomainValidationError(
        `Default interval must be a whole number between 1 and ${MAX_INTERVAL_DAYS} days.`
      );
    }
    assertValidWarningDays(defaultWarningDays);
    if ((defaultWarningDays as number) >= defaultIntervalDays) {
      throw new DomainValidationError('Warning days must be less than the default interval.');
    }
  }

  createTemplate(input: CreateTemplateInput, actor: ActorContext): TimerTemplate {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    assertMaxLength(description, 500, 'Description');
    this.validateTemplateValues({
      name,
      defaultIntervalDays: input.defaultIntervalDays,
      defaultWarningDays: input.defaultWarningDays,
    });
    assertValidCategory(input.category);
    if (isAirsideCategory(input.category)) {
      throw new DomainValidationError(
        'Airside passes and permits are set up per airport under Locations, not as templates.'
      );
    }
    assertValidMode(input.mode);

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'template';
    let id = `tpl-custom-${slug}`;
    let suffix = 2;
    while (this.data.templates.some((t) => t.id === id)) {
      id = `tpl-custom-${slug}-${suffix++}`;
    }

    const template: TimerTemplate = {
      id,
      name,
      category: input.category,
      airportCode: null,
      airportName: null,
      mode: input.mode,
      defaultIntervalDays: input.defaultIntervalDays,
      defaultWarningDays: input.defaultWarningDays,
      description,
      isArchived: false,
      isCustom: true,
    };
    this.data.templates.push(template);
    this.appendTemplateLog('Created', template, actor, `Added ${name} (${input.category}, ${input.mode}).`);
    this.persist(this.data);
    return template;
  }

  updateTemplate(id: string, input: UpdateTemplateInput, actor: ActorContext): TimerTemplate {
    const template = this.data.templates.find((t) => t.id === id);
    if (!template) {
      throw new NotFoundError(`Template "${id}" not found.`);
    }

    const nextName = input.name !== undefined ? String(input.name).trim() : template.name;
    const nextDescription =
      input.description !== undefined ? String(input.description).trim() : template.description;
    const nextInterval = input.defaultIntervalDays ?? template.defaultIntervalDays;
    const nextWarning = input.defaultWarningDays ?? template.defaultWarningDays;
    const nextArchived = input.isArchived ?? Boolean(template.isArchived);

    assertMaxLength(nextDescription, 500, 'Description');
    this.validateTemplateValues({
      name: nextName,
      defaultIntervalDays: nextInterval,
      defaultWarningDays: nextWarning,
    });

    const changes: string[] = [];
    if (nextName !== template.name) changes.push(`name to ${nextName}`);
    if (nextDescription !== template.description) changes.push('description');
    if (nextInterval !== template.defaultIntervalDays) {
      changes.push(`interval to ${nextInterval}d (was ${template.defaultIntervalDays}d)`);
    }
    if (nextWarning !== template.defaultWarningDays) {
      changes.push(`warning to ${nextWarning}d (was ${template.defaultWarningDays}d)`);
    }

    template.name = nextName;
    template.description = nextDescription;
    template.defaultIntervalDays = nextInterval;
    template.defaultWarningDays = nextWarning;

    if (nextArchived !== Boolean(template.isArchived)) {
      template.isArchived = nextArchived;
      this.appendTemplateLog(
        nextArchived ? 'Archived' : 'Restored',
        template,
        actor,
        nextArchived ? 'Hidden from the add-pass picker.' : 'Shown in the add-pass picker again.'
      );
    }
    if (changes.length > 0) {
      this.appendTemplateLog('Updated', template, actor, `Changed ${changes.join(', ')}. Existing passes are not changed.`);
    }
    this.persist(this.data);
    return template;
  }

  getTimers(filters: TimerFilter = {}): TrackerItemWithStatus[] {
    const today = this.today();
    const search = filters.search?.trim().toLowerCase();

    return this.data.items
      .filter((item) => (filters.includeArchived ? true : !item.isArchived))
      .filter((item) => (filters.engineerId ? item.engineerId === filters.engineerId : true))
      .filter((item) =>
        filters.airportCode && filters.airportCode !== 'All'
          ? item.airportCode?.toUpperCase() === filters.airportCode.toUpperCase()
          : true
      )
      .filter((item) =>
        filters.category && filters.category !== 'All' ? item.category === filters.category : true
      )
      .flatMap((item) => {
        // A record with unparseable dates (e.g. written by an older build) is skipped and logged
        // rather than failing the whole list, so the rest of the tracker stays usable.
        try {
          return [computeTimerStatus(item, today)];
        } catch (err) {
          console.error(`[fse-pass-tracker] Skipping timer ${item.id} with invalid dates:`, err);
          return [];
        }
      })
      .filter((item) => (filters.status ? matchesStatusFilter(item, filters.status) : true))
      .filter((item) => {
        if (!search) return true;
        return (
          item.title.toLowerCase().includes(search) ||
          item.engineerName.toLowerCase().includes(search) ||
          (item.airportCode?.toLowerCase().includes(search) ?? false) ||
          (item.airportName?.toLowerCase().includes(search) ?? false) ||
          item.notes.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => {
        const cmp = a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate);
        if (cmp !== 0) return cmp;
        return a.engineerName.localeCompare(b.engineerName);
      });
  }

  createTimer(input: CreateTimerInput, actor: ActorContext): TrackerItemWithStatus {
    const today = this.today();
    const rawTitle = assertOptionalString(input.title, 'title');
    const title = rawTitle ?? '';
    assertMaxLength(title, 200, 'Title');
    if (typeof input.notes === 'string') assertMaxLength(input.notes, 2000, 'Notes');
    if (!title) {
      throw new DomainValidationError('Timer title is required.');
    }

    const engineer = this.data.users.find((u) => u.id === input.engineerId);
    if (!engineer) {
      throw new DomainValidationError(`Unknown engineerId: "${input.engineerId}".`);
    }

    assertValidCategory(input.category);
    assertValidMode(input.mode);
    assertValidOptionalInterval(input.intervalDays);

    const rawAirportCode = assertOptionalString(input.airportCode, 'airportCode');
    const rawAirportName = assertOptionalString(input.airportName, 'airportName');
    const rawNotes = assertOptionalString(input.notes, 'notes');
    const airportCode = rawAirportCode ? rawAirportCode.toUpperCase() : null;

    if (isAirsideCategory(input.category) && !airportCode) {
      throw new DomainValidationError('Airport code is required for airside passes and permits.');
    }
    const passLocation = this.resolvePassLocation(airportCode, input.category);
    const airportName = passLocation ? passLocation.name : rawAirportName || null;
    this.assertNoDuplicateAirportPass(engineer.id, input.category, airportCode);

    assertValidWarningDays(input.warningDays);

    const intervalDays = input.intervalDays ?? null;
    const { lastActivityDate, expiryDate } = resolveTimerSchedule(
      {
        mode: input.mode,
        intervalDays,
        lastActivityDate: input.lastActivityDate ?? (input.mode === 'Inactivity' ? today : null),
        expiryDate: input.expiryDate,
      },
      today
    );

    const item: TrackerItem = {
      id: `item-${crypto.randomUUID()}`,
      title,
      category: input.category,
      airportCode,
      airportName,
      engineerId: engineer.id,
      engineerName: engineer.name,
      mode: input.mode,
      intervalDays,
      warningDays: input.warningDays,
      lastActivityDate,
      expiryDate,
      notes: rawNotes ?? '',
      isArchived: false,
      updatedAt: this.nowIso(),
      updatedBy: actor.name,
    };

    this.data.items.push(item);
    this.appendAudit({
      item,
      actionType: 'Created',
      activityDate: lastActivityDate ?? today,
      actor,
      previousExpiryDate: null,
      newExpiryDate: item.expiryDate,
      notes: item.notes || 'Timer created.',
    });
    this.persist(this.data);
    return computeTimerStatus(item, today);
  }

  updateTimer(id: string, input: UpdateTimerInput, actor: ActorContext): TrackerItemWithStatus {
    const today = this.today();
    const item = this.data.items.find((i) => i.id === id);
    if (!item) {
      throw new NotFoundError(`Timer "${id}" not found.`);
    }
    if (item.isArchived) {
      throw new DomainValidationError('Archived passes cannot be edited.');
    }

    if (input.expectedUpdatedAt !== undefined) {
      if (typeof input.expectedUpdatedAt !== 'string') {
        throw new DomainValidationError('expectedUpdatedAt must be a string.');
      }
      if (input.expectedUpdatedAt !== item.updatedAt) {
        throw new ConflictError(
          'This timer was updated since you opened it. Close and reopen to load the latest details before saving.'
        );
      }
    }

    const previousExpiry = item.expiryDate;
    const nextEngineerId = input.engineerId ?? item.engineerId;
    const engineer = this.data.users.find((u) => u.id === nextEngineerId);
    if (!engineer) {
      throw new DomainValidationError(`Unknown engineerId: "${nextEngineerId}".`);
    }

    const nextCategory = input.category ?? item.category;
    assertValidCategory(nextCategory);

    const rawAirportCode = assertOptionalString(input.airportCode, 'airportCode');
    const rawAirportName = assertOptionalString(input.airportName, 'airportName');
    const rawTitle = assertOptionalString(input.title, 'title');
    const rawNotes = assertOptionalString(input.notes, 'notes');
    if (rawTitle) assertMaxLength(rawTitle, 200, 'Title');
    if (rawNotes) assertMaxLength(rawNotes, 2000, 'Notes');

    const nextAirportCode =
      rawAirportCode !== undefined ? (rawAirportCode ? rawAirportCode.toUpperCase() : null) : item.airportCode;
    const locationChanged = nextAirportCode !== item.airportCode || nextCategory !== item.category;
    const passLocation = locationChanged ? this.resolvePassLocation(nextAirportCode, nextCategory) : null;
    const nextAirportName = passLocation
      ? passLocation.name
      : rawAirportName !== undefined
        ? rawAirportName || null
        : item.airportName;

    if (isAirsideCategory(nextCategory) && !nextAirportCode) {
      throw new DomainValidationError('Airport code is required for airside passes and permits.');
    }
    this.assertNoDuplicateAirportPass(engineer.id, nextCategory, nextAirportCode, item.id);

    const nextMode = input.mode ?? item.mode;
    assertValidMode(nextMode);
    const nextIntervalDays =
      input.intervalDays !== undefined ? input.intervalDays : item.intervalDays;
    assertValidOptionalInterval(nextIntervalDays);
    const nextWarningDays = input.warningDays ?? item.warningDays;
    assertValidWarningDays(nextWarningDays);

    const { lastActivityDate: nextLastActivityDate, expiryDate: nextExpiryDate } =
      resolveTimerSchedule(
        {
          mode: nextMode,
          intervalDays: nextIntervalDays,
          lastActivityDate:
            input.lastActivityDate !== undefined ? input.lastActivityDate : item.lastActivityDate,
          expiryDate: input.expiryDate ?? item.expiryDate,
        },
        today
      );

    const nextTitle = rawTitle !== undefined ? (rawTitle ?? '') : item.title;
    if (!nextTitle) {
      throw new DomainValidationError('Timer title cannot be empty.');
    }

    item.title = nextTitle;
    item.category = nextCategory;
    item.airportCode = nextAirportCode;
    item.airportName = nextAirportName;
    item.engineerId = engineer.id;
    item.engineerName = engineer.name;
    item.mode = nextMode;
    item.intervalDays = nextIntervalDays;
    item.warningDays = nextWarningDays;
    item.lastActivityDate = nextLastActivityDate;
    item.expiryDate = nextExpiryDate;
    if (rawNotes !== undefined) {
      item.notes = rawNotes ?? '';
    }
    item.updatedAt = this.nowIso();
    item.updatedBy = actor.name;

    this.appendAudit({
      item,
      actionType: 'Updated',
      activityDate: today,
      actor,
      previousExpiryDate: previousExpiry,
      newExpiryDate: item.expiryDate,
      notes: (rawNotes && rawNotes.length > 0 ? rawNotes : null) || 'Timer details updated.',
    });
    this.persist(this.data);
    return computeTimerStatus(item, today);
  }

  archiveTimer(id: string, actor: ActorContext): void {
    const item = this.data.items.find((i) => i.id === id);
    if (!item) {
      throw new NotFoundError(`Timer "${id}" not found.`);
    }
    if (item.isArchived) {
      throw new DomainValidationError('This pass is already archived.');
    }
    const previousExpiry = item.expiryDate;
    item.isArchived = true;
    item.updatedAt = this.nowIso();
    item.updatedBy = actor.name;

    this.appendAudit({
      item,
      actionType: 'Archived',
      activityDate: this.today(),
      actor,
      previousExpiryDate: previousExpiry,
      newExpiryDate: null,
      notes: 'Timer archived.',
    });
    this.persist(this.data);
  }

  logVisit(id: string, input: LogVisitInput, actor: ActorContext): TrackerItemWithStatus {
    const today = this.today();
    const item = this.data.items.find((i) => i.id === id && !i.isArchived);
    if (!item) {
      throw new NotFoundError(`Active timer "${id}" not found.`);
    }

    const rawNotes = assertOptionalString(input.notes, 'notes');
    const previousExpiry = item.expiryDate;
    const { updatedFields, actionType } = applyVisitToTimer(item, input, today);

    item.lastActivityDate = updatedFields.lastActivityDate;
    item.expiryDate = updatedFields.expiryDate;
    item.updatedAt = this.nowIso();
    item.updatedBy = actor.name;

    this.appendAudit({
      item,
      actionType,
      activityDate: input.activityDate,
      actor,
      previousExpiryDate: previousExpiry,
      newExpiryDate: item.expiryDate,
      notes:
        (rawNotes && rawNotes.length > 0 ? rawNotes : null) ||
        'Airside visit logged.',
    });
    this.persist(this.data);
    return computeTimerStatus(item, today);
  }

  /**
   * Reverses a visit logged by mistake. Only allowed while the timer is unchanged since the
   * visit (optimistic concurrency via expectedUpdatedAt). Restores the previous last-activity
   * date and recalculates expiry. Appends an "Updated" audit entry, so history is never deleted.
   */
  undoVisit(id: string, input: UndoVisitInput, actor: ActorContext): TrackerItemWithStatus {
    const today = this.today();
    const item = this.data.items.find((i) => i.id === id && !i.isArchived);
    if (!item) {
      throw new NotFoundError(`Active timer "${id}" not found.`);
    }
    if (item.mode !== 'Inactivity') {
      throw new DomainValidationError('Undo is only supported for Inactivity timers.');
    }
    if (typeof input.expectedUpdatedAt !== 'string' || input.expectedUpdatedAt !== item.updatedAt) {
      throw new ConflictError(
        'This timer has changed since the visit was logged, so it cannot be undone. Check the Activity Log instead.'
      );
    }
    if (!isValidIsoDate(input.visitDate) || diffDays(input.visitDate, today) > 0) {
      throw new DomainValidationError('Visit date must be a valid date that is not in the future.');
    }
    const restore = input.restoreLastActivityDate;
    if (typeof restore !== 'string' || !isValidIsoDate(restore) || diffDays(restore, today) > 0) {
      throw new DomainValidationError(
        'restoreLastActivityDate must be a valid date that is not in the future.'
      );
    }

    const previousExpiry = item.expiryDate;
    const { lastActivityDate, expiryDate } = resolveTimerSchedule(
      { mode: item.mode, intervalDays: item.intervalDays, lastActivityDate: restore },
      today
    );
    item.lastActivityDate = lastActivityDate;
    item.expiryDate = expiryDate;
    item.updatedAt = this.nowIso();
    item.updatedBy = actor.name;

    this.appendAudit({
      item,
      actionType: 'Updated',
      activityDate: today,
      actor,
      previousExpiryDate: previousExpiry,
      newExpiryDate: item.expiryDate,
      notes: `Undo of airside visit dated ${input.visitDate}.`,
    });
    this.persist(this.data);
    return computeTimerStatus(item, today);
  }

  renewTimer(id: string, input: RenewTimerInput, actor: ActorContext): TrackerItemWithStatus {
    const today = this.today();
    const item = this.data.items.find((i) => i.id === id && !i.isArchived);
    if (!item) {
      throw new NotFoundError(`Active timer "${id}" not found.`);
    }

    const rawNotes = assertOptionalString(input.notes, 'notes');
    const previousExpiry = item.expiryDate;
    const updatedFields = applyRenewalToTimer(item, input, today);

    item.lastActivityDate = updatedFields.lastActivityDate;
    item.expiryDate = updatedFields.expiryDate;
    item.updatedAt = this.nowIso();
    item.updatedBy = actor.name;

    this.appendAudit({
      item,
      actionType: 'Renewal',
      activityDate: updatedFields.lastActivityDate ?? today,
      actor,
      previousExpiryDate: previousExpiry,
      newExpiryDate: item.expiryDate,
      notes: (rawNotes && rawNotes.length > 0 ? rawNotes : null) || 'Compliance timer renewed.',
    });
    this.persist(this.data);
    return computeTimerStatus(item, today);
  }

  getAuditLog(filters: AuditFilter = {}): ActivityLogEntry[] {
    const search = filters.search?.trim().toLowerCase();
    return this.data.auditLog
      .filter((entry) => (filters.engineerId ? entry.engineerId === filters.engineerId : true))
      .filter((entry) =>
        filters.trackerItemId ? entry.trackerItemId === filters.trackerItemId : true
      )
      .filter((entry) =>
        filters.actionType && filters.actionType !== 'All'
          ? entry.actionType === filters.actionType
          : true
      )
      .filter((entry) => {
        if (!search) return true;
        return (
          entry.itemTitle.toLowerCase().includes(search) ||
          entry.engineerName.toLowerCase().includes(search) ||
          entry.loggedByName.toLowerCase().includes(search) ||
          (entry.airportCode?.toLowerCase().includes(search) ?? false) ||
          entry.notes.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => b.loggedTimestamp.localeCompare(a.loggedTimestamp));
  }

  /** Copies the current store file aside before a destructive reset. Returns the backup path. */
  backupBeforeReset(): string | null {
    if (!fs.existsSync(this.filePath)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = `${this.filePath}.pre-reset_${stamp}`;
    fs.copyFileSync(this.filePath, backupPath);
    fs.chmodSync(backupPath, 0o600);
    return backupPath;
  }

  resetToSeed(): { ok: boolean; count: number } {
    const seeded = buildSeedStore(this.today());
    this.persist(seeded);
    this.data = seeded;
    return { ok: true, count: this.data.items.length };
  }
}
