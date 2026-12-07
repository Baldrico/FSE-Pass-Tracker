import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { DomainValidationError } from '../src/domain/statusEngine';
import type {
  ActivityActionType,
  ActorContext,
  TimerCategory,
  TimerFilter,
  UserRole,
} from '../src/types/tracker';
import { JsonStore, NotFoundError } from './store';

export interface CreateAppOptions {
  staticDir?: string;
}

function extractActor(req: Request, store: JsonStore): ActorContext {
  const headerId = req.header('x-actor-id');
  const headerName = req.header('x-actor-name');
  const headerRole = req.header('x-actor-role') as UserRole | undefined;

  if (headerId && headerName) {
    return {
      id: headerId,
      name: headerName,
      role: headerRole === 'RRC' ? 'RRC' : 'FSE',
    };
  }

  const bodyActor = req.body?.actor as Partial<ActorContext> | undefined;
  if (bodyActor?.id && bodyActor?.name) {
    return {
      id: bodyActor.id,
      name: bodyActor.name,
      role: bodyActor.role === 'RRC' ? 'RRC' : 'FSE',
    };
  }

  const fallback = store.getUsers().find((u) => u.id === 'fse-alice') ?? store.getUsers()[0];
  return {
    id: fallback?.id ?? 'system',
    name: fallback?.name ?? 'System User',
    role: fallback?.role ?? 'FSE',
  };
}

function queryString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function createApp(store: JsonStore, options: CreateAppOptions = {}): express.Express {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const healthHandler = (_req: Request, res: Response) => {
    res.json({ status: 'ok', today: store.getToday() });
  };
  app.get('/api/health', healthHandler);
  app.head('/api/health', healthHandler);

  app.get('/api/users', (_req: Request, res: Response) => {
    res.json(store.getUsers());
  });

  app.post('/api/users', (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = store.createUser(req.body);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/users/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = extractActor(req, store);
      const result = store.deleteUser(req.params.id, actor);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/templates', (_req: Request, res: Response) => {
    res.json(store.getTemplates());
  });

  app.get('/api/timers', (req: Request, res: Response) => {
    const filters: TimerFilter = {
      engineerId: queryString(req.query.engineerId),
      airportCode: queryString(req.query.airportCode),
      category: queryString(req.query.category) as TimerCategory | 'All' | undefined,
      status: queryString(req.query.status) as TimerFilter['status'],
      search: queryString(req.query.search),
      includeArchived: req.query.includeArchived === 'true',
    };
    res.json(store.getTimers(filters));
  });

  app.post('/api/timers', (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = extractActor(req, store);
      const created = store.createTimer(req.body, actor);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/timers/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = extractActor(req, store);
      const updated = store.updateTimer(req.params.id, req.body, actor);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/timers/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = extractActor(req, store);
      store.archiveTimer(req.params.id, actor);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/timers/:id/visit', (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = extractActor(req, store);
      const updated = store.logVisit(req.params.id, req.body, actor);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/timers/:id/renew', (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = extractActor(req, store);
      const updated = store.renewTimer(req.params.id, req.body, actor);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/audit', (req: Request, res: Response) => {
    const entries = store.getAuditLog({
      engineerId: queryString(req.query.engineerId),
      trackerItemId: queryString(req.query.trackerItemId),
      actionType: queryString(req.query.actionType) as ActivityActionType | 'All' | undefined,
      search: queryString(req.query.search),
    });
    res.json(entries);
  });

  app.post('/api/seed/reset', (_req: Request, res: Response) => {
    res.json(store.resetToSeed());
  });

  // Catch-all for unknown /api routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve built SPA static assets when staticDir exists
  if (options.staticDir && fs.existsSync(options.staticDir)) {
    const indexHtml = path.join(options.staticDir, 'index.html');
    app.use(express.static(options.staticDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        next();
      }
    });
  }

  // Error handler mapping domain/not-found errors to clean JSON
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DomainValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    console.error('[fse-pass-tracker] Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
