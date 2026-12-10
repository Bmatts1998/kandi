"use strict";

// One-way blocklist of banned members' email addresses and usernames (Boston, Dec 9 2026).
// - Only keyed hashes are stored: HMAC-SHA256 with a server secret (BAN_BLOCKLIST_SECRET), over a
//   normalized (trimmed, lowercased) value, with the kind ("email" / "username") mixed in.
//   The table can't be turned back into addresses or names, and it is useless without the secret.
// - Written on every ban (fraud-cases recordBan covers the report queue, the case decision and admin
//   delete) and backfilled for current bans on boot. Entries stay when the banned account is deleted.
// - Removed on every unban (admin unban, which also covers fraud-case unbans): removeBan.
// - Checked at signup and when an email changes.
// - Fail safe: with no secret set, nothing is stored and nothing is blocked (one warning in the log);
//   the secret is never logged. Takedown suspensions are temporary and are not blocklisted.
const crypto = require("node:crypto");

const BLOCKED_MESSAGE = "We can't create an account with these details.";
const BLOCKED_CODE = "signup_unavailable";

function secretOf(env = process.env) { return String(env.BAN_BLOCKLIST_SECRET || "").trim(); }
function enabled(env = process.env) { return secretOf(env).length >= 16; }
function norm(v) { return String(v == null ? "" : v).trim().toLowerCase(); }

function hashOf(kind, value, env = process.env) {
  const v = norm(value);
  if (!v || !enabled(env)) return null;
  return crypto.createHmac("sha256", secretOf(env)).update(kind + ":" + v).digest("hex");
}

let ready = null;
let warned = false;
async function ensureTable(db) {
  if (!ready) {
    ready = (async () => {
      await db.exec(`CREATE TABLE IF NOT EXISTS ban_blocklist (
        kind TEXT NOT NULL,
        hash TEXT NOT NULL,
        created_at TEXT,
        PRIMARY KEY (kind, hash)
      )`);
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}
function resetForTests() { ready = null; warned = false; }

function warnOnce() {
  if (warned) return;
  warned = true;
  console.warn("[ban-blocklist] BAN_BLOCKLIST_SECRET is not set (or too short): banned emails and usernames are not being blocklisted.");
}

// Store the hashes for one banned user row ({ email, username }). Safe to call twice.
async function recordBan(db, user, env = process.env) {
  if (!user) return { stored: 0 };
  if (!enabled(env)) { warnOnce(); return { stored: 0, disabled: true }; }
  await ensureTable(db);
  const at = new Date().toISOString();
  let stored = 0;
  for (const [kind, value] of [["email", user.email], ["username", user.username]]) {
    const h = hashOf(kind, value, env);
    if (!h) continue;
    await db.prepare(`INSERT INTO ban_blocklist (kind, hash, created_at) VALUES (?,?,?) ON CONFLICT (kind, hash) DO NOTHING`).run(kind, h, at);
    stored += 1;
  }
  return { stored };
}

// Current bans (not temporary takedown suspensions) get blocklisted on boot. Idempotent.
async function backfill(db, env = process.env) {
  if (!enabled(env)) { warnOnce(); return { users: 0, disabled: true }; }
  await ensureTable(db);
  const rows = await db.prepare(`SELECT email, username FROM users WHERE banned_at IS NOT NULL AND takedown_suspended_id IS NULL`).all();
  for (const r of rows || []) await recordBan(db, r, env);
  return { users: (rows || []).length };
}

// Remove the hashes for one member row ({ email, username }): called on every unban.
// Safe to call twice, and a no-op without the secret.
async function removeBan(db, user, env = process.env) {
  if (!user) return { removed: 0 };
  if (!enabled(env)) return { removed: 0, disabled: true };
  await ensureTable(db);
  for (const [kind, value] of [["email", user.email], ["username", user.username]]) {
    const h = hashOf(kind, value, env);
    if (!h) continue;
    await db.prepare(`DELETE FROM ban_blocklist WHERE kind=? AND hash=?`).run(kind, h);
  }
  return { removed: 1 };
}

// { blocked: true } when this email or username belongs to a banned account.
async function isBlocked(db, { email, username } = {}, env = process.env) {
  if (!enabled(env)) return { blocked: false };
  await ensureTable(db);
  for (const [kind, value] of [["email", email], ["username", username]]) {
    const h = hashOf(kind, value, env);
    if (!h) continue;
    const row = await db.prepare(`SELECT hash FROM ban_blocklist WHERE kind=? AND hash=?`).get(kind, h);
    if (row) return { blocked: true, kind };
  }
  return { blocked: false };
}

module.exports = { BLOCKED_MESSAGE, BLOCKED_CODE, enabled, hashOf, norm, ensureTable, recordBan, removeBan, backfill, isBlocked, resetForTests };
