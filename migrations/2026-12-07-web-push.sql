-- Web Push for the website / Home Screen web app. ADDITIVE ONLY (one new table, one index).
-- Applied automatically at boot by src/push.js (migratePush); this file documents the change.
-- No existing table or row is touched.
CREATE TABLE IF NOT EXISTS web_push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT,
  last_seen TEXT
);
CREATE INDEX IF NOT EXISTS web_push_subs_user ON web_push_subs (user_id);
