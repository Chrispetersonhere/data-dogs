/**
 * Resolve a ticker to its SEC CIK + legal name via the authoritative
 * `company_tickers.json` lookup. Cached for the lifetime of the process.
 *
 * Some securities (Berkshire Class B, Google Class A) appear in SEC's file
 * with `-` rather than `.`. We try the literal ticker first, then a
 * dot→dash fallback so `BRK.B` resolves to `BRK-B`.
 */

import { secFetchJson } from './sec-client.js';

export type TickerRow = {
  cik: string;
  ticker: string;
  title: string;
};

type CompanyTickersResponse = Record<
  string,
  { cik_str: number; ticker: string; title: string }
>;

let cache: Map<string, TickerRow> | undefined;

export async function loadTickerMap(): Promise<Map<string, TickerRow>> {
  if (cache) return cache;
  const raw = await secFetchJson<CompanyTickersResponse>(
    'https://www.sec.gov/files/company_tickers.json',
  );
  const map = new Map<string, TickerRow>();
  for (const entry of Object.values(raw)) {
    map.set(entry.ticker.toUpperCase(), {
      cik: String(entry.cik_str).padStart(10, '0'),
      ticker: entry.ticker.toUpperCase(),
      title: entry.title,
    });
  }
  cache = map;
  return map;
}

export function normalizeTicker(input: string): string {
  return input.trim().toUpperCase();
}

export async function resolveTicker(ticker: string): Promise<TickerRow | undefined> {
  const map = await loadTickerMap();
  const normalized = normalizeTicker(ticker);
  const direct = map.get(normalized);
  if (direct) return direct;
  if (normalized.includes('.')) {
    return map.get(normalized.replace(/\./g, '-'));
  }
  return undefined;
}
