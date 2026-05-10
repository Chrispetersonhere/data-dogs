/**
 * Section extraction for 10-K / 10-Q HTML.
 *
 * Strategy: render the document to plain text, normalize whitespace, then
 * scan line-by-line for canonical "Item N." headers. Real 10-Ks include a
 * Table of Contents at the top whose entries match the same patterns, so we
 * keep the LAST occurrence of each marker — the body content always comes
 * after the TOC.
 *
 * Each section runs from its marker to whichever comes first: the next
 * tracked-marker line, OR a generic "Item N." line that doesn't match any of
 * our keys (catches Item 2, Item 4, etc.). Section text is hashed so the
 * differ can short-circuit when nothing changed.
 */

import { createHash } from 'node:crypto';

import * as cheerio from 'cheerio';

import { SECTION_KEYS, type SectionKey } from './section-keys.js';

export type ExtractedSection = {
  key: SectionKey;
  headingText: string;
  text: string;
  hash: string;
  charCount: number;
};

const SECTION_PATTERNS: ReadonlyArray<{ key: SectionKey; pattern: RegExp }> = [
  { key: 'risk_factors', pattern: /^\s*item\s*1a\b[.\s:]*risk\s*factors\b/i },
  { key: 'business', pattern: /^\s*item\s*1\b[.\s:]*business\b/i },
  { key: 'legal_proceedings', pattern: /^\s*item\s*3\b[.\s:]*legal\s*proceedings\b/i },
  {
    key: 'mdna',
    pattern: /^\s*item\s*[27]\b[.\s:]*management['’]s\s*discussion\s*(?:and|&|amp;)\s*analysis\b/i,
  },
  {
    key: 'critical_accounting',
    pattern: /^\s*item\s*7\b[.\s:]*[a-z]?\b[.\s:]*critical\s*accounting/i,
  },
  { key: 'controls', pattern: /^\s*item\s*9a\b[.\s:]*controls\s*and\s*procedures\b/i },
];

const GENERIC_ITEM_HEADER = /^\s*item\s+\d+[a-z]?\b[.\s:]*\S/i;

function normalizeLine(input: string): string {
  return input.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}

function htmlToLines(html: string): string[] {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  // Force block-level newlines so item headers land on their own line.
  $('br').replaceWith('\n');
  $('p, div, h1, h2, h3, h4, h5, h6, li, tr, table, section, article').each((_, el) => {
    $(el).append('\n');
  });
  const text = $('body').text() || $.root().text();
  return text
    .split(/\n+/)
    .map(normalizeLine)
    .filter((line) => line.length > 0);
}

function hashText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

type Marker = { lineIdx: number; key: SectionKey; heading: string };

function findMarkers(lines: string[]): Marker[] {
  const all: Marker[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const { key, pattern } of SECTION_PATTERNS) {
      if (pattern.test(line)) {
        all.push({ lineIdx: i, key, heading: line });
        break;
      }
    }
  }
  // Keep the last-seen marker per key; the TOC at the top usually matches
  // first, the body match wins.
  const lastByKey = new Map<SectionKey, Marker>();
  for (const m of all) lastByKey.set(m.key, m);
  return [...lastByKey.values()].sort((a, b) => a.lineIdx - b.lineIdx);
}

function sectionEnd(lines: string[], startIdx: number, sortedMarkers: Marker[]): number {
  const trackedLineIdxs = new Set(sortedMarkers.map((m) => m.lineIdx));
  const nextTrackedMarker = sortedMarkers.find((m) => m.lineIdx > startIdx);
  let end = nextTrackedMarker ? nextTrackedMarker.lineIdx : lines.length;
  for (let j = startIdx + 1; j < end; j++) {
    if (GENERIC_ITEM_HEADER.test(lines[j]) && !trackedLineIdxs.has(j)) {
      end = j;
      break;
    }
  }
  return end;
}

export function extractSectionsFromHtml(html: string): ExtractedSection[] {
  const lines = htmlToLines(html);
  const markers = findMarkers(lines);
  const sections: ExtractedSection[] = [];
  for (const marker of markers) {
    const end = sectionEnd(lines, marker.lineIdx, markers);
    const body = lines.slice(marker.lineIdx + 1, end).join('\n').trim();
    if (body.length === 0) continue;
    sections.push({
      key: marker.key,
      headingText: marker.heading,
      text: body,
      hash: hashText(body),
      charCount: body.length,
    });
  }
  // Stable order matches schema enum order for predictable diff output.
  const keyOrder = new Map<SectionKey, number>();
  SECTION_KEYS.forEach((k, i) => keyOrder.set(k, i));
  sections.sort((a, b) => (keyOrder.get(a.key) ?? 99) - (keyOrder.get(b.key) ?? 99));
  return sections;
}

export function hashSectionText(text: string): string {
  return hashText(text);
}
