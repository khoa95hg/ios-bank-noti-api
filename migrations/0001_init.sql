CREATE TABLE IF NOT EXISTS transactions (
  transaction_number TEXT PRIMARY KEY,
  amount INTEGER NOT NULL,
  description TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  tx_type TEXT NOT NULL CHECK(tx_type IN ('IN', 'OUT')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_created_at ON transactions(created_at DESC);
