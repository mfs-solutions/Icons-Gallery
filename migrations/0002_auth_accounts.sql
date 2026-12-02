CREATE TABLE auth_accounts (
  user_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE CHECK (length(account_id) = 12 AND account_id NOT GLOB '*[^0-9]*')
);

CREATE TABLE auth_recovery_tokens (
  nonce TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);