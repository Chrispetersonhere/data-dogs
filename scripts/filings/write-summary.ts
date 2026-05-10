/**
 * `pnpm filings:write-summary -- --diff-id=<id> ...`
 *
 * Record a summary for one filing-diff row. Inputs may be supplied via
 * `--key=value` flags, via a JSON object piped over stdin, or both
 * (flags win). Idempotent: writing twice for the same diff_id updates
 * the existing row.
 *
 * This script does not call any LLM. It only persists what the caller
 * (the human, or Claude Code in an interactive session — see
 * SUMMARIZE_FILINGS.md) hands it.
 */

import { closePool, getPool } from './lib/db.js';
import {
  WriteSummaryValidationError,
  mergeStdinJson,
  parseFlags,
  validatePayload,
} from './lib/write-summary-input.js';

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function main(): Promise<void> {
  const flagArgs = parseFlags(process.argv.slice(2));
  const stdinRaw = (await readStdin()).trim();
  let stdinJson: unknown = undefined;
  if (stdinRaw.length > 0) {
    try {
      stdinJson = JSON.parse(stdinRaw);
    } catch (err) {
      throw new WriteSummaryValidationError(
        `stdin must be valid JSON when provided: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  const merged = mergeStdinJson(flagArgs, stdinJson);
  const payload = validatePayload(merged);

  const pool = getPool();

  const exists = await pool.query<{ id: string }>(
    `SELECT id::text FROM filing_diffs WHERE id = $1`,
    [payload.diffId],
  );
  if (exists.rows.length === 0) {
    throw new WriteSummaryValidationError(`No filing_diffs row with id=${payload.diffId}`);
  }

  await pool.query(
    `INSERT INTO diff_summaries
       (diff_id, summary, severity, changes_json, written_by_model)
     VALUES ($1, $2, $3, $4::jsonb, $5)
     ON CONFLICT (diff_id) DO UPDATE
       SET summary = EXCLUDED.summary,
           severity = EXCLUDED.severity,
           changes_json = EXCLUDED.changes_json,
           written_by_model = EXCLUDED.written_by_model,
           written_at = NOW()`,
    [
      payload.diffId,
      payload.summary,
      payload.severity,
      JSON.stringify(payload.changes),
      payload.writtenByModel,
    ],
  );

  console.log(
    `[write-summary] diff_id=${payload.diffId} severity=${payload.severity} ` +
      `changes=${payload.changes.length} written_by_model=${payload.writtenByModel}`,
  );
}

main()
  .catch((err) => {
    if (err instanceof WriteSummaryValidationError) {
      console.error(`[write-summary] validation error: ${err.message}`);
      process.exitCode = 2;
    } else {
      console.error('[write-summary] fatal:', err);
      process.exitCode = 1;
    }
  })
  .finally(() => closePool());
