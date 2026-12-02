CREATE TABLE subscription_checkouts (
  reference TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL CHECK (plan IN ('gold', 'platinum')),
  plan_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  subscription_id TEXT UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('creating', 'created', 'active', 'pending', 'cancelled', 'failed')),
  payment_id TEXT,
  start_date TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE razorpay_webhook_events (
  event_id TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL
);