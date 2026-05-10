/**
 * Single source of truth for the filing-diff feature flag.
 *
 * Default: OFF. The website renders the diff routes only when the env var
 * is explicitly set to the string "true". Anything else (unset, "false",
 * "0", "yes") leaves the routes returning 404.
 */

export function filingDiffsEnabled(): boolean {
  return process.env.FILING_DIFFS_ENABLED === 'true';
}
