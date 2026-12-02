ALTER TABLE billing_profiles ADD COLUMN quote_id TEXT;
ALTER TABLE billing_profiles ADD COLUMN quote_currency TEXT;
ALTER TABLE billing_profiles ADD COLUMN quote_total INTEGER;
ALTER TABLE billing_profiles ADD COLUMN quote_time INTEGER;
ALTER TABLE subscription_checkouts ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD';