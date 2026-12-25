import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  parseFirmQuery,
  validateActivity,
  validateFirm,
  validateImport,
  validateIntel,
} from '../validateFirms.js';
import {
  ACTIVITY_COLUMNS,
  FIRM_COLUMNS,
  INTEL_COLUMNS,
  PUBLIC_COLUMNS,
  dataApiRequest,
  toClientError,
} from '../dataApi.js';

/**
 * Firm pipeline routes.
 *
 * There is no DELETE route, and the database grants no DELETE either. A firm
 * that is finished gets status `closed`, which keeps its history.
 */
export const firmsRouter = Router();

firmsRouter.use(requireAuth);

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Call the Data API as the caller, throwing a client-safe error on failure. */
async function run(req, path, options) {
  const response = await dataApiRequest(path, req.token, options);
  if (response.status >= 400) throw Object.assign(new Error('Data API error'), { response });
  return response.data ?? [];
}

firmsRouter.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'Invalid firm id.' });
  next();
});

// GET /api/firms -- soonest next action first
firmsRouter.get(
  '/',
  handle(async (req, res) => {
    const { ok, params, errors } = parseFirmQuery(req.query);
    if (!ok) return res.status(400).json({ errors });
    res.json({ firms: await run(req, 'firms', { query: { select: FIRM_COLUMNS, ...params } }) });
  }),
);

// POST /api/firms/import -- { firms: [...], preview?: boolean }
//
// With `preview: true` nothing is written. Otherwise the database function
// inserts firms and intel in one statement and skips any slug the caller has.
firmsRouter.post(
  '/import',
  handle(async (req, res) => {
    const { ok, firms, problems } = validateImport(req.body);
    if (!ok) return res.status(400).json({ error: 'That file has problems. Nothing was imported.', problems });

    const preview = req.body.preview ?? false;
    if (typeof preview !== 'boolean') {
      return res.status(400).json({ error: 'Preview must be true or false.' });
    }

    let added;
    if (preview) {
      const existing = await run(req, 'firms', { query: { select: 'slug' } });
      const have = new Set(existing.map((firm) => firm.slug));
      added = new Set(firms.map((firm) => firm.slug).filter((slug) => !have.has(slug)));
    } else {
      const rows = await run(req, 'rpc/import_firms', { method: 'POST', body: { payload: firms } });
      added = new Set(rows.map((row) => row.slug));
    }

    res.status(preview ? 200 : 201).json({
      preview,
      firms: firms.map((firm) => ({
        slug: firm.slug,
        name: firm.name,
        priority: firm.priority,
        us_role: firm.us_role,
        next_action: firm.next_action ?? null,
        next_action_on: firm.next_action_on ?? null,
        intel_count: firm.intel.length,
        unverified_count: firm.intel.filter((fact) => !fact.verified).length,
        result: added.has(firm.slug) ? 'add' : 'skip',
      })),
    });
  }),
);

// GET /api/firms/:id -- the firm with its intel, activity log and contacts
firmsRouter.get(
  '/:id',
  handle(async (req, res) => {
    const { id } = req.params;
    const [[firm], intel, activities, contacts] = await Promise.all([
      run(req, 'firms', { query: { id: `eq.${id}`, select: FIRM_COLUMNS } }),
      run(req, 'firm_intel', {
        query: { firm_id: `eq.${id}`, select: INTEL_COLUMNS, order: 'created_at.desc,id.asc' },
      }),
      run(req, 'activities', {
        query: { firm_id: `eq.${id}`, select: ACTIVITY_COLUMNS, order: 'occurred_on.desc,id.desc' },
      }),
      run(req, 'contacts', {
        query: { firm_id: `eq.${id}`, select: PUBLIC_COLUMNS, order: 'name.asc' },
      }),
    ]);
    // Missing and "belongs to someone else" look the same, as with contacts.
    if (!firm) return res.status(404).json({ error: 'Firm not found.' });
    res.json({ firm, intel, activities, contacts });
  }),
);

// POST /api/firms
firmsRouter.post(
  '/',
  handle(async (req, res) => {
    const { ok, value, errors } = validateFirm(req.body);
    if (!ok) return res.status(400).json({ errors });
    const [firm] = await run(req, 'firms', {
      method: 'POST',
      query: { select: FIRM_COLUMNS },
      body: value,
    });
    res.status(201).json({ firm });
  }),
);

// PATCH /api/firms/:id -- also how a firm is closed or reopened
firmsRouter.patch(
  '/:id',
  handle(async (req, res) => {
    const { ok, value, errors } = validateFirm(req.body, { partial: true });
    if (!ok) return res.status(400).json({ errors });
    const [firm] = await run(req, 'firms', {
      method: 'PATCH',
      query: { id: `eq.${req.params.id}`, select: FIRM_COLUMNS },
      body: value,
    });
    if (!firm) return res.status(404).json({ error: 'Firm not found.' });
    res.json({ firm });
  }),
);

/**
 * Lists and adds rows that hang off a firm. A POST to another user's firm fails
 * the composite foreign key, which toClientError reports as a 404.
 */
function childRoutes(segment, table, columns, order, validate, key) {
  firmsRouter.get(
    `/:id/${segment}`,
    handle(async (req, res) => {
      const rows = await run(req, table, {
        query: { firm_id: `eq.${req.params.id}`, select: columns, order },
      });
      res.json({ [segment]: rows });
    }),
  );
  firmsRouter.post(
    `/:id/${segment}`,
    handle(async (req, res) => {
      const { ok, value, errors } = validate(req.body);
      if (!ok) return res.status(400).json({ errors });
      const [row] = await run(req, table, {
        method: 'POST',
        query: { select: columns },
        body: { ...value, firm_id: Number(req.params.id) },
      });
      res.status(201).json({ [key]: row });
    }),
  );
}

childRoutes('intel', 'firm_intel', INTEL_COLUMNS, 'created_at.desc,id.asc', validateIntel, 'intel');
childRoutes('activities', 'activities', ACTIVITY_COLUMNS, 'occurred_on.desc,id.desc', validateActivity, 'activity');

firmsRouter.use((err, _req, res, next) => {
  if (!err.response) return next(err);
  const { status, body } = toClientError(err.response);
  res.status(status).json(body);
});
