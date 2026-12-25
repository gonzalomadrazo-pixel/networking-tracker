/**
 * Minimal client for the Neon Data API (PostgREST-compatible).
 *
 * The key detail: every call takes the *caller's* JWT and forwards it as the
 * Bearer token. The Data API validates that token, switches Postgres to the
 * `authenticated` role, and exposes the token's `sub` claim as auth.user_id().
 * The RLS policies in db/schema.sql then filter rows inside the database.
 *
 * Consequence: this server holds no database credentials and has no ambient
 * authority. It cannot read a row the calling user could not read themselves,
 * so a bug in the route layer cannot leak another user's data.
 */

/** Columns returned to clients. `user_id` is deliberately not exposed. */
export const PUBLIC_COLUMNS =
  'id,name,company,role,where_met,notes,priority,' +
  'firm_id,email,linkedin_url,created_at,updated_at';

export const FIRM_COLUMNS =
  'id,slug,name,firm_type,location,priority,status,eligibility,program,program_details,' +
  'deadline_on,timing_note,us_role,work_auth_note,next_action,next_action_on,created_at,updated_at';

export const INTEL_COLUMNS =
  'id,firm_id,fact,source_url,source_date,checked_on,verified,created_at';

export const ACTIVITY_COLUMNS = 'id,firm_id,contact_id,kind,occurred_on,summary,created_at';

function baseUrl() {
  const url = process.env.NEON_DATA_API_URL;
  if (!url) {
    throw Object.assign(new Error('NEON_DATA_API_URL is not configured on the server.'), {
      status: 500,
    });
  }
  return url.replace(/\/+$/, '');
}

/**
 * Issue a request against one table (or `rpc/<function>`).
 *
 * @param {string} path Always a literal from our own code, never caller input.
 * @param {string} token The caller's JWT, forwarded verbatim.
 * @param {object} options
 * @param {'GET'|'POST'|'PATCH'|'DELETE'} [options.method]
 * @param {Record<string, string>} [options.query] PostgREST query parameters.
 * @param {unknown} [options.body]
 * @returns {Promise<{ status: number, data: any }>}
 */
export async function dataApiRequest(path, token, { method = 'GET', query = {}, body } = {}) {
  const url = new URL(`${baseUrl()}/${path}`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }

  /** @type {Record<string, string>} */
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    // Ask PostgREST to return the affected rows so we can distinguish
    // "updated/deleted nothing" (blocked by RLS) from a successful write.
    Prefer: 'return=representation',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (cause) {
    throw Object.assign(new Error('Could not reach the database.'), { status: 502, cause });
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  return { status: response.status, data };
}

/** Requests against the contacts table. */
export const contactsRequest = (token, options) => dataApiRequest('contacts', token, options);

/**
 * Turn a non-2xx Data API response into an error safe to send to a client.
 *
 * PostgREST error bodies can name columns, constraints and policies. Those are
 * useful in logs but are not echoed to the browser, with one exception: the
 * CHECK constraints that back our own validation rules are translated into the
 * same friendly messages the API layer produces.
 *
 * @param {{ status: number, data: any }} response
 */
export function toClientError(response) {
  const { status, data } = response;
  const code = data?.code;
  const constraint = typeof data?.message === 'string' ? data.message : '';

  if (status === 401 || status === 403) {
    return { status: 401, body: { error: 'Your session has expired. Please sign in again.' } };
  }

  // 23514 = check_violation. These mirror the API-layer rules, so a client that
  // bypassed validation still gets an actionable message.
  if (code === '23514') {
    if (constraint.includes('contacts_priority_valid')) {
      return { status: 400, body: { errors: { priority: 'Priority must be one of: high, medium, low.' } } };
    }
    if (constraint.includes('contacts_name_not_blank')) {
      return { status: 400, body: { errors: { name: 'Name is required.' } } };
    }
    if (constraint.includes('contacts_name_max_len')) {
      return { status: 400, body: { errors: { name: 'Name must be 120 characters or fewer.' } } };
    }
    if (constraint.includes('contacts_notes_max_len')) {
      return { status: 400, body: { errors: { notes: 'Notes must be 2000 characters or fewer.' } } };
    }
    if (constraint.includes('contacts_email_valid')) {
      return { status: 400, body: { errors: { email: 'Enter a valid email address.' } } };
    }
    if (constraint.includes('contacts_linkedin_valid')) {
      return { status: 400, body: { errors: { linkedin_url: 'Enter a valid web address.' } } };
    }
    return { status: 400, body: { error: 'Those details are not valid.' } };
  }

  // 23503 = foreign_key_violation. The keys include user_id, so this covers
  // "does not exist" and "belongs to someone else" without saying which.
  if (code === '23503') {
    if (constraint.includes('contacts_firm_fk')) {
      return { status: 400, body: { errors: { firm_id: 'Choose one of your firms.' } } };
    }
    if (constraint.includes('activities_contact_fk')) {
      return { status: 400, body: { errors: { contact_id: 'Choose one of your contacts.' } } };
    }
    return { status: 404, body: { error: 'Firm not found.' } };
  }

  // 23505 = unique_violation.
  if (code === '23505' && constraint.includes('firms_user_slug_key')) {
    return { status: 409, body: { errors: { name: 'You already have a firm with this name or ID.' } } };
  }

  // 23502 = not_null_violation, which for this table means user_id was absent:
  // the request was not authenticated the way the database expected.
  if (code === '23502') {
    return { status: 401, body: { error: 'Your session has expired. Please sign in again.' } };
  }

  console.error('[data-api] unexpected error', { status, code, message: data?.message });
  return { status: 502, body: { error: 'The database rejected that request.' } };
}
