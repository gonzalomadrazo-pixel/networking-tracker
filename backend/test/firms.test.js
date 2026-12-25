import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { validateContact } from '../src/validate.js';
import {
  ACTIVITY_KINDS,
  ELIGIBILITIES,
  STATUSES,
  isDate,
  parseFirmQuery,
  slugify,
  validateActivity,
  validateFirm,
  validateImport,
  validateIntel,
} from '../src/validateFirms.js';

// ---------------------------------------------------------------------------
// Firms
// ---------------------------------------------------------------------------

test('a firm needs only a name, and gets safe defaults', () => {
  const { ok, value } = validateFirm({ name: '  Example Holdings ' });
  assert.equal(ok, true);
  assert.deepEqual(value, {
    name: 'Example Holdings',
    slug: 'example-holdings',
    priority: 'medium',
    status: 'to_research',
    eligibility: 'unverified',
    us_role: true,
  });
});

test('a firm without a usable name is rejected', () => {
  for (const name of [undefined, null, '', '   ', 7, 'x'.repeat(121), '!!!']) {
    assert.ok(validateFirm({ name }).errors.name, `expected ${JSON.stringify(name)} to be rejected`);
  }
});

test('the CPT flag is on by default and only an explicit false clears it', () => {
  assert.equal(validateFirm({ name: 'A' }).value.us_role, true);
  assert.equal(validateFirm({ name: 'A', us_role: null }).value.us_role, true);
  assert.equal(validateFirm({ name: 'A', us_role: false }).value.us_role, false);
  assert.ok(validateFirm({ name: 'A', us_role: 'no' }).errors.us_role);
  assert.equal('us_role' in validateFirm({ name: 'A' }, { partial: true }).value, false);
});

test('firm vocabularies are exact', () => {
  for (const status of STATUSES) assert.equal(validateFirm({ name: 'A', status }).ok, true);
  for (const eligibility of ELIGIBILITIES) {
    assert.equal(validateFirm({ name: 'A', eligibility }).ok, true);
  }
  for (const field of ['status', 'eligibility', 'priority']) {
    for (const bad of ['', 'CLOSED', 'deleted', 1, ['closed']]) {
      assert.ok(validateFirm({ name: 'A', [field]: bad }).errors[field], `${field}=${bad}`);
    }
  }
});

test('firm ownership and database-owned columns are stripped', () => {
  const { value } = validateFirm({
    name: 'A', user_id: 'someone-else', id: 9, priority_rank: 1, created_at: 'x', updated_at: 'x',
  });
  for (const field of ['user_id', 'id', 'priority_rank', 'created_at', 'updated_at']) {
    assert.equal(field in value, false, `${field} should be stripped`);
  }
});

test('the slug is stable: renaming or patching never changes it', () => {
  const { value } = validateFirm({ name: 'New Name', slug: 'new-name' }, { partial: true });
  assert.deepEqual(value, { name: 'New Name' });
});

test('slugs are derived cleanly and bad ones are rejected', () => {
  assert.equal(slugify('Acme & Söhne, Inc.'), 'acme-sohne-inc');
  assert.match(slugify(`${'a'.repeat(79)} b`), /^a{79}$/);
  for (const slug of ['Has Space', 'UPPER', '-lead', 'trail-', 'a--b', '', 5, 'a'.repeat(81)]) {
    assert.ok(validateFirm({ name: 'A', slug }).errors.slug, `expected ${slug} to be rejected`);
  }
});

test('dates must be real calendar dates, and blank clears them', () => {
  assert.equal(isDate('2028-02-29'), true);
  for (const bad of ['2027-02-29', '2027-13-01', '01/22/2027', '2027-1-2', 20270122, null]) {
    assert.equal(isDate(bad), false, `expected ${bad} to be rejected`);
  }
  assert.equal(validateFirm({ next_action_on: '' }, { partial: true }).value.next_action_on, null);
});

test('a firm update that sets nothing is rejected', () => {
  assert.equal(validateFirm({}, { partial: true }).ok, false);
});

test('firm filters are allowlisted', () => {
  assert.equal(parseFirmQuery({}).params.order.startsWith('next_action_on.asc.nullslast'), true);
  assert.equal(parseFirmQuery({ status: 'open' }).params.status, 'neq.closed');
  assert.equal(parseFirmQuery({ status: 'closed' }).params.status, 'eq.closed');
  assert.equal('status' in parseFirmQuery({ status: 'all' }).params, false);
  assert.equal(parseFirmQuery({ status: 'eq.closed' }).ok, false);
  assert.equal(parseFirmQuery({ priority: ['high'] }).ok, false);
});

// ---------------------------------------------------------------------------
// Intel and activities
// ---------------------------------------------------------------------------

test('intel is unverified unless stated', () => {
  assert.equal(validateIntel({ fact: 'x' }).value.verified, false);
  assert.equal(validateIntel({ fact: 'x', verified: true }).value.verified, true);
  assert.ok(validateIntel({ fact: 'x', verified: 'true' }).errors.verified);
  assert.ok(validateIntel({}).errors.fact);
});

test('links that are not http(s) are rejected everywhere', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'example.com', 'https://']) {
    assert.ok(validateIntel({ fact: 'x', source_url: url }).errors.source_url, url);
    assert.ok(validateContact({ name: 'A', linkedin_url: url }).errors.linkedin_url, url);
  }
  assert.equal(validateIntel({ fact: 'x', source_url: 'https://example.com/a' }).ok, true);
});

test('an activity needs a kind, a date and a summary', () => {
  assert.deepEqual(Object.keys(validateActivity({}).errors).sort(), ['kind', 'occurred_on', 'summary']);
  for (const kind of ACTIVITY_KINDS) {
    assert.equal(validateActivity({ kind, occurred_on: '2027-01-04', summary: 'x' }).ok, true);
  }
});

test('an activity cannot name its own firm or owner', () => {
  const { value } = validateActivity({
    kind: 'note', occurred_on: '2027-01-04', summary: 'x', firm_id: 5, user_id: 'b', contact_id: 3,
  });
  assert.deepEqual(value, { kind: 'note', occurred_on: '2027-01-04', summary: 'x', contact_id: 3 });
});

// ---------------------------------------------------------------------------
// New contact fields
// ---------------------------------------------------------------------------

test('contacts accept a firm, email and LinkedIn link', () => {
  const { ok, value } = validateContact({
    name: 'Ada', firm_id: 12, email: ' ada@example.com ', linkedin_url: 'https://www.linkedin.com/in/ada',
  });
  assert.equal(ok, true);
  assert.equal(value.firm_id, 12);
  assert.equal(value.email, 'ada@example.com');
});

test('contact firm link can be cleared, left alone, or rejected', () => {
  assert.equal(validateContact({ firm_id: null }, { partial: true }).value.firm_id, null);
  assert.equal('firm_id' in validateContact({ name: 'A' }, { partial: true }).value, false);
  for (const bad of [0, -1, 1.5, 'abc', {}, true]) {
    assert.ok(validateContact({ name: 'A', firm_id: bad }).errors.firm_id, `firm_id=${bad}`);
  }
});

test('malformed contact emails are rejected', () => {
  for (const email of ['ada', 'ada@', '@x.com', 'a b@x.com', 'ada@x']) {
    assert.ok(validateContact({ name: 'A', email }).errors.email, email);
  }
});

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

test('import is all or nothing and names each problem', () => {
  const { ok, problems } = validateImport({
    firms: [
      { name: 'Good' },
      { name: 'Bad', priority: 'urgent', intel: [{ fact: '' }] },
      { name: 'Good' },
    ],
  });
  assert.equal(ok, false);
  assert.equal(problems.length, 3);
  assert.match(problems.join('\n'), /Bad: Priority/);
  assert.match(problems.join('\n'), /Bad, fact 1: Fact is required/);
  assert.match(problems.join('\n'), /"good" appears twice/);
});

test('import rejects files of the wrong shape or size', () => {
  const oversized = { firms: Array.from({ length: 101 }, (_, i) => ({ name: `F${i}` })) };
  for (const bad of [null, [], {}, { firms: [] }, { firms: 'x' }, { firms: [null] }, oversized]) {
    assert.equal(validateImport(bad).ok, false);
  }
  assert.equal(validateImport({ firms: [{ name: 'A', intel: 'x' }] }).ok, false);
});

// The real seed is gitignored, so this runs only on the owner's machine.
const seed = new URL('../../private/firms.seed.json', import.meta.url);
test('the private seed file is valid and fully flagged', { skip: !existsSync(seed) }, () => {
  const { ok, firms, problems } = validateImport(JSON.parse(readFileSync(seed, 'utf8')));
  assert.deepEqual(problems, []);
  assert.equal(ok, true);
  assert.equal(firms.length, 13);
  for (const firm of firms) {
    assert.equal(firm.us_role, true, `${firm.slug} is missing the CPT flag`);
    assert.match(firm.work_auth_note, /CPT/, `${firm.slug} is missing a CPT note`);
    for (const fact of firm.intel) {
      assert.equal(/UNVERIFIED/.test(fact.fact), !fact.verified, `${firm.slug}: ${fact.fact}`);
    }
  }
});
