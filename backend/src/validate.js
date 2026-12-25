/**
 * Pure validation for contact payloads and list queries.
 *
 * No I/O, no framework types, no database. That is deliberate: it keeps this
 * module trivially unit-testable (see test/validate.test.js) and makes it the
 * single place request shape is decided.
 *
 * This is the API-layer guard. It is NOT the last line of defence -- the
 * CHECK constraints and RLS policies in db/schema.sql enforce the same rules
 * inside Postgres, so they hold even if this server is bypassed.
 */

/** Valid priority values. Mirrors contacts_priority_valid in db/schema.sql. */
export const PRIORITIES = ['high', 'medium', 'low'];

/** Columns a client may sort by. Anything else is rejected. */
export const SORT_FIELDS = [
  'name',
  'company',
  'role',
  'where_met',
  'priority',
  'created_at',
  'updated_at',
];

/**
 * Fields a client is allowed to write, with their maximum lengths.
 * `id`, `user_id`, `created_at`, `updated_at` and `priority_rank` are absent
 * on purpose: they are server- or database-owned. Anything not listed here is
 * dropped from the payload rather than passed through.
 */
const TEXT_FIELDS = {
  name: 120,
  company: 120,
  role: 120,
  where_met: 200,
  notes: 2000,
  email: 254,
  linkedin_url: 500,
};

export const MISSING = Symbol('missing');

/** Read a field, treating undefined/null as absent. */
export function read(input, key) {
  const raw = input?.[key];
  return raw === undefined || raw === null ? MISSING : raw;
}

/**
 * Validate a contact payload.
 *
 * @param {unknown} input Raw request body.
 * @param {{ partial?: boolean }} [options] `partial: true` for PATCH, where
 *   absent fields are left untouched rather than treated as missing.
 * @returns {{ ok: boolean, value: Record<string, unknown>, errors: Record<string, string> }}
 */
export function validateContact(input, options = {}) {
  const { partial = false } = options;
  /** @type {Record<string, string>} */
  const errors = {};
  /** @type {Record<string, unknown>} */
  const value = {};

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, value: {}, errors: { _: 'Request body must be a JSON object.' } };
  }

  // --- name: the one always-required field -------------------------------
  const name = read(input, 'name');
  if (name === MISSING) {
    if (!partial) errors.name = 'Name is required.';
  } else if (typeof name !== 'string') {
    errors.name = 'Name must be text.';
  } else {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      errors.name = 'Name is required.';
    } else if (trimmed.length > TEXT_FIELDS.name) {
      errors.name = `Name must be ${TEXT_FIELDS.name} characters or fewer.`;
    } else {
      value.name = trimmed;
    }
  }

  // --- optional text fields ----------------------------------------------
  for (const [field, maxLength] of Object.entries(TEXT_FIELDS)) {
    if (field === 'name') continue;
    const raw = read(input, field);
    if (raw === MISSING) continue;

    if (typeof raw !== 'string') {
      errors[field] = `${label(field)} must be text.`;
      continue;
    }
    const trimmed = raw.trim();
    if (trimmed.length > maxLength) {
      errors[field] = `${label(field)} must be ${maxLength} characters or fewer.`;
      continue;
    }
    // Empty string means "clear this field", stored as NULL.
    value[field] = trimmed.length === 0 ? null : trimmed;
  }

  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) {
    errors.email = 'Enter a valid email address.';
    delete value.email;
  }
  if (value.linkedin_url && !isWebUrl(value.linkedin_url)) {
    errors.linkedin_url = 'Must be a full link starting with https://.';
    delete value.linkedin_url;
  }

  // --- firm link: null or '' unlinks -------------------------------------
  if (input.firm_id !== undefined) {
    const firmId = parseRef(input.firm_id);
    if (firmId === undefined) errors.firm_id = 'Choose one of your firms.';
    else value.firm_id = firmId;
  }

  // --- priority: constrained vocabulary ----------------------------------
  const priority = read(input, 'priority');
  if (priority === MISSING) {
    // Only default on create. On PATCH, absent means "leave it alone".
    if (!partial) value.priority = 'medium';
  } else if (typeof priority !== 'string' || !PRIORITIES.includes(priority)) {
    errors.priority = `Priority must be one of: ${PRIORITIES.join(', ')}.`;
  } else {
    value.priority = priority;
  }

  // A PATCH that survived validation but set nothing is a client mistake.
  if (partial && Object.keys(value).length === 0 && Object.keys(errors).length === 0) {
    errors._ = 'No valid fields to update.';
  }

  return { ok: Object.keys(errors).length === 0, value, errors };
}

/**
 * Translate list query parameters into safe Neon Data API (PostgREST) params.
 *
 * Every value is either drawn from a fixed allowlist or sent as a bound
 * PostgREST operand, so no caller-controlled string is interpolated into a
 * query expression.
 *
 * @param {Record<string, unknown>} query
 * @returns {{ ok: boolean, params: Record<string, string>, errors: Record<string, string> }}
 */
export function parseListQuery(query = {}) {
  /** @type {Record<string, string>} */
  const params = {};
  /** @type {Record<string, string>} */
  const errors = {};

  // --- sort ---------------------------------------------------------------
  const sort = query.sort === undefined ? 'created_at' : query.sort;
  if (typeof sort !== 'string' || !SORT_FIELDS.includes(sort)) {
    errors.sort = `Sort must be one of: ${SORT_FIELDS.join(', ')}.`;
  }

  const order = query.order === undefined ? 'desc' : query.order;
  if (order !== 'asc' && order !== 'desc') {
    errors.order = 'Order must be asc or desc.';
  }

  if (!errors.sort && !errors.order) {
    // Sort by the generated rank column so high > medium > low, not alphabetical.
    const column = sort === 'priority' ? 'priority_rank' : sort;
    params.order = `${column}.${order}`;
  }

  // --- priority filter ----------------------------------------------------
  if (query.priority !== undefined && query.priority !== '' && query.priority !== 'all') {
    if (typeof query.priority !== 'string' || !PRIORITIES.includes(query.priority)) {
      errors.priority = `Priority filter must be one of: ${PRIORITIES.join(', ')}, all.`;
    } else {
      params.priority = `eq.${query.priority}`;
    }
  }

  // --- free-text search ---------------------------------------------------
  if (typeof query.q === 'string' && query.q.trim().length > 0) {
    const term = query.q.trim().slice(0, 100);
    // PostgREST treats these as structural characters inside an or() group.
    const safe = term.replace(/[(),*\\"]/g, ' ').trim();
    if (safe.length > 0) {
      params.or = `(name.ilike.*${safe}*,company.ilike.*${safe}*,where_met.ilike.*${safe}*)`;
    }
  }

  return { ok: Object.keys(errors).length === 0, params, errors };
}

/**
 * True only for http(s) links. These are rendered as anchors in the browser, so
 * anything else (notably `javascript:`) must never be stored.
 */
export function isWebUrl(value) {
  try {
    return /^https?:\/\//i.test(value) && ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Parse an optional row reference: a positive id, null when cleared, undefined when invalid. */
export function parseRef(raw) {
  if (raw === null || raw === '') return null;
  const id = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/** Human-readable field name for error messages. */
export function label(field) {
  const words = field.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
