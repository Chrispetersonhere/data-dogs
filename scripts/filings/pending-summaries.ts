/**
 * `pnpm filings:pending-summaries`
 *
 * Print every `filing_diffs` row that doesn't have a matching
 * `diff_summaries` row, formatted for an interactive Claude-Code summarizer.
 * Capped at 100 entries; a footer reports how many more remain.
 *
 * This is a READ-ONLY script. It does not call any LLM. It is the input to
 * the manual / agent-driven summarization workflow described in
 * SUMMARIZE_FILINGS.md.
 */

import { closePool, getPool } from './lib/db.js';

const HARD_LIMIT = 100;

type PendingRow = {
  diff_id: string;
  ticker: string | null;
  filing_type: string;
  section_key: string;
  prior_filing_date: string | null;
  new_filing_date: string | null;
  new_accession: string;
  prior_accession: string | null;
  raw_diff_unified: string;
  char_count: number;
};

function parseLimit(): number {
  const fromArg = process.argv.find((a) => a.startsWith('--limit='));
  if (fromArg) {
    const n = Number.parseInt(fromArg.slice('--limit='.length), 10);
    if (Number.isFinite(n) && n > 0) {
      return Math.min(n, HARD_LIMIT);
    }
  }
  return HARD_LIMIT;
}

async function main(): Promise<void> {
  const pool = getPool();
  const limit = parseLimit();

  const totalResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
       FROM filing_diffs fd
       LEFT JOIN diff_summaries ds ON ds.diff_id = fd.id
      WHERE ds.id IS NULL`,
  );
  const total = Number.parseInt(totalResult.rows[0]?.count ?? '0', 10);

  const result = await pool.query<PendingRow>(
    `SELECT
       fd.id::text                                          AS diff_id,
       new_f.ticker                                          AS ticker,
       new_f.filing_type                                     AS filing_type,
       fd.section_key                                        AS section_key,
       prior_f.filing_date::text                             AS prior_filing_date,
       new_f.filing_date::text                               AS new_filing_date,
       new_f.accession_number                                AS new_accession,
       prior_f.accession_number                              AS prior_accession,
       fd.raw_diff_unified                                   AS raw_diff_unified,
       LENGTH(fd.raw_diff_unified)                           AS char_count
     FROM filing_diffs fd
     JOIN filing new_f ON new_f.id = fd.new_filing_id
     LEFT JOIN filing prior_f ON prior_f.id = fd.prior_filing_id
     LEFT JOIN diff_summaries ds ON ds.diff_id = fd.id
     WHERE ds.id IS NULL
     ORDER BY new_f.filing_date DESC NULLS LAST, fd.id ASC
     LIMIT $1`,
    [limit],
  );

  if (result.rows.length === 0) {
    console.log('No pending diffs. All filing_diffs rows have summaries.');
    return;
  }

  console.log(
    `Pending filing diffs without summaries (showing ${result.rows.length} of ${total}):\n`,
  );

  for (const row of result.rows) {
    const ticker = row.ticker ?? 'UNKNOWN';
    console.log(
      `[diff_id=${row.diff_id}] ${ticker} ${row.filing_type} section=${row.section_key} ` +
        `prior=${row.prior_filing_date ?? 'none'} new=${row.new_filing_date ?? '?'} ` +
        `new_accession=${row.new_accession} chars=${row.char_count}`,
    );
    console.log('--- BEGIN DIFF ---');
    console.log(row.raw_diff_unified);
    console.log('--- END DIFF ---\n');
  }

  if (total > result.rows.length) {
    console.log(`...${total - result.rows.length} more pending. Re-run after writing summaries.`);
  }
}

main()
  .catch((err) => {
    console.error('[pending-summaries] fatal:', err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
