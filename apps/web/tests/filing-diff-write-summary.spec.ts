import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WriteSummaryValidationError,
  mergeStdinJson,
  parseFlags,
  validatePayload,
} from '../../../scripts/filings/lib/write-summary-input';

test('parseFlags reads the documented flag set', () => {
  const flags = parseFlags([
    '--diff-id=42',
    '--summary=One sentence',
    '--severity=medium',
    '--changes-json=[]',
    '--model=manual',
  ]);
  assert.equal(flags.diffId, '42');
  assert.equal(flags.summary, 'One sentence');
  assert.equal(flags.severity, 'medium');
  assert.equal(flags.changesJson, '[]');
  assert.equal(flags.writtenByModel, 'manual');
});

test('validatePayload accepts a fully-specified valid payload', () => {
  const payload = validatePayload({
    diffId: '7',
    summary: 'New cybersecurity risk language added.',
    severity: 'medium',
    changes: [
      {
        type: 'added',
        topic: 'cybersecurity',
        why_it_matters: 'expands material-risk surface',
      },
    ],
    writtenByModel: 'claude-opus-4-7',
  });
  assert.equal(payload.diffId, 7);
  assert.equal(payload.severity, 'medium');
  assert.equal(payload.changes.length, 1);
  assert.equal(payload.changes[0].type, 'added');
  assert.equal(payload.writtenByModel, 'claude-opus-4-7');
});

test('validatePayload defaults written_by_model to "manual"', () => {
  const payload = validatePayload({
    diffId: 1,
    summary: 'x',
    severity: 'low',
  });
  assert.equal(payload.writtenByModel, 'manual');
  assert.deepEqual(payload.changes, []);
});

test('validatePayload rejects bad severity', () => {
  assert.throws(
    () =>
      validatePayload({
        diffId: 1,
        summary: 'x',
        severity: 'critical',
      }),
    WriteSummaryValidationError,
  );
});

test('validatePayload rejects empty summary', () => {
  assert.throws(
    () =>
      validatePayload({
        diffId: 1,
        summary: '   ',
        severity: 'low',
      }),
    /summary is required/,
  );
});

test('validatePayload rejects malformed diff-id', () => {
  assert.throws(
    () => validatePayload({ diffId: '0', summary: 'x', severity: 'low' }),
    /diff-id must be a positive integer/,
  );
  assert.throws(
    () => validatePayload({ diffId: 'abc', summary: 'x', severity: 'low' }),
    /diff-id must be a positive integer/,
  );
});

test('validatePayload parses changes-json string when changes is absent', () => {
  const payload = validatePayload({
    diffId: 1,
    summary: 'x',
    severity: 'low',
    changesJson: '[{"type":"removed","topic":"old risk"}]',
  });
  assert.equal(payload.changes.length, 1);
  assert.equal(payload.changes[0].type, 'removed');
  assert.equal(payload.changes[0].topic, 'old risk');
});

test('validatePayload rejects malformed changes-json', () => {
  assert.throws(
    () =>
      validatePayload({
        diffId: 1,
        summary: 'x',
        severity: 'low',
        changesJson: '{not-json',
      }),
    /could not be parsed as JSON/,
  );
});

test('validatePayload rejects unknown change.type', () => {
  assert.throws(
    () =>
      validatePayload({
        diffId: 1,
        summary: 'x',
        severity: 'low',
        changes: [{ type: 'invented' }],
      }),
    /change\.type must be one of/,
  );
});

test('validatePayload accepts manual_review_required as a change type', () => {
  const payload = validatePayload({
    diffId: 1,
    summary: 'manual review',
    severity: 'none',
    changes: [{ type: 'manual_review_required', note: 'too large' }],
  });
  assert.equal(payload.changes.length, 1);
  assert.equal(payload.changes[0].type, 'manual_review_required');
  assert.equal(payload.changes[0].note, 'too large');
});

test('mergeStdinJson lets flag values win over stdin values', () => {
  const merged = mergeStdinJson(
    { diffId: '5', severity: 'high' },
    { diff_id: 99, severity: 'low', summary: 'from stdin', written_by_model: 'manual' },
  );
  assert.equal(merged.diffId, '5');
  assert.equal(merged.severity, 'high');
  assert.equal(merged.summary, 'from stdin');
  assert.equal(merged.writtenByModel, 'manual');
});

test('mergeStdinJson tolerates non-object stdin payloads', () => {
  assert.deepEqual(mergeStdinJson({ diffId: '1' }, null), { diffId: '1' });
  assert.deepEqual(mergeStdinJson({ diffId: '1' }, 'string'), { diffId: '1' });
});
