-- Migration 002_filing_diffs.sql
-- Keep in sync with packages/db/schema/014_filing_diffs.sql.

BEGIN;

ALTER TABLE filing
  ADD COLUMN IF NOT EXISTS cik TEXT,
  ADD COLUMN IF NOT EXISTS ticker TEXT,
  ADD COLUMN IF NOT EXISTS primary_doc_url TEXT,
  ADD COLUMN IF NOT EXISTS raw_html_path TEXT,
  ADD COLUMN IF NOT EXISTS ingested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS parse_status TEXT
    CHECK (parse_status IN ('pending', 'parsed', 'failed', 'skipped'));

CREATE INDEX IF NOT EXISTS idx_filing_ticker_filing_date
  ON filing(ticker, filing_date DESC);
CREATE INDEX IF NOT EXISTS idx_filing_cik
  ON filing(cik);
CREATE INDEX IF NOT EXISTS idx_filing_parse_status
  ON filing(parse_status) WHERE parse_status IS NOT NULL;

CREATE TABLE IF NOT EXISTS filing_sections (
  id BIGSERIAL PRIMARY KEY,
  filing_id BIGINT NOT NULL REFERENCES filing(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL CHECK (section_key IN (
    'risk_factors',
    'mdna',
    'legal_proceedings',
    'critical_accounting',
    'business',
    'controls'
  )),
  heading_text TEXT,
  section_text TEXT NOT NULL,
  section_hash TEXT NOT NULL,
  char_count INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (filing_id, section_key)
);

CREATE INDEX IF NOT EXISTS idx_filing_sections_filing_id
  ON filing_sections(filing_id);
CREATE INDEX IF NOT EXISTS idx_filing_sections_hash
  ON filing_sections(section_hash);

CREATE TABLE IF NOT EXISTS filing_diffs (
  id BIGSERIAL PRIMARY KEY,
  new_filing_id BIGINT NOT NULL REFERENCES filing(id) ON DELETE CASCADE,
  prior_filing_id BIGINT REFERENCES filing(id) ON DELETE SET NULL,
  section_key TEXT NOT NULL CHECK (section_key IN (
    'risk_factors',
    'mdna',
    'legal_proceedings',
    'critical_accounting',
    'business',
    'controls'
  )),
  raw_diff_unified TEXT NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (new_filing_id, prior_filing_id, section_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_filing_diffs_new_section_no_prior
  ON filing_diffs (new_filing_id, section_key)
  WHERE prior_filing_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_filing_diffs_generated_at
  ON filing_diffs(generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_filing_diffs_new_filing_id
  ON filing_diffs(new_filing_id);

CREATE TABLE IF NOT EXISTS diff_summaries (
  id BIGSERIAL PRIMARY KEY,
  diff_id BIGINT NOT NULL UNIQUE REFERENCES filing_diffs(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL
    CHECK (severity IN ('none', 'low', 'medium', 'high')),
  changes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  written_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  written_by_model TEXT
);

CREATE INDEX IF NOT EXISTS idx_diff_summaries_severity_written_at
  ON diff_summaries(severity, written_at DESC);
CREATE INDEX IF NOT EXISTS idx_diff_summaries_written_at
  ON diff_summaries(written_at DESC);

CREATE TABLE IF NOT EXISTS tracked_companies (
  id BIGSERIAL PRIMARY KEY,
  ticker TEXT NOT NULL UNIQUE,
  cik TEXT,
  company_name TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracked_companies_active
  ON tracked_companies(active) WHERE active = TRUE;

COMMIT;
