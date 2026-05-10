/**
 * Postgres pool used by the filing-diff CLI scripts.
 *
 * Lazy: the pool is only constructed on first use, so a script that doesn't
 * need the DB (e.g. `--help`) never tries to connect.
 */

import pg from 'pg';

const { Pool } = pg;

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (pool) return pool;
  const cs = process.env.DATABASE_URL?.trim();
  if (!cs) {
    throw new Error(
      'DATABASE_URL env var is required (e.g. postgres://user:pass@localhost:5432/datadogs).',
    );
  }
  pool = new Pool({ connectionString: cs, max: 4 });
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

export async function withClient<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}
