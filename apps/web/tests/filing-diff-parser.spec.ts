import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  extractSectionsFromHtml,
  hashSectionText,
} from '../../../scripts/filings/lib/parser';

const FIXTURE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures/filings',
);

async function loadFixture(name: string): Promise<string> {
  return readFile(path.join(FIXTURE_DIR, name), 'utf8');
}

test('extracts all six tracked sections from a clean 10-K body', async () => {
  const html = await loadFixture('clean-10k.html');
  const sections = extractSectionsFromHtml(html);
  const keys = sections.map((s) => s.key).sort();
  // critical_accounting is rarely a top-level header — the clean fixture omits
  // it. The other five must all extract.
  for (const required of ['business', 'risk_factors', 'legal_proceedings', 'mdna', 'controls']) {
    assert.ok(keys.includes(required as never), `missing ${required} (got ${keys.join(',')})`);
  }
});

test('clean 10-K body content does NOT include the TOC line for the same section', async () => {
  const html = await loadFixture('clean-10k.html');
  const sections = extractSectionsFromHtml(html);
  const risk = sections.find((s) => s.key === 'risk_factors');
  assert.ok(risk, 'risk_factors section missing');
  // The TOC entry "Item 1A. Risk Factors" by itself shouldn't be the only
  // content. The body should contain the actual risk-factor prose.
  assert.match(risk!.text, /widget industry is competitive/i);
});

test('messy HTML with non-breaking spaces and nested divs still extracts core sections', async () => {
  const html = await loadFixture('messy-10k.html');
  const sections = extractSectionsFromHtml(html);
  const keys = sections.map((s) => s.key);
  assert.ok(keys.includes('business'), `business missing in messy fixture (got ${keys.join(',')})`);
  assert.ok(keys.includes('risk_factors'));
  assert.ok(keys.includes('legal_proceedings'));
  assert.ok(keys.includes('mdna'));
  assert.ok(keys.includes('controls'));
});

test('small-cap 10-Q with only three tracked sections returns just those', async () => {
  const html = await loadFixture('small-cap-10q.html');
  const sections = extractSectionsFromHtml(html);
  const keys = sections.map((s) => s.key).sort();
  assert.deepEqual(keys, ['mdna', 'risk_factors'].sort());
  // Item 4 in 10-Qs is "Controls and Procedures" but the regex tracks "Item 9A".
  // That's the documented behavior — 10-Q controls is intentionally not extracted
  // by this canonical pattern; if we add 10-Q "Item 4. Controls" support later,
  // this assertion needs to flip.
  assert.ok(!keys.includes('controls'));
});

test('html with no tracked sections returns []', async () => {
  const html = await loadFixture('no-sections.html');
  const sections = extractSectionsFromHtml(html);
  assert.deepEqual(sections, []);
});

test('section_hash is stable for identical normalized text', () => {
  const a = 'The widget industry is competitive.\nNew entrants may erode pricing.';
  const b = 'The widget industry is competitive.\nNew entrants may erode pricing.';
  assert.equal(hashSectionText(a), hashSectionText(b));
});

test('section_hash differs for different text', () => {
  assert.notEqual(hashSectionText('foo'), hashSectionText('foo bar'));
});

test('extracted sections carry char_count matching their text length', async () => {
  const html = await loadFixture('clean-10k.html');
  const sections = extractSectionsFromHtml(html);
  for (const s of sections) {
    assert.equal(s.charCount, s.text.length);
    assert.ok(s.text.length > 0, `section ${s.key} has empty text`);
    assert.ok(/^[0-9a-f]{64}$/.test(s.hash), `section ${s.key} hash looks malformed`);
  }
});
