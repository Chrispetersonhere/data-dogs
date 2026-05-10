/**
 * GET /api/v1/filings/by-ticker/:ticker
 *
 * Returns recent 10-K / 10-Q rows for a ticker, read directly from the local
 * `filing` table populated by the daily pipeline. Read-only. No SEC fetches
 * at request time. No LLM.
 *
 * Returns 404 when `FILING_DIFFS_ENABLED` is not "true".
 */

import { NextResponse } from 'next/server';

import { listFilingsByTicker } from '../../../../../../lib/api/filing-diffs';
import { filingDiffsEnabled } from '../../../../../../lib/filings/feature-flag';

type RouteParams = { params: Promise<{ ticker: string }> };

export async function GET(_req: Request, { params }: RouteParams): Promise<NextResponse> {
  if (!filingDiffsEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const { ticker } = await params;
  if (!ticker || ticker.trim().length === 0) {
    return NextResponse.json({ error: 'ticker is required' }, { status: 400 });
  }
  try {
    const filings = await listFilingsByTicker(ticker);
    return NextResponse.json(
      { ticker: ticker.toUpperCase(), filings },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 },
    );
  }
}
