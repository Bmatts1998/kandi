"use strict";
// One-time in-app "Beta testers" notice (Boston approved on Exec Staff's card, Dec 8 2026, 4:07 PM MT).
// Uses the existing in-app notice mechanism: the notices object on /api/me, login and signup, the
// full-screen notice overlay in public/app.js, and POST /api/me/notices to acknowledge.
//
// Shown when ALL of these hold:
//   - the invite-only gate is on (INVITE_ONLY not 0/off/false/no). After launch the gate is turned off,
//     and new public sign-ups are marked approved too, so the notice stops showing for everyone then.
//   - the account is access-approved (users.access_approved = 1), i.e. a beta tester.
//     People approved later during the beta see it once as well.
//   - the user has not dismissed it (users.beta_notice_seen_at is empty).
// Dismissing stores beta_notice_seen_at on the server, per user, so it never shows again (any device).
// No email, no push. The column is additive; no existing data is changed.
const inviteOnly = require("./invite-only");

const TITLE = "Beta testers";
const TEXT = "Beta testers: If you joined Raveheart during the invite-only beta, your account, profile and matches carry over when we launch. You don't need to sign up again.";

function isPg(db) { return db && db.driver === "postgres"; }

async function migrateBetaNotice(db) {
  if (isPg(db)) {
    try { await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS beta_notice_seen_at TEXT`); } catch (err) { console.error("beta-notice migrate", err.message || err); }
  } else {
    try { await db.exec(`ALTER TABLE users ADD COLUMN beta_notice_seen_at TEXT`); } catch (_) { /* exists */ }
  }
}

function shouldShow(user, env = process.env) {
  if (!user) return false;
  if (!inviteOnly.isOn(env)) return false;
  if (!inviteOnly.isApproved(user)) return false;
  return !user.beta_notice_seen_at;
}

function publicBetaNotice(user, env = process.env) {
  if (!shouldShow(user, env)) return null;
  return { title: TITLE, text: TEXT };
}

async function markSeen(db, userId) {
  await db.prepare(`UPDATE users SET beta_notice_seen_at=COALESCE(beta_notice_seen_at, ?) WHERE id=?`).run(new Date().toISOString(), Number(userId));
}

module.exports = { TITLE, TEXT, migrateBetaNotice, shouldShow, publicBetaNotice, markSeen };
