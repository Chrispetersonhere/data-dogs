import type { CSSProperties, JSX } from 'react';

import Link from 'next/link';
import { notFound } from 'next/navigation';

import { listFilingsByTicker } from '../../../../lib/api/filing-diffs';
import { filingDiffsEnabled } from '../../../../lib/filings/feature-flag';
import {
  colorTokens,
  radiusTokens,
  spacingTokens,
  typographyTokens,
} from '../../../../../../packages/ui/src/styles/tokens';

type PageProps = { params: Promise<{ ticker: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { ticker } = await params;
  const upper = ticker.toUpperCase();
  return {
    title: `${upper} 10-K and 10-Q filings · Data Dogs`,
    description: `Recent 10-K and 10-Q filings for ${upper} with section-by-section diffs against the prior comparable filing.`,
    alternates: { canonical: `/filings/by-ticker/${upper}` },
    openGraph: {
      title: `${upper} filing diffs`,
      description: `Section-level changes between ${upper}'s most recent 10-K/10-Q and the prior comparable filing.`,
      url: `/filings/by-ticker/${upper}`,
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

const cellStyle: CSSProperties = {
  fontSize: typographyTokens.fontSize.sm,
  color: colorTokens.text.primary,
  borderBottom: `1px solid ${colorTokens.accent.soft}`,
  padding: spacingTokens['3'],
  textAlign: 'left',
};

const headCellStyle: CSSProperties = {
  ...cellStyle,
  textTransform: 'uppercase',
  letterSpacing: '0.03em',
  fontSize: typographyTokens.fontSize.xs,
  color: colorTokens.text.muted,
};

export default async function FilingsByTickerPage({ params }: PageProps): Promise<JSX.Element> {
  if (!filingDiffsEnabled()) notFound();
  const { ticker } = await params;
  const upper = ticker.toUpperCase();
  const filings = await listFilingsByTicker(upper);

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
            Filing diffs · {upper}
          </p>
          <h1
            style={{
              margin: `${spacingTokens['2']} 0 ${spacingTokens['3']}`,
              fontSize: typographyTokens.fontSize['3xl'],
            }}
          >
            {upper} 10-K and 10-Q filings
          </h1>
          <p style={{ margin: 0, color: colorTokens.text.secondary, maxWidth: '68ch' }}>
            Each filing links to a section-by-section diff against the prior comparable filing.
            Summaries are written separately; rows without one show the raw diff with{' '}
            <em>Summary pending</em> until a summary lands.
          </p>
        </header>

        <section style={cardStyle}>
          {filings.length === 0 ? (
            <p style={{ margin: 0, color: colorTokens.text.muted }}>
              No filings ingested yet for {upper}. Run <code>pnpm filings:daily</code> to populate.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                <thead>
                  <tr>
                    <th style={headCellStyle}>Form</th>
                    <th style={headCellStyle}>Filed</th>
                    <th style={headCellStyle}>Period</th>
                    <th style={headCellStyle}>Accession</th>
                    <th style={headCellStyle}>Status</th>
                    <th style={headCellStyle}>Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {filings.map((f) => (
                    <tr key={f.filingId}>
                      <td style={cellStyle}>{f.formType}</td>
                      <td style={cellStyle}>{f.filedAt ?? '—'}</td>
                      <td style={cellStyle}>{f.periodOfReport ?? '—'}</td>
                      <td
                        style={{
                          ...cellStyle,
                          fontFamily: typographyTokens.fontFamily.mono,
                        }}
                      >
                        {f.accession}
                      </td>
                      <td style={cellStyle}>{f.parseStatus ?? '—'}</td>
                      <td style={cellStyle}>
                        <Link
                          href={`/filings/by-ticker/${upper}/diff/${encodeURIComponent(f.accession)}`}
                        >
                          View diff →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
