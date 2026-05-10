/**
 * POST/GET/DELETE /api/mcp
 *
 * Public Model Context Protocol (MCP) endpoint. Exposes the `/api/v1/*` read
 * API as MCP tools and resources so external MCP clients (Claude Desktop,
 * Claude Code, Cursor) can connect to Data Dogs.
 *
 * Stateless mode
 * --------------
 * `sessionIdGenerator: undefined` configures the transport for stateless
 * operation: each request creates a fresh server + transport, no session
 * management, no in-process state. This is the right shape for Vercel.
 * `enableJsonResponse: true` makes the transport return application/json
 * instead of text/event-stream when there are no notifications to stream,
 * which is always the case for our read-only tool surface.
 *
 * Tool/resource registration lives in `./helpers.ts` so the route module
 * stays a thin wrapper around the SDK transport, in line with this repo's
 * route-segment helper convention.
 */

import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';

import { buildMcpServer } from './helpers';

export const runtime = 'nodejs';

/**
 * Add a CDN-friendly Cache-Control header on idempotent JSON responses. The
 * MCP HTTP transport uses POST for tool calls, so most CDNs will not cache
 * this anyway, but the header is safe and matches the policy requested for
 * idempotent GET-style tool responses.
 */
function withCacheHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  if (response.status === 200) {
    headers.set('Cache-Control', 's-maxage=300, stale-while-revalidate=3600');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const server = buildMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    return withCacheHeaders(response);
  } finally {
    await server.close().catch(() => {
      // Closing the per-request server is best-effort; nothing else owns it.
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleMcpRequest(request);
}

export async function GET(request: Request): Promise<Response> {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return handleMcpRequest(request);
}
