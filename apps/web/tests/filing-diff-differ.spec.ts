import assert from 'node:assert/strict';
import test from 'node:test';

import { diffSection } from '../../../scripts/filings/lib/differ';
import { hashSectionText } from '../../../scripts/filings/lib/parser';

test('matching prior + new hash short-circuits with changed=false', () => {
  const text = 'unchanged section body';
  const hash = hashSectionText(text);
  const result = diffSection({
    sectionKey: 'risk_factors',
    priorText: text,
    newText: text,
    priorHash: hash,
    newHash: hash,
  });
  assert.equal(result.changed, false);
  assert.equal(result.unifiedDiff, '');
});

test('different new content produces a unified patch with + and - lines', () => {
  const prior = 'The widget industry is competitive.';
  const next = 'The widget industry is hypercompetitive and consolidating.';
  const result = diffSection({
    sectionKey: 'risk_factors',
    priorText: prior,
    newText: next,
    priorHash: hashSectionText(prior),
    newHash: hashSectionText(next),
  });
  assert.equal(result.changed, true);
  assert.match(result.unifiedDiff, /^---\s+/m);
  assert.match(result.unifiedDiff, /^\+\+\+\s+/m);
  assert.ok(result.unifiedDiff.includes('-The widget industry is competitive.'));
  assert.ok(result.unifiedDiff.includes('+The widget industry is hypercompetitive and consolidating.'));
});

test('null prior emits an "all added" initial diff', () => {
  const result = diffSection({
    sectionKey: 'business',
    priorText: null,
    newText: 'New initial business description.',
    priorHash: null,
    newHash: hashSectionText('New initial business description.'),
  });
  assert.equal(result.changed, true);
  assert.ok(result.unifiedDiff.length > 0);
  assert.ok(result.unifiedDiff.includes('+New initial business description.'));
});

test('whitespace-only changes still produce a diff (we do not normalize at the differ)', () => {
  const prior = 'A B C';
  const next = 'A  B  C';
  const result = diffSection({
    sectionKey: 'mdna',
    priorText: prior,
    newText: next,
    priorHash: hashSectionText(prior),
    newHash: hashSectionText(next),
  });
  // The hashes differ, so we go through to the diff lib which sees a delta.
  assert.equal(result.changed, true);
});
