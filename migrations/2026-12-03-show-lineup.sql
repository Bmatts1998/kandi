-- Show lineup box (DAT-92). ADDITIVE ONLY. Applied automatically at server boot by
-- src/db.js (sets_migrate); this file documents the exact change for review.
-- Postgres (Neon):
ALTER TABLE sets_lineup ADD COLUMN IF NOT EXISTS role TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS lineup_notify (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (NOW()::text),
  notified_at TEXT DEFAULT '',
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_lineup_notify_event ON lineup_notify(event_id);
-- No existing rows are changed by the migration. Data cleanup (placeholder times,
-- one row per artist) happens in the importer/sync and read path, not here.
