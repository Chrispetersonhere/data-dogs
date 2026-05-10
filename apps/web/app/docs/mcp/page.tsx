import { colorTokens, radiusTokens, spacingTokens, typographyTokens } from '@data-dogs/ui';

const MCP_ENDPOINT_URL = 'https://data-dogs-lilac.vercel.app/api/mcp';

const pageStyles = {
  hero: {
    marginBottom: spacingTokens['6'],
  },
  eyebrow: {
    margin: 0,
    fontSize: typographyTokens.fontSize.xs,
    fontWeight: typographyTokens.fontWeight.semibold,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
    color: '#9FB0CF',
  },
  title: {
    margin: `${spacingTokens['2']} 0 0`,
    fontSize: '2rem',
    lineHeight: 1.15,
    color: colorTokens.text.inverse,
  },
  subtitle: {
    margin: `${spacingTokens['3']} 0 0`,
    maxWidth: '72ch',
    fontSize: typographyTokens.fontSize.md,
    lineHeight: typographyTokens.lineHeight.relaxed,
    color: '#D4DDEC',
  },
  sectionTitle: {
    marginTop: spacingTokens['8'],
    marginBottom: spacingTokens['3'],
    fontSize: typographyTokens.fontSize.lg,
    color: colorTokens.text.inverse,
  },
  paragraph: {
    margin: `${spacingTokens['2']} 0`,
    maxWidth: '72ch',
    color: '#D4DDEC',
    lineHeight: typographyTokens.lineHeight.relaxed,
    fontSize: typographyTokens.fontSize.md,
  },
  codeWrap: {
    marginTop: spacingTokens['4'],
    border: `1px solid ${colorTokens.border.strong}`,
    borderRadius: radiusTokens.lg,
    overflow: 'hidden',
  },
  codeHeader: {
    margin: 0,
    padding: `${spacingTokens['2']} ${spacingTokens['3']}`,
    fontSize: typographyTokens.fontSize.xs,
    fontWeight: typographyTokens.fontWeight.semibold,
    letterSpacing: '0.06em',
    textTransform: 'uppercase' as const,
    color: '#9FB0CF',
    borderBottom: `1px solid ${colorTokens.border.strong}`,
    background: '#111F39',
  },
  codeBlock: {
    margin: 0,
    padding: spacingTokens['4'],
    background: '#0A1328',
    color: '#D6E6FF',
    overflowX: 'auto' as const,
    fontSize: typographyTokens.fontSize.sm,
    lineHeight: 1.7,
    fontFamily: typographyTokens.fontFamily.mono,
  },
  inlineCode: {
    fontFamily: typographyTokens.fontFamily.mono,
    fontSize: '0.92em',
    background: '#111F39',
    border: `1px solid ${colorTokens.border.strong}`,
    borderRadius: radiusTokens.sm,
    padding: '1px 6px',
    color: '#D6E6FF',
  },
  table: {
    marginTop: spacingTokens['4'],
    width: '100%',
    borderCollapse: 'collapse' as const,
    border: `1px solid ${colorTokens.border.strong}`,
    borderRadius: radiusTokens.lg,
    overflow: 'hidden',
    fontSize: typographyTokens.fontSize.sm,
    color: '#D4DDEC',
  },
  th: {
    textAlign: 'left' as const,
    padding: `${spacingTokens['2']} ${spacingTokens['3']}`,
    background: '#111F39',
    color: colorTokens.text.inverse,
    fontWeight: typographyTokens.fontWeight.semibold,
    borderBottom: `1px solid ${colorTokens.border.strong}`,
  },
  td: {
    padding: `${spacingTokens['2']} ${spacingTokens['3']}`,
    borderBottom: `1px solid ${colorTokens.border.strong}`,
    verticalAlign: 'top' as const,
  },
  toolName: {
    fontFamily: typographyTokens.fontFamily.mono,
    color: colorTokens.text.inverse,
    whiteSpace: 'nowrap' as const,
  },
  callout: {
    marginTop: spacingTokens['4'],
    padding: spacingTokens['4'],
    border: `1px solid ${colorTokens.border.strong}`,
    borderRadius: radiusTokens.md,
    background: '#12233F',
    color: '#D4DDEC',
    fontSize: typographyTokens.fontSize.sm,
    lineHeight: typographyTokens.lineHeight.relaxed,
  },
};

const claudeDesktopConfig = JSON.stringify(
  {
    mcpServers: {
      'data-dogs': {
        command: 'npx',
        args: ['-y', 'mcp-remote', MCP_ENDPOINT_URL],
      },
    },
  },
  null,
  2,
);

const claudeCodeConfig = `claude mcp add --transport http data-dogs ${MCP_ENDPOINT_URL}`;

const cursorConfig = JSON.stringify(
  {
    mcpServers: {
      'data-dogs': {
        url: MCP_ENDPOINT_URL,
      },
    },
  },
  null,
  2,
);

const inspectorCommand = `npx @modelcontextprotocol/inspector ${MCP_ENDPOINT_URL}`;

type ToolRow = {
  name: string;
  inputs: string;
  example: string;
};

const TOOLS: readonly ToolRow[] = [
  {
    name: 'get_company',
    inputs: 'cik?: string, ticker?: string (one is required)',
    example: '{ "ticker": "AAPL" }',
  },
  {
    name: 'list_filings',
    inputs: 'cik: string, forms?: string[], since?: YYYY-MM-DD, limit?: number',
    example: '{ "cik": "320193", "forms": ["10-K", "10-Q"], "limit": 10 }',
  },
  {
    name: 'get_filing',
    inputs: 'accession: string',
    example: '{ "accession": "0000320193-23-000106" }',
  },
  {
    name: 'get_financials',
    inputs: "cik: string, period?: 'annual'|'quarterly'|'ttm', years?: 1..8",
    example: '{ "cik": "320193", "years": 5 }',
  },
  {
    name: 'screen',
    inputs:
      'min/max for marketCap, revenue, assets, revenueGrowth, earningsGrowth, grossMargin, operatingMargin, netMargin, liabilitiesToEquity, liabilitiesToAssets, currentRatio, quickRatio',
    example: '{ "minRevenueGrowth": 0.1, "minOperatingMargin": 0.2 }',
  },
  {
    name: 'get_compensation',
    inputs: 'cik: string',
    example: '{ "cik": "320193" }',
  },
  {
    name: 'get_insiders',
    inputs: 'cik: string, limit?: number',
    example: '{ "cik": "320193", "limit": 25 }',
  },
  {
    name: 'compare_peers',
    inputs:
      "tickers: string[2..6], metrics?: ('revenueGrowth'|'operatingMargin'|'netMargin'|'roe'|'debtToEquity')[]",
    example: '{ "tickers": ["AAPL", "MSFT", "GOOGL"], "metrics": ["operatingMargin", "netMargin"] }',
  },
];

export default function McpDocsPage() {
  return (
    <section>
      <header style={pageStyles.hero}>
        <p style={pageStyles.eyebrow}>Data Dogs · MCP</p>
        <h1 style={pageStyles.title}>Connect Data Dogs to Claude, Cursor, and other MCP clients.</h1>
        <p style={pageStyles.subtitle}>
          The Model Context Protocol (MCP) is an open standard for letting AI assistants call
          read APIs and read files exposed by external services. Data Dogs ships an MCP server
          at <code style={pageStyles.inlineCode}>{MCP_ENDPOINT_URL}</code> that exposes the
          same SEC-derived read API the website uses, so an MCP client can fetch filings,
          financials, insider activity, and screener results inline in a chat.
        </p>
      </header>

      <h2 style={pageStyles.sectionTitle}>Endpoint</h2>
      <p style={pageStyles.paragraph}>
        The server runs on Vercel as a stateless HTTP MCP transport. There is no auth and no
        rate limit beyond the upstream SEC EDGAR throttle that Data Dogs already enforces.
      </p>
      <div style={pageStyles.codeWrap}>
        <p style={pageStyles.codeHeader}>Endpoint URL</p>
        <pre style={pageStyles.codeBlock}>{MCP_ENDPOINT_URL}</pre>
      </div>
      <div style={pageStyles.callout}>
        <strong>SEC_USER_AGENT.</strong> The deployed server reaches SEC EDGAR with a default
        User-Agent. If you fork and self-host, set the <code style={pageStyles.inlineCode}>SEC_USER_AGENT</code>{' '}
        environment variable to your own contact (e.g.{' '}
        <code style={pageStyles.inlineCode}>YourName/1.0 (you@example.com)</code>) so SEC can
        reach you if your traffic causes problems. This is the only env var the MCP server
        cares about.
      </div>

      <h2 style={pageStyles.sectionTitle}>Claude Desktop</h2>
      <p style={pageStyles.paragraph}>
        Paste the snippet below into your{' '}
        <code style={pageStyles.inlineCode}>claude_desktop_config.json</code> (Settings →
        Developer → Edit Config). Claude Desktop will spawn{' '}
        <code style={pageStyles.inlineCode}>mcp-remote</code> as a local stdio bridge that
        forwards JSON-RPC to the HTTP endpoint.
      </p>
      <div style={pageStyles.codeWrap}>
        <p style={pageStyles.codeHeader}>claude_desktop_config.json</p>
        <pre style={pageStyles.codeBlock}>{claudeDesktopConfig}</pre>
      </div>

      <h2 style={pageStyles.sectionTitle}>Claude Code</h2>
      <p style={pageStyles.paragraph}>
        Register the server with the <code style={pageStyles.inlineCode}>claude mcp add</code>{' '}
        CLI command:
      </p>
      <div style={pageStyles.codeWrap}>
        <p style={pageStyles.codeHeader}>shell</p>
        <pre style={pageStyles.codeBlock}>{claudeCodeConfig}</pre>
      </div>

      <h2 style={pageStyles.sectionTitle}>Cursor</h2>
      <p style={pageStyles.paragraph}>
        Add an entry to your Cursor MCP config (Settings → MCP). Cursor speaks the HTTP
        transport directly.
      </p>
      <div style={pageStyles.codeWrap}>
        <p style={pageStyles.codeHeader}>cursor mcp.json</p>
        <pre style={pageStyles.codeBlock}>{cursorConfig}</pre>
      </div>

      <h2 style={pageStyles.sectionTitle}>Tools</h2>
      <p style={pageStyles.paragraph}>
        Each tool maps 1:1 to an existing <code style={pageStyles.inlineCode}>/api/v1/*</code>{' '}
        helper. There are no LLM calls inside the MCP server — it is a transport over the
        existing read model. Filing bodies are exposed as resources at{' '}
        <code style={pageStyles.inlineCode}>sec://filing/&#123;accession&#125;</code> rather
        than inlined into tool responses.
      </p>
      <table style={pageStyles.table}>
        <thead>
          <tr>
            <th style={pageStyles.th}>Tool</th>
            <th style={pageStyles.th}>Inputs</th>
            <th style={pageStyles.th}>Example arguments</th>
          </tr>
        </thead>
        <tbody>
          {TOOLS.map((tool) => (
            <tr key={tool.name}>
              <td style={pageStyles.td}>
                <code style={pageStyles.toolName}>{tool.name}</code>
              </td>
              <td style={pageStyles.td}>{tool.inputs}</td>
              <td style={pageStyles.td}>
                <code style={pageStyles.inlineCode}>{tool.example}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 style={pageStyles.sectionTitle}>Test the connection</h2>
      <p style={pageStyles.paragraph}>
        Use the official MCP Inspector to poke at the server without wiring it into a chat
        client first:
      </p>
      <div style={pageStyles.codeWrap}>
        <p style={pageStyles.codeHeader}>shell</p>
        <pre style={pageStyles.codeBlock}>{inspectorCommand}</pre>
      </div>
    </section>
  );
}
