"use strict";

// Apple Declared Age Range (iOS 26+) results, stored on the user.
//
// Status values:
//   over18      Apple shared a range whose lower bound is 18 or higher
//   under18     Apple shared a range that does not confirm 18+
//   declined    The person (or their guardian) declined to share
//   unavailable The API is missing: older iOS, no Apple ID, no native plugin, or a system error
//   review      Google Play only: the signal is ambiguous or can't be trusted (see below)
//
// Providers: "apple" (Declared Age Range, iOS; also the default for rows saved before this
// column existed) and "google_play" (Play Age Signals API, Android). Both feed the same
// statuses, the same sticky under-18 lock and the same admin clear. Neither stores a birth
// date or an exact age; only the status, the range bounds the store shared (18+ / under-18
// results), a short reason, and the provider.
//
// Handling:
//   under18     — the account is blocked (Raveheart is 18+) and the block is
//                 sticky: age_check_minor_at is stamped the first time any
//                 check reports under 18, and later submissions (18+,
//                 declined, unavailable) are recorded but never lift it.
//                 Only an admin can clear it (POST /api/admin/users/:id/age-check).
//                 They can still load /api/me, log out, or delete the account.
//   declined    — allowed to use the app (the self-declared 18+ age at sign-up
//                 stays the baseline gate), marked unverified, and asked
//                 again on the next iOS launch.
//   unavailable — allowed to use the app, marked unverified. We retry on
//                 the next iOS launch (no system dialog on older iOS).
//   review      (Google Play) shared but not readable as a clear adult or a clear minor: an
//                 unknown sharing status, no range, a supervised account that isn't a minor,
//                 pending or declined parental approval, or an open band under 18. The account
//                 is restricted, not banned: the existing "verification required" selfie gate
//                 is switched on (the same flag as the admin "Require selfie" action), so the
//                 person gets the blocking selfie screen and can't like or message until a
//                 human approves their selfie. Applied once, when the status changes to review,
//                 so an approved selfie isn't undone on every launch.
//   Web clients never send a result and are unchanged: they
//   still type their age at sign-up. Apple's result is a declared range,
//   not an ID check, and is only available inside the official iOS app.

const STATUSES = new Set(["over18", "under18", "declined", "unavailable", "review"]);
const PROVIDERS = new Set(["apple", "google_play"]);

function normalizeProvider(raw) {
  const p = String(raw == null ? "" : raw).trim().toLowerCase().replace(/[\s-]/g, "_");
  if (!p) return "apple";
  if (p === "google" || p === "googleplay" || p === "play") return "google_play";
  return PROVIDERS.has(p) ? p : null;
}

function normalizeStatus(raw) {
  const s = String(raw || "").trim().toLowerCase().replace(/[\s-]/g, "_");
  if (s === "declined_sharing" || s === "declinedsharing") return "declined";
  if (s === "not_available" || s === "error") return "unavailable";
  return STATUSES.has(s) ? s : null;
}

function parseBound(raw) {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 130) return null;
  return n;
}

function clipReason(raw) {
  return String(raw || "").trim().slice(0, 80);
}

function clipDeclaration(raw) {
  return String(raw || "").trim().slice(0, 80);
}

function isMinorLocked(user) {
  return Boolean(user && user.age_check_minor_at);
}

function publicAgeCheck(user) {
  const locked = isMinorLocked(user);
  const status = locked ? "under18" : normalizeStatus(user && user.age_check_status);
  return {
    status,
    at: (user && user.age_check_at) || null,
    declaration: (user && user.age_check_declaration) || "",
    provider: (user && user.age_check_provider) || (status ? "apple" : ""),
    locked,
    // Prompt again on the next launch when never checked, after a decline,
    // or when the last result was "unavailable" (older iOS, signed out of
    // iCloud, a timed-out sheet, or a build without the native plugin).
    needsCheck: !locked && (!status || status === "unavailable" || status === "declined"),
    // "review" accounts are held for a person (selfie gate), not asked again.
  };
}

function isUnder18(user) {
  return isMinorLocked(user) || normalizeStatus(user && user.age_check_status) === "under18";
}

function resolveSubmission(body) {
  const raw = String((body && body.status) || "").trim().toLowerCase().replace(/[\s-]/g, "_");
  const provider = normalizeProvider(body && body.provider);
  if (!provider) return { error: "Send a valid age check provider." };
  const declaration = clipDeclaration(body && (body.declaration || body.declarationSource || body.ageRangeDeclaration));
  const reason = clipReason(body && body.reason);
  const lower = parseBound(body && (body.lowerBound != null ? body.lowerBound : (body.ageLower != null ? body.ageLower : body.lower)));
  const upper = parseBound(body && (body.upperBound != null ? body.upperBound : (body.ageUpper != null ? body.ageUpper : body.upper)));
  const storeName = provider === "google_play" ? "Google Play" : "Apple";

  if (raw === "declined" || raw === "declined_sharing" || raw === "declinedsharing") {
    return { status: "declined", lower: null, upper: null, declaration: "", reason: reason || "", provider };
  }
  if (raw === "unavailable" || raw === "not_available" || raw === "error") {
    return { status: "unavailable", lower: null, upper: null, declaration: "", reason: reason || "unavailable", provider };
  }
  if (raw === "review" && provider === "google_play") {
    // Ambiguous Play signal: restricted until a person reviews. No range is kept.
    return { status: "review", lower: null, upper: null, declaration, reason: reason || "review", provider };
  }
  if (raw === "sharing" || raw === "over18" || raw === "under18") {
    if (lower != null && lower >= 18) {
      return { status: "over18", lower, upper, declaration, reason: "", provider };
    }
    if (raw === "over18") {
      return { error: "An 18+ result must include the age range " + storeName + " returned." };
    }
    if (provider === "google_play" && raw === "sharing" && !(upper != null && upper < 18)) {
      // Google Play: only a closed range under 18 is a clear minor. Anything else that isn't
      // 18+ (no range, or an open band under 18) is ambiguous, so a person reviews it.
      return { status: "review", lower: null, upper: null, declaration, reason: reason || "range_not_18_plus", provider };
    }
    return { status: "under18", lower, upper, declaration, reason: "", provider };
  }
  return { error: "Send a valid age check status." };
}

// Ambiguous age signal: restrict (don't ban) until a person reviews. Reuses the admin
// "Require selfie" flag (verification_required=1): the blocking selfie screen shows and liking
// and messaging stop until an admin approves the selfie. Like that admin action, it pulls an
// existing verified badge. Demo profiles and admins are exempt from the selfie gate.
async function requireSelfieForReview(db, userId, at) {
  const user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
  const verification = require("./verification");
  if (!user || Number(user.is_demo) || verification.isAdminUser(user)) return;
  await db.prepare(`UPDATE users SET verification_required=1, verified_at=NULL,
    verification_status=CASE WHEN verification_status='pending' THEN 'pending' ELSE '' END,
    verification_reviewed_at=?, verification_reviewer_id=NULL WHERE id=?`).run(at, userId);
}

async function saveAgeCheck(db, userId, result) {
  const at = new Date().toISOString();
  const current = await db.prepare(`SELECT age_check_status, age_check_minor_at FROM users WHERE id=?`).get(userId);
  const alreadyMinor = Boolean(current && (current.age_check_minor_at || normalizeStatus(current.age_check_status) === "under18"));
  if (alreadyMinor && result.status !== "under18") {
    // Sticky: a later 18+/declined/unavailable result never lifts an under-18 block.
    // Keep the attempt for the admin record only.
    const note = ("ignored " + result.status + (result.lower != null ? " lower=" + result.lower : "") + " at " + at).slice(0, 80);
    await db.prepare(`UPDATE users SET age_check_status='under18', age_check_minor_at=COALESCE(age_check_minor_at, ?), age_check_reason=? WHERE id=?`)
      .run(at, note, userId);
    return db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
  }
  const provider = result.provider || "apple";
  if (result.status === "under18") {
    await db.prepare(
      `UPDATE users SET age_check_status=?, age_check_at=?, age_check_lower=?, age_check_upper=?, age_check_declaration=?, age_check_reason=?, age_check_provider=?, age_check_minor_at=COALESCE(age_check_minor_at, ?) WHERE id=?`
    ).run(result.status, at, result.lower, result.upper, result.declaration || "", result.reason || "", provider, at, userId);
    return db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
  }
  await db.prepare(
    `UPDATE users SET age_check_status=?, age_check_at=?, age_check_lower=?, age_check_upper=?, age_check_declaration=?, age_check_reason=?, age_check_provider=? WHERE id=?`
  ).run(result.status, at, result.lower, result.upper, result.declaration || "", result.reason || "", provider, userId);
  if (result.status === "review" && !(current && normalizeStatus(current.age_check_status) === "review")) {
    await requireSelfieForReview(db, userId, at);
  }
  return db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
}

// Admin only: lift a sticky under-18 block (for example after checking ID).
async function clearMinorLock(db, userId, adminId) {
  const note = ("cleared by admin " + adminId + " at " + new Date().toISOString()).slice(0, 80);
  await db.prepare(`UPDATE users SET age_check_status=NULL, age_check_minor_at=NULL, age_check_lower=NULL, age_check_upper=NULL, age_check_reason=? WHERE id=?`)
    .run(note, userId);
  return db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
}

async function migrateAgeCheck(db) {
  const cols = [
    ["age_check_status", "TEXT"],
    ["age_check_at", "TEXT"],
    ["age_check_lower", "INTEGER"],
    ["age_check_upper", "INTEGER"],
    ["age_check_declaration", "TEXT"],
    ["age_check_reason", "TEXT"],
    ["age_check_minor_at", "TEXT"],
    // Which store gave the result: "apple" (Declared Age Range) or "google_play" (Play Age Signals).
    // NULL on rows saved before this column; those are Apple results.
    ["age_check_provider", "TEXT"],
  ];
  if (db.driver === "postgres") {
    for (const [col, typ] of cols) {
      await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
    }
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_users_age_check_status ON users(age_check_status)"); } catch (err) { console.error("idx_users_age_check_status:", err.message || err); }
  } else {
    for (const [col, typ] of cols) {
      try { await db.exec(`ALTER TABLE users ADD COLUMN ${col} ${typ}`); } catch (_) { /* already exists */ }
    }
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_users_age_check_status ON users(age_check_status)"); } catch (_) {}
  }
  // Anyone already stored as under18 is locked from now on.
  try { await db.exec("UPDATE users SET age_check_minor_at = COALESCE(age_check_at, 'migrated') WHERE age_check_status='under18' AND age_check_minor_at IS NULL"); } catch (err) { console.error("age_check_minor_at backfill:", err.message || err); }
}

module.exports = {
  STATUSES,
  PROVIDERS,
  normalizeProvider,
  normalizeStatus,
  publicAgeCheck,
  isUnder18,
  isMinorLocked,
  clearMinorLock,
  resolveSubmission,
  saveAgeCheck,
  migrateAgeCheck,
};
