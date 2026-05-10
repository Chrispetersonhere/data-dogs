import type { Severity } from '../api/filing-diffs';

export const SEVERITY_LABEL: Record<Severity, string> = {
  none: 'No material change',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export const SEVERITY_FG: Record<Severity, string> = {
  none: '#475467',
  low: '#854D0E',
  medium: '#9A3412',
  high: '#9F1239',
};

export const SEVERITY_BG: Record<Severity, string> = {
  none: '#F3F4F6',
  low: '#FEF9C3',
  medium: '#FFEDD5',
  high: '#FEE2E2',
};

export function severityRank(s: Severity): number {
  return { none: 0, low: 1, medium: 2, high: 3 }[s];
}
