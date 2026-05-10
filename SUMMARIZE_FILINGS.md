# Daily Filing Summarization Workflow

Run this each morning to process pending diffs.

> **Architecture rule.** Nothing in the website or in any scheduled production
> job calls an LLM. Summaries are written by Claude Code (or by you, by hand)
> in an interactive terminal session. The website is read-only against the
> `diff_summaries` table.

## Steps

1. Run `pnpm filings:daily` to ingest overnight filings (discover → fetch →
   parse → diff). No LLM is involved.
2. Open Claude Code in this repo: `claude`.
3. Tell Claude:
   > Run the daily filing summarization workflow per `SUMMARIZE_FILINGS.md`.
4. Claude will:
   1. Run `pnpm filings:pending-summaries` and read the output.
   2. For each pending diff in the output, analyze it and identify **material
      changes**.
      - **Material**: new or removed risks, changed litigation disclosures,
        modified guidance, accounting-policy changes, going-concern language,
        segment-tone shifts.
      - **Not material**: boilerplate, reordering, formatting, whitespace,
        cosmetic rewrites that don't shift meaning.
   3. For each diff, call:
      ```
      pnpm filings:write-summary -- --diff-id=<id>
      ```
      and pipe in JSON of shape:
      ```json
      {
        "summary": "one sentence, plain English",
        "severity": "none|low|medium|high",
        "changes": [
          {
            "type": "added|removed|modified",
            "topic": "...",
            "before": "...",
            "after": "...",
            "why_it_matters": "..."
          }
        ]
      }
      ```
   4. **Skip any diff over 40,000 characters.** Don't try to summarize giant
      diffs in one go — record them as needing manual review:
      ```
      pnpm filings:write-summary -- --diff-id=<id> \
        --summary="Manual review required: diff exceeds 40k characters" \
        --severity=none \
        --changes-json='[{"type":"manual_review_required","note":"diff too large for single-pass summarization"}]'
      ```
5. Verify the recent-diffs feed at `/filings/recent-diffs` looks right
   (`FILING_DIFFS_ENABLED=true pnpm --filter web dev`, then visit
   <http://localhost:3000/filings/recent-diffs>).

## Why it's structured this way

- **No API key on disk.** The summarizer is whoever runs the CLI. If that's
  Claude Code, you're using your existing Max-plan session — no
  `ANTHROPIC_API_KEY` needs to live anywhere.
- **One command, walk away.** `pnpm filings:daily` is the only thing that
  runs unattended. Summarization is gated on a human (or human-supervised
  agent) being at the keyboard, so a bug in the summarizer can't run amok.
- **Idempotent.** Re-running any phase is safe. `write-summary` upserts on
  `diff_id`, so re-running with corrected content is the right move when
  you spot a mistake.

## Adding more tickers

Edit `packages/db/seeds/tracked_companies.sql` and re-run the seed (or
`INSERT … ON CONFLICT DO NOTHING` directly), then run
`pnpm filings:daily`. CIKs and company names are resolved automatically.

## When the diff is empty

If `pnpm filings:pending-summaries` reports 0 rows, you have two
healthy states: either nothing changed in any tracked filing's tracked
sections (good — section hashes match), or no new 10-K/10-Q has landed
since the last run. Move on.
