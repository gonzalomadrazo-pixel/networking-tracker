import test from 'node:test';
import assert from 'node:assert/strict';
import { validateContact, parseListQuery, PRIORITIES } from '../src/validate.js';

// ---------------------------------------------------------------------------
// Required field: name
// ---------------------------------------------------------------------------

test('rejects a missing name', () => {
  const result = validateContact({ company: 'Acme' });
  assert.equal(result.ok, false);
  assert.equal(result.errors.name, 'Name is required.');
});

test('rejects an empty name', () => {
  const result = validateContact({ name: '' });
  assert.equal(result.ok, false);
  assert.equal(result.errors.name, 'Name is required.');
});

test('rejects a whitespace-only name', () => {
  for (const blank of ['   ', '\t', '\n', '  \t \n ']) {
    const result = validateContact({ name: blank });
    assert.equal(result.ok, false, `expected ${JSON.stringify(blank)} to be rejected`);
    assert.equal(result.errors.name, 'Name is required.');
  }
});

test('rejects a non-string name', () => {
  for (const bad of [42, true, {}, []]) {
    const result = validateContact({ name: bad });
    assert.equal(result.ok, false, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('rejects a name longer than 120 characters', () => {
  const result = validateContact({ name: 'a'.repeat(121) });
  assert.equal(result.ok, false);
  assert.match(result.errors.name, /120 characters or fewer/);
});

test('trims surrounding whitespace from an otherwise valid name', () => {
  const result = validateContact({ name: '  Ada Lovelace  ' });
  assert.equal(result.ok, true);
  assert.equal(result.value.name, 'Ada Lovelace');
});

// ---------------------------------------------------------------------------
// Constrained vocabulary: priority
// ---------------------------------------------------------------------------

test('accepts every valid priority', () => {
  for (const priority of PRIORITIES) {
    const result = validateContact({ name: 'Ada', priority });
    assert.equal(result.ok, true, `expected ${priority} to be accepted`);
    assert.equal(result.value.priority, priority);
  }
});

test('rejects invalid priority values', () => {
  // Includes case variants and a trailing-space variant: the check is exact,
  // matching the contacts_priority_valid CHECK constraint in the database.
  const invalid = ['urgent', 'HIGH', 'High', '', 'none', 'medium ', 1, true, []];
  for (const bad of invalid) {
    const result = validateContact({ name: 'Ada', priority: bad });
    assert.equal(result.ok, false, `expected ${JSON.stringify(bad)} to be rejected`);
    assert.match(result.errors.priority, /Priority must be one of/);
  }
});

test('defaults priority to medium when creating without one', () => {
  const result = validateContact({ name: 'Ada' });
  assert.equal(result.ok, true);
  assert.equal(result.value.priority, 'medium');
});

test('does not inject a default priority on a partial update', () => {
  const result = validateContact({ company: 'Acme' }, { partial: true });
  assert.equal(result.ok, true);
  assert.equal('priority' in result.value, false);
});

// ---------------------------------------------------------------------------
// Ownership fields can never be set by a client
// ---------------------------------------------------------------------------

test('strips user_id from the payload so ownership cannot be forged', () => {
  const result = validateContact({ name: 'Ada', user_id: 'some-other-user' });
  assert.equal(result.ok, true);
  assert.equal('user_id' in result.value, false);
});

test('strips id, timestamps and generated columns', () => {
  const result = validateContact({
    name: 'Ada',
    id: 999,
    created_at: '1999-01-01',
    updated_at: '1999-01-01',
    priority_rank: 1,
  });
  assert.equal(result.ok, true);
  for (const forbidden of ['id', 'created_at', 'updated_at', 'priority_rank']) {
    assert.equal(forbidden in result.value, false, `${forbidden} should be stripped`);
  }
});

test('drops unknown fields entirely', () => {
  const result = validateContact({ name: 'Ada', is_admin: true, favourite_colour: 'blue' });
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result.value).sort(), ['name', 'priority']);
});

// ---------------------------------------------------------------------------
// Optional fields
// ---------------------------------------------------------------------------

test('accepts a fully populated contact', () => {
  const result = validateContact({
    name: 'Grace Hopper',
    company: 'US Navy',
    role: 'Rear Admiral',
    where_met: 'Berkeley AI Summit',
    notes: 'Follow up about compilers.',
    priority: 'high',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    name: 'Grace Hopper',
    company: 'US Navy',
    role: 'Rear Admiral',
    where_met: 'Berkeley AI Summit',
    notes: 'Follow up about compilers.',
    priority: 'high',
  });
});

test('converts a cleared optional field to null', () => {
  const result = validateContact({ name: 'Ada', company: '   ' });
  assert.equal(result.ok, true);
  assert.equal(result.value.company, null);
});

test('rejects notes longer than 2000 characters', () => {
  const result = validateContact({ name: 'Ada', notes: 'x'.repeat(2001) });
  assert.equal(result.ok, false);
  assert.match(result.errors.notes, /2000 characters or fewer/);
});

test('rejects a non-object body', () => {
  for (const bad of ['string', 42, null, []]) {
    const result = validateContact(bad);
    assert.equal(result.ok, false, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('reports every invalid field at once', () => {
  const result = validateContact({ name: '', priority: 'urgent', notes: 'x'.repeat(2001) });
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ['name', 'notes', 'priority']);
});

test('rejects a partial update that sets nothing', () => {
  const result = validateContact({}, { partial: true });
  assert.equal(result.ok, false);
});

// ---------------------------------------------------------------------------
// List query allowlisting
// ---------------------------------------------------------------------------

test('defaults to newest first', () => {
  const result = parseListQuery({});
  assert.equal(result.ok, true);
  assert.equal(result.params.order, 'created_at.desc');
});

test('sorts priority by rank so high outranks low', () => {
  const result = parseListQuery({ sort: 'priority', order: 'asc' });
  assert.equal(result.ok, true);
  // Alphabetical order on `priority` would wrongly place "low" before "medium".
  assert.equal(result.params.order, 'priority_rank.asc');
});

test('rejects a sort column that is not on the allowlist', () => {
  for (const bad of ['user_id', 'id; drop table contacts', 'password', '']) {
    const result = parseListQuery({ sort: bad });
    assert.equal(result.ok, false, `expected sort=${bad} to be rejected`);
  }
});

test('rejects an invalid sort direction', () => {
  const result = parseListQuery({ order: 'sideways' });
  assert.equal(result.ok, false);
  assert.equal(result.errors.order, 'Order must be asc or desc.');
});

test('builds a priority filter only for valid values', () => {
  assert.equal(parseListQuery({ priority: 'high' }).params.priority, 'eq.high');
  assert.equal('priority' in parseListQuery({ priority: 'all' }).params, false);
  assert.equal(parseListQuery({ priority: 'urgent' }).ok, false);
});

test('neutralises PostgREST structural characters in the search term', () => {
  const result = parseListQuery({ q: 'ac(me),*"' });
  assert.equal(result.ok, true);
  // The parenthesis/comma/star/quote must not survive into the or() group,
  // where they would otherwise change the query structure.
  const inner = result.params.or.slice(1, -1);
  assert.equal(inner.includes('('), false);
  assert.equal(inner.includes('"'), false);
});

test('omits the search filter when the term is blank', () => {
  assert.equal('or' in parseListQuery({ q: '   ' }).params, false);
});
