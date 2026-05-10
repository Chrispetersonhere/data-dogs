import type { CSSProperties, JSX } from 'react';

import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  listRecentDiffs,
  parseRecentDiffsQuery,
  type Severity,
} from '../../../lib/api/filing-diffs';
import { filingDiffsEnabled } from '../../../lib/filings/feature-flag';
import {
  SEVERITY_BG,
  SEVERITY_FG,
  SEVERITY_LABEL,
} from '../../../lib/filings/severity-style';
import {
  colorTokens,
  radiusTokens,
  spacingTokens,
  typographyTokens,
} from '../../../../../packages/ui/src/styles/tokens';

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata() {
  return {
    title: 'Recent filing diff summaries · Data Dogs',
    description:
      'Latest section-level changes between the most recent 10-K/10-Q filings and the prior comparable filings, summarized by severity.',
    alternates: { canonical: '/filings/recent-diffs' },
    openGraph: {
      title: 'Recent filing diff summaries',
      description:
        'Material changes detected across recent SEC filings, sorted by recency, filterable by severity.',
      url: '/filings/recent-diffs',
      type: 'website',
    },
  };
}

const shellStyle: CSSProperties = {
  minHeight: '100vh',
  background: colorTokens.surface.page,
  color: colorTokens.text.primary,
  fontFamily: typographyTokens.fontFamily.sans,
  padding: spacingTokens['5'],
};

const cardStyle: CSSProperties = {
  border: `1px solid ${colorTokens.border.subtle}`,
  borderRadius: radiusTokens.lg,
  background: colorTokens.surface.card,
  padding: spacingTokens['4'],
};

function firstValue(value: string | string[] | undefined): string {
  if (!value) return '';
  return Array.isArray(value) ? value[0] ?? '' : value;
}

const SEVERITIES: Severity[] = ['none', 'low', 'medium', 'high'];

export default async function RecentDiffsPage({ searchParams }: PageProps): Promise<JSX.Element> {
  if (!filingDiffsEnabled()) notFound();
  const resolved = (await searchParams) ?? {};
  const sp = new URLSearchParams();
  const sev = firstValue(resolved.severity);
  if (sev) sp.set('severity', sev);
  const limit = firstValue(resolved.limit);
  if (limit) sp.set('limit', limit);
  const cursor = firstValue(resolved.cursor);
  if (cursor) sp.set('cursor', cursor);

  let q;
  try {
    q = parseRecentDiffsQuery(sp);
  } catch (err) {
    return (
      <main style={shellStyle}>
        <section style={cardStyle}>
          <h1>Invalid filter</h1>
          <p>{err instanceof Error ? err.message : String(err)}</p>
          <p>
            <Link href="/filings/recent-diffs">Reset</Link>
          </p>
        </section>
      </main>
    );
  }

  const result = await listRecentDiffs(q);

  return (
    <main style={shellStyle}>
      <section
        style={{ maxWidth: '1180px', margin: '0 auto', display: 'grid', gap: spacingTokens['4'] }}
      >
        <header style={cardStyle}>
          <p
            style={{
              margin: 0,
              color: colorTokens.text.muted,
              fontSize: typographyTokens.fontSize.sm,
            }}
          >
            Filing diffs · feed
          </p>
          <h1
            style={{
              margin: `${spacingTokens['2']} 0 ${spacingTokens['3']}`,
              fontSize: typographyTokens.fontSize['3xl'],
            }}
          >
            Recent filing diff summaries
          </h1>
          <p style={{ margin: 0, color: colorTokens.text.secondary, maxWidth: '68ch' }}>
            Sorted by when each summary was written. Filter by severity to focus on material
            changes only.
          </p>
        </header>

        <section style={cardStyle}>
          <nav style={{ display: 'flex', gap: spacingTokens['3'], flexWrap: 'wrap' }}>
            <Link
              href="/filings/recent-diffs"
              style={{
                padding: `${spacingTokens['2']} ${spacingTokens['3']}`,
                borderRadius: radiusTokens.lg,
                border: `1px solid ${colorTokens.border.subtle}`,
                background: q.severity === undefined ? colorTokens.accent.soft : 'transparent',
                color: colorTokens.text.primary,
              }}
            >
              All
            </Link>
            {SEVERITIES.map((s) => (
              <Link
                key={s}
                href={`/filings/recent-diffs?severity=${s}`}
                style={{
                  padding: `${spacingTokens['2']} ${spacingTokens['3']}`,
                  borderRadius: radiusTokens.lg,
                  border: `1px solid ${colorTokens.border.subtle}`,
                  background: q.severity === s ? SEVERITY_BG[s] : 'transparent',
                  color: q.severity === s ? SEVERITY_FG[s] : colorTokens.text.primary,
                }}
              >
                {SEVERITY_LABEL[s]}
              </Link>
            ))}
          </nav>
        </section>

        <section style={cardStyle}>
          {result.rows.length === 0 ? (
            <p style={{ margin: 0, color: colorTokens.text.muted }}>
              No diff summaries to show
              {q.severity ? ` at severity ${q.severity}` : ''}. Run{' '}
              <code>pnpm filings:pending-summaries</code> from the project root to see what&apos;s still
              waiting.
            </p>
          ) : (
            <div
              style={{
                display: 'grid',
                gap: spacingTokens['3'],
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              }}
            >
              {result.rows.map((row) => (
                <article
                  key={row.diffId}
                  style={{
                    border: `1px solid ${colorTokens.border.subtle}`,
                    borderRadius: radiusTokens.lg,
                    padding: spacingTokens['3'],
                    background: colorTokens.surface.elevated,
                  }}
                >
                  <header
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: spacingTokens['2'],
                      marginBottom: spacingTokens['2'],
                    }}
                  >
                    <span
                      style={{
                        background: SEVERITY_BG[row.severity],
                        color: SEVERITY_FG[row.severity],
                        borderRadius: '999px',
                        padding: `${spacingTokens['1']} ${spacingTokens['3']}`,
                        fontSize: typographyTokens.fontSize.xs,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                      }}
                    >
                      {SEVERITY_LABEL[row.severity]}
                    </span>
                    <strong>{row.ticker ?? 'UNKNOWN'}</strong>
                    <span
                      style={{
                        color: colorTokens.text.muted,
                        fontSize: typographyTokens.fontSize.xs,
                      }}
                    >
                      {row.formType} · filed {row.filedAt ?? '—'}
                    </span>
                  </header>
                  <p style={{ margin: `0 0 ${spacingTokens['2']} 0` }}>{row.summary}</p>
                  <p
                    style={{
                      margin: 0,
                      color: colorTokens.text.muted,
                      fontSize: typographyTokens.fontSize.xs,
                    }}
                  >
                    Section: {row.sectionKey} · Written {row.writtenAt}
                  </p>
                  <p
                    style={{
                      margin: `${spacingTokens['2']} 0 0 0`,
                      fontSize: typographyTokens.fontSize.sm,
                    }}
                  >
                    <Link
                      href={`/filings/by-ticker/${row.ticker}/diff/${encodeURIComponent(row.accession)}`}
                    >
                      Open diff →
                    </Link>
                  </p>
                </article>
              ))}
            </div>
          )}
          {result.nextCursor ? (
            <p style={{ marginTop: spacingTokens['4'] }}>
              <Link
                href={`/filings/recent-diffs?${q.severity ? `severity=${q.severity}&` : ''}cursor=${encodeURIComponent(result.nextCursor)}`}
              >
                Older summaries →
              </Link>
            </p>
          ) : null}
        </section>
      </section>
    </main>
  );
}
