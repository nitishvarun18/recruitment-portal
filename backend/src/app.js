import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { readApplications } from './csv.js';
import { APPLICATION_ROLES, FIELDS, PERMISSIONS, REVIEWER_ROLES, SIGN_IN_ROLES, STATUSES, TRANSITIONS, can, inScope } from './rules.js';
import { COOKIE, createSessions, readCookie } from './session.js';

class ApiError extends Error {
  constructor(status, code, message, details) { super(message); Object.assign(this, { status, code, details }); }
}
const countBy = (rows, field, keys) =>
  Object.fromEntries(keys.map((k) => [k, rows.filter((r) => r[field] === k).length]));

export function createApp(config, store) {
  const app = express();
  const sessions = createSessions(config.sessionSecret, config.sessionHours);
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'"], upgradeInsecureRequests: null,
    } },
    // HSTS belongs at the HTTPS host, not on a local http address.
    strictTransportSecurity: config.trustProxy,
  }));

  const api = express.Router();
  api.use(rateLimit({
    windowMs: 60_000, limit: config.rateLimit, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (_q, _s, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests. Wait a minute and try again.')),
  }));
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use(express.json({ limit: '10kb' }));

  // ---- Guards -------------------------------------------------------------
  const signedIn = (req, _res, next) => {
    req.role = sessions.read(readCookie(req, COOKIE));
    next(req.role ? undefined : new ApiError(401, 'NOT_SIGNED_IN', 'Sign in to continue.'));
  };
  const needs = (action, label) => [signedIn, (req, _res, next) => {
    if (can(req.role, action)) return next();
    store.log({ actor: req.role, action, application_id: req.params.id ?? null, outcome: 'denied', message: `The ${req.role} role cannot ${label}.` });
    next(new ApiError(403, 'FORBIDDEN', `The ${req.role} role cannot ${label}.`));
  }];

  // ---- Public -------------------------------------------------------------
  api.get('/health', (_req, res) => res.json({ ok: true, records: store.all().length }));
  // Totals and rules only. No individual record is public.
  api.get('/public/summary', (_req, res) => {
    const rows = store.all();
    res.json({
      total: rows.length,
      status: countBy(rows, 'status', STATUSES),
      role: countBy(rows, 'role', APPLICATION_ROLES),
      reviewer_role: countBy(rows, 'reviewer_role', REVIEWER_ROLES),
      transitions: TRANSITIONS, permissions: PERMISSIONS,
    });
  });

  // ---- Session ------------------------------------------------------------
  const me = (role) => ({ role, scope: PERMISSIONS[role].scope, can: PERMISSIONS[role].can, transitions: TRANSITIONS });
  api.post('/session', (req, res) => {
    const role = req.body?.role;
    if (!SIGN_IN_ROLES.includes(role))
      throw new ApiError(400, 'UNKNOWN_ROLE', `Choose one of these roles: ${SIGN_IN_ROLES.join(', ')}.`);
    res.cookie(COOKIE, sessions.issue(role), { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: sessions.maxAge, path: '/' });
    res.status(201).json(me(role));
  });
  // Being signed out is a normal answer here, not an error.
  api.get('/session', (req, res) => {
    const role = sessions.read(readCookie(req, COOKIE));
    res.json(role ? me(role) : { role: null });
  });
  api.delete('/session', (_req, res) => res.clearCookie(COOKIE, { path: '/' }).status(204).end());

  // ---- Applications -------------------------------------------------------
  const read = needs('read', 'view applications');
  const visible = (role) => store.all().filter((r) => inScope(role, r));
  const notFound = (id) => new ApiError(404, 'NOT_FOUND', `No application with the ID ${String(id).slice(0, 60)} was found.`);

  api.get('/applications', read, (req, res) => {
    const { status, role, reviewer_role, q } = req.query;
    const filters = { status, role, reviewer_role };
    let rows = visible(req.role);
    for (const [f, v] of Object.entries(filters)) if (typeof v === 'string' && v) rows = rows.filter((r) => r[f] === v);
    if (typeof q === 'string' && q.trim()) {
      const needle = q.trim().toLowerCase();
      rows = rows.filter((r) => FIELDS.some((f) => r[f].toLowerCase().includes(needle)));
    }
    res.json({ total: rows.length, records: rows });
  });
  api.get('/applications.csv', needs('export', 'export applications'), (_req, res) =>
    res.type('text/csv').attachment('working-copy.csv').send(store.csv()));
  api.get('/applications/:id', read, (req, res) => {
    const r = store.find(req.params.id);
    // Out-of-scope records answer exactly like missing ones, so IDs cannot be probed.
    if (!r || !inScope(req.role, r)) throw notFound(req.params.id);
    const history = store.activity().filter((a) => a.application_id === r.application_id && a.outcome === 'done')
      .map(({ id, at, actor, from, to }) => ({ id, at, actor, from, to }));
    res.json({ record: r, history });
  });
  api.patch('/applications/:id/status', needs('update_status', 'change an application status'), (req, res) => {
    const { id } = req.params;
    const to = req.body?.status;
    const reject = (err, from = null) => {
      store.log({ actor: req.role, action: 'update_status', application_id: id.slice(0, 60), from, to: typeof to === 'string' ? to.slice(0, 40) : null, outcome: 'rejected', message: err.message });
      throw err;
    };
    if (typeof to !== 'string' || !to.trim())
      reject(new ApiError(400, 'STATUS_REQUIRED', 'Choose a status before saving.'));
    if (!STATUSES.includes(to))
      reject(new ApiError(422, 'UNSUPPORTED_STATUS', `"${to.slice(0, 40)}" is not a supported status. Use ${STATUSES.join(', ')}.`));
    const r = store.find(id);
    if (!r) reject(notFound(id));
    const from = r.status;
    if (!TRANSITIONS[from].includes(to)) {
      const why = from === 'closed' ? `${id} is closed, and closed applications cannot be changed.`
        : from === to ? `${id} is already ${to}.`
        : `${id} cannot move from ${from} to ${to}. Allowed from ${from}: ${TRANSITIONS[from].join(', ')}.`;
      reject(new ApiError(409, 'INVALID_TRANSITION', why), from);
    }
    const record = store.setStatus(id, to);
    store.log({ actor: req.role, action: 'update_status', application_id: id, from, to, outcome: 'done', message: `Moved from ${from} to ${to}.` });
    res.json({ record });
  });

  // ---- Owner tools and log -------------------------------------------------
  api.post('/imports', needs('import', 'import applications'), express.text({ type: 'text/csv', limit: '1mb' }), (req, res) => {
    const { records, errors } = readApplications(typeof req.body === 'string' ? req.body : '', store.ids());
    if (errors.length) {
      const n = errors.length;
      store.log({ actor: req.role, action: 'import', application_id: null, outcome: 'rejected', message: `Import rejected with ${n} ${n === 1 ? 'problem' : 'problems'}.` });
      throw new ApiError(422, 'INVALID_CSV', `Nothing was imported. Fix ${n} ${n === 1 ? 'problem' : 'problems'} and try again.`, errors);
    }
    store.append(records);
    store.log({ actor: req.role, action: 'import', application_id: null, outcome: 'done', message: `Imported ${records.length} records.` });
    res.status(201).json({ imported: records.length });
  });
  api.post('/reset', needs('reset', 'reset the working copy'), (req, res) => {
    store.reset();
    store.log({ actor: req.role, action: 'reset', application_id: null, outcome: 'done', message: 'Working copy restored from the original file.' });
    res.json({ total: store.all().length });
  });
  api.get('/activity', needs('read_activity', 'view the activity log'), (_req, res) => res.json({ entries: store.activity() }));
  api.get('/integrity', needs('read_activity', 'view data checks'), (_req, res) => res.json(store.integrity()));

  api.use((req, _res, next) => next(new ApiError(404, 'NO_ROUTE', `There is no ${req.method} ${req.path} endpoint.`)));
  app.use('/api', api);

  // ---- Built interface ------------------------------------------------------
  const index = path.join(config.webDir, 'index.html');
  app.use(express.static(config.webDir, { index: false, setHeaders: (res, f) => {
    if (f.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  } }));
  app.get(/.*/, (_req, res) => existsSync(index)
    ? res.set('Cache-Control', 'no-cache').sendFile(index)
    : res.status(503).type('text').send('The interface is not built yet. Run "npm run build", then reload.'));

  app.use((err, _req, res, _next) => {
    let e = err;
    if (!(e instanceof ApiError)) {
      if (err.type === 'entity.parse.failed') e = new ApiError(400, 'BAD_JSON', 'The request body is not valid JSON.');
      else if (err.type === 'entity.too.large') e = new ApiError(413, 'TOO_LARGE', 'That upload is too large.');
      else if (err instanceof URIError) e = new ApiError(400, 'BAD_URL', 'That address is not valid.');
      else { console.error(err); e = new ApiError(500, 'SERVER_ERROR', 'Something went wrong on the server. Try again.'); }
    }
    res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.details && { details: e.details }) } });
  });
  return app;
}
