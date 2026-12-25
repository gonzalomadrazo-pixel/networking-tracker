/**
 * Pure validation for firms, firm intel, activities and imports.
 *
 * Same rules of the road as validate.js: no I/O, only known fields survive, and
 * the CHECK constraints in db/migrations/001_firm_pipeline.sql enforce the same
 * limits again inside Postgres.
 */
import { MISSING, PRIORITIES, isWebUrl, label, parseRef, read } from './validate.js';

export const STATUSES = [
  'to_research',
  'to_contact',
  'contacted',
  'in_conversation',
  'applied',
  'interviewing',
  'offer',
  'closed',
];
export const ELIGIBILITIES = ['mba_open', 'unverified', 'direct_outreach', 'not_eligible'];
export const ACTIVITY_KINDS = ['email', 'linkedin', 'call', 'meeting', 'application', 'note'];
export const MAX_IMPORT_FIRMS = 100;
export const MAX_IMPORT_INTEL = 50;

const FIRM_SPEC = {
  name: { type: 'text', max: 120, required: true },
  firm_type: { type: 'text', max: 120 },
  location: { type: 'text', max: 120 },
  priority: { type: 'enum', values: PRIORITIES, fallback: 'medium' },
  status: { type: 'enum', values: STATUSES, fallback: 'to_research' },
  eligibility: { type: 'enum', values: ELIGIBILITIES, fallback: 'unverified' },
  program: { type: 'text', max: 200 },
  program_details: { type: 'text', max: 2000 },
  deadline_on: { type: 'date' },
  timing_note: { type: 'text', max: 500 },
  // Defaults to true: a role carries the CPT flag unless someone says it is
  // outside the US.
  us_role: { type: 'boolean', fallback: true },
  work_auth_note: { type: 'text', max: 500 },
  next_action: { type: 'text', max: 300 },
  next_action_on: { type: 'date' },
};

const INTEL_SPEC = {
  fact: { type: 'text', max: 1000, required: true },
  source_url: { type: 'url', max: 500 },
  source_date: { type: 'date' },
  checked_on: { type: 'date' },
  // Unconfirmed unless stated otherwise.
  verified: { type: 'boolean', fallback: false },
};

const ACTIVITY_SPEC = {
  kind: { type: 'enum', values: ACTIVITY_KINDS, required: true },
  occurred_on: { type: 'date', required: true },
  summary: { type: 'text', max: 2000, required: true },
  contact_id: { type: 'ref' },
};

const NOT_AN_OBJECT = { ok: false, value: {}, errors: { _: 'Request body must be a JSON object.' } };

const isObject = (input) => typeof input === 'object' && input !== null && !Array.isArray(input);

/** A real calendar date in YYYY-MM-DD form. Rejects 2027-02-30. */
export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Check one present, non-null value. Returns { value } or { error }. */
function checkValue(field, rule, raw) {
  const name = label(field);
  if (rule.type === 'boolean') {
    return typeof raw === 'boolean' ? { value: raw } : { error: `${name} must be true or false.` };
  }
  if (rule.type === 'enum') {
    return rule.values.includes(raw)
      ? { value: raw }
      : { error: `${name} must be one of: ${rule.values.join(', ')}.` };
  }
  if (rule.type === 'ref') {
    const value = parseRef(raw);
    return value === undefined ? { error: `${name} is not valid.` } : { value };
  }

  if (typeof raw !== 'string') return { error: `${name} must be text.` };
  const trimmed = raw.trim();
  if (trimmed === '') return { value: null };
  if (rule.type === 'date') {
    return isDate(trimmed)
      ? { value: trimmed }
      : { error: `${name} must be a real date (YYYY-MM-DD).` };
  }
  if (trimmed.length > rule.max) return { error: `${name} must be ${rule.max} characters or fewer.` };
  if (rule.type === 'url' && !isWebUrl(trimmed)) {
    return { error: `${name} must be a full link starting with https://.` };
  }
  return { value: trimmed };
}

function validateSpec(spec, input, { partial = false } = {}) {
  if (!isObject(input)) return NOT_AN_OBJECT;

  const errors = {};
  const value = {};
  for (const [field, rule] of Object.entries(spec)) {
    const raw = read(input, field);
    if (raw === MISSING) {
      if (!partial && rule.required) errors[field] = `${label(field)} is required.`;
      else if (!partial && 'fallback' in rule) value[field] = rule.fallback;
      continue;
    }
    const result = checkValue(field, rule, raw);
    if (result.error) errors[field] = result.error;
    else if (result.value === null && rule.required) errors[field] = `${label(field)} is required.`;
    else value[field] = result.value;
  }

  if (partial && Object.keys(value).length === 0 && Object.keys(errors).length === 0) {
    errors._ = 'No valid fields to update.';
  }
  return { ok: Object.keys(errors).length === 0, value, errors };
}

/** "Acme & Söhne, Inc." -> "acme-sohne-inc" */
export function slugify(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '');
}

/**
 * Validate a firm.
 *
 * `slug` is the stable ID other systems will use, so it is accepted (or derived
 * from the name) on create and ignored on update: renaming a firm keeps its ID.
 */
export function validateFirm(input, { partial = false } = {}) {
  const result = validateSpec(FIRM_SPEC, input, { partial });
  if (partial || !isObject(input)) return result;

  const { value, errors } = result;
  const raw = read(input, 'slug');
  if (raw !== MISSING) {
    if (typeof raw !== 'string' || raw.length > 80 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw)) {
      errors.slug = 'Slug must be lowercase letters, numbers and single hyphens.';
    } else {
      value.slug = raw;
    }
  } else if (value.name) {
    value.slug = slugify(value.name);
    if (!value.slug) errors.name = 'Name must contain at least one letter or number.';
  }
  return { ok: Object.keys(errors).length === 0, value, errors };
}

export const validateIntel = (input) => validateSpec(INTEL_SPEC, input);
export const validateActivity = (input) => validateSpec(ACTIVITY_SPEC, input);

/**
 * Validate a whole seed file. All or nothing: one bad firm rejects the file, and
 * every problem is listed with the firm it belongs to.
 *
 * @returns {{ ok: boolean, firms: object[], problems: string[] }}
 */
export function validateImport(input) {
  const list = isObject(input) ? input.firms : undefined;
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, firms: [], problems: ['The file must contain a "firms" list.'] };
  }
  if (list.length > MAX_IMPORT_FIRMS) {
    return { ok: false, firms: [], problems: [`Import at most ${MAX_IMPORT_FIRMS} firms at a time.`] };
  }

  const problems = [];
  const seen = new Set();
  const firms = list.map((item, index) => {
    const { value, errors } = validateFirm(item);
    const title = value.name ?? `Firm ${index + 1}`;
    for (const message of Object.values(errors)) problems.push(`${title}: ${message}`);

    if (value.slug && seen.has(value.slug)) problems.push(`${title}: "${value.slug}" appears twice.`);
    seen.add(value.slug);

    const intel = item?.intel ?? [];
    if (!Array.isArray(intel) || intel.length > MAX_IMPORT_INTEL) {
      problems.push(`${title}: intel must be a list of at most ${MAX_IMPORT_INTEL} facts.`);
      return { ...value, intel: [] };
    }
    return {
      ...value,
      intel: intel.map((fact, n) => {
        const checked = validateIntel(fact);
        for (const message of Object.values(checked.errors)) {
          problems.push(`${title}, fact ${n + 1}: ${message}`);
        }
        return checked.value;
      }),
    };
  });

  return { ok: problems.length === 0, firms, problems };
}

/** Translate firm list filters into safe Data API parameters. */
export function parseFirmQuery(query = {}) {
  const params = { order: 'next_action_on.asc.nullslast,priority_rank.asc,name.asc' };
  const errors = {};
  const filters = { status: STATUSES, priority: PRIORITIES, eligibility: ELIGIBILITIES };
  for (const [field, values] of Object.entries(filters)) {
    const raw = query[field];
    if (raw === undefined || raw === '' || raw === 'all') continue;
    if (field === 'status' && raw === 'open') params.status = 'neq.closed';
    else if (values.includes(raw)) params[field] = `eq.${raw}`;
    else errors[field] = `${label(field)} filter must be one of: ${values.join(', ')}, all.`;
  }
  return { ok: Object.keys(errors).length === 0, params, errors };
}
