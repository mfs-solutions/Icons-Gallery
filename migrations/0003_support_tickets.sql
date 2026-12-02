CREATE TABLE support_tickets (
  token TEXT PRIMARY KEY CHECK (length(token) = 12 AND token NOT GLOB '*[^A-Z0-9]*'),
  email TEXT NOT NULL,
  issue TEXT NOT NULL,
  created_at INTEGER NOT NULL
);