/**
 * GET /api/v1/filings/recent-diffs?severity=&limit=&cursor=
 *
 * Cross-issuer feed of summarized diffs, sorted by `diff_summaries.written_at`
 * DESC. Read-only. No LLM. Returns 404 when the feature flag is off.
 */

import { NextResponse } from 'next/server';

import {
  listRecentDiffs,
  parseRecentDiffsQuery,
} from '../../../../../lib/api/filing-diffs';
import { filingDiffsEnabled } from '../../../../../lib/filings/feature-flag';

export async function GET(request: Request): Promise<NextResponse> {
  if (!filingDiffsEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  let q;
  try {
    q = parseRecentDiffsQuery(new URL(request.url).searchParams);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'invalid query' },
      { status: 400 },
    );
  }
  try {
    const result = await listRecentDiffs(q);
    return NextResponse.json(
      {
        rows: result.rows,
        nextCursor: result.nextCursor,
        appliedFilters: { severity: q.severity ?? null, limit: q.limit },
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 },
    );
  }
}
