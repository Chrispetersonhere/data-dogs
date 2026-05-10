/**
 * `pnpm filings:fetch`
 *
 * Download the primary HTML document for any 10-K / 10-Q row that doesn't
 * yet have a local copy on disk. Writes to `data/filings/<accession>.html`
 * (gitignored) and stamps `filing.raw_html_path`.
 *
 * Idempotent: rows whose `raw_html_path` is already set are skipped.
 *
 * No LLM. No diff_summaries access.
 */

import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { closePool, getPool } from './lib/db.js';
import { secFetchText } from './lib/sec-client.js';

const ROOT_DATA_DIR = path.resolve(process.cwd(), 'data', 'filings');

type FetchTarget = {
  id: string;
  accession_number: string;
  primary_doc_url: string | null;
};

async function ensureDataDir(): Promise<void> {
  await mkdir(ROOT_DATA_DIR, { recursive: true });
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function fetchOne(row: FetchTarget): Promise<{ ok: boolean; path: string | null; error?: string }> {
  if (!row.primary_doc_url) {
    return { ok: false, path: null, error: 'no primary_doc_url' };
  }
  const targetPath = path.join(ROOT_DATA_DIR, `${row.accession_number}.html`);
  if (await fileExists(targetPath)) {
    return { ok: true, path: targetPath };
  }
  try {
    const html = await secFetchText(row.primary_doc_url);
    await writeFile(targetPath, html, 'utf8');
    return { ok: true, path: targetPath };
  } catch (err) {
    return { ok: false, path: null, error: err instanceof Error ? err.message : String(err) };
  }
}

async function main(): Promise<void> {
  await ensureDataDir();
  const pool = getPool();

  const targets = await pool.query<FetchTarget>(
    `SELECT id::text, accession_number, primary_doc_url
       FROM filing
      WHERE filing_type IN ('10-K', '10-Q')
        AND raw_html_path IS NULL
        AND parse_status = 'pending'
      ORDER BY filing_date DESC NULLS LAST, accession_number`,
  );

  let fetched = 0;
  let failed = 0;
  for (const row of targets.rows) {
    const result = await fetchOne(row);
    if (result.ok && result.path) {
      await pool.query(`UPDATE filing SET raw_html_path = $1 WHERE id = $2`, [
        result.path,
        row.id,
      ]);
      fetched += 1;
    } else {
      failed += 1;
      console.warn(`[fetch] ${row.accession_number} failed: ${result.error}`);
    }
  }

  console.log(`[fetch] candidates=${targets.rows.length} fetched=${fetched} failed=${failed}`);
}

main()
  .catch((err) => {
    console.error('[fetch] fatal:', err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
