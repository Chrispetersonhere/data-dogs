/**
 * Lazy Postgres pool for the web app's read paths.
 *
 * The pool is constructed on first use, so a build that doesn't touch any
 * read path (e.g. when `FILING_DIFFS_ENABLED` is off) never tries to
 * connect. `DATABASE_URL` is only required when something actually reads.
 */

import pg from 'pg';

const { Pool } = pg;

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (pool) return pool;
  const cs = process.env.DATABASE_URL?.trim();
  if (!cs) {
    throw new Error(
      'DATABASE_URL env var is required for filing-diff read paths. ' +
        'Set it locally (e.g. postgres://user:pass@localhost:5432/datadogs) ' +
        'or disable the feature flag (FILING_DIFFS_ENABLED=false).',
    );
  }
  pool = new Pool({ connectionString: cs, max: 5 });
  return pool;
}

export async function query<R extends pg.QueryResultRow>(
  text: string,
  params?: readonly unknown[],
): Promise<pg.QueryResult<R>> {
  return getPool().query<R>(text, params as unknown[]);
}
