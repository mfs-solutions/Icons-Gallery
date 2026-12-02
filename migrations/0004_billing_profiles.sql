CREATE TABLE billing_profiles (
  user_id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  address TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('gold', 'platinum')),
  updated_at INTEGER NOT NULL
);