/**
 * GET /api/v1/filings/by-ticker/:ticker/diff/:accession
 *
 * Returns the full diff bundle for a single filing: filing metadata plus
 * every section diff and (when present) its written summary.
 *
 * Read-only. Returns 404 when feature flag is off or when the filing is
 * unknown to the local DB.
 */

import { NextResponse } from 'next/server';

import { getFilingDiffBundle } from '../../../../../../../../lib/api/filing-diffs';
import { filingDiffsEnabled } from '../../../../../../../../lib/filings/feature-flag';

type RouteParams = { params: Promise<{ ticker: string; accession: string }> };

export async function GET(_req: Request, { params }: RouteParams): Promise<NextResponse> {
  if (!filingDiffsEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const { ticker, accession } = await params;
  if (!ticker || !accession) {
    return NextResponse.json({ error: 'ticker and accession are required' }, { status: 400 });
  }
  try {
    const bundle = await getFilingDiffBundle(ticker, decodeURIComponent(accession));
    if (!bundle) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json(bundle, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 },
    );
  }
}
