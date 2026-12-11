"use strict";

// 2026-12-09 covered the Terms with the child-safety policy (dedcd23) and legal holds.
// 2026-12-10: legal re-check fixes (Boston approved Dec 10 2026): sexual assault/harassment arbitration
// carve-out, eligibility, record review, false-report warning, no-screening disclosure, refund and
// founding free-period wording, plus the parity items (license, Terms sections, Privacy rights).
const TERMS_VERSION = "2026-12-10";

// One-time Terms re-acceptance gate. OFF unless TERMS_REACCEPT_GATE is set to 1/true/on/yes.
// While it is off nothing reacts to TERMS_VERSION for existing members: no blocking screen, no
// prompt, no banner, no refused request, no closed socket. New signups are stamped with the
// current version either way. Boston turns the flag on at public launch (not before).
function gateEnabled(env) {
  const v = String(((env || process.env).TERMS_REACCEPT_GATE) || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}

function acceptedTerms(body) {
  const v = body && body.acceptedTerms;
  return v === true || v === "true" || v === 1 || v === "1";
}

function stampAcceptance() {
  return {
    at: new Date().toISOString(),
    version: TERMS_VERSION,
  };
}

function needsTerms(user) {
  if (!gateEnabled()) return false;
  if (!user || Number(user.is_demo)) return false;
  return String(user.terms_version || "") !== TERMS_VERSION;
}

function publicTerms(user) {
  return {
    termsAcceptedAt: (user && user.terms_accepted_at) || null,
    termsVersion: (user && user.terms_version) || null,
    needsTerms: needsTerms(user),
    currentTermsVersion: TERMS_VERSION,
  };
}

// While a member still needs to agree to the current Terms (gate flag on), only the actions on the
// blocked list are refused with 403 terms_required. Boston's reviewed list (Dec 9 2026):
//   messages:  POST /api/chats/:userId        (chat-routes.js, INSERT INTO messages; text + all media)
//              POST /api/stories/:id/reply   (stories.js, INSERT INTO messages)
//   likes:     POST /api/like                (server.js, INSERT INTO likes; a mutual like creates the match)
//   crew chat: POST /api/groups/:id/messages (group-routes.js, INSERT INTO crew_messages)
//   invites:   POST /api/events/:id/invite   (show-invites.js, INSERT INTO messages)
//              POST /api/events/invites/:messageId/respond (any response)
//   friends:   POST /api/friends/requests/:fromId/respond when ACCEPTING (creates a friend match);
//              declining stays open, and sending a friend request stays open.
// Open on purpose: POST /api/chats/:userId/disappear (the disappearing-messages toggle), discover,
// browsing, follows, trades, comments, passes, rewind, meet, friend requests (sending), settings,
// deletion and support. The app shows a non-blocking banner at load (from GET /api/me needsTerms) and
// the full gate screen only when one of these blocked actions returns terms_required.
function isFriendAccept(req) {
  const b = req.body || {};
  return Boolean(b.accept === true || b.accept === "true" || b.response === "accept");
}
const BLOCKED_WHILE_PENDING = [
  { method: "POST", path: "/api/chats/:userId", why: "one-on-one message send (text and media)" },
  { method: "POST", path: "/api/stories/:id/reply", why: "story reply creates a chat message" },
  { method: "POST", path: "/api/like", why: "like; a mutual like creates a match" },
  { method: "POST", path: "/api/groups/:id/messages", why: "crew chat send" },
  { method: "POST", path: "/api/events/:id/invite", why: "show invite creates a chat message" },
  { method: "POST", path: "/api/events/invites/:messageId/respond", why: "invite response" },
  { method: "POST", path: "/api/friends/requests/:fromId/respond", when: isFriendAccept, why: "accepting a friend request creates a friend match (declining stays open)" },
];

function pathMatches(pattern, p) {
  const a = pattern.split("/");
  const b = p.split("/");
  if (a.length !== b.length) return false;
  return a.every((seg, i) => (seg.startsWith(":") ? b[i].length > 0 : seg === b[i]));
}

function blockedWhileTermsPending(req) {
  const p = String(req.originalUrl || req.url || "").split("?")[0].replace(/\/+$/, "") || "/";
  return BLOCKED_WHILE_PENDING.some((r) => r.method === req.method && pathMatches(r.path, p) && (!r.when || r.when(req)));
}

// Kept for the existing tests/callers: routes that stay usable while terms are pending.
const ALLOWED_WHILE_PENDING = new Set([
  "GET /api/me",
  "POST /api/logout",
  "DELETE /api/account",
  "POST /api/terms/accept",
  "POST /api/age-check",
]);

// The auth middleware asks this: is the request allowed? True unless it is on the blocked list.
function allowedWhileTermsPending(req) {
  return !blockedWhileTermsPending(req);
}

const TERMS_REQUIRED_ERROR = "Please agree to the updated Terms of Service to keep using Raveheart.";

function blockIfTermsRequired(req, res) {
  if (!needsTerms(req.user)) return false;
  res.status(403).json({
    error: TERMS_REQUIRED_ERROR,
    code: "terms_required",
    needsTerms: true,
    currentTermsVersion: TERMS_VERSION,
  });
  return true;
}

async function migrateTerms(db) {
  const cols = [
    ["terms_accepted_at", "TEXT"],
    ["terms_version", "TEXT"],
  ];
  if (db.driver === "postgres") {
    for (const [col, typ] of cols) await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  } else {
    for (const [col, typ] of cols) {
      try { await db.exec(`ALTER TABLE users ADD COLUMN ${col} ${typ}`); } catch (_) { /* exists */ }
    }
  }
}

// Append-only log of every acceptance: user id, Terms version, server UTC timestamp. No foreign
// key to users on purpose, so deleting an account never touches it (and the triggers would refuse).
async function migrateTermsAcceptances(db) {
  const pg = db.driver === "postgres";
  const serial = pg ? "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  await db.exec(`CREATE TABLE IF NOT EXISTS terms_acceptances (
    id ${serial},
    user_id INTEGER NOT NULL,
    terms_version TEXT NOT NULL,
    accepted_at TEXT NOT NULL
  )`);
  try { await db.exec(`CREATE INDEX IF NOT EXISTS idx_terms_acceptances_user ON terms_acceptances(user_id)`); } catch (_) { /* exists */ }
  if (pg) {
    try {
      await db.exec(`CREATE OR REPLACE FUNCTION terms_acceptances_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'terms_acceptances is append-only';
END;
$$ LANGUAGE plpgsql`);
      await db.exec(`DROP TRIGGER IF EXISTS terms_acceptances_no_change ON terms_acceptances`);
      await db.exec(`CREATE TRIGGER terms_acceptances_no_change BEFORE UPDATE OR DELETE ON terms_acceptances FOR EACH ROW EXECUTE FUNCTION terms_acceptances_append_only()`);
      await db.exec(`DROP TRIGGER IF EXISTS terms_acceptances_no_truncate ON terms_acceptances`);
      await db.exec(`CREATE TRIGGER terms_acceptances_no_truncate BEFORE TRUNCATE ON terms_acceptances FOR EACH STATEMENT EXECUTE FUNCTION terms_acceptances_append_only()`);
    } catch (err) { console.error("terms_acceptances trigger:", err.message || err); }
  } else {
    try {
      await db.exec(`CREATE TRIGGER IF NOT EXISTS terms_acceptances_no_update BEFORE UPDATE ON terms_acceptances BEGIN SELECT RAISE(ABORT, 'terms_acceptances is append-only'); END`);
      await db.exec(`CREATE TRIGGER IF NOT EXISTS terms_acceptances_no_delete BEFORE DELETE ON terms_acceptances BEGIN SELECT RAISE(ABORT, 'terms_acceptances is append-only'); END`);
    } catch (err) { console.error("terms_acceptances trigger:", err.message || err); }
  }
}

// Writes one log row for an acceptance (the stamp from stampAcceptance()). Throws on failure so the
// accept route can refuse to unblock a member without a record.
async function recordAcceptance(db, userId, stamp) {
  await db.prepare(`INSERT INTO terms_acceptances (user_id, terms_version, accepted_at) VALUES (?,?,?)`).run(Number(userId), stamp.version, stamp.at);
}

module.exports = {
  TERMS_VERSION,
  gateEnabled,
  ALLOWED_WHILE_PENDING,
  BLOCKED_WHILE_PENDING,
  blockedWhileTermsPending,
  recordAcceptance,
  migrateTermsAcceptances,
  acceptedTerms,
  stampAcceptance,
  publicTerms,
  migrateTerms,
  needsTerms,
  allowedWhileTermsPending,
  blockIfTermsRequired,
  TERMS_REQUIRED_ERROR,
};
