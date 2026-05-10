/**
 * Turn a unified-diff string into structured lines for server-rendered HTML.
 *
 * Picked manual rendering over `diff2html` to avoid pulling its CSS bundle
 * for a single page. The output is small enough to render with inline
 * styles.
 */

export type DiffLineKind = 'header' | 'hunk' | 'context' | 'add' | 'remove';

export type DiffLine = {
  kind: DiffLineKind;
  text: string;
};

export function renderUnifiedDiffLines(unified: string): DiffLine[] {
  if (!unified) return [];
  const out: DiffLine[] = [];
  for (const raw of unified.split(/\r?\n/)) {
    if (raw.startsWith('Index:') || raw.startsWith('===') || raw.startsWith('--- ') || raw.startsWith('+++ ')) {
      out.push({ kind: 'header', text: raw });
    } else if (raw.startsWith('@@')) {
      out.push({ kind: 'hunk', text: raw });
    } else if (raw.startsWith('+')) {
      out.push({ kind: 'add', text: raw });
    } else if (raw.startsWith('-')) {
      out.push({ kind: 'remove', text: raw });
    } else {
      out.push({ kind: 'context', text: raw });
    }
  }
  // Trim trailing blank line to avoid an empty <div>.
  while (out.length > 0 && out[out.length - 1].text === '' && out[out.length - 1].kind === 'context') {
    out.pop();
  }
  return out;
}

export function diffSummaryStats(unified: string): { adds: number; removes: number } {
  let adds = 0;
  let removes = 0;
  for (const line of unified.split(/\r?\n/)) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) adds += 1;
    else if (line.startsWith('-')) removes += 1;
  }
  return { adds, removes };
}
