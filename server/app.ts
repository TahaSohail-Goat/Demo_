import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express, { type ErrorRequestHandler, type Express, type Response } from 'express';
import helmet from 'helmet';
import { z, ZodError } from 'zod';
import { STAGES, TEMPLATE_COLUMNS } from '../shared/domain.ts';
import type { Board } from '../shared/types.ts';
import * as clinics from './clinics.ts';
import type { Context } from './context.ts';
import * as contracts from './contracts.ts';
import { HttpError } from './errors.ts';
import * as imports from './imports.ts';
import { createClinic } from './intake.ts';
import * as messaging from './messaging.ts';
import { assignOwner, listReps } from './rotation.ts';
import { writeSheet } from './sheet.ts';

const channel = z.enum(['sms', 'email']);
const schemas = {
  clinic: z.object(
    Object.fromEntries(
      TEMPLATE_COLUMNS.map(({ field }) => [field, z.string().max(2000).optional()]),
    ),
  ),
  move: z.object({
    stage: z
      .number()
      .int()
      .min(0)
      .max(STAGES.length - 1),
  }),
  owner: z.object({ role: z.enum(['SDR', 'AE']), rep: z.string().nullable() }),
  note: z.object({
    title: z.string().trim().min(1, 'Write a line first').max(200),
    body: z.string().trim().max(5000),
    blocking: z.boolean(),
  }),
  revisit: z.object({ date: z.iso.date().nullable() }),
  message: z.object({
    channel,
    body: z.string().trim().min(1, 'Write something first').max(10_000),
    templateId: z.string().optional(),
  }),
  signature: z.object({ name: z.string().trim().min(2, 'Type your full name').max(120) }),
};

function sendWorkbook(res: Response, filename: string, file: Buffer): void {
  res
    .attachment(filename)
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .send(file);
}

export function createApp(ctx: Context): Express {
  const app = express();
  const api = express.Router();

  // Served over plain HTTP on a local network, so do not force subresources to HTTPS.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // There is no session to protect yet, but another site must still not drive this API.
    if (req.method !== 'GET' && req.get('Sec-Fetch-Site') === 'cross-site') {
      throw new HttpError(403, 'Cross-site requests are not allowed.');
    }
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', api);

  api.get('/board', (_req, res) => {
    const board: Board = {
      me: ctx.me,
      reps: listReps(ctx),
      clinics: clinics.listCards(ctx),
    };
    res.json(board);
  });

  api.post('/clinics', (req, res) => {
    res.status(201).json({ id: createClinic(ctx, schemas.clinic.parse(req.body)) });
  });
  api.get('/clinics/:id', (req, res) => {
    res.json(clinics.getClinic(ctx, req.params.id));
  });
  api.put('/clinics/:id/details', (req, res) => {
    clinics.updateDetails(ctx, req.params.id, clinics.detailsSchema.parse(req.body));
    res.sendStatus(204);
  });
  api.put('/clinics/:id/stage', (req, res) => {
    res.json(clinics.moveClinic(ctx, req.params.id, schemas.move.parse(req.body).stage));
  });
  api.put('/clinics/:id/owner', (req, res) => {
    const { role, rep } = schemas.owner.parse(req.body);
    assignOwner(ctx, req.params.id, role, rep);
    res.sendStatus(204);
  });
  api.put('/clinics/:id/revisit', (req, res) => {
    clinics.setRevisit(ctx, req.params.id, schemas.revisit.parse(req.body).date);
    res.sendStatus(204);
  });
  api.post('/clinics/:id/notes', (req, res) => {
    clinics.addNote(ctx, req.params.id, schemas.note.parse(req.body));
    res.sendStatus(204);
  });
  api.post('/clinics/:id/blockers/:blockerId/resolve', (req, res) => {
    clinics.resolveBlocker(ctx, req.params.id, Number(req.params.blockerId));
    res.sendStatus(204);
  });

  api.get('/clinics/:id/compose/:channel', (req, res) => {
    res.json(messaging.composeView(ctx, req.params.id, channel.parse(req.params.channel)));
  });
  api.post('/clinics/:id/messages', (req, res) => {
    res.json(messaging.sendMessage(ctx, req.params.id, schemas.message.parse(req.body)));
  });
  api.post('/clinics/:id/opt-in', (req, res) => {
    messaging.requestOptIn(ctx, req.params.id);
    res.sendStatus(204);
  });
  api.post('/clinics/:id/contract', (req, res) => {
    contracts.sendContract(ctx, req.params.id);
    res.sendStatus(204);
  });

  api.get('/imports/template.xlsx', (_req, res) => {
    sendWorkbook(res, 'therapz-clinic-template.xlsx', writeSheet([]));
  });
  api.post('/imports', express.raw({ type: () => true, limit: '5mb' }), (req, res) => {
    const filename = z.string().min(1).max(255).parse(req.query.filename);
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    res.status(201).json(imports.previewImport(ctx, filename, file));
  });
  api.get('/imports/:id/failed.xlsx', (req, res) => {
    sendWorkbook(res, 'therapz-failed-rows.xlsx', imports.failedRowsSheet(ctx, req.params.id));
  });
  api.post('/imports/:id/commit', (req, res) => {
    res.json(imports.commitImport(ctx, req.params.id));
  });

  // Pages a clinic reaches from an email. The unguessable token is the credential.
  api.get('/public/contracts/:token', (req, res) => {
    res.json(contracts.getPublicContract(ctx, req.params.token));
  });
  api.post('/public/contracts/:token/open', (req, res) => {
    contracts.recordOpen(ctx, req.params.token);
    res.sendStatus(204);
  });
  api.post('/public/contracts/:token/sign', (req, res) => {
    contracts.signContract(ctx, req.params.token, schemas.signature.parse(req.body).name);
    res.sendStatus(204);
  });
  api.get('/public/opt-in/:token', (req, res) => {
    res.json(messaging.getOptIn(ctx, req.params.token));
  });
  api.post('/public/opt-in/:token', (req, res) => {
    messaging.confirmOptIn(ctx, req.params.token);
    res.sendStatus(204);
  });

  api.use((_req, _res, next) => next(new HttpError(404, 'There is nothing at that address.')));

  const dist = resolve(import.meta.dirname, '../dist');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/*path', (_req, res) => res.sendFile('index.html', { root: dist }));
  }

  app.use(handleError);
  return app;
}

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message, fields: error.fields });
  } else if (error instanceof ZodError) {
    const fields = Object.fromEntries(
      error.issues.map((issue) => [issue.path.join('.'), issue.message]),
    );
    res.status(400).json({ error: error.issues[0]?.message ?? 'Invalid request.', fields });
  } else if (error.type === 'entity.too.large') {
    res.status(413).json({ error: 'That file is over the 5 MB limit.' });
  } else if (typeof error.status === 'number' && error.status < 500) {
    res.status(error.status).json({ error: 'That request could not be read.' });
  } else {
    console.error(error);
    res.status(500).json({ error: 'Something went wrong on our side. Try again.' });
  }
};
