export const SECTION_KEYS = [
  'risk_factors',
  'mdna',
  'legal_proceedings',
  'critical_accounting',
  'business',
  'controls',
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];

export function isSectionKey(value: string): value is SectionKey {
  return (SECTION_KEYS as readonly string[]).includes(value);
}
