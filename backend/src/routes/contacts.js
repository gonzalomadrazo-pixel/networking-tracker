import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateContact, parseListQuery } from '../validate.js';
import { contactsRequest, toClientError, PUBLIC_COLUMNS } from '../dataApi.js';

export const contactsRouter = Router();

// Every route below requires a Bearer token.
contactsRouter.use(requireAuth);

/** Wrap an async handler so rejections reach the Express error handler. */
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** `id` is always a bigint. Reject anything else before it reaches the database. */
function parseId(value) {
  return /^\d+$/.test(value) ? value : null;
}

// ---------------------------------------------------------------------------
// GET /api/contacts  -- list, with sorting and filtering
// ---------------------------------------------------------------------------
contactsRouter.get(
  '/',
  handle(async (req, res) => {
    const { ok, params, errors } = parseListQuery(req.query);
    if (!ok) return res.status(400).json({ errors });

    // No user_id filter here. RLS already restricts the result to the caller's
    // own rows -- adding a WHERE clause would only duplicate that guarantee.
    const response = await contactsRequest(req.token, {
      query: { select: PUBLIC_COLUMNS, ...params },
    });

    if (response.status >= 400) {
      const { status, body } = toClientError(response);
      return res.status(status).json(body);
    }

    res.json({ contacts: response.data ?? [] });
  }),
);

// ---------------------------------------------------------------------------
// POST /api/contacts  -- create
// ---------------------------------------------------------------------------
contactsRouter.post(
  '/',
  handle(async (req, res) => {
    const { ok, value, errors } = validateContact(req.body);
    if (!ok) return res.status(400).json({ errors });

    // `value` cannot contain user_id: validateContact only emits known fields.
    // The database fills it from auth.user_id() via the column default.
    const response = await contactsRequest(req.token, {
      method: 'POST',
      query: { select: PUBLIC_COLUMNS },
      body: value,
    });

    if (response.status >= 400) {
      const { status, body } = toClientError(response);
      return res.status(status).json(body);
    }

    res.status(201).json({ contact: response.data?.[0] ?? null });
  }),
);

// ---------------------------------------------------------------------------
// PATCH /api/contacts/:id  -- edit
// ---------------------------------------------------------------------------
contactsRouter.patch(
  '/:id',
  handle(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid contact id.' });

    const { ok, value, errors } = validateContact(req.body, { partial: true });
    if (!ok) return res.status(400).json({ errors });

    const response = await contactsRequest(req.token, {
      method: 'PATCH',
      query: { id: `eq.${id}`, select: PUBLIC_COLUMNS },
      body: value,
    });

    if (response.status >= 400) {
      const { status, body } = toClientError(response);
      return res.status(status).json(body);
    }

    // An empty result means the row does not exist OR belongs to someone else.
    // Both are reported as 404: confirming that a row exists but is another
    // user's would leak the existence of their data.
    const contact = response.data?.[0];
    if (!contact) return res.status(404).json({ error: 'Contact not found.' });

    res.json({ contact });
  }),
);

// ---------------------------------------------------------------------------
// DELETE /api/contacts/:id
// ---------------------------------------------------------------------------
contactsRouter.delete(
  '/:id',
  handle(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid contact id.' });

    const response = await contactsRequest(req.token, {
      method: 'DELETE',
      query: { id: `eq.${id}`, select: 'id' },
    });

    if (response.status >= 400) {
      const { status, body } = toClientError(response);
      return res.status(status).json(body);
    }

    // Same reasoning as PATCH: RLS silently filters another user's row, which
    // surfaces here as "nothing was deleted".
    if (!response.data?.[0]) return res.status(404).json({ error: 'Contact not found.' });

    res.status(204).end();
  }),
);
