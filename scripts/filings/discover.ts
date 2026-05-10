/**
 * `pnpm filings:discover`
 *
 * For each active row in `tracked_companies`, resolve its CIK via SEC's
 * authoritative `company_tickers.json`, fetch the issuer's submissions feed,
 * and upsert any 10-K / 10-Q filings into `filing` with `parse_status =
 * 'pending'`. Idempotent: existing accession numbers are left alone.
 *
 * Reads:  tracked_companies (active rows)
 * Writes: tracked_companies, issuer, filing
 *
 * No LLM calls. No diff_summaries access.
 */

import { closePool, getPool } from './lib/db.js';
import { secFetchJson } from './lib/sec-client.js';
import { resolveTicker } from './lib/tickers.js';

const TRACKED_FORMS = new Set(['10-K', '10-Q']);

type SecSubmissionsResponse = {
  cik?: string;
  name?: string;
  filings?: {
    recent?: {
      accessionNumber?: string[];
      filingDate?: string[];
      form?: string[];
      primaryDocument?: string[];
      primaryDocDescription?: string[];
      reportDate?: string[];
      acceptanceDateTime?: string[];
    };
  };
};

function unpadCik(padded: string): string {
  return String(Number.parseInt(padded, 10));
}

function buildPrimaryDocUrl(cikPadded: string, accession: string, primaryDocument: string): string {
  const cikInt = unpadCik(cikPadded);
  const accessionNoDashes = accession.replace(/-/g, '');
  const doc = primaryDocument.trim();
  if (!doc) {
    return `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accessionNoDashes}/`;
  }
  return `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accessionNoDashes}/${doc}`;
}

function buildFilingIndexUrl(cikPadded: string, accession: string): string {
  const cikInt = unpadCik(cikPadded);
  const accessionNoDashes = accession.replace(/-/g, '');
  return `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accessionNoDashes}/${accession}-index.htm`;
}

type DiscoverStats = {
  tickersChecked: number;
  tickersUnresolved: string[];
  filingsInserted: number;
  filingsAlreadyKnown: number;
};

async function upsertIssuer(
  client: import('pg').PoolClient,
  cik: string,
  legalName: string,
  ticker: string,
): Promise<number> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO issuer (cik, legal_name, ticker, source_accessed_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (cik) DO UPDATE
       SET legal_name = EXCLUDED.legal_name,
           ticker = COALESCE(issuer.ticker, EXCLUDED.ticker),
           updated_at = NOW()
     RETURNING id`,
    [cik, legalName, ticker],
  );
  return Number(result.rows[0].id);
}

async function discoverForTicker(
  client: import('pg').PoolClient,
  ticker: string,
  stats: DiscoverStats,
): Promise<void> {
  const resolved = await resolveTicker(ticker);
  if (!resolved) {
    stats.tickersUnresolved.push(ticker);
    return;
  }

  await client.query(
    `UPDATE tracked_companies
     SET cik = $1, company_name = $2, updated_at = NOW()
     WHERE ticker = $3`,
    [resolved.cik, resolved.title, ticker],
  );

  const submissions = await secFetchJson<SecSubmissionsResponse>(
    `https://data.sec.gov/submissions/CIK${resolved.cik}.json`,
  );

  const issuerId = await upsertIssuer(
    client,
    resolved.cik,
    submissions.name?.trim() || resolved.title,
    ticker,
  );

  const recent = submissions.filings?.recent;
  if (!recent) return;

  const accessionNumbers = recent.accessionNumber ?? [];
  const filingDates = recent.filingDate ?? [];
  const forms = recent.form ?? [];
  const primaryDocs = recent.primaryDocument ?? [];
  const reportDates = recent.reportDate ?? [];
  const acceptances = recent.acceptanceDateTime ?? [];

  for (let i = 0; i < accessionNumbers.length; i++) {
    const form = (forms[i] ?? '').toUpperCase();
    if (!TRACKED_FORMS.has(form)) continue;

    const accession = accessionNumbers[i];
    if (!accession) continue;
    const filedAt = filingDates[i] ?? null;
    const primaryDoc = primaryDocs[i] ?? '';
    const reportDate = reportDates[i] || null;
    const acceptanceDateTime = acceptances[i] || null;

    const primaryDocUrl = buildPrimaryDocUrl(resolved.cik, accession, primaryDoc);
    const filingIndexUrl = buildFilingIndexUrl(resolved.cik, accession);

    const insertResult = await client.query(
      `INSERT INTO filing (
         issuer_id, accession_number, filing_type, filing_date, period_end_date,
         accepted_at, sec_filing_url, source_url, source_accessed_at,
         cik, ticker, primary_doc_url, parse_status, ingested_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9, $10, $11, 'pending', NOW())
       ON CONFLICT (accession_number) DO NOTHING`,
      [
        issuerId,
        accession,
        form,
        filedAt,
        reportDate,
        acceptanceDateTime,
        filingIndexUrl,
        filingIndexUrl,
        resolved.cik,
        ticker,
        primaryDocUrl,
      ],
    );
    if ((insertResult.rowCount ?? 0) > 0) {
      stats.filingsInserted += 1;
    } else {
      stats.filingsAlreadyKnown += 1;
    }
  }
}

async function main(): Promise<void> {
  const pool = getPool();
  const stats: DiscoverStats = {
    tickersChecked: 0,
    tickersUnresolved: [],
    filingsInserted: 0,
    filingsAlreadyKnown: 0,
  };

  const tickersResult = await pool.query<{ ticker: string }>(
    `SELECT ticker FROM tracked_companies WHERE active = TRUE ORDER BY ticker`,
  );
  const tickers = tickersResult.rows.map((r) => r.ticker);

  for (const ticker of tickers) {
    stats.tickersChecked += 1;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await discoverForTicker(client, ticker, stats);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`[discover] ${ticker} failed:`, err);
    } finally {
      client.release();
    }
  }

  console.log(
    `[discover] tickers checked=${stats.tickersChecked} unresolved=${stats.tickersUnresolved.length} ` +
      `filings inserted=${stats.filingsInserted} already-known=${stats.filingsAlreadyKnown}`,
  );
  if (stats.tickersUnresolved.length > 0) {
    console.warn(`[discover] unresolved tickers: ${stats.tickersUnresolved.join(', ')}`);
  }
}

main()
  .catch((err) => {
    console.error('[discover] fatal:', err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
