/**
 * MCP server factory for `/api/mcp`.
 *
 * Exposes the `/api/v1/*` read API as MCP tools and resources so external
 * MCP clients (Claude Desktop, Claude Code, Cursor) can connect to Data Dogs.
 *
 * Each tool delegates to the existing `apps/web/lib/api/*` helpers — the same
 * helpers the public REST routes use — so we never duplicate fetch logic and
 * never bypass the SEC client throttle. There is no LLM call inside any tool;
 * MCP is a transport over the existing read model.
 *
 * Pure factory lives in this sibling module (not `route.ts`) so Next.js's
 * route-segment export rules are respected while tests can import the factory
 * directly.
 */

import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { getCompanyOverview } from '../../../lib/api/company';
import { queryFilings } from '../../../lib/api/filings';
import { getFilingDetail } from '../../../lib/api/filing-detail';
import { getCompanyCompensation } from '../../../lib/api/compensation';
import { getCompanyInsiders } from '../../../lib/api/insiders';
import {
  filterScreenerRows,
  type ScreenerFilters,
  type NumericRange,
} from '../../../lib/api/screener';
import {
  buildPeerBenchmark,
  resolveTicker,
} from '../../../lib/api/peer-benchmark';
import { METRICS, type MetricKey } from '../../../lib/api/peer-benchmark-metrics';

import {
  buildCompanyFactsUrl,
  buildFinancialsResponse,
  padCik,
  type CompanyFactsResponse,
} from '../v1/financials/helpers';
import { SAMPLE_ROWS } from '../v1/screener/helpers';

export const MCP_SERVER_NAME = 'data-dogs';
export const MCP_SERVER_VERSION = '0.1.0';

export const MCP_TOOL_NAMES = [
  'get_company',
  'list_filings',
  'get_filing',
  'get_financials',
  'screen',
  'get_compensation',
  'get_insiders',
  'compare_peers',
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

const FILING_RESOURCE_PREFIX = 'sec://filing/';

function secUserAgent(): string {
  return process.env.SEC_USER_AGENT?.trim() || 'DataDogs/1.0 (contact: engineering@datadogs.local)';
}

/**
 * Resolve an identifier — either a CIK (any padding) or a ticker symbol —
 * to a 10-digit zero-padded CIK string. Tickers go through `resolveTicker`,
 * which already hits the bundled universe first and falls back to SEC.
 */
async function resolveCompanyId(args: { cik?: string; ticker?: string }): Promise<string> {
  if (args.cik && args.cik.trim().length > 0) {
    return padCik(args.cik);
  }
  if (args.ticker && args.ticker.trim().length > 0) {
    const resolved = await resolveTicker(args.ticker);
    return resolved.cik;
  }
  throw new Error('Either cik or ticker must be provided.');
}

function jsonContent<T>(value: T): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    structuredContent: value as Record<string, unknown>,
  };
}

function range(min: number | undefined, max: number | undefined): NumericRange | undefined {
  if (min === undefined && max === undefined) return undefined;
  const out: NumericRange = {};
  if (min !== undefined) out.min = min;
  if (max !== undefined) out.max = max;
  return out;
}

const periodSchema = z
  .enum(['annual', 'quarterly', 'ttm'])
  .optional()
  .describe(
    "Period granularity. Only 'annual' is currently supported; other values return an error.",
  );

const cikSchema = z
  .string()
  .min(1)
  .describe('SEC CIK in any padding (digits-only or zero-padded).');

const tickerSchema = z
  .string()
  .min(1)
  .describe('US ticker symbol, e.g. AAPL.');

const compareMetricsSchema = z
  .array(z.enum(['revenueGrowth', 'operatingMargin', 'netMargin', 'roe', 'debtToEquity']))
  .optional()
  .describe('Subset of metrics to include. Defaults to all five.');

function buildFilingResourceUri(accession: string): string {
  return `${FILING_RESOURCE_PREFIX}${accession}`;
}

function parseFilingAccessionFromUri(uri: string): string | null {
  if (!uri.startsWith(FILING_RESOURCE_PREFIX)) return null;
  const accession = uri.slice(FILING_RESOURCE_PREFIX.length).trim();
  return accession.length > 0 ? accession : null;
}

/**
 * Construct the MCP server with all tools and the filing resource template
 * registered. Returns a fresh instance each call so it can be safely used
 * once-per-request from a serverless function without leaking state.
 */
export function buildMcpServer(): McpServer {
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
  });

  // -------------------------------------------------------------------------
  // get_company
  // -------------------------------------------------------------------------
  server.registerTool(
    'get_company',
    {
      title: 'Get company profile',
      description:
        'Look up an SEC issuer by CIK or ticker. Returns identity, exchange, SIC, fiscal year end, and recent-filing summary.',
      inputSchema: {
        cik: cikSchema.optional(),
        ticker: tickerSchema.optional(),
      },
    },
    async ({ cik, ticker }) => {
      const companyId = await resolveCompanyId({ cik, ticker });
      const overview = await getCompanyOverview(companyId);
      return jsonContent({
        cik: overview.issuerMetadata.cik,
        companyId: overview.issuerMetadata.companyId,
        name: overview.issuerMetadata.name,
        ticker: overview.issuerMetadata.ticker,
        exchange: overview.issuerMetadata.exchange,
        sic: overview.issuerMetadata.sic,
        sicDescription: overview.issuerMetadata.sicDescription,
        stateOfIncorporation: overview.issuerMetadata.stateOfIncorporation,
        fiscalYearEnd: overview.issuerMetadata.fiscalYearEnd,
        identityHistory: overview.identityHistorySummary,
        filingFootprint: overview.filingCountSummary,
        recentFilings: overview.latestFilingsSummary.map((row) => ({
          accession: row.accessionNumber,
          filingDate: row.filingDate,
          form: row.form,
          primaryDocument: row.primaryDocument,
          primaryDocDescription: row.primaryDocDescription,
        })),
      });
    },
  );

  // -------------------------------------------------------------------------
  // list_filings
  // -------------------------------------------------------------------------
  server.registerTool(
    'list_filings',
    {
      title: 'List filings for an issuer',
      description:
        'List recent SEC filings for a CIK, optionally filtered by form type and a "since" date.',
      inputSchema: {
        cik: cikSchema,
        forms: z
          .array(z.string().min(1))
          .optional()
          .describe('Form types to include, e.g. ["10-K", "10-Q"]. Case-insensitive.'),
        since: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('Earliest filingDate to include (YYYY-MM-DD).'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Maximum rows to return. Default 50, max 200.'),
      },
    },
    async ({ cik, forms, since, limit }) => {
      const result = await queryFilings({
        issuer: cik,
        formType: forms,
        dateFrom: since,
      });
      const cap = limit ?? 50;
      return jsonContent({
        issuerCik: result.issuerCik,
        filtersApplied: result.filtersApplied,
        filings: result.filings.slice(0, cap).map((row) => ({
          accession: row.accession,
          filingDate: row.filingDate,
          formType: row.formType,
          primaryDocument: row.primaryDocument,
          primaryDocDescription: row.primaryDocDescription,
          resourceUri: buildFilingResourceUri(row.accession),
        })),
      });
    },
  );

  // -------------------------------------------------------------------------
  // get_filing
  // -------------------------------------------------------------------------
  server.registerTool(
    'get_filing',
    {
      title: 'Get filing detail',
      description:
        'Fetch SEC filing detail (form type, documents, sections, primary URL) for an accession number. Returns metadata only; the full filing body is exposed as a resource at sec://filing/{accession}.',
      inputSchema: {
        accession: z
          .string()
          .min(1)
          .describe('Filing accession number, e.g. 0000320193-23-000106.'),
      },
    },
    async ({ accession }) => {
      const detail = await getFilingDetail(accession);
      return jsonContent({
        accession: detail.accession,
        issuerCik: detail.issuerCik,
        issuerName: detail.issuerName,
        formType: detail.formType,
        filingDate: detail.filingDate,
        acceptanceDateTime: detail.acceptanceDateTime,
        primaryDocument: detail.primaryDocument,
        primaryDocDescription: detail.primaryDocDescription,
        documents: detail.documents,
        sections: detail.sections,
        provenance: detail.provenance,
        resourceUri: buildFilingResourceUri(detail.accession),
      });
    },
  );

  // -------------------------------------------------------------------------
  // get_financials
  // -------------------------------------------------------------------------
  server.registerTool(
    'get_financials',
    {
      title: 'Get annual financials',
      description:
        "Annual income statement, balance sheet, and cash flow rows derived from SEC XBRL companyfacts. Only period='annual' is currently supported.",
      inputSchema: {
        cik: cikSchema,
        period: periodSchema,
        years: z
          .number()
          .int()
          .min(1)
          .max(8)
          .optional()
          .describe('How many recent fiscal years to return. Default 4, max 8.'),
      },
    },
    async ({ cik, period, years }) => {
      if (period && period !== 'annual') {
        throw new Error(
          `period '${period}' is not yet supported by data-dogs MCP; only 'annual' is implemented.`,
        );
      }
      const cikPadded = padCik(cik);
      const sourceUrl = buildCompanyFactsUrl(cikPadded);
      const response = await fetch(sourceUrl, {
        method: 'GET',
        headers: {
          'User-Agent': secUserAgent(),
          Accept: 'application/json',
        },
        next: { revalidate: 300 },
      });
      const fetchedAt = new Date().toISOString();
      if (!response.ok) {
        throw new Error(
          `SEC companyfacts request failed (${response.status}) for CIK ${cikPadded}`,
        );
      }
      const payload = (await response.json()) as CompanyFactsResponse;
      const body = buildFinancialsResponse({
        payload,
        cikPadded,
        sourceUrl,
        fetchedAt,
        generatedAt: new Date().toISOString(),
        maxYears: years ?? 4,
      });
      return jsonContent(body);
    },
  );

  // -------------------------------------------------------------------------
  // screen
  // -------------------------------------------------------------------------
  server.registerTool(
    'screen',
    {
      title: 'Stock screener',
      description:
        'Filter the bundled screener universe by size, growth, margin, leverage, and liquidity ranges. Growth and margin values are decimals (0.10 = 10%). Mirrors GET /api/v1/screener.',
      inputSchema: {
        minMarketCap: z.number().optional(),
        maxMarketCap: z.number().optional(),
        minRevenue: z.number().optional(),
        maxRevenue: z.number().optional(),
        minAssets: z.number().optional(),
        maxAssets: z.number().optional(),
        minRevenueGrowth: z.number().optional(),
        maxRevenueGrowth: z.number().optional(),
        minEarningsGrowth: z.number().optional(),
        maxEarningsGrowth: z.number().optional(),
        minGrossMargin: z.number().optional(),
        maxGrossMargin: z.number().optional(),
        minOperatingMargin: z.number().optional(),
        maxOperatingMargin: z.number().optional(),
        minNetMargin: z.number().optional(),
        maxNetMargin: z.number().optional(),
        minLiabilitiesToEquity: z.number().optional(),
        maxLiabilitiesToEquity: z.number().optional(),
        minLiabilitiesToAssets: z.number().optional(),
        maxLiabilitiesToAssets: z.number().optional(),
        minCurrentRatio: z.number().optional(),
        maxCurrentRatio: z.number().optional(),
        minQuickRatio: z.number().optional(),
        maxQuickRatio: z.number().optional(),
      },
    },
    async (input) => {
      const filters: ScreenerFilters = {
        size: {
          marketCap: range(input.minMarketCap, input.maxMarketCap),
          revenue: range(input.minRevenue, input.maxRevenue),
          assets: range(input.minAssets, input.maxAssets),
        },
        growth: {
          revenueGrowth: range(input.minRevenueGrowth, input.maxRevenueGrowth),
          earningsGrowth: range(input.minEarningsGrowth, input.maxEarningsGrowth),
        },
        margin: {
          grossMargin: range(input.minGrossMargin, input.maxGrossMargin),
          operatingMargin: range(input.minOperatingMargin, input.maxOperatingMargin),
          netMargin: range(input.minNetMargin, input.maxNetMargin),
        },
        leverage: {
          liabilitiesToEquity: range(input.minLiabilitiesToEquity, input.maxLiabilitiesToEquity),
          liabilitiesToAssets: range(input.minLiabilitiesToAssets, input.maxLiabilitiesToAssets),
        },
        liquidity: {
          currentRatio: range(input.minCurrentRatio, input.maxCurrentRatio),
          quickRatio: range(input.minQuickRatio, input.maxQuickRatio),
        },
      };
      const result = filterScreenerRows(SAMPLE_ROWS, filters);
      return jsonContent(result);
    },
  );

  // -------------------------------------------------------------------------
  // get_compensation
  // -------------------------------------------------------------------------
  server.registerTool(
    'get_compensation',
    {
      title: 'Get executive compensation',
      description:
        'Most-recent Summary Compensation Table rows parsed from SEC DEF 14A proxy statements for a CIK.',
      inputSchema: {
        cik: cikSchema,
      },
    },
    async ({ cik }) => {
      const data = await getCompanyCompensation(cik);
      return jsonContent(data);
    },
  );

  // -------------------------------------------------------------------------
  // get_insiders
  // -------------------------------------------------------------------------
  server.registerTool(
    'get_insiders',
    {
      title: 'Get insider activity',
      description: 'Recent Section 16 (Form 3/4/5) insider transactions for a CIK.',
      inputSchema: {
        cik: cikSchema,
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Maximum rows to return. Default 50, max 200.'),
      },
    },
    async ({ cik, limit }) => {
      const data = await getCompanyInsiders(cik, 'all');
      const cap = limit ?? 50;
      return jsonContent({
        ...data,
        rows: data.rows.slice(0, cap),
      });
    },
  );

  // -------------------------------------------------------------------------
  // compare_peers
  // -------------------------------------------------------------------------
  server.registerTool(
    'compare_peers',
    {
      title: 'Compare peers',
      description:
        'Side-by-side headline metrics (revenue growth, margins, ROE, debt/equity) for up to six tickers.',
      inputSchema: {
        tickers: z
          .array(tickerSchema)
          .min(2)
          .max(6)
          .describe('2–6 ticker symbols.'),
        metrics: compareMetricsSchema,
      },
    },
    async ({ tickers, metrics }) => {
      const selectedKeys: MetricKey[] = (metrics ?? METRICS.map((m) => m.key)) as MetricKey[];
      const benchmarks = await Promise.all(tickers.map((t) => buildPeerBenchmark(t)));
      const companies = benchmarks.map((b) => {
        const filtered: Partial<Record<MetricKey, number | null>> = {};
        for (const key of selectedKeys) {
          filtered[key] = b.target.metrics[key];
        }
        return {
          ticker: b.target.ticker,
          cik: b.target.cik,
          name: b.target.name,
          sic: b.target.sic,
          sicDescription: b.target.sicDescription,
          metrics: filtered,
        };
      });
      return jsonContent({
        metrics: selectedKeys,
        companies,
      });
    },
  );

  // -------------------------------------------------------------------------
  // Resource: sec://filing/{accession}
  // -------------------------------------------------------------------------
  server.registerResource(
    'sec_filing',
    new ResourceTemplate('sec://filing/{accession}', {
      list: async () => ({ resources: [] }),
    }),
    {
      title: 'SEC filing',
      description:
        'Filing metadata (form type, primary document, sections, documents, provenance) for the given accession number. Identified by sec://filing/{accession}. Resolves on read; not enumerable.',
      mimeType: 'application/json',
    },
    async (uri, variables): Promise<ReadResourceResult> => {
      const accessionRaw = Array.isArray(variables.accession)
        ? variables.accession[0]
        : variables.accession;
      const accession = parseFilingAccessionFromUri(uri.toString()) ?? accessionRaw ?? '';
      if (!accession) {
        throw new Error(`Invalid filing resource URI: ${uri.toString()}`);
      }
      const detail = await getFilingDetail(accession);
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: 'application/json',
            text: JSON.stringify(detail, null, 2),
          },
        ],
      };
    },
  );

  return server;
}
