import assert from 'node:assert/strict';
import test from 'node:test';

import {
  RECENT_DIFFS_DEFAULT_LIMIT,
  RECENT_DIFFS_MAX_LIMIT,
  parseRecentDiffsQuery,
} from '../lib/api/filing-diffs';

function sp(input: Record<string, string>): URLSearchParams {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(input)) out.set(k, v);
  return out;
}

test('default query parses with no params', () => {
  const q = parseRecentDiffsQuery(sp({}));
  assert.equal(q.severity, undefined);
  assert.equal(q.limit, RECENT_DIFFS_DEFAULT_LIMIT);
  assert.equal(q.cursor, undefined);
});

test('severity values pass through when valid', () => {
  for (const s of ['none', 'low', 'medium', 'high'] as const) {
    const q = parseRecentDiffsQuery(sp({ severity: s }));
    assert.equal(q.severity, s);
  }
});

test('invalid severity throws', () => {
  assert.throws(
    () => parseRecentDiffsQuery(sp({ severity: 'critical' })),
    /severity must be one of/,
  );
});

test('limit is clamped to MAX', () => {
  const q = parseRecentDiffsQuery(sp({ limit: '9999' }));
  assert.equal(q.limit, RECENT_DIFFS_MAX_LIMIT);
});

test('limit ignores garbage and falls back to default', () => {
  const q = parseRecentDiffsQuery(sp({ limit: 'soon' }));
  assert.equal(q.limit, RECENT_DIFFS_DEFAULT_LIMIT);
});
