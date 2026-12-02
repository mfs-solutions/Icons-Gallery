CREATE TABLE IF NOT EXISTS "proplan pricing" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_name TEXT NOT NULL,
  base_country TEXT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  price NUMERIC NOT NULL CHECK (price >= 0),
  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  currency_icon TEXT,
  plan_details TEXT,
  UNIQUE (plan_name, base_country)
);

INSERT INTO "proplan pricing" (plan_name, base_country, currency_code, price, duration_days, currency_icon)
VALUES ('Gold', 'US', 'USD', 5, 30, '$')
ON CONFLICT (plan_name, base_country) DO NOTHING;
INSERT INTO "proplan pricing" (plan_name, base_country, currency_code, price, duration_days, currency_icon)
VALUES ('Platinum', 'US', 'USD', 10, 30, '$')
ON CONFLICT (plan_name, base_country) DO NOTHING;

CREATE TABLE IF NOT EXISTS purchase_checkouts (
  reference TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('gold', 'platinum')),
  plan_id INTEGER NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency CHAR(3) NOT NULL CHECK (length(currency) = 3),
  purchase_id TEXT UNIQUE,
  payment_id TEXT UNIQUE,
  provider_order_id TEXT UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('creating', 'created', 'pending', 'paid', 'cancelled', 'failed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id INTEGER NOT NULL,
  plan_name TEXT NOT NULL CHECK (plan_name IN ('Gold', 'Platinum')),
  plan_snapshot TEXT NOT NULL,
  amount_paid NUMERIC NOT NULL CHECK (amount_paid >= 0),
  currency_code CHAR(3) NOT NULL CHECK (length(currency_code) = 3),
  payment_provider TEXT NOT NULL CHECK (payment_provider IN ('Razorpay', 'Stripe')),
  payment_id TEXT NOT NULL UNIQUE,
  provider_order_id TEXT UNIQUE,
  payment_signature TEXT,
  transaction_reference TEXT,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'refunded', 'partially_refunded')),
  purchase_status TEXT NOT NULL CHECK (purchase_status IN ('active', 'expired', 'refunded')),
  purchased_at TEXT NOT NULL,
  access_starts_at TEXT NOT NULL,
  access_expires_at TEXT NOT NULL,
  refund_amount NUMERIC NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  refunded_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE billing_profiles ADD COLUMN quote_plan_id INTEGER;
ALTER TABLE billing_profiles ADD COLUMN quote_duration_days INTEGER;
ALTER TABLE billing_profiles ADD COLUMN quote_plan_snapshot TEXT;
ALTER TABLE purchase_checkouts ADD COLUMN quote_id TEXT;
ALTER TABLE purchase_checkouts ADD COLUMN amount_major NUMERIC;
ALTER TABLE purchase_checkouts ADD COLUMN duration_days INTEGER;
ALTER TABLE purchase_checkouts ADD COLUMN plan_snapshot TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS purchase_checkouts_user_quote ON purchase_checkouts (user_id, quote_id);
CREATE INDEX IF NOT EXISTS purchases_user_purchased ON purchases (user_id, purchased_at DESC);