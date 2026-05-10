/**
 * End-to-end test for the filing-diff pipeline.
 *
 * Skipped unless `DATABASE_URL_TEST` is set in the environment, because it
 * needs a real Postgres with the schema migrations applied. Locally:
 *
 *   DATABASE_URL_TEST=postgres://user:pass@localhost:5432/datadogs_test \
 *     pnpm --filter web test
 *
 * The test:
 *   1. Inserts an issuer and two `filing` rows (prior + new) for ticker TEST.
 *   2. Inserts `filing_sections` rows for both, with a known mutated risk_factors
 *      section so a diff is guaranteed.
 *   3. Calls the differ directly to write a `filing_diffs` row.
 *   4. Inserts a `diff_summaries` row by hand (simulating the morning-after
 *      Claude Code workflow).
 *   5. Calls `listRecentDiffs` and asserts the seeded row comes back.
 *   6. Cleans up everything it inserted.
 *
 * No SEC traffic. No LLM. Just DB.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

const skipReason = !process.env.DATABASE_URL_TEST
  ? 'set DATABASE_URL_TEST to run the e2e DB test'
  : undefined;

test('e2e: seed → diff → summarize → recent-diffs feed', { skip: skipReason }, async () => {
  // Dynamic imports keep tsx --test happy when pg isn't installed.
  const { default: pg } = (await import('pg')) as typeof import('pg') & {
    default: typeof import('pg');
  };
  const { Pool } = pg;

  const { diffSection } = await import('../../../scripts/filings/lib/differ');
  const { hashSectionText } = await import('../../../scripts/filings/lib/parser');

  // Override DATABASE_URL so the web read path uses the same DB as the seed.
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST!;
  process.env.FILING_DIFFS_ENABLED = 'true';
  // Cache-bust the lib/api/filing-diffs module-level pool by re-importing.
  const { listRecentDiffs } = await import('../lib/api/filing-diffs');

  const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST });
  const accNew = '9999999999-25-000001';
  const accPrior = '9999999999-24-000001';

  // Helper: rollback-safe cleanup.
  async function cleanup(): Promise<void> {
    await pool.query(`DELETE FROM diff_summaries WHERE diff_id IN (
      SELECT id FROM filing_diffs WHERE new_filing_id IN (
        SELECT id FROM filing WHERE accession_number IN ($1, $2)
      )
    )`, [accNew, accPrior]);
    await pool.query(`DELETE FROM filing_diffs WHERE new_filing_id IN (
      SELECT id FROM filing WHERE accession_number IN ($1, $2)
    )`, [accNew, accPrior]);
    await pool.query(`DELETE FROM filing_sections WHERE filing_id IN (
      SELECT id FROM filing WHERE accession_number IN ($1, $2)
    )`, [accNew, accPrior]);
    await pool.query(`DELETE FROM filing WHERE accession_number IN ($1, $2)`, [accNew, accPrior]);
    await pool.query(`DELETE FROM issuer WHERE cik = '9999999999'`);
  }

  await cleanup();
  try {
    const issuer = await pool.query<{ id: string }>(
      `INSERT INTO issuer (cik, legal_name, ticker, source_accessed_at)
       VALUES ('9999999999', 'Test Holdings, Inc.', 'TEST', NOW())
       RETURNING id::text`,
    );
    const issuerId = issuer.rows[0].id;

    const priorFiling = await pool.query<{ id: string }>(
      `INSERT INTO filing (
         issuer_id, accession_number, filing_type, filing_date, source_url,
         source_accessed_at, cik, ticker, parse_status, ingested_at
       )
       VALUES ($1, $2, '10-K', '2024-02-01', 'https://example.test', NOW(),
               '9999999999', 'TEST', 'parsed', NOW())
       RETURNING id::text`,
      [issuerId, accPrior],
    );
    const newFiling = await pool.query<{ id: string }>(
      `INSERT INTO filing (
         issuer_id, accession_number, filing_type, filing_date, source_url,
         source_accessed_at, cik, ticker, parse_status, ingested_at
       )
       VALUES ($1, $2, '10-K', '2025-02-01', 'https://example.test', NOW(),
               '9999999999', 'TEST', 'parsed', NOW())
       RETURNING id::text`,
      [issuerId, accNew],
    );
    const priorId = priorFiling.rows[0].id;
    const newId = newFiling.rows[0].id;

    const priorText = 'The widget industry is competitive.';
    const newText = 'The widget industry is hypercompetitive and rapidly consolidating.';
    const priorHash = hashSectionText(priorText);
    const newHash = hashSectionText(newText);

    await pool.query(
      `INSERT INTO filing_sections (filing_id, section_key, heading_text, section_text, section_hash, char_count)
       VALUES ($1, 'risk_factors', 'Item 1A. Risk Factors', $2, $3, $4)`,
      [priorId, priorText, priorHash, priorText.length],
    );
    await pool.query(
      `INSERT INTO filing_sections (filing_id, section_key, heading_text, section_text, section_hash, char_count)
       VALUES ($1, 'risk_factors', 'Item 1A. Risk Factors', $2, $3, $4)`,
      [newId, newText, newHash, newText.length],
    );

    const diff = diffSection({
      sectionKey: 'risk_factors',
      priorText,
      newText,
      priorHash,
      newHash,
    });
    assert.equal(diff.changed, true);

    const diffRow = await pool.query<{ id: string }>(
      `INSERT INTO filing_diffs (new_filing_id, prior_filing_id, section_key, raw_diff_unified)
       VALUES ($1, $2, 'risk_factors', $3)
       RETURNING id::text`,
      [newId, priorId, diff.unifiedDiff],
    );
    const diffId = diffRow.rows[0].id;

    await pool.query(
      `INSERT INTO diff_summaries (diff_id, summary, severity, changes_json, written_by_model)
       VALUES ($1, $2, 'medium', '[{"type":"modified","topic":"competition"}]'::jsonb, 'manual-test')`,
      [diffId, 'Risk-factor language now describes the industry as hypercompetitive.'],
    );

    const recent = await listRecentDiffs({ limit: 10 });
    const found = recent.rows.find((r) => r.diffId === diffId);
    assert.ok(found, 'seeded diff_summaries row not present in listRecentDiffs');
    assert.equal(found!.severity, 'medium');
    assert.equal(found!.ticker, 'TEST');
  } finally {
    await cleanup();
    await pool.end();
  }
});
