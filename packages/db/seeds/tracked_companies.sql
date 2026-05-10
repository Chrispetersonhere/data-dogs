-- Seed for the daily filing-diff watchlist (25 large-cap tickers).
--
-- Only the ticker is asserted here. `cik` and `company_name` are populated
-- by `pnpm filings:discover` on first run, which resolves each ticker via
-- the SEC ticker→CIK lookup and stores the result back. Seeding without
-- CIKs avoids fabricating identity data and keeps SEC as the single source.
--
-- Idempotent: re-running this seed against a populated table is a no-op.

INSERT INTO tracked_companies (ticker, active) VALUES
  ('AAPL',  TRUE),
  ('MSFT',  TRUE),
  ('NVDA',  TRUE),
  ('GOOGL', TRUE),
  ('AMZN',  TRUE),
  ('META',  TRUE),
  ('TSLA',  TRUE),
  ('BRK.B', TRUE),
  ('JPM',   TRUE),
  ('V',     TRUE),
  ('WMT',   TRUE),
  ('JNJ',   TRUE),
  ('PG',    TRUE),
  ('XOM',   TRUE),
  ('UNH',   TRUE),
  ('HD',    TRUE),
  ('MA',    TRUE),
  ('BAC',   TRUE),
  ('KO',    TRUE),
  ('PEP',   TRUE),
  ('COST',  TRUE),
  ('ABBV',  TRUE),
  ('MRK',   TRUE),
  ('AVGO',  TRUE),
  ('LLY',   TRUE)
ON CONFLICT (ticker) DO NOTHING;
