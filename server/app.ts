/**
 * Express HTTP server exposing the /api REST endpoints and serving the built
 * Vite SPA static bundle when `options.staticDir` is present.
 */
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { DomainValidationError } from '../src/domain/statusEngine';
import type {
  ActivityActionType,
  ActorContext,
  TimerCategory,
  TimerFilter,
} from '../src/types/tracker';
import { ConflictError, JsonStore, NotFoundError } from './store';

interface CreateAppOptions {
  staticDir?: string;
}

/**
 * Resolves the acting user from x-actor-* headers (primary), request body fallback,
 * or default seed/first user for unauthenticated API or test calls.
 */
function extractActor(req: Request, _store: JsonStore): ActorContext {
  const headerId = req.header('x-actor-id');
  const headerName = req.header('x-actor-name');

  if (headerId && headerName) {
    return { id: headerId, name: headerName };
  }

  const bodyActor = req.body?.actor as Partial<ActorContext> | undefined;
  if (bodyActor?.id && bodyActor?.name) {
    return { id: bodyActor.id, name: bodyActor.name };
  }

  // Writes must say who is making them, so the audit log is never attributed to a guess.
  throw new DomainValidationError('Changes must include x-actor-id and x-actor-name headers.');
}

function queryString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function createApp(store: JsonStore, options: CreateAppOptions = {}): express.Express {
  const app = express();

  app.disable('x-powered-by');
  // The UI is served from this same origin, so no cross-origin access is needed.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  const healthHandler = (_req: Request, res: Response) => {
    res.json({ status: 'ok', today: store.getToday() });
  };
  app.get('/api/health', healthHandler);
  app.head('/api/health', healthHandler);

  app.get('/api/users', (_req: Request, res: Response) => {
    res.json(store.getUsers());
  });

  app.post('/api/users', (req: Request, res: Response) => {
    res.status(201).json(store.createUser(req.body));
  });

  app.delete('/api/users/:id', (req: Request, res: Response) => {
    res.json(store.deleteUser(req.params.id, extractActor(req, store)));
  });

  app.get('/api/templates', (req: Request, res: Response) => {
    res.json(store.getTemplates({ includeArchived: req.query.includeArchived === 'true' }));
  });

  app.post('/api/templates', (req: Request, res: Response) => {
    res.status(201).json(store.createTemplate(req.body, extractActor(req, store)));
  });

  app.patch('/api/templates/:id', (req: Request, res: Response) => {
    res.json(store.updateTemplate(req.params.id, req.body, extractActor(req, store)));
  });

  app.get('/api/locations', (req: Request, res: Response) => {
    const includeArchived = req.query.includeArchived === 'true';
    res.json(store.getLocations({ includeArchived }));
  });

  app.post('/api/locations', (req: Request, res: Response) => {
    res.status(201).json(store.createLocation(req.body, extractActor(req, store)));
  });

  app.patch('/api/locations/:id', (req: Request, res: Response) => {
    res.json(store.updateLocation(req.params.id, req.body, extractActor(req, store)));
  });

  app.delete('/api/locations/:id', (req: Request, res: Response) => {
    res.json(store.deleteLocation(req.params.id, extractActor(req, store)));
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

  app.post('/api/timers', (req: Request, res: Response) => {
    res.status(201).json(store.createTimer(req.body, extractActor(req, store)));
  });

  app.patch('/api/timers/:id', (req: Request, res: Response) => {
    res.json(store.updateTimer(req.params.id, req.body, extractActor(req, store)));
  });

  app.delete('/api/timers/:id', (req: Request, res: Response) => {
    store.archiveTimer(req.params.id, extractActor(req, store));
    res.status(204).send();
  });

  app.post('/api/timers/:id/visit', (req: Request, res: Response) => {
    res.json(store.logVisit(req.params.id, req.body, extractActor(req, store)));
  });

  app.post('/api/timers/:id/undo-visit', (req: Request, res: Response) => {
    res.json(store.undoVisit(req.params.id, req.body, extractActor(req, store)));
  });

  app.post('/api/timers/:id/renew', (req: Request, res: Response) => {
    res.json(store.renewTimer(req.params.id, req.body, extractActor(req, store)));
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

  // Destructive: replaces all live data with demo seed data. Disabled unless explicitly enabled
  // (ENABLE_SEED_RESET=true), and even then requires a confirmation header. Writes a backup first.
  app.post('/api/seed/reset', (req: Request, res: Response) => {
    if (process.env.ENABLE_SEED_RESET !== 'true') {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    if (req.header('x-confirm-reset') !== 'RESET-ALL-DATA') {
      res.status(400).json({ error: 'Reset requires header x-confirm-reset: RESET-ALL-DATA.' });
      return;
    }
    const backupPath = store.backupBeforeReset();
    const result = store.resetToSeed();
    res.json({ ...result, backupPath });
  });

  // Explicit JSON 404 for unknown /api routes before the SPA HTML fallback.
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve built SPA static assets when staticDir exists.
  if (options.staticDir && fs.existsSync(options.staticDir)) {
    const indexHtml = path.join(options.staticDir, 'index.html');
    const hasIndexHtml = fs.existsSync(indexHtml);
    app.use(express.static(options.staticDir));
    if (hasIndexHtml) {
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(indexHtml);
      });
    }
  }

  // Global error handler mapping validation, payload, and not-found errors to JSON.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DomainValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    if (err instanceof ConflictError) {
      res.status(409).json({ error: err.message });
      return;
    }
    const bodyErr = err as { type?: string };
    if (bodyErr?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (bodyErr?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload too large.' });
      return;
    }
    console.error('[fse-pass-tracker] Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
