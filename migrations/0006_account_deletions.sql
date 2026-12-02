CREATE TABLE account_deletions (
  deleted_account_id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE,
  email TEXT,
  reason TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'complete')),
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);