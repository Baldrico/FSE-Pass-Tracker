/**
 * Frontend API client implementing IDataService over the Express /api endpoints.
 * Actor attribution is sent via x-actor-id / x-actor-name headers on all mutations.
 */
import type {
  ActivityLogEntry,
  ActorContext,
  AuditFilter,
  CreateTimerInput,
  CreateLocationInput,
  CreateTemplateInput,
  CreateUserInput,
  LogVisitInput,
  RenewTimerInput,
  UndoVisitInput,
  TimerFilter,
  SiteLocation,
  SiteLocationSummary,
  TimerTemplate,
  UpdateLocationInput,
  UpdateTemplateInput,
  TrackerItemWithStatus,
  UpdateTimerInput,
  UserProfile,
} from '../types/tracker';

export class DataServiceError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'DataServiceError';
    this.status = status;
  }
}

export interface IDataService {
  getUsers(): Promise<UserProfile[]>;
  createUser(input: CreateUserInput): Promise<UserProfile>;
  deleteUser(id: string, actor: ActorContext): Promise<{ ok: boolean; archivedTimers: number }>;
  getTemplates(includeArchived?: boolean): Promise<TimerTemplate[]>;
  createTemplate(input: CreateTemplateInput, actor: ActorContext): Promise<TimerTemplate>;
  updateTemplate(id: string, input: UpdateTemplateInput, actor: ActorContext): Promise<TimerTemplate>;
  getLocations(includeArchived?: boolean): Promise<SiteLocationSummary[]>;
  createLocation(input: CreateLocationInput, actor: ActorContext): Promise<SiteLocation>;
  updateLocation(id: string, input: UpdateLocationInput, actor: ActorContext): Promise<SiteLocation>;
  deleteLocation(id: string, actor: ActorContext): Promise<{ ok: true }>;
  getTimers(filters?: TimerFilter): Promise<TrackerItemWithStatus[]>;
  createTimer(input: CreateTimerInput, actor: ActorContext): Promise<TrackerItemWithStatus>;
  updateTimer(
    id: string,
    input: UpdateTimerInput,
    actor: ActorContext
  ): Promise<TrackerItemWithStatus>;
  archiveTimer(id: string, actor: ActorContext): Promise<void>;
  logVisit(id: string, input: LogVisitInput, actor: ActorContext): Promise<TrackerItemWithStatus>;
  renewTimer(
    id: string,
    input: RenewTimerInput,
    actor: ActorContext
  ): Promise<TrackerItemWithStatus>;
  undoVisit(id: string, input: UndoVisitInput, actor: ActorContext): Promise<TrackerItemWithStatus>;
  getAuditLog(filters?: AuditFilter): Promise<ActivityLogEntry[]>;
}

function buildQuery(params: Record<string, string | boolean | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '' && value !== 'All') {
      qs.set(key, String(value));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

function actorHeaders(actor?: ActorContext): Record<string, string> {
  if (!actor) return {};
  return {
    'x-actor-id': actor.id,
    'x-actor-name': actor.name,
  };
}

export class ApiDataService implements IDataService {
  private readonly baseUrl: string;

  constructor(baseUrl: string = '/api') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(
    path: string,
    options: RequestInit = {},
    actor?: ActorContext
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...actorHeaders(actor),
        ...(options.headers ?? {}),
      },
    });

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) message = body.error;
      } catch {
        // Non-JSON error response; fall back to HTTP status message.
      }
      throw new DataServiceError(message, res.status);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    return (await res.json()) as T;
  }

  getUsers(): Promise<UserProfile[]> {
    return this.request<UserProfile[]>('/users');
  }

  createUser(input: CreateUserInput): Promise<UserProfile> {
    return this.request<UserProfile>('/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  deleteUser(id: string, actor: ActorContext): Promise<{ ok: boolean; archivedTimers: number }> {
    return this.request<{ ok: boolean; archivedTimers: number }>(
      `/users/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      actor
    );
  }

  getTemplates(includeArchived = false): Promise<TimerTemplate[]> {
    return this.request<TimerTemplate[]>(`/templates${includeArchived ? '?includeArchived=true' : ''}`);
  }

  createTemplate(input: CreateTemplateInput, actor: ActorContext): Promise<TimerTemplate> {
    return this.request<TimerTemplate>('/templates', { method: 'POST', body: JSON.stringify(input) }, actor);
  }

  updateTemplate(id: string, input: UpdateTemplateInput, actor: ActorContext): Promise<TimerTemplate> {
    return this.request<TimerTemplate>(
      `/templates/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      actor
    );
  }

  getLocations(includeArchived = false): Promise<SiteLocationSummary[]> {
    return this.request<SiteLocationSummary[]>(`/locations${includeArchived ? '?includeArchived=true' : ''}`);
  }

  createLocation(input: CreateLocationInput, actor: ActorContext): Promise<SiteLocation> {
    return this.request<SiteLocation>(
      '/locations',
      { method: 'POST', body: JSON.stringify(input) },
      actor
    );
  }

  updateLocation(id: string, input: UpdateLocationInput, actor: ActorContext): Promise<SiteLocation> {
    return this.request<SiteLocation>(
      `/locations/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      actor
    );
  }

  deleteLocation(id: string, actor: ActorContext): Promise<{ ok: true }> {
    return this.request<{ ok: true }>(`/locations/${encodeURIComponent(id)}`, { method: 'DELETE' }, actor);
  }

  getTimers(filters?: TimerFilter): Promise<TrackerItemWithStatus[]> {
    const query = buildQuery({
      engineerId: filters?.engineerId,
      airportCode: filters?.airportCode,
      category: filters?.category,
      status: filters?.status,
      search: filters?.search,
      includeArchived: filters?.includeArchived ? 'true' : undefined,
    });
    return this.request<TrackerItemWithStatus[]>(`/timers${query}`);
  }

  createTimer(input: CreateTimerInput, actor: ActorContext): Promise<TrackerItemWithStatus> {
    return this.request<TrackerItemWithStatus>(
      '/timers',
      { method: 'POST', body: JSON.stringify(input) },
      actor
    );
  }

  updateTimer(
    id: string,
    input: UpdateTimerInput,
    actor: ActorContext
  ): Promise<TrackerItemWithStatus> {
    return this.request<TrackerItemWithStatus>(
      `/timers/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      actor
    );
  }

  archiveTimer(id: string, actor: ActorContext): Promise<void> {
    return this.request<void>(
      `/timers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      actor
    );
  }

  logVisit(id: string, input: LogVisitInput, actor: ActorContext): Promise<TrackerItemWithStatus> {
    return this.request<TrackerItemWithStatus>(
      `/timers/${encodeURIComponent(id)}/visit`,
      { method: 'POST', body: JSON.stringify(input) },
      actor
    );
  }

  renewTimer(
    id: string,
    input: RenewTimerInput,
    actor: ActorContext
  ): Promise<TrackerItemWithStatus> {
    return this.request<TrackerItemWithStatus>(
      `/timers/${encodeURIComponent(id)}/renew`,
      { method: 'POST', body: JSON.stringify(input) },
      actor
    );
  }

  undoVisit(
    id: string,
    input: UndoVisitInput,
    actor: ActorContext
  ): Promise<TrackerItemWithStatus> {
    return this.request<TrackerItemWithStatus>(
      `/timers/${encodeURIComponent(id)}/undo-visit`,
      { method: 'POST', body: JSON.stringify(input) },
      actor
    );
  }

  getAuditLog(filters?: AuditFilter): Promise<ActivityLogEntry[]> {
    const query = buildQuery({
      engineerId: filters?.engineerId,
      trackerItemId: filters?.trackerItemId,
      actionType: filters?.actionType,
      search: filters?.search,
    });
    return this.request<ActivityLogEntry[]>(`/audit${query}`);
  }
}

export const apiDataService = new ApiDataService();
