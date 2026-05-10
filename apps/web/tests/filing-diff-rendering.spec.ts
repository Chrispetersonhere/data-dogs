import assert from 'node:assert/strict';
import test from 'node:test';

import { diffSummaryStats, renderUnifiedDiffLines } from '../lib/filings/diff-render';

const SAMPLE_DIFF = `--- prior
+++ current
@@ -1,3 +1,3 @@
 The widget industry is competitive.
-New entrants may erode pricing power over time.
+New entrants and consolidation may erode pricing power dramatically over time.
 Foreign currency fluctuations may adversely impact our operating results.
`;

test('renderUnifiedDiffLines tags +/- lines and hunk headers', () => {
  const lines = renderUnifiedDiffLines(SAMPLE_DIFF);
  assert.ok(lines.length > 0);
  assert.ok(lines.some((l) => l.kind === 'header' && l.text.startsWith('---')));
  assert.ok(lines.some((l) => l.kind === 'header' && l.text.startsWith('+++')));
  assert.ok(lines.some((l) => l.kind === 'hunk' && l.text.startsWith('@@')));
  assert.ok(lines.some((l) => l.kind === 'add'));
  assert.ok(lines.some((l) => l.kind === 'remove'));
  assert.ok(lines.some((l) => l.kind === 'context'));
});

test('renderUnifiedDiffLines handles empty input', () => {
  assert.deepEqual(renderUnifiedDiffLines(''), []);
});

test('diffSummaryStats counts adds and removes (excluding the file headers)', () => {
  const stats = diffSummaryStats(SAMPLE_DIFF);
  assert.equal(stats.adds, 1);
  assert.equal(stats.removes, 1);
});
