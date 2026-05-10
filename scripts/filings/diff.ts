/**
 * `pnpm filings:diff`
 *
 * For every parsed 10-K / 10-Q, find its prior comparable filing
 * (same ticker + same form_type + latest filing_date strictly before this
 * one, also parsed) and write a `filing_diffs` row per section that
 * actually changed. ON CONFLICT (new_filing_id, prior_filing_id,
 * section_key) keeps reruns idempotent.
 *
 * No LLM. No diff_summaries access.
 */

import { closePool, getPool } from './lib/db.js';
import { diffSection } from './lib/differ.js';
import { isSectionKey, type SectionKey } from './lib/section-keys.js';

type ParsedFilingRow = {
  id: string;
  ticker: string | null;
  filing_type: string;
  filing_date: string | null;
};

type SectionRow = {
  section_key: string;
  section_text: string;
  section_hash: string;
};

async function findPrior(
  pool: import('pg').Pool,
  newFiling: ParsedFilingRow,
): Promise<ParsedFilingRow | null> {
  if (!newFiling.ticker || !newFiling.filing_date) return null;
  const result = await pool.query<ParsedFilingRow>(
    `SELECT id::text, ticker, filing_type, filing_date::text
       FROM filing
      WHERE ticker = $1
        AND filing_type = $2
        AND parse_status = 'parsed'
        AND filing_date < $3::date
      ORDER BY filing_date DESC
      LIMIT 1`,
    [newFiling.ticker, newFiling.filing_type, newFiling.filing_date],
  );
  return result.rows[0] ?? null;
}

async function loadSections(
  pool: import('pg').Pool,
  filingId: string,
): Promise<Map<SectionKey, SectionRow>> {
  const result = await pool.query<SectionRow>(
    `SELECT section_key, section_text, section_hash
       FROM filing_sections
      WHERE filing_id = $1`,
    [filingId],
  );
  const map = new Map<SectionKey, SectionRow>();
  for (const row of result.rows) {
    if (isSectionKey(row.section_key)) {
      map.set(row.section_key, row);
    }
  }
  return map;
}

async function main(): Promise<void> {
  const pool = getPool();

  const candidates = await pool.query<ParsedFilingRow>(
    `SELECT id::text, ticker, filing_type, filing_date::text
       FROM filing
      WHERE parse_status = 'parsed'
        AND filing_type IN ('10-K', '10-Q')
        AND ticker IS NOT NULL
      ORDER BY filing_date ASC NULLS LAST`,
  );

  let diffsWritten = 0;
  let filingsWithoutPrior = 0;

  for (const newFiling of candidates.rows) {
    const prior = await findPrior(pool, newFiling);
    const newSections = await loadSections(pool, newFiling.id);
    if (newSections.size === 0) continue;

    if (!prior) {
      filingsWithoutPrior += 1;
      // First-ever comparable filing for this ticker/form. Emit "added"
      // diffs against an empty baseline so the website has something to
      // render the first time we see a company.
      for (const [key, section] of newSections) {
        const result = diffSection({
          sectionKey: key,
          priorText: null,
          newText: section.section_text,
          priorHash: null,
          newHash: section.section_hash,
        });
        if (!result.changed) continue;
        const inserted = await pool.query(
          `INSERT INTO filing_diffs
             (new_filing_id, prior_filing_id, section_key, raw_diff_unified)
           VALUES ($1, NULL, $2, $3)
           ON CONFLICT DO NOTHING`,
          [newFiling.id, key, result.unifiedDiff],
        );
        if ((inserted.rowCount ?? 0) > 0) diffsWritten += 1;
      }
      continue;
    }

    const priorSections = await loadSections(pool, prior.id);
    for (const [key, section] of newSections) {
      const priorSection = priorSections.get(key);
      const result = diffSection({
        sectionKey: key,
        priorText: priorSection?.section_text ?? null,
        newText: section.section_text,
        priorHash: priorSection?.section_hash ?? null,
        newHash: section.section_hash,
      });
      if (!result.changed) continue;
      const inserted = await pool.query(
        `INSERT INTO filing_diffs
           (new_filing_id, prior_filing_id, section_key, raw_diff_unified)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [newFiling.id, prior.id, key, result.unifiedDiff],
      );
      if ((inserted.rowCount ?? 0) > 0) diffsWritten += 1;
    }
  }

  console.log(
    `[diff] candidates=${candidates.rows.length} no-prior=${filingsWithoutPrior} diffs-written=${diffsWritten}`,
  );
}

main()
  .catch((err) => {
    console.error('[diff] fatal:', err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
