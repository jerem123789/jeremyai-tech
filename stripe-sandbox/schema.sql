CREATE TABLE IF NOT EXISTS kit_test_orders (
  session_id TEXT PRIMARY KEY NOT NULL,
  payment_intent_id TEXT UNIQUE NOT NULL,
  first_event_id TEXT UNIQUE NOT NULL,
  amount_total INTEGER NOT NULL CHECK (amount_total > 0),
  browser_ref TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS kit_test_revocations (
  payment_intent_id TEXT PRIMARY KEY NOT NULL
);
