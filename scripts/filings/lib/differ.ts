/**
 * Unified-diff helper for filing sections.
 *
 * If the prior and new section hashes match, we skip the diff entirely —
 * an unchanged section produces no `filing_diffs` row.
 */

import { createPatch } from 'diff';

import type { SectionKey } from './section-keys.js';

export type SectionDiffInput = {
  sectionKey: SectionKey;
  priorText: string | null;
  newText: string;
  priorHash: string | null;
  newHash: string;
};

export type SectionDiffResult = {
  sectionKey: SectionKey;
  unifiedDiff: string;
  changed: boolean;
};

export function diffSection(input: SectionDiffInput): SectionDiffResult {
  const { sectionKey, priorText, newText, priorHash, newHash } = input;
  if (priorHash !== null && priorHash === newHash) {
    return { sectionKey, unifiedDiff: '', changed: false };
  }
  if (priorText === null) {
    // First-ever filing for this section: still emit a diff (everything is "added"),
    // because the website wants something to render against.
    const patch = createPatch(sectionKey, '', newText, 'no-prior', 'current', { context: 3 });
    return { sectionKey, unifiedDiff: patch, changed: true };
  }
  const patch = createPatch(sectionKey, priorText, newText, 'prior', 'current', { context: 3 });
  return { sectionKey, unifiedDiff: patch, changed: true };
}
