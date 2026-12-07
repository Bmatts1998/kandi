-- Add a friend at a show: Scan to add + Here now. ADDITIVE ONLY (two new tables, two indexes, one new column).
-- Applied automatically at first use by src/show-friends.js (ensureTables); this file documents
-- the exact change for review. No existing table or row is touched.
-- Postgres (Neon):
CREATE TABLE IF NOT EXISTS friend_codes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (NOW()::text)
);
CREATE TABLE IF NOT EXISTS here_now (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  event_key TEXT DEFAULT '',
  visible_until TEXT NOT NULL,
  created_at TEXT DEFAULT (NOW()::text),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_here_now_event ON here_now(event_id);
CREATE INDEX IF NOT EXISTS idx_here_now_key ON here_now(event_key);
-- friend_codes.code has its own UNIQUE index from the constraint.
-- Added with the combined section: one additive column marking friend requests sent from the
-- Here now list (so the other side can see and answer them). Existing rows default to ''.
ALTER TABLE friend_requests ADD COLUMN IF NOT EXISTS via TEXT DEFAULT '';
-- Rollback (only if the feature is abandoned): DROP TABLE here_now; DROP TABLE friend_codes; ALTER TABLE friend_requests DROP COLUMN via;
