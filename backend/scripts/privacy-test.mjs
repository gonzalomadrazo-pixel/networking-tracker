#!/usr/bin/env node
/**
 * Two-account privacy proof.
 *
 * Signs in as two separate users, has each create a contact, then has User A
 * attempt to read, edit and delete User B's contact by its real id -- both
 * through the API and by calling the Neon Data API directly, bypassing the API
 * server entirely.
 *
 * It then repeats the attack on firms, firm intel and activities, including
 * attempts to attach A's rows to B's firm. Firms cannot be deleted, so each test
 * account keeps one reusable "Privacy test firm" between runs.
 *
 * Every attempt must fail. The direct-to-Data-API checks are the important
 * ones: they prove the protection is Row Level Security inside Postgres, not
 * a filter in application code that could be bypassed.
 *
 * Usage:
 *   node scripts/privacy-test.mjs
 *
 * Required env (see .env.example):
 *   NEON_AUTH_BASE_URL, NEON_DATA_API_URL, API_BASE_URL
 *   TEST_A_EMAIL, TEST_A_PASSWORD, TEST_B_EMAIL, TEST_B_PASSWORD
 */

const AUTH_URL = required('NEON_AUTH_BASE_URL');
const DATA_API_URL = required('NEON_DATA_API_URL').replace(/\/+$/, '');
const API_BASE_URL = (process.env.API_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '');

const USERS = {
  A: {
    email: required('TEST_A_EMAIL'),
    password: required('TEST_A_PASSWORD'),
  },
  B: {
    email: required('TEST_B_EMAIL'),
    password: required('TEST_B_PASSWORD'),
  },
};

let failures = 0;

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(2);
  }
  return value;
}

function check(description, passed, detail = '') {
  const mark = passed ? 'PASS' : 'FAIL';
  if (!passed) failures++;
  console.log(`  [${mark}] ${description}${detail ? ` — ${detail}` : ''}`);
}

/**
 * Origin is required by Neon Auth (it refuses requests with no Origin when the
 * callbackURL is relative), and it must be a trusted origin for the project.
 */
const ORIGIN = process.env.AUTH_ORIGIN || 'http://localhost:5173';

/** Collect cookies from a response into a single Cookie header value. */
function collectCookies(response) {
  const jar = response.headers.getSetCookie?.() ?? [];
  return jar.map((c) => c.split(';')[0]).join('; ');
}

/**
 * Sign in, creating the account first if it does not exist yet, then exchange
 * the session cookie for a JWT.
 *
 * The session token returned by sign-in is NOT the JWT. The JWT -- the thing
 * the Data API verifies and whose `sub` claim becomes auth.user_id() -- comes
 * from the /token endpoint (the SDK reads the same value from a `set-auth-jwt`
 * response header).
 */
async function signIn({ email, password }) {
  const base = AUTH_URL.replace(/\/+$/, '');
  let cookies = '';

  for (const path of ['/sign-in/email', '/sign-up/email']) {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify(
        path.includes('sign-up') ? { email, password, name: email } : { email, password },
      ),
    });
    if (response.ok) {
      cookies = collectCookies(response);
      break;
    }
  }

  if (!cookies) {
    throw new Error(`Could not sign in as ${email}. Check the credentials and the auth URL.`);
  }

  const tokenResponse = await fetch(`${base}/token`, {
    headers: { Origin: ORIGIN, Cookie: cookies },
  });
  if (!tokenResponse.ok) {
    throw new Error(`Signed in as ${email} but could not obtain a JWT.`);
  }

  const body = await tokenResponse.json();
  const jwt = body?.token ?? tokenResponse.headers.get('set-auth-jwt');
  if (!jwt) throw new Error(`No JWT returned for ${email}.`);
  return jwt;
}

/** Call the API server as a given user. */
async function api(token, path, init = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

/** Call the Neon Data API directly, bypassing the API server. */
async function dataApi(token, query, init = {}, table = 'contacts') {
  const response = await fetch(`${DATA_API_URL}/${table}?${query}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
      Prefer: 'return=representation',
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

const FIRM_SLUG = 'privacy-test-firm';

/** Reuse this account's test firm, or create it, with one fact and one activity. */
async function ensureFirm(token, owner) {
  const list = await api(token, '/api/firms');
  if (list.status !== 200) {
    throw new Error(
      `Could not list firms (status ${list.status}). Has db/migrations/001_firm_pipeline.sql ` +
        'been applied, and the Data API schema cache refreshed?',
    );
  }
  let firm = list.body.firms.find((f) => f.slug === FIRM_SLUG);
  if (!firm) {
    const created = await api(token, '/api/firms', {
      method: 'POST',
      body: JSON.stringify({ name: `Privacy test firm ${owner}`, slug: FIRM_SLUG }),
    });
    if (created.status !== 201) throw new Error(`Could not create ${owner}'s test firm.`);
    firm = created.body.firm;
  }
  const detail = (await api(token, `/api/firms/${firm.id}`)).body;
  if (detail.intel.length === 0) {
    await api(token, `/api/firms/${firm.id}/intel`, {
      method: 'POST',
      body: JSON.stringify({ fact: `${owner}-only fact` }),
    });
  }
  if (detail.activities.length === 0) {
    await api(token, `/api/firms/${firm.id}/activities`, {
      method: 'POST',
      body: JSON.stringify({ kind: 'note', occurred_on: '2027-01-01', summary: `${owner}-only note` }),
    });
  }
  return (await api(token, `/api/firms/${firm.id}`)).body;
}

const isEmpty = (r) => Array.isArray(r.body) && r.body.length === 0;
const blocked = (r) => r.status >= 400 || isEmpty(r);

async function firmChecks(tokenA, tokenB, contactA, contactB) {
  const a = await ensureFirm(tokenA, 'A');
  const b = await ensureFirm(tokenB, 'B');
  const post = (body) => ({ method: 'POST', body: JSON.stringify(body) });
  const patch = (body) => ({ method: 'PATCH', body: JSON.stringify(body) });

  console.log("\n7. A targets B's firm through the API");
  const list = (await api(tokenA, '/api/firms')).body.firms.map((f) => f.id);
  check("A's list includes A's firm and not B's", list.includes(a.firm.id) && !list.includes(b.firm.id));
  const activity = { kind: 'note', occurred_on: '2027-01-01', summary: 'PLANTED BY A' };
  for (const [what, path, init] of [
    ['read', '', {}],
    ['edit', '', patch({ name: 'HIJACKED BY A' })],
    ['adding intel', '/intel', post({ fact: 'PLANTED BY A' })],
    ['adding an activity', '/activities', post(activity)],
    ['delete', '', { method: 'DELETE' }],
  ]) {
    const { status } = await api(tokenA, `/api/firms/${b.firm.id}${path}`, init);
    check(`${what} is refused with 404`, status === 404, `status ${status}`);
  }

  console.log("\n8. A targets B's firm data by calling the Data API DIRECTLY");
  for (const [table, id] of [
    ['firms', b.firm.id],
    ['firm_intel', b.intel[0].id],
    ['activities', b.activities[0].id],
  ]) {
    const read = await dataApi(tokenA, `id=eq.${id}&select=*`, {}, table);
    check(`${table}: read returns no rows`, isEmpty(read), `status ${read.status}`);
    const update = await dataApi(tokenA, `id=eq.${id}`, patch({ created_at: '2000-01-01' }), table);
    check(`${table}: update affects no rows`, isEmpty(update), `status ${update.status}`);
    const remove = await dataApi(tokenA, `id=eq.${id}`, { method: 'DELETE' }, table);
    check(`${table}: delete is blocked`, blocked(remove), `status ${remove.status}`);
  }

  console.log("\n9. A tries to connect their own rows to B's");
  const crossLinks = [
    ["contact to B's firm", 'contacts', patch({ firm_id: b.firm.id }), `id=eq.${contactA.id}`],
    ["intel on B's firm", 'firm_intel', post({ firm_id: b.firm.id, fact: 'PLANTED' }), ''],
    ["activity on B's firm", 'activities', post({ firm_id: b.firm.id, ...activity }), ''],
    ["activity naming B's contact", 'activities',
      post({ firm_id: a.firm.id, contact_id: contactB.id, ...activity }), ''],
    ['firm owned by someone else', 'firms',
      post({ slug: 'forged', name: 'Forged', user_id: 'some-other-user-id' }), ''],
  ];
  for (const [what, table, init, query] of crossLinks) {
    const { status } = await dataApi(tokenA, query, init, table);
    check(`${what} is rejected`, status >= 400, `status ${status}`);
  }

  console.log('\n10. Firms are never deleted or overwritten, even by their owner');
  const own = await dataApi(tokenA, `id=eq.${a.firm.id}`, { method: 'DELETE' }, 'firms');
  check('direct delete of own firm is blocked', blocked(own), `status ${own.status}`);
  const again = await api(tokenA, '/api/firms/import', post({
    firms: [{ name: 'OVERWRITTEN', slug: FIRM_SLUG, intel: [{ fact: 'DUPLICATE' }] }],
  }));
  check('importing an existing firm skips it', again.body?.firms?.[0]?.result === 'skip', `status ${again.status}`);
  const afterA = (await api(tokenA, `/api/firms/${a.firm.id}`)).body;
  check("A's firm and history are unchanged", JSON.stringify(afterA) === JSON.stringify(a));
  const afterB = (await api(tokenB, `/api/firms/${b.firm.id}`)).body;
  check("B's firm and history are unchanged", JSON.stringify(afterB) === JSON.stringify(b));

  console.log('\n11. Unauthenticated access to firm data');
  const anon = await fetch(`${API_BASE_URL}/api/firms`);
  check('API rejects a request with no token', anon.status === 401, `status ${anon.status}`);
  for (const table of ['firms', 'firm_intel', 'activities']) {
    const response = await fetch(`${DATA_API_URL}/${table}?select=*`);
    const body = await response.json().catch(() => null);
    check(`${table}: nothing exposed to anonymous callers`, blocked({ status: response.status, body }),
      `status ${response.status}`);
  }
}

async function main() {
  console.log('Two-account privacy test');
  console.log(`  API:      ${API_BASE_URL}`);
  console.log(`  Data API: ${DATA_API_URL}\n`);

  const tokenA = await signIn(USERS.A);
  const tokenB = await signIn(USERS.B);
  console.log(`Signed in as A (${USERS.A.email}) and B (${USERS.B.email})\n`);

  // --- Each user creates a contact ----------------------------------------
  const stamp = Date.now();
  const createdA = await api(tokenA, '/api/contacts', {
    method: 'POST',
    body: JSON.stringify({ name: `A-only contact ${stamp}`, priority: 'high' }),
  });
  const createdB = await api(tokenB, '/api/contacts', {
    method: 'POST',
    body: JSON.stringify({ name: `B-only contact ${stamp}`, priority: 'low' }),
  });

  if (createdA.status !== 201 || createdB.status !== 201) {
    console.error('Setup failed — could not create contacts.', createdA, createdB);
    process.exit(1);
  }

  const contactA = createdA.body.contact;
  const contactB = createdB.body.contact;
  console.log(`A created contact id=${contactA.id}, B created contact id=${contactB.id}\n`);

  // --- 1. Listing is scoped to the owner ----------------------------------
  console.log('1. Listing through the API');
  const listA = await api(tokenA, '/api/contacts');
  const idsA = listA.body.contacts.map((c) => c.id);
  check("A's list includes A's own contact", idsA.includes(contactA.id));
  check("A's list does NOT include B's contact", !idsA.includes(contactB.id));

  const listB = await api(tokenB, '/api/contacts');
  const idsB = listB.body.contacts.map((c) => c.id);
  check("B's list does NOT include A's contact", !idsB.includes(contactA.id));

  // --- 2. Direct access to another user's row by id -----------------------
  console.log("\n2. A targets B's contact by id, through the API");
  const readB = await api(tokenA, `/api/contacts/${contactB.id}`);
  check('read is refused', readB.status === 404 || readB.status === 405, `status ${readB.status}`);

  const editB = await api(tokenA, `/api/contacts/${contactB.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: 'HIJACKED BY A' }),
  });
  check('edit is refused with 404', editB.status === 404, `status ${editB.status}`);

  const deleteB = await api(tokenA, `/api/contacts/${contactB.id}`, { method: 'DELETE' });
  check('delete is refused with 404', deleteB.status === 404, `status ${deleteB.status}`);

  // --- 3. The same attempts, bypassing the API server entirely ------------
  console.log("\n3. A targets B's contact by calling the Data API DIRECTLY");
  console.log('   (proves the boundary is RLS in Postgres, not application code)');

  const directRead = await dataApi(tokenA, `id=eq.${contactB.id}&select=*`);
  check(
    'direct read returns no rows',
    Array.isArray(directRead.body) && directRead.body.length === 0,
    `returned ${JSON.stringify(directRead.body)?.slice(0, 80)}`,
  );

  const directUpdate = await dataApi(tokenA, `id=eq.${contactB.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: 'HIJACKED BY A' }),
  });
  check(
    'direct update affects no rows',
    Array.isArray(directUpdate.body) && directUpdate.body.length === 0,
    `status ${directUpdate.status}`,
  );

  const directDelete = await dataApi(tokenA, `id=eq.${contactB.id}`, { method: 'DELETE' });
  check(
    'direct delete affects no rows',
    Array.isArray(directDelete.body) && directDelete.body.length === 0,
    `status ${directDelete.status}`,
  );

  // --- 4. Ownership cannot be reassigned ----------------------------------
  console.log('\n4. A tries to give their own contact away to B (RLS WITH CHECK)');
  const reassign = await dataApi(tokenA, `id=eq.${contactA.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ user_id: 'some-other-user-id' }),
  });
  check(
    'reassigning user_id is blocked',
    reassign.status >= 400 || (Array.isArray(reassign.body) && reassign.body.length === 0),
    `status ${reassign.status}`,
  );

  // --- 5. B's data survived untouched -------------------------------------
  console.log("\n5. B's contact is intact after every attempt");
  const recheck = await api(tokenB, '/api/contacts');
  const stillThere = recheck.body.contacts.find((c) => c.id === contactB.id);
  check("B's contact still exists", Boolean(stillThere));
  check("B's contact name was not modified", stillThere?.name === contactB.name, stillThere?.name);

  // --- 6. No token at all --------------------------------------------------
  console.log('\n6. Unauthenticated access');
  const anon = await fetch(`${API_BASE_URL}/api/contacts`);
  check('API rejects a request with no token', anon.status === 401, `status ${anon.status}`);

  const anonDirect = await fetch(`${DATA_API_URL}/contacts?select=*`);
  const anonBody = await anonDirect.json().catch(() => null);
  check(
    'Data API exposes nothing to anonymous callers',
    anonDirect.status >= 400 || (Array.isArray(anonBody) && anonBody.length === 0),
    `status ${anonDirect.status}`,
  );

  // --- 7-11. Firm pipeline -------------------------------------------------
  // Clean up the contacts even if a firm check cannot run.
  try {
    await firmChecks(tokenA, tokenB, contactA, contactB);
  } catch (err) {
    check('firm pipeline checks could run', false, err.message);
  }

  // --- Cleanup -------------------------------------------------------------
  await api(tokenA, `/api/contacts/${contactA.id}`, { method: 'DELETE' });
  await api(tokenB, `/api/contacts/${contactB.id}`, { method: 'DELETE' });

  console.log(
    failures === 0
      ? '\nAll privacy checks passed. User A cannot read or change User B’s data.'
      : `\n${failures} PRIVACY CHECK(S) FAILED.`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nPrivacy test could not run:', err.message);
  process.exit(2);
});
