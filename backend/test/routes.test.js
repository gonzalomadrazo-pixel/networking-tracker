// Route behaviour with a stubbed Data API: what gets forwarded, and what never is.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const realFetch = globalThis.fetch;
let server;
let base;
let calls;
let reply;

before(async () => {
  process.env.NEON_DATA_API_URL = 'https://data-api.invalid/rest/v1';
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith(process.env.NEON_DATA_API_URL)) return realFetch(url, init);
    const target = new URL(url);
    const call = {
      path: target.pathname.replace('/rest/v1/', ''),
      query: target.searchParams,
      method: init.method,
      token: init.headers.Authorization,
      body: init.body && JSON.parse(init.body),
    };
    calls.push(call);
    const { status = 200, data = [] } = reply(call) ?? {};
    return new Response(JSON.stringify(data), { status });
  };
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

beforeEach(() => {
  calls = [];
  reply = () => ({});
});

async function call(method, path, body, headers = { Authorization: 'Bearer jwt-a' }) {
  const response = await realFetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

test('every firm route requires a token', async () => {
  for (const [method, path] of [
    ['GET', '/api/firms'], ['POST', '/api/firms'], ['GET', '/api/firms/1'], ['PATCH', '/api/firms/1'],
    ['POST', '/api/firms/import'], ['POST', '/api/firms/1/intel'], ['POST', '/api/firms/1/activities'],
  ]) {
    assert.equal((await call(method, path, undefined, {})).status, 401, `${method} ${path}`);
  }
  assert.equal(calls.length, 0);
});

test('firms cannot be deleted through the API', async () => {
  for (const path of ['/api/firms/1', '/api/firms', '/api/firms/1/intel', '/api/firms/1/activities']) {
    assert.equal((await call('DELETE', path)).status, 404, path);
  }
  assert.equal(calls.length, 0);
});

test('closing a firm is a status update made with the caller token', async () => {
  reply = () => ({ data: [{ id: 1, status: 'closed' }] });
  const result = await call('PATCH', '/api/firms/1', { status: 'closed', user_id: 'b', slug: 'x' });
  assert.equal(result.status, 200);
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].token, 'Bearer jwt-a');
  assert.deepEqual(calls[0].body, { status: 'closed' });
});

test("another user's firm looks like a missing firm", async () => {
  assert.equal((await call('GET', '/api/firms/7')).status, 404);
  assert.equal((await call('PATCH', '/api/firms/7', { status: 'closed' })).status, 404);
  reply = () => ({
    status: 409,
    data: { code: '23503', message: 'violates foreign key constraint "activities_firm_fk"' },
  });
  const body = { kind: 'note', occurred_on: '2027-01-04', summary: 'x' };
  assert.equal((await call('POST', '/api/firms/7/activities', body)).status, 404);
});

test('a malformed firm id never reaches the database', async () => {
  assert.equal((await call('GET', '/api/firms/1%20or%201=1')).status, 400);
  assert.equal(calls.length, 0);
});

test('a child row takes its firm from the URL, not the body', async () => {
  await call('POST', '/api/firms/3/intel', { fact: 'x', firm_id: 99 });
  assert.equal(calls[0].body.firm_id, 3);
});

test('a duplicate firm is reported as a conflict', async () => {
  reply = () => ({ status: 409, data: { code: '23505', message: '"firms_user_slug_key"' } });
  const result = await call('POST', '/api/firms', { name: 'Example' });
  assert.equal(result.status, 409);
  assert.ok(result.body.errors.name);
});

test('import preview only reads', async () => {
  reply = () => ({ data: [{ slug: 'one' }] });
  const { status, body } = await call('POST', '/api/firms/import', {
    preview: true, firms: [{ name: 'One' }, { name: 'Two', intel: [{ fact: 'x' }] }],
  });
  assert.equal(status, 200);
  assert.deepEqual(body.firms.map((f) => [f.slug, f.result]), [['one', 'skip'], ['two', 'add']]);
  assert.equal(body.firms[1].unverified_count, 1);
  assert.deepEqual(calls.map((c) => c.method), ['GET']);
});

test('import makes a single call and reports what the database added', async () => {
  reply = () => ({ data: [{ id: 5, slug: 'two' }] });
  const { status, body } = await call('POST', '/api/firms/import', {
    firms: [{ name: 'One' }, { name: 'Two' }],
  });
  assert.equal(status, 201);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, 'rpc/import_firms');
  assert.deepEqual(body.firms.map((f) => f.result), ['skip', 'add']);
});

test('a bad import file, or an ambiguous preview flag, writes nothing', async () => {
  assert.equal((await call('POST', '/api/firms/import', { firms: [{ name: '' }] })).status, 400);
  const odd = await call('POST', '/api/firms/import', { preview: 'yes', firms: [{ name: 'A' }] });
  assert.equal(odd.status, 400);
  assert.equal(calls.length, 0);
});

test('unexpected database errors are not leaked', async () => {
  reply = () => ({ status: 500, data: { code: 'XX000', message: 'secret internals' } });
  const { status, body } = await call('GET', '/api/firms');
  assert.equal(status, 502);
  assert.equal(JSON.stringify(body).includes('secret'), false);
});
