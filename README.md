# Data Dogs

Monorepo for building a SEC-native financial data platform, with active implementation underway.

## Current State
Implemented baseline project scaffolding and initial product code:
- **Monorepo + build orchestration:** pnpm workspace + Turbo task graph.
- **Web app shell:** Next.js app in `apps/web`.
- **Shared UI package:** reusable primitives in `packages/ui`.
- **DB package skeleton:** SQL schema/migration scaffolding in `packages/db`.
- **SEC ingest service foundation:** Python SEC client with throttling/retry/timeout behavior and unit tests in `services/ingest-sec`.
- **CI baseline:** lint, typecheck, JS tests, and Python service tests.

## Run Locally
### Prerequisites
- Node.js 20+
- pnpm 10+
- Python 3.12+ (for Python service tests)

### Install dependencies
```bash
pnpm install
```

### Start the web app
```bash
pnpm --filter web dev
```

### Windows PowerShell quickstart (recommended)
Use `python -m pytest` and complete install before running JS checks:

```powershell
Set-Location C:\dev\data-dogs  # prefer C:\dev over Documents/OneDrive-managed paths
pnpm config set store-dir "$env:LOCALAPPDATA\pnpm\store\v10"
pnpm install --force --node-linker=hoisted --no-frozen-lockfile

pnpm lint
pnpm typecheck
pnpm --filter web test
pnpm --filter web build

python -m pip install -r services/ingest-sec/requirements.txt
python -m pytest services/ingest-sec/tests -q
```

If install fails with `EACCES` or broken symlink targets in `node_modules`, run:

```powershell
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
Get-Process pnpm -ErrorAction SilentlyContinue | Stop-Process -Force
icacls . /grant "$($env:USERDOMAIN)\$($env:USERNAME):(OI)(CI)F" /T
attrib -R .\* /S /D
cmd /c rmdir /s /q node_modules
cmd /c rmdir /s /q packages\db\node_modules
cmd /c rmdir /s /q packages\ui\node_modules
cmd /c rmdir /s /q apps\web\node_modules
pnpm store prune
pnpm install --force --node-linker=hoisted --no-frozen-lockfile
```

If you see any of these after a failed install:
- `'turbo' is not recognized as an internal or external command`
- `'next' is not recognized as an internal or external command`
- `'tsx' is not recognized as an internal or external command`

that means workspace dependencies were not installed successfully yet. Do **not** debug lint/typecheck/build/test first—complete the reset + reinstall flow above, then rerun commands.

For full fallback (including fresh clone to `C:\dev\data-dogs-clean`), see `docs/operations/local-dev.md`.


### Optional local infra
A Docker Compose setup is available under `infra/docker/docker-compose.yml` for local Postgres/Redis/MinIO and service wiring.

## Validation Commands
### Monorepo checks
```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

### Python ingest-sec tests
```bash
python -m pip install -r services/ingest-sec/requirements.txt
PYTHONPATH=services/ingest-sec python -m pytest services/ingest-sec/tests -q
```

## Daily filing-diff workflow

Section-level diffing of 10-K / 10-Q filings runs as four idempotent CLI
phases. The website is read-only against the resulting Postgres tables.
**No production code path calls an LLM** — summarization is performed by
an interactive Claude Code session you launch yourself (see
[`SUMMARIZE_FILINGS.md`](./SUMMARIZE_FILINGS.md)).

### Required env vars

```bash
export DATABASE_URL="postgres://user:pass@localhost:5432/datadogs"
export SEC_USER_AGENT="Data Dogs Filing Diff <you@example.com>"  # SEC requires a real contact
export FILING_DIFFS_ENABLED=true                                 # turns the website routes on
```

### One-shot daily ingestion

```bash
pnpm filings:daily
```

Equivalent to `discover → fetch → parse → diff` run in sequence. Each
phase is also exposed as its own script (`pnpm filings:discover`,
`pnpm filings:fetch`, `pnpm filings:parse`, `pnpm filings:diff`) so
partial failures are recoverable by rerunning the failed phase only.

### Morning summarization (manual, no API key)

After ingestion, summaries are written from an interactive terminal:

```bash
pnpm filings:pending-summaries          # list diffs without summaries
pnpm filings:write-summary -- --diff-id=<id>   # accepts JSON via flags or stdin
```

Recommended workflow: launch Claude Code in this repo and ask it to "run
the daily filing summarization workflow per `SUMMARIZE_FILINGS.md`."

### Adding tickers

Edit `packages/db/seeds/tracked_companies.sql`, re-run the seed (or `INSERT
… ON CONFLICT DO NOTHING` directly), and run `pnpm filings:daily`. CIKs
and company names are resolved automatically from SEC's authoritative
`company_tickers.json`.

### Routes (gated on `FILING_DIFFS_ENABLED=true`)

- `GET /filings/by-ticker/[ticker]` — recent 10-K/10-Q list for a ticker.
- `GET /filings/by-ticker/[ticker]/diff/[accession]` — section-by-section diff view.
- `GET /filings/recent-diffs?severity=&limit=&cursor=` — cross-issuer feed.

API surface mirrors these under `/api/v1/filings/...`. All endpoints are
read-only and 404 when the feature flag is off.

## Documentation
- `docs/operations/local-dev.md` — local dev + infrastructure notes.
- `docs/operations/sec-client.md` — SEC client behavior and troubleshooting.
- `docs/roadmap/90-day-roadmap.md` — phased plan.
- [`SUMMARIZE_FILINGS.md`](./SUMMARIZE_FILINGS.md) — daily filing-diff
  summarization runbook.
