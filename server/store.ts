import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  addDays,
  applyRenewalToTimer,
  applyVisitToTimer,
  computeTimerStatus,
  DomainValidationError,
  isValidIsoDate,
  todayIso,
} from '../src/domain/statusEngine';
import {
  isAirsideCategory,
  type ActivityActionType,
  type ActivityLogEntry,
  type ActorContext,
  type AuditFilter,
  type CreateTimerInput,
  type CreateUserInput,
  type LogVisitInput,
  type RenewTimerInput,
  type TimerFilter,
  type TimerTemplate,
  type TrackerItem,
  type TrackerItemWithStatus,
  type UpdateTimerInput,
  type UserProfile,
} from '../src/types/tracker';
import { buildDefaultTemplates, buildSeedStore, type StoreData } from './seed';

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

const VALID_CATEGORIES = new Set([
  'Airport Pass',
  'Airside Driving Permit',
  'Airside Van Pass',
  'Security Clearance',
  'Vehicle',
  'Training',
  'Tools & Calibration',
  'Other',
]);
const VALID_MODES = new Set(['Inactivity', 'FixedExpiry']);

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

function assertValidOptionalInterval(intervalDays: unknown): void {
  if (intervalDays === null || intervalDays === undefined) return;
  if (typeof intervalDays !== 'number' || !Number.isInteger(intervalDays) || intervalDays <= 0) {
    throw new DomainValidationError('intervalDays must be a positive integer when provided.');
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
      const legacyUsers = parsed.users as Array<UserProfile & { role?: string }>;
      parsed.users = legacyUsers
        .filter((u) => u.role !== 'RRC')
        .map((u) => ({
          id: u.id,
          name: u.name,
          region: u.region ?? '',
          email: u.email,
        }));
      const existingTemplateIds = new Set(parsed.templates.map((t) => t.id));
      for (const tpl of buildDefaultTemplates()) {
        if (!existingTemplateIds.has(tpl.id)) {
          parsed.templates.push(tpl);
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
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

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

  getUsers(): UserProfile[] {
    return [...this.data.users];
  }

  createUser(input: CreateUserInput): UserProfile {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const region = typeof input.region === 'string' ? input.region.trim() : '';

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
      throw new NotFoundError(`User not found: "${id}".`);
    }
    if (this.data.users.length <= 1) {
      throw new DomainValidationError('Cannot delete the last remaining user.');
    }

    const removed = this.data.users[idx];
    this.data.users.splice(idx, 1);

    const nowIso = this.clock().toISOString();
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

  getTemplates(): TimerTemplate[] {
    return [...this.data.templates];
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
      .map((item) => computeTimerStatus(item, today))
      .filter((item) => {
        if (!filters.status || filters.status === 'All') return true;
        if (filters.status === 'Live') {
          return item.status === 'Active' || item.status === 'Expiring Soon';
        }
        if (filters.status === 'Overdue') {
          return item.status === 'Parked' || item.status === 'Expired';
        }
        return item.status === filters.status;
      })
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
    const title = input.title?.trim();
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

    const airportCode = input.airportCode ? input.airportCode.trim().toUpperCase() : null;
    const airportName = input.airportName ? input.airportName.trim() : null;
    this.assertNoDuplicateAirportPass(engineer.id, input.category, airportCode);

    if (!Number.isInteger(input.warningDays) || input.warningDays < 0) {
      throw new DomainValidationError('warningDays must be a non-negative integer.');
    }

    let lastActivityDate: string | null = input.lastActivityDate ?? null;
    let expiryDate: string;
    const intervalDays = input.intervalDays ?? null;

    if (input.mode === 'Inactivity') {
      if (!intervalDays || !Number.isInteger(intervalDays) || intervalDays <= 0) {
        throw new DomainValidationError('Inactivity timers require a positive integer intervalDays.');
      }
      lastActivityDate = lastActivityDate ?? today;
      if (!isValidIsoDate(lastActivityDate)) {
        throw new DomainValidationError('lastActivityDate must be a valid YYYY-MM-DD date.');
      }
      expiryDate = addDays(lastActivityDate, intervalDays);
    } else {
      if (!input.expiryDate || !isValidIsoDate(input.expiryDate)) {
        throw new DomainValidationError('FixedExpiry timers require a valid YYYY-MM-DD expiryDate.');
      }
      if (lastActivityDate && !isValidIsoDate(lastActivityDate)) {
        throw new DomainValidationError('lastActivityDate must be a valid YYYY-MM-DD date.');
      }
      expiryDate = input.expiryDate;
    }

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
      notes: input.notes?.trim() ?? '',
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

    const previousExpiry = item.expiryDate;
    const nextEngineerId = input.engineerId ?? item.engineerId;
    const engineer = this.data.users.find((u) => u.id === nextEngineerId);
    if (!engineer) {
      throw new DomainValidationError(`Unknown engineerId: "${nextEngineerId}".`);
    }

    const nextCategory = input.category ?? item.category;
    assertValidCategory(nextCategory);
    const nextAirportCode =
      input.airportCode !== undefined
        ? input.airportCode
          ? input.airportCode.trim().toUpperCase()
          : null
        : item.airportCode;
    const nextAirportName =
      input.airportName !== undefined
        ? input.airportName
          ? input.airportName.trim()
          : null
        : item.airportName;

    this.assertNoDuplicateAirportPass(engineer.id, nextCategory, nextAirportCode, item.id);

    const nextMode = input.mode ?? item.mode;
    assertValidMode(nextMode);
    const nextIntervalDays =
      input.intervalDays !== undefined ? input.intervalDays : item.intervalDays;
    assertValidOptionalInterval(nextIntervalDays);
    const nextWarningDays = input.warningDays ?? item.warningDays;
    if (!Number.isInteger(nextWarningDays) || nextWarningDays < 0) {
      throw new DomainValidationError('warningDays must be a non-negative integer.');
    }

    const nextLastActivityDate =
      input.lastActivityDate !== undefined ? input.lastActivityDate : item.lastActivityDate;
    let nextExpiryDate = input.expiryDate ?? item.expiryDate;

    if (nextMode === 'Inactivity') {
      if (!nextIntervalDays || !Number.isInteger(nextIntervalDays) || nextIntervalDays <= 0) {
        throw new DomainValidationError('Inactivity timers require a positive integer intervalDays.');
      }
      if (!nextLastActivityDate || !isValidIsoDate(nextLastActivityDate)) {
        throw new DomainValidationError('Inactivity timers require a valid YYYY-MM-DD lastActivityDate.');
      }
      nextExpiryDate = addDays(nextLastActivityDate, nextIntervalDays);
    } else {
      if (!isValidIsoDate(nextExpiryDate)) {
        throw new DomainValidationError('FixedExpiry timers require a valid YYYY-MM-DD expiryDate.');
      }
      if (nextLastActivityDate && !isValidIsoDate(nextLastActivityDate)) {
        throw new DomainValidationError('lastActivityDate must be a valid YYYY-MM-DD date.');
      }
    }

    const nextTitle = input.title !== undefined ? input.title.trim() : item.title;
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
    if (input.notes !== undefined) {
      item.notes = input.notes.trim();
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
      notes: input.notes?.trim() || 'Timer details updated.',
    });
    this.persist(this.data);
    return computeTimerStatus(item, today);
  }

  archiveTimer(id: string, actor: ActorContext): void {
    const item = this.data.items.find((i) => i.id === id);
    if (!item) {
      throw new NotFoundError(`Timer "${id}" not found.`);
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
        input.notes?.trim() ||
        (actionType === 'Unpark' ? 'Pass unparked via airside swipe.' : 'Airside visit logged.'),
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
      notes: input.notes?.trim() || 'Compliance timer renewed.',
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

  resetToSeed(): { ok: boolean; count: number } {
    this.data = buildSeedStore(this.today());
    this.persist(this.data);
    return { ok: true, count: this.data.items.length };
  }
}
