-- Ledger of reported transfers, separate from finalized game scores.
-- Millionths of USD are decimal text to preserve values beyond SQLite int64.
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  payer_id TEXT NOT NULL REFERENCES players(id),
  payee_id TEXT NOT NULL REFERENCES players(id),
  amount_micros TEXT NOT NULL,
  created_by TEXT REFERENCES players(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  voided_at TEXT,
  voided_by TEXT REFERENCES players(id),
  CHECK (payer_id <> payee_id)
);
CREATE INDEX payments_created ON payments(created_at, id);
