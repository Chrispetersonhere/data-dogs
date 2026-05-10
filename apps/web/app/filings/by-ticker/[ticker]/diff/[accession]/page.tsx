import type { CSSProperties, JSX } from 'react';

import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  getFilingDiffBundle,
  type FilingDiffRecord,
  type Severity,
} from '../../../../../../lib/api/filing-diffs';
import { filingDiffsEnabled } from '../../../../../../lib/filings/feature-flag';
import { diffSummaryStats, renderUnifiedDiffLines } from '../../../../../../lib/filings/diff-render';
import {
  SEVERITY_BG,
  SEVERITY_FG,
  SEVERITY_LABEL,
} from '../../../../../../lib/filings/severity-style';
import {
  colorTokens,
  radiusTokens,
  spacingTokens,
  typographyTokens,
} from '../../../../../../../../packages/ui/src/styles/tokens';

type PageProps = {
  params: Promise<{ ticker: string; accession: string }>;
};

const SECTION_DISPLAY: Record<string, string> = {
  risk_factors: 'Risk Factors',
  mdna: "Management's Discussion & Analysis",
  legal_proceedings: 'Legal Proceedings',
  critical_accounting: 'Critical Accounting',
  business: 'Business',
  controls: 'Controls and Procedures',
};

function pickHighestSeverity(diffs: FilingDiffRecord[]): Severity {
  const order: Severity[] = ['none', 'low', 'medium', 'high'];
  let best: Severity = 'none';
  for (const d of diffs) {
    if (!d.summary) continue;
    if (order.indexOf(d.summary.severity) > order.indexOf(best)) {
      best = d.summary.severity;
    }
  }
  return best;
}

export async function generateMetadata({ params }: PageProps) {
  const { ticker, accession } = await params;
  if (!filingDiffsEnabled()) {
    return { title: 'Not found' };
  }
  const decoded = decodeURIComponent(accession);
  const bundle = await getFilingDiffBundle(ticker, decoded).catch(() => null);
  if (!bundle) {
    return { title: 'Filing diff · Data Dogs' };
  }
  const sev = pickHighestSeverity(bundle.diffs);
  const sevTag = sev === 'none' ? '' : ` [${SEVERITY_LABEL[sev]}]`;
  const upper = ticker.toUpperCase();
  return {
    title: `${upper} ${bundle.filing.formType} ${bundle.filing.filedAt ?? ''} diff${sevTag} · Data Dogs`,
    description: `Section-level diff between ${upper}'s ${bundle.filing.formType} (filed ${bundle.filing.filedAt ?? 'recently'}) and the prior comparable filing.`,
    alternates: {
      canonical: `/filings/by-ticker/${upper}/diff/${encodeURIComponent(bundle.filing.accession)}`,
    },
    openGraph: {
      title: `${upper} ${bundle.filing.formType} diff${sevTag}`,
      description: `Material changes from prior ${bundle.filing.formType} filing for ${upper}.`,
      url: `/filings/by-ticker/${upper}/diff/${encodeURIComponent(bundle.filing.accession)}`,
      type: 'article',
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

function severityBadge(severity: Severity): JSX.Element {
  return (
    <span
      style={{
        background: SEVERITY_BG[severity],
        color: SEVERITY_FG[severity],
        borderRadius: '999px',
        padding: `${spacingTokens['1']} ${spacingTokens['3']}`,
        fontSize: typographyTokens.fontSize.xs,
        fontWeight: 600,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
      }}
    >
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

function renderDiff(diff: string): JSX.Element {
  const lines = renderUnifiedDiffLines(diff);
  return (
    <pre
      style={{
        margin: 0,
        fontFamily: typographyTokens.fontFamily.mono,
        fontSize: typographyTokens.fontSize.xs,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      }}
    >
      {lines.map((line, i) => {
        let bg: string = 'transparent';
        let color: string = colorTokens.text.primary;
        if (line.kind === 'add') {
          bg = '#DCFCE7';
          color = '#14532D';
        } else if (line.kind === 'remove') {
          bg = '#FEE2E2';
          color = '#7F1D1D';
        } else if (line.kind === 'hunk') {
          bg = colorTokens.accent.soft;
          color = colorTokens.text.muted;
        } else if (line.kind === 'header') {
          color = colorTokens.text.muted;
        }
        return (
          <span key={i} style={{ display: 'block', background: bg, color, padding: '0 4px' }}>
            {line.text || ' '}
          </span>
        );
      })}
    </pre>
  );
}

export default async function FilingDiffPage({ params }: PageProps): Promise<JSX.Element> {
  if (!filingDiffsEnabled()) notFound();
  const { ticker, accession } = await params;
  const upper = ticker.toUpperCase();
  const decoded = decodeURIComponent(accession);
  const bundle = await getFilingDiffBundle(upper, decoded);
  if (!bundle) notFound();

  const overallSeverity = pickHighestSeverity(bundle.diffs);
  const summarized = bundle.diffs.filter((d) => d.summary !== null);
  const pending = bundle.diffs.length - summarized.length;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `${upper} ${bundle.filing.formType} filing diff`,
    datePublished: bundle.filing.filedAt ?? undefined,
    author: { '@type': 'Organization', name: 'Data Dogs' },
    about: {
      '@type': 'Corporation',
      name: upper,
      identifier: bundle.filing.cik ?? undefined,
    },
  };

  return (
    <main style={shellStyle}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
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
            <Link href={`/filings/by-ticker/${upper}`}>← {upper} filings</Link>
          </p>
          <h1
            style={{
              margin: `${spacingTokens['2']} 0 ${spacingTokens['3']}`,
              fontSize: typographyTokens.fontSize['3xl'],
            }}
          >
            {upper} {bundle.filing.formType}{' '}
            <span style={{ color: colorTokens.text.muted, fontWeight: 400 }}>
              · filed {bundle.filing.filedAt ?? '—'}
            </span>
          </h1>
          <p style={{ margin: 0, color: colorTokens.text.secondary }}>
            Accession{' '}
            <code style={{ fontFamily: typographyTokens.fontFamily.mono }}>
              {bundle.filing.accession}
            </code>
            {bundle.filing.primaryDocUrl ? (
              <>
                {' · '}
                <a href={bundle.filing.primaryDocUrl} target="_blank" rel="noreferrer">
                  Primary document
                </a>
              </>
            ) : null}
          </p>
        </header>

        <section style={cardStyle}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: spacingTokens['3'],
              marginBottom: spacingTokens['3'],
            }}
          >
            <h2 style={{ margin: 0 }}>Summary</h2>
            {severityBadge(overallSeverity)}
          </div>
          {summarized.length === 0 ? (
            <p style={{ margin: 0, color: colorTokens.text.muted }}>
              <strong>Summary pending.</strong> No `diff_summaries` row exists for any section in this
              filing yet. The raw diff is shown below; once a summary lands, it&apos;ll appear here.
            </p>
          ) : (
            <ul
              style={{
                margin: 0,
                paddingLeft: '18px',
                display: 'grid',
                gap: spacingTokens['2'],
              }}
            >
              {summarized.map((d) => (
                <li key={d.diffId}>
                  <strong>{SECTION_DISPLAY[d.sectionKey] ?? d.sectionKey}</strong>:{' '}
                  {d.summary?.summary}{' '}
                  <span style={{ color: colorTokens.text.muted }}>
                    ({SEVERITY_LABEL[d.summary!.severity]})
                  </span>
                </li>
              ))}
            </ul>
          )}
          {pending > 0 ? (
            <p
              style={{
                marginTop: spacingTokens['3'],
                color: colorTokens.text.muted,
                fontSize: typographyTokens.fontSize.sm,
              }}
            >
              {pending} section diff{pending === 1 ? '' : 's'} still pending a summary.
            </p>
          ) : null}
        </section>

        {bundle.diffs.length === 0 ? (
          <section style={cardStyle}>
            <p style={{ margin: 0, color: colorTokens.text.muted }}>
              No tracked-section diffs exist for this filing. Either nothing changed in the tracked
              sections (Risk Factors, MD&A, Legal Proceedings, Critical Accounting, Business,
              Controls), or this is the first comparable filing seen for this ticker and the diff
              job hasn&apos;t run yet.
            </p>
          </section>
        ) : (
          bundle.diffs.map((d) => {
            const stats = diffSummaryStats(d.rawDiffUnified);
            return (
              <details key={d.diffId} style={cardStyle}>
                <summary
                  style={{
                    cursor: 'pointer',
                    fontSize: typographyTokens.fontSize.lg,
                    fontWeight: 600,
                  }}
                >
                  {SECTION_DISPLAY[d.sectionKey] ?? d.sectionKey}{' '}
                  <span
                    style={{
                      marginLeft: spacingTokens['3'],
                      fontSize: typographyTokens.fontSize.xs,
                      color: colorTokens.text.muted,
                      fontWeight: 400,
                    }}
                  >
                    +{stats.adds} −{stats.removes}{' '}
                    {d.priorAccession ? (
                      <>
                        · prior {d.priorAccession} ({d.priorFiledAt ?? '—'})
                      </>
                    ) : (
                      <>· no prior comparable filing</>
                    )}
                  </span>
                </summary>
                {d.summary ? (
                  <div
                    style={{
                      marginTop: spacingTokens['3'],
                      padding: spacingTokens['3'],
                      background: SEVERITY_BG[d.summary.severity],
                      color: SEVERITY_FG[d.summary.severity],
                      borderRadius: radiusTokens.lg,
                    }}
                  >
                    <strong>{SEVERITY_LABEL[d.summary.severity]}</strong> — {d.summary.summary}
                  </div>
                ) : (
                  <p
                    style={{
                      margin: `${spacingTokens['3']} 0`,
                      color: colorTokens.text.muted,
                      fontStyle: 'italic',
                    }}
                  >
                    Summary pending.
                  </p>
                )}
                <div style={{ marginTop: spacingTokens['3'] }}>{renderDiff(d.rawDiffUnified)}</div>
              </details>
            );
          })
        )}
      </section>
    </main>
  );
}
