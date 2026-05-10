/**
 * Read-only DB layer for the filing-diff feature.
 *
 * All queries hit the local Postgres populated by the `scripts/filings/*`
 * pipeline. The web app NEVER writes to these tables and NEVER calls an LLM.
 */

import { query } from '../db/pool';

export type Severity = 'none' | 'low' | 'medium' | 'high';

export type FilingsByTickerRow = {
  filingId: string;
  accession: string;
  formType: string;
  filedAt: string | null;
  periodOfReport: string | null;
  primaryDocUrl: string | null;
  parseStatus: string | null;
};

export async function listFilingsByTicker(ticker: string): Promise<FilingsByTickerRow[]> {
  const rows = await query<{
    id: string;
    accession_number: string;
    filing_type: string;
    filing_date: string | null;
    period_end_date: string | null;
    primary_doc_url: string | null;
    parse_status: string | null;
  }>(
    `SELECT id::text,
            accession_number,
            filing_type,
            filing_date::text,
            period_end_date::text,
            primary_doc_url,
            parse_status
       FROM filing
      WHERE ticker = $1
        AND filing_type IN ('10-K', '10-Q')
      ORDER BY filing_date DESC NULLS LAST, accession_number`,
    [ticker.toUpperCase()],
  );
  return rows.rows.map((r) => ({
    filingId: r.id,
    accession: r.accession_number,
    formType: r.filing_type,
    filedAt: r.filing_date,
    periodOfReport: r.period_end_date,
    primaryDocUrl: r.primary_doc_url,
    parseStatus: r.parse_status,
  }));
}

export type DiffSummaryRecord = {
  summary: string;
  severity: Severity;
  changes: unknown[];
  writtenAt: string;
  writtenByModel: string | null;
};

export type FilingDiffRecord = {
  diffId: string;
  sectionKey: string;
  rawDiffUnified: string;
  generatedAt: string;
  priorAccession: string | null;
  priorFiledAt: string | null;
  summary: DiffSummaryRecord | null;
};

export type FilingDiffBundle = {
  filing: {
    filingId: string;
    accession: string;
    ticker: string | null;
    cik: string | null;
    formType: string;
    filedAt: string | null;
    periodOfReport: string | null;
    primaryDocUrl: string | null;
  };
  diffs: FilingDiffRecord[];
};

function asSeverity(value: string | null): Severity {
  if (value === 'low' || value === 'medium' || value === 'high' || value === 'none') return value;
  return 'none';
}

export async function getFilingDiffBundle(
  ticker: string,
  accession: string,
): Promise<FilingDiffBundle | null> {
  const filingResult = await query<{
    id: string;
    accession_number: string;
    ticker: string | null;
    cik: string | null;
    filing_type: string;
    filing_date: string | null;
    period_end_date: string | null;
    primary_doc_url: string | null;
  }>(
    `SELECT id::text,
            accession_number,
            ticker,
            cik,
            filing_type,
            filing_date::text,
            period_end_date::text,
            primary_doc_url
       FROM filing
      WHERE ticker = $1
        AND accession_number = $2`,
    [ticker.toUpperCase(), accession],
  );
  const filing = filingResult.rows[0];
  if (!filing) return null;

  const diffsResult = await query<{
    id: string;
    section_key: string;
    raw_diff_unified: string;
    generated_at: string;
    prior_accession: string | null;
    prior_filing_date: string | null;
    summary: string | null;
    severity: string | null;
    changes_json: unknown;
    written_at: string | null;
    written_by_model: string | null;
  }>(
    `SELECT fd.id::text,
            fd.section_key,
            fd.raw_diff_unified,
            fd.generated_at::text,
            prior_f.accession_number              AS prior_accession,
            prior_f.filing_date::text             AS prior_filing_date,
            ds.summary,
            ds.severity,
            ds.changes_json,
            ds.written_at::text,
            ds.written_by_model
       FROM filing_diffs fd
       LEFT JOIN filing prior_f ON prior_f.id = fd.prior_filing_id
       LEFT JOIN diff_summaries ds ON ds.diff_id = fd.id
      WHERE fd.new_filing_id = $1
      ORDER BY fd.section_key`,
    [filing.id],
  );

  const diffs: FilingDiffRecord[] = diffsResult.rows.map((r) => ({
    diffId: r.id,
    sectionKey: r.section_key,
    rawDiffUnified: r.raw_diff_unified,
    generatedAt: r.generated_at,
    priorAccession: r.prior_accession,
    priorFiledAt: r.prior_filing_date,
    summary:
      r.summary !== null
        ? {
            summary: r.summary,
            severity: asSeverity(r.severity),
            changes: Array.isArray(r.changes_json) ? (r.changes_json as unknown[]) : [],
            writtenAt: r.written_at ?? '',
            writtenByModel: r.written_by_model,
          }
        : null,
  }));

  return {
    filing: {
      filingId: filing.id,
      accession: filing.accession_number,
      ticker: filing.ticker,
      cik: filing.cik,
      formType: filing.filing_type,
      filedAt: filing.filing_date,
      periodOfReport: filing.period_end_date,
      primaryDocUrl: filing.primary_doc_url,
    },
    diffs,
  };
}

export type RecentDiffRow = {
  diffId: string;
  ticker: string | null;
  formType: string;
  accession: string;
  filedAt: string | null;
  sectionKey: string;
  severity: Severity;
  summary: string;
  writtenAt: string;
  writtenByModel: string | null;
};

export type RecentDiffsQuery = {
  severity?: Severity;
  limit: number;
  cursor?: string;
};

export type RecentDiffsResult = {
  rows: RecentDiffRow[];
  nextCursor: string | null;
};

export async function listRecentDiffs(q: RecentDiffsQuery): Promise<RecentDiffsResult> {
  const params: unknown[] = [];
  const where: string[] = [];

  if (q.severity) {
    params.push(q.severity);
    where.push(`ds.severity = $${params.length}`);
  }
  if (q.cursor) {
    params.push(q.cursor);
    where.push(`ds.written_at < $${params.length}::timestamptz`);
  }
  // Always pull one extra to compute next cursor.
  params.push(q.limit + 1);
  const limitParam = `$${params.length}`;

  const sql = `
    SELECT
      fd.id::text                               AS diff_id,
      f.ticker,
      f.filing_type,
      f.accession_number,
      f.filing_date::text                       AS filing_date,
      fd.section_key,
      ds.severity,
      ds.summary,
      ds.written_at::text                       AS written_at,
      ds.written_by_model
    FROM diff_summaries ds
    JOIN filing_diffs fd ON fd.id = ds.diff_id
    JOIN filing f         ON f.id = fd.new_filing_id
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ds.written_at DESC, fd.id DESC
    LIMIT ${limitParam}
  `;

  const result = await query<{
    diff_id: string;
    ticker: string | null;
    filing_type: string;
    accession_number: string;
    filing_date: string | null;
    section_key: string;
    severity: string | null;
    summary: string;
    written_at: string;
    written_by_model: string | null;
  }>(sql, params);

  const rows: RecentDiffRow[] = result.rows.slice(0, q.limit).map((r) => ({
    diffId: r.diff_id,
    ticker: r.ticker,
    formType: r.filing_type,
    accession: r.accession_number,
    filedAt: r.filing_date,
    sectionKey: r.section_key,
    severity: asSeverity(r.severity),
    summary: r.summary,
    writtenAt: r.written_at,
    writtenByModel: r.written_by_model,
  }));

  let nextCursor: string | null = null;
  if (result.rows.length > q.limit) {
    nextCursor = rows[rows.length - 1]?.writtenAt ?? null;
  }

  return { rows, nextCursor };
}

export const RECENT_DIFFS_DEFAULT_LIMIT = 25;
export const RECENT_DIFFS_MAX_LIMIT = 100;

export function parseRecentDiffsQuery(searchParams: URLSearchParams): RecentDiffsQuery {
  const severity = searchParams.get('severity')?.trim().toLowerCase();
  const limitRaw = searchParams.get('limit');
  let limit = RECENT_DIFFS_DEFAULT_LIMIT;
  if (limitRaw) {
    const parsed = Number.parseInt(limitRaw, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      limit = Math.min(parsed, RECENT_DIFFS_MAX_LIMIT);
    }
  }
  const cursor = searchParams.get('cursor')?.trim() || undefined;
  let sev: Severity | undefined;
  if (severity === 'low' || severity === 'medium' || severity === 'high' || severity === 'none') {
    sev = severity;
  } else if (severity && severity.length > 0) {
    throw new Error(`severity must be one of: none, low, medium, high (got "${severity}")`);
  }
  return { severity: sev, limit, cursor };
}
