ALTER TABLE billing_profiles ADD COLUMN quote_price REAL;

CREATE TABLE payment_orders (
  reference TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('gold', 'platinum')),
  price REAL NOT NULL CHECK (price > 0),
  amount INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  state TEXT NOT NULL CHECK (state IN ('creating', 'created', 'pending', 'success', 'failed')),
  order_id TEXT UNIQUE,
  payment_id TEXT UNIQUE,
  start_date TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, quote_id)
);

CREATE INDEX payment_orders_user_created ON payment_orders (user_id, created_at DESC);