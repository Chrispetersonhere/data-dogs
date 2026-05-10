/**
 * `pnpm filings:daily`
 *
 * Run discover → fetch → parse → diff in sequence. The summarization step
 * is intentionally NOT part of this — that's a separate, interactive
 * Claude-Code workflow (see SUMMARIZE_FILINGS.md).
 *
 * Each phase is its own pnpm script and idempotent on its own, so a partial
 * failure here can be recovered just by rerunning the failed phase.
 */

import { spawn } from 'node:child_process';

const PHASES = [
  ['filings:discover', 'scripts/filings/discover.ts'],
  ['filings:fetch', 'scripts/filings/fetch.ts'],
  ['filings:parse', 'scripts/filings/parse.ts'],
  ['filings:diff', 'scripts/filings/diff.ts'],
] as const;

function runPhase(label: string, scriptPath: string): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', scriptPath],
      { stdio: 'inherit', env: process.env },
    );
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', (err) => {
      console.error(`[daily] ${label} spawn error:`, err);
      resolve(1);
    });
  });
}

async function main(): Promise<void> {
  for (const [label, scriptPath] of PHASES) {
    console.log(`\n[daily] === ${label} ===`);
    const code = await runPhase(label, scriptPath);
    if (code !== 0) {
      console.error(`[daily] phase ${label} exited ${code}; aborting remaining phases`);
      process.exitCode = code;
      return;
    }
  }
  console.log('\n[daily] all phases completed');
}

main().catch((err) => {
  console.error('[daily] fatal:', err);
  process.exitCode = 1;
});
