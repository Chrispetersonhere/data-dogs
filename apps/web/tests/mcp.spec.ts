/**
 * Boots the `/api/mcp` route handler in-process and exercises the
 * Model Context Protocol surface end-to-end:
 *
 *   1. JSON-RPC `tools/list` → every expected tool is registered.
 *   2. JSON-RPC `tools/call` for `get_company` (CIK 0000320193, AAPL) →
 *      response carries the projected company profile.
 *
 * The SEC submissions fetch is intercepted with a fake `globalThis.fetch`
 * so the test stays fully offline.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { POST } from '../app/api/mcp/route';
import { MCP_TOOL_NAMES } from '../app/api/mcp/helpers';

type JsonRpcResponse = {
  jsonrpc: '2.0';
  id: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
};

const SUBMISSIONS_FIXTURE = {
  cik: '320193',
  name: 'Apple Inc.',
  tickers: ['AAPL'],
  exchanges: ['Nasdaq'],
  sic: '3571',
  sicDescription: 'Electronic Computers',
  stateOfIncorporation: 'CA',
  fiscalYearEnd: '0930',
  formerNames: [],
  filings: {
    recent: {
      accessionNumber: ['0000320193-23-000106', '0000320193-23-000077'],
      filingDate: ['2023-11-03', '2023-08-04'],
      form: ['10-K', '10-Q'],
      primaryDocument: ['aapl-20230930.htm', 'aapl-20230701.htm'],
      primaryDocDescription: ['10-K', '10-Q'],
    },
  },
};

function installFetchMock(): () => void {
  const original = globalThis.fetch;
  const fake: typeof globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('CIK0000320193.json')) {
      return new Response(JSON.stringify(SUBMISSIONS_FIXTURE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return original(input as RequestInfo, init as RequestInit);
  };
  globalThis.fetch = fake;
  return () => {
    globalThis.fetch = original;
  };
}

async function callMcp(body: Record<string, unknown>): Promise<JsonRpcResponse> {
  const request = new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify(body),
  });
  const response = await POST(request);
  assert.equal(response.status, 200, `expected 200, got ${response.status}`);
  const text = await response.text();
  return JSON.parse(text) as JsonRpcResponse;
}

test('GET /api/mcp tools/list registers every documented tool', async () => {
  const payload = await callMcp({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
  assert.ok(payload.result, `tools/list errored: ${JSON.stringify(payload.error)}`);
  const tools = payload.result.tools as Array<{ name: string }>;
  const names = new Set(tools.map((t) => t.name));
  for (const expected of MCP_TOOL_NAMES) {
    assert.ok(names.has(expected), `expected MCP tool "${expected}" to be registered`);
  }
  assert.equal(names.size, MCP_TOOL_NAMES.length, 'no extra tools should be registered');
});

test('GET /api/mcp tools/call get_company returns the AAPL profile shape', async () => {
  const restoreFetch = installFetchMock();
  try {
    const payload = await callMcp({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'get_company',
        arguments: { cik: '0000320193' },
      },
    });
    assert.ok(payload.result, `tools/call errored: ${JSON.stringify(payload.error)}`);
    const result = payload.result as { isError?: boolean; structuredContent?: Record<string, unknown> };
    assert.notEqual(result.isError, true, 'tools/call should not be an error');
    const structured = result.structuredContent;
    assert.ok(structured, 'tools/call should return structuredContent');
    assert.equal(structured.cik, '320193');
    assert.equal(structured.name, 'Apple Inc.');
    assert.equal(structured.ticker, 'AAPL');
    assert.equal(structured.exchange, 'Nasdaq');
    assert.ok(Array.isArray(structured.recentFilings));
  } finally {
    restoreFetch();
  }
});
