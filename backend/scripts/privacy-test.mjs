#!/usr/bin/env node
/**
 * Two-account privacy proof.
 *
 * Signs in as two separate users, has each create a contact, then has User A
 * attempt to read, edit and delete User B's contact by its real id -- both
 * through the API and by calling the Neon Data API directly, bypassing the API
 * server entirely.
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
async function dataApi(token, query, init = {}) {
  const response = await fetch(`${DATA_API_URL}/contacts?${query}`, {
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

  // --- Cleanup -------------------------------------------------------------
  await api(tokenA, `/api/contacts/${contactA.id}`, { method: 'DELETE' });
  await api(tokenB, `/api/contacts/${contactB.id}`, { method: 'DELETE' });

  console.log(
    failures === 0
      ? '\nAll privacy checks passed. User A cannot read or change User B’s contacts.'
      : `\n${failures} PRIVACY CHECK(S) FAILED.`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nPrivacy test could not run:', err.message);
  process.exit(2);
});
