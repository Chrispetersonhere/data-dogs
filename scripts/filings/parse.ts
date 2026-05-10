/**
 * `pnpm filings:parse`
 *
 * For each filing whose HTML is on disk and `parse_status = 'pending'`,
 * extract the canonical sections (Risk Factors, MD&A, etc.) into
 * `filing_sections`, and flip `parse_status` to `'parsed'` (or `'failed'`
 * on parse error). Idempotent on (filing_id, section_key) — re-running
 * does not duplicate rows.
 *
 * No LLM. No diff_summaries access.
 */

import { readFile } from 'node:fs/promises';

import { closePool, getPool } from './lib/db.js';
import { extractSectionsFromHtml } from './lib/parser.js';

type ParseTarget = {
  id: string;
  accession_number: string;
  raw_html_path: string;
};

async function parseOne(
  pool: import('pg').Pool,
  row: ParseTarget,
): Promise<{ ok: boolean; sections: number; error?: string }> {
  let html: string;
  try {
    html = await readFile(row.raw_html_path, 'utf8');
  } catch (err) {
    return {
      ok: false,
      sections: 0,
      error: `read failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  let sections;
  try {
    sections = extractSectionsFromHtml(html);
  } catch (err) {
    return {
      ok: false,
      sections: 0,
      error: `parse failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const section of sections) {
      await client.query(
        `INSERT INTO filing_sections
           (filing_id, section_key, heading_text, section_text, section_hash, char_count)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (filing_id, section_key) DO UPDATE
           SET heading_text = EXCLUDED.heading_text,
               section_text = EXCLUDED.section_text,
               section_hash = EXCLUDED.section_hash,
               char_count = EXCLUDED.char_count`,
        [
          row.id,
          section.key,
          section.headingText,
          section.text,
          section.hash,
          section.charCount,
        ],
      );
    }
    await client.query(`UPDATE filing SET parse_status = 'parsed' WHERE id = $1`, [row.id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      ok: false,
      sections: 0,
      error: `db write failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    client.release();
  }
  return { ok: true, sections: sections.length };
}

async function main(): Promise<void> {
  const pool = getPool();
  const targets = await pool.query<ParseTarget>(
    `SELECT id::text, accession_number, raw_html_path
       FROM filing
      WHERE parse_status = 'pending'
        AND raw_html_path IS NOT NULL
      ORDER BY filing_date DESC NULLS LAST, accession_number`,
  );

  let parsed = 0;
  let failed = 0;
  let totalSections = 0;
  for (const row of targets.rows) {
    const result = await parseOne(pool, row);
    if (result.ok) {
      parsed += 1;
      totalSections += result.sections;
    } else {
      failed += 1;
      await pool
        .query(`UPDATE filing SET parse_status = 'failed' WHERE id = $1`, [row.id])
        .catch(() => {});
      console.warn(`[parse] ${row.accession_number} failed: ${result.error}`);
    }
  }

  console.log(
    `[parse] candidates=${targets.rows.length} parsed=${parsed} failed=${failed} sections=${totalSections}`,
  );
}

main()
  .catch((err) => {
    console.error('[parse] fatal:', err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
