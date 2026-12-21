"use strict";

// Utah Code 13-67-103: before a member can communicate with another member, the
// app must clearly disclose that Raveheart does not run criminal background
// screening. This module is the single server-side guard (SPEC B).
//
//   - VERSION / TEXT: the disclosure. Any change to TEXT must change VERSION
//     (tests/screening-notice.test.js T34 hashes TEXT against TEXT_SHA256).
//   - requireScreeningNotice: express middleware. Without an acknowledgement of
//     the current VERSION the request gets 403 { code: "screening_notice_required" }
//     before anything is saved, broadcast or pushed.
//   - requireMemberCommsAllowed: [requireNotHeld, requireScreeningNotice]. The
//     hold check is for Spec A's protective hold (users.hold_at); it is a no-op
//     until that column exists and is set.
//   - EXEMPT: every other non-GET /api route, each with a reason. The
//     route-coverage test (T40) fails if a route is in neither list.
//
// Enforcement is on by default. Only the SCREENING_NOTICE_ENFORCE=off env var
// turns it off (logged at boot). Acks are stored per account in
// users.screening_notice_at / users.screening_notice_version plus one row per ack
// in the append-only screening_notice_acks table.

const crypto = require("crypto");

// v1 is the text members acknowledged before Dec 10 2026; kept so old acks and audit hashes still verify.
// v2 (Dec 10 2026, Boston approved) is the Utah 13-67-103 disclosure sentence followed by /safety item C
// word for word: no routine screening, but public records and registries may be checked at any time.
// Same text as public/app.js NO_SCREENING_NOTICE. Members who acknowledged v1 are asked again.
const TEXTS = {
  v1: "Raveheart does not conduct criminal background screening of its members. We don't run criminal record or sex offender registry checks on anyone, so a selfie badge is not a background check.",
  v2: "Raveheart does not conduct criminal background screening of its members. We don’t routinely run criminal record or sex offender registry checks on members, so a selfie badge or a verified email is not a background check. Raveheart may check public records and sex offender registries at any time, including after a report.",
};
// sha256 of each version's text; T34 fails the build if TEXT changes without a new VERSION.
const TEXT_SHA256 = {
  v1: "5b6a459ccf2223050fed08a356def498b3c4233e876145c5f5d2cac62b443ee9",
  v2: "fdbd2ee0928394f606b38623234b0fdfb15ee373aa852e5fb8c4cbdfabfbcdbf",
};
const BASE_VERSION = "v2";
const LEGACY_VERSION = "v1"; // unversioned acks from old builds count as v1
const TITLE = "Before you message anyone";
const SAFETY_URL = "/safety";
const CODE = "screening_notice_required";
const HOLD_CODE = "account_on_hold";
const HOLD_ERROR = "Your account is paused while our safety team reviews a report. You can still see your account. If you think this is a mistake, email " + require("./contact").SAFETY_EMAIL + ".";

function sha256(s) { return crypto.createHash("sha256").update(String(s), "utf8").digest("hex"); }
function nowIso() { return new Date().toISOString(); }
function isPg(db) { return db && db.driver === "postgres"; }

// Test-only: T33 bumps the version without a code change. Ignored on Render and
// whenever a Postgres DATABASE_URL is set, so it can never apply in production.
function testVersionOverride() {
  const v = String(process.env.SCREENING_NOTICE_TEST_VERSION || "").trim();
  if (!v) return "";
  if (process.env.RENDER || process.env.RENDER_SERVICE_ID || process.env.DATABASE_URL) return "";
  return v;
}
function currentVersion() { return testVersionOverride() || BASE_VERSION; }
function textFor(version) { return TEXTS[version] || TEXTS[BASE_VERSION]; }
function currentText() { return textFor(currentVersion()); }
function enforced() { return String(process.env.SCREENING_NOTICE_ENFORCE || "").trim().toLowerCase() !== "off"; }

function ackedCurrent(user) {
  return Boolean(user && user.screening_notice_version === currentVersion() && user.screening_notice_at);
}
function isHeld(user) { return Boolean(user && user.hold_at); }

function noticePayload() {
  return { version: currentVersion(), title: TITLE, text: currentText(), safetyUrl: SAFETY_URL };
}
function requiredBody() {
  return {
    error: "Before you message or connect with anyone, please read this: " + currentText(),
    code: CODE,
    notice: noticePayload(),
  };
}
function holdBody() { return { error: HOLD_ERROR, code: HOLD_CODE }; }

// Mark guard middleware so the route-coverage test can see it on a route.
function markGuard(fn) { Object.defineProperty(fn, "screeningGuard", { value: true }); return fn; }

const requireScreeningNotice = markGuard(function requireScreeningNotice(req, res, next) {
  if (!enforced() || ackedCurrent(req.user)) return next();
  return res.status(403).json(requiredBody());
});

function requireNotHeld(req, res, next) {
  if (isHeld(req.user)) return res.status(403).json(holdBody());
  return next();
}

const requireMemberCommsAllowed = [requireNotHeld, requireScreeningNotice];

// Gate order for a new member: auth (banned/age/email/terms) -> selfie -> hold -> notice.
// selfieGate is the existing blockIfSelfieRequired(req, res) (true when it answered).
function memberComms(opts) {
  const o = opts || {};
  const when = typeof o.when === "function" ? o.when : null;
  const selfie = typeof o.selfieGate === "function" ? o.selfieGate : null;
  const guard = markGuard(function memberCommsGuard(req, res, next) {
    if (when && !when(req)) return next();
    if (selfie && selfie(req, res)) return;
    if (isHeld(req.user)) return res.status(403).json(holdBody());
    if (!enforced() || ackedCurrent(req.user)) return next();
    return res.status(403).json(requiredBody());
  });
  return guard;
}

// For shared helpers (sendRequest): returns { status, body } when refused, or null.
function checkUser(user) {
  if (isHeld(user)) return { status: 403, body: holdBody() };
  if (enforced() && !ackedCurrent(user)) return { status: 403, body: requiredBody() };
  return null;
}

// notices.screeningNotice on /api/me, login, signup and the ack response.
function publicScreeningNotice(user) {
  return { version: currentVersion(), text: currentText(), required: Boolean(enforced() && !ackedCurrent(user)) };
}

// ---- Exempt routes (every non-GET /api route that is not guarded), with reasons. ----
const EXEMPT = {
  // Account, session and legal flows (no recipient).
  "POST /api/signup": "creates the member's own account",
  "POST /api/login": "signs in",
  "POST /api/logout": "signs out",
  "POST /api/claim": "account setup link, no recipient",
  "POST /api/age-check": "age signal for the member's own account",
  "POST /api/terms/accept": "accepts Terms",
  "DELETE /api/account": "account deletion must always work",
  "POST /api/email/resend": "email to the account owner only",
  "POST /api/email/verify": "confirms the owner's email",
  "POST /api/me/email": "changes the owner's email",
  "POST /api/password/forgot": "email to the account owner only",
  "POST /api/password/reset": "owner's password",
  "POST /api/me/notices": "acknowledges notices (this is how the guard is satisfied)",
  "POST /api/significant-change": "Apple Significant Change result for the owner",
  "POST /api/after-date-checkin/:type/:id": "after-date check-in answer for the owner only, no recipient (AFTER_DATE_CHECKIN)",
  "POST /api/referral/notice-seen": "owner's own notice flag",
  // Ends or avoids contact, or reports. Must always work (B.3 #30).
  "POST /api/matches/:userId/unmatch": "ends contact; must always work",
  "POST /api/matches/:userId/we-met": "private flag on the owner's own match",
  "POST /api/block": "avoids contact; must always work",
  "POST /api/blocks/:id/unblock": "owner's block list; sends nothing",
  "POST /api/blocked-contacts": "owner's blocked contacts list; sends nothing",
  "POST /api/blocked-contacts/:id/remove": "owner's blocked contacts list; sends nothing",
  "DELETE /api/blocked-contacts/:id": "owner's blocked contacts list; sends nothing",
  "POST /api/me/read-receipts": "owner's own read receipts setting",
  "POST /api/report": "report; must always work",
  "POST /api/report/misconduct": "report; must always work",
  "POST /api/posts/:id/report": "report; must always work",
  "POST /api/takedown": "public takedown request form, goes to Raveheart only",
  "POST /api/pass": "pass; nothing reaches the other member",
  "POST /api/rewind": "undo a pass; nothing reaches the other member",
  "POST /api/chats/:userId/leave": "deletes already-opened disappearing messages; no new content",
  "DELETE /api/friends/request/:toId": "withdraws the owner's own request",
  // Passive receipts (B.3 #29).
  "POST /api/chats/:userId/read": "passive read receipt, no content",
  "POST /api/notifications/seen": "passive, no content",
  "POST /api/stories/:id/view": "passive view receipt, no content",
  // Safety tools, exempt by policy for now (B.3 #25-#28, decision P4).
  "POST /api/show-crew/:eventId/lost": "safety ping to crew (P4: exempt by policy for now)",
  "POST /api/show-crew/:eventId/pings/:pingId/resolve": "safety ping (P4: exempt by policy for now)",
  "POST /api/show-crew/:eventId/location": "location sharing, not a message (P4)",
  "POST /api/show-crew/:eventId/share": "location sharing, not a message (P4)",
  "POST /api/show-crew/:eventId/spot": "location sharing, not a message (P4)",
  "POST /api/show-crew/:eventId/location/stop": "stops location sharing (P4)",
  "POST /api/show-crew/stop-all": "stops location sharing (P4)",
  "POST /api/show-crew/:eventId/leave": "leaves a crew (P4 location/status)",
  "POST /api/show-crew/:eventId/rejoin": "rejoins a crew (P4 location/status)",
  "DELETE /api/show-crew/:eventId/pins/:pinId": "removes the owner's own pin",
  "POST /api/safety": "Safety Buddy (P4: exempt by policy for now)",
  "POST /api/safety/:id/checkin": "Safety Buddy (P4)",
  "POST /api/safety/:id/help": "Safety Buddy help alert (P4)",
  "POST /api/safety/:id/end": "Safety Buddy (P4)",
  "POST /api/safety/:id/location": "Safety Buddy location (P4)",
  "POST /api/safety/:id/links": "Safety Buddy links (P4)",
  "POST /api/safety/:id/links/revoke": "Safety Buddy links (P4)",
  "POST /api/safety/share": "demo-only, records a share, sends nothing (B.3 #28)",
  "POST /api/safety/:id/date": "Share My Date on the owner's own Safety Buddy night (Priority 2)",
  // Publishing to no one in particular, and the owner's own content (B.3 #31).
  "PUT /api/me": "profile edit",
  "POST /api/me/photo": "profile media",
  "DELETE /api/me/photo/:index": "profile media",
  "POST /api/me/photo/main": "profile media",
  "POST /api/me/video": "profile media",
  "PUT /api/me/photos": "profile media",
  "POST /api/me/share-link/reset": "owner's share link",
  "PUT /api/me/share-settings": "owner's share settings",
  "PUT /api/me/sets-privacy": "owner's privacy setting",
  "PUT /api/me/push-settings": "owner's push settings",
  "POST /api/media/presign": "upload URL only; delivery happens on a guarded route",
  "POST /api/posts": "publishes a post to no one in particular",
  "DELETE /api/posts/:id": "deletes own content",
  "DELETE /api/posts/:id/like": "removes own like",
  "DELETE /api/comments/:id": "deletes own content",
  "DELETE /api/users/:id/follow": "unfollow",
  "POST /api/stories": "publishes a story to no one in particular",
  "DELETE /api/stories/:id": "deletes own content",
  "POST /api/events/:id/going": "RSVP, no recipient",
  "POST /api/events/:id/meet": "own meet spot for a show, no recipient",
  "POST /api/live": "own live status, no recipient",
  "POST /api/events/:id/here-now": "own Here now visibility",
  "POST /api/events/:id/sets": "suggests a set for the lineup, no recipient",
  "POST /api/sets/:id/catch": "own set list",
  "POST /api/groups": "creates a crew",
  "PUT /api/groups/:id": "edits a crew",
  "POST /api/groups/:id/photo": "crew photo",
  "DELETE /api/groups/:id": "deletes own crew",
  "POST /api/groups/:id/leave": "leaves a crew",
  "POST /api/groups/:id/requests/:rid/deny": "declines a join request (ends contact)",
  "POST /api/groups/:id/members/:userId/remove": "removes a member (ends contact)",
  "POST /api/groups/:id/members/:userId/role": "crew admin setting",
  "POST /api/kandi-designs": "own kandi design",
  "PUT /api/kandi-designs/:id": "own kandi design",
  "POST /api/kandi-designs/:id/duplicate": "own kandi design",
  "DELETE /api/kandi-designs/:id": "own kandi design",
  "POST /api/trades/offers": "no recipient until someone joins (join is guarded, B.3 #24)",
  "POST /api/trades/offers/:ref/cancel": "ends a trade (B.3 #24)",
  "POST /api/trades/items/:id/hide": "own trade item",
  "DELETE /api/trades/items/:id": "deletes own received trade item (soft delete, receiver only)",
  "POST /api/friend-code/reset": "owner's friend code",
  // Billing and push registration (owner only).
  "POST /api/plus/claim-founding": "billing",
  "POST /api/subscribe": "billing",
  "POST /api/subscribe/cancel": "billing",
  "POST /api/billing/checkout": "billing",
  "POST /api/billing/cancel": "billing",
  "POST /api/billing/portal": "billing",
  "POST /api/billing/sync": "billing",
  "POST /api/billing/iap/verify": "billing",
  "POST /api/iap/verify": "billing",
  "POST /api/iap/restore": "billing",
  "POST /api/iap/apple-notifications": "Apple App Store Server Notifications V2",
  "POST /api/stripe/webhook": "Stripe server-to-server",
  "POST /api/push/web/subscribe": "owner's push registration",
  "POST /api/push/web/unsubscribe": "owner's push registration",
  "POST /api/push/register": "owner's push registration",
  "POST /api/push/unregister": "owner's push registration",
  // Selfie verification (owner to Raveheart).
  "POST /api/verification": "selfie goes to Raveheart reviewers only",
  // Admin tools (Raveheart staff, not member-to-member).
  "POST /api/admin/reports/:id": "admin tool",
  "POST /api/admin/users/:id/unban": "admin tool",
  "POST /api/admin/users/:id/age-check": "admin tool",
  "POST /api/admin/users/:id/verification": "admin tool",
  "DELETE /api/admin/users/:id": "admin tool",
  // Spec A fraud case tools (staff only: admin or a named fraud responder; no member-to-member contact).
  "POST /api/responder/cases/:id/decision": "fraud responder tool (staff)",
  "POST /api/responder/cases/:id/hold": "fraud responder tool (staff)",
  "POST /api/responder/cases/:id/preserve": "fraud responder tool (staff)",
  "POST /api/responder/cases/:id/notices/resend": "fraud responder tool (staff): resends legally required fraud notices",
  "POST /api/responder/cases/:id/reply": "fraud responder tool (staff): approved templates only",
  "POST /api/responder/cases/:id/extend-notice": "fraud responder tool (staff)",
  "POST /api/admin/fraud-cases": "admin tool",
  "POST /api/admin/cases/:id/le-delay": "admin tool",
  "POST /api/admin/fraud-cases/:id/close": "admin tool",
  "POST /api/admin/fraud-cases/:id/police-hold": "admin tool",
  "POST /api/admin/fraud-cases/:id/correction": "admin tool",
  "POST /api/admin/verifications/:id": "admin tool",
  "POST /api/admin/takedowns/:id": "admin tool",
  "POST /api/admin/evidence/quarantine": "admin tool",
  "POST /api/admin/evidence/cases/:id/report": "admin tool",
  "POST /api/admin/evidence/cases/:id/le-hold": "admin tool",
  "POST /api/admin/evidence/cases/:id/release": "admin tool",
  "POST /api/admin/evidence/cases/:id/destroy": "admin tool",
  "POST /api/admin/legal-holds": "admin tool",
  "POST /api/admin/legal-holds/:id/extend": "admin tool",
  "POST /api/admin/legal-holds/:id/release": "admin tool",
  "PATCH /api/admin/events/:id": "admin tool",
  "POST /api/admin/users/:who/beta": "admin tool",
  "POST /api/admin/billing/fee-change": "admin tool",
  "POST /api/admin/lineups/resync": "admin tool",
  "POST /api/admin/access/invites": "admin tool",
  "POST /api/admin/access/invites/:id/revoke": "admin tool",
  "POST /api/admin/access/users/:id/approve": "admin tool",
  "POST /api/admin/access/users/:id/revoke": "admin tool",
};

// The guarded routes (B.3 rows 1-23). Documentation for reports and tests; the
// route-coverage test checks the middleware is really on each one.
const GUARDED = [
  "POST /api/chats/:userId",
  "POST /api/chats/:userId/disappear",
  "POST /api/groups/:id/messages",
  "POST /api/groups/:id/invite",
  "POST /api/groups/:id/join",
  "POST /api/groups/:id/requests/:rid/accept",
  "POST /api/posts/:id/comments",
  "POST /api/posts/:id/like",
  "POST /api/users/:id/follow",
  "POST /api/stories/:id/reply",
  "POST /api/like",
  "POST /api/friends/request",
  "POST /api/friends/requests/:fromId/respond",
  "POST /api/friends/scan",
  "POST /api/events/:id/here-now/add",
  "POST /api/events/:id/invite",
  "POST /api/events/invites/:messageId/respond",
  "POST /api/matches/:id/meet",
  "POST /api/trades/offers/:ref/join",
  "POST /api/trades/offers/:ref/event",
  "POST /api/trades/offers/:ref/ready",
  "POST /api/show-crew/:eventId/note",
  "POST /api/show-crew/:eventId/pins",
];

// ---- Migration (additive, idempotent) ----
async function migrateScreeningNotice(db) {
  if (isPg(db)) {
    try { await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS screening_notice_version TEXT`); } catch (err) { console.error("screening-notice migrate", err.message || err); }
  } else {
    try { await db.exec(`ALTER TABLE users ADD COLUMN screening_notice_version TEXT`); } catch (_) { /* exists */ }
  }
  const serial = isPg(db) ? "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  await db.exec(`CREATE TABLE IF NOT EXISTS screening_notice_acks (
    id ${serial},
    user_id INTEGER NOT NULL,
    version TEXT NOT NULL,
    text_sha256 TEXT NOT NULL,
    acked_at TEXT NOT NULL,
    client_build TEXT
  )`);
  try { await db.exec(`CREATE INDEX IF NOT EXISTS idx_screening_acks_user ON screening_notice_acks(user_id)`); } catch (_) {}
  return backfillLegacyAcks(db);
}

// Members who acknowledged the live (v1) text before versioning get version v1 and
// one audit row (client_build 'backfill'). Re-running is a no-op.
async function backfillLegacyAcks(db) {
  const rows = await db.prepare(`SELECT id, screening_notice_at FROM users WHERE screening_notice_at IS NOT NULL AND screening_notice_at <> '' AND screening_notice_version IS NULL`).all();
  let n = 0;
  for (const r of rows) {
    const info = await db.prepare(`UPDATE users SET screening_notice_version=? WHERE id=? AND screening_notice_version IS NULL`).run(LEGACY_VERSION, r.id);
    if (info && Number(info.changes) === 0) continue;
    await db.prepare(`INSERT INTO screening_notice_acks (user_id, version, text_sha256, acked_at, client_build) VALUES (?,?,?,?,?)`)
      .run(r.id, LEGACY_VERSION, sha256(textFor(LEGACY_VERSION)), String(r.screening_notice_at), "backfill");
    n += 1;
  }
  if (n) console.log("[screening-notice] backfilled " + n + " existing acknowledgement(s) as " + LEGACY_VERSION);
  return n;
}

// ---- Ack (POST /api/me/notices { screening: true, screeningVersion }) ----
// Returns { status: 409, body } on a version mismatch (nothing written), else null after writing.
function checkAckVersion(body) {
  if (!body || !body.screening) return null;
  const has = body.screeningVersion != null && String(body.screeningVersion).trim() !== "";
  if (!has) return null;
  if (String(body.screeningVersion).trim() === currentVersion()) return null;
  return {
    status: 409,
    body: { error: "This notice changed. Please read the current version.", code: "screening_notice_version", notice: noticePayload() },
  };
}

async function recordAck(db, user, body, req) {
  const has = body.screeningVersion != null && String(body.screeningVersion).trim() !== "";
  const version = has ? currentVersion() : LEGACY_VERSION;
  const at = nowIso();
  let build = String(body.clientBuild || "").trim().slice(0, 60);
  if (!build && req && typeof req.get === "function") build = String(req.get("x-kandi-client") || "").slice(0, 20);
  if (!has) build = ("legacy " + build).trim();
  const fresh = await db.prepare(`SELECT screening_notice_at, screening_notice_version FROM users WHERE id=?`).get(user.id);
  const alreadyCurrent = fresh && fresh.screening_notice_at && fresh.screening_notice_version === currentVersion();
  // Never downgrade an account that already acknowledged the current version.
  if (!alreadyCurrent && !(fresh && fresh.screening_notice_version === version && fresh.screening_notice_at)) {
    await db.prepare(`UPDATE users SET screening_notice_at=?, screening_notice_version=? WHERE id=?`).run(at, version, user.id);
  }
  await db.prepare(`INSERT INTO screening_notice_acks (user_id, version, text_sha256, acked_at, client_build) VALUES (?,?,?,?,?)`)
    .run(user.id, version, sha256(textFor(version)), at, build);
}

function logBoot() {
  console.log("[screening-notice] enforcement " + (enforced() ? "ON" : "OFF (SCREENING_NOTICE_ENFORCE=off)") + ", version " + currentVersion());
}

module.exports = {
  TEXTS,
  TEXT_SHA256,
  BASE_VERSION,
  LEGACY_VERSION,
  CODE,
  HOLD_CODE,
  EXEMPT,
  GUARDED,
  get VERSION() { return currentVersion(); },
  get TEXT() { return currentText(); },
  sha256,
  enforced,
  ackedCurrent,
  isHeld,
  requiredBody,
  noticePayload,
  requireScreeningNotice,
  requireNotHeld,
  requireMemberCommsAllowed,
  memberComms,
  checkUser,
  publicScreeningNotice,
  migrateScreeningNotice,
  backfillLegacyAcks,
  checkAckVersion,
  recordAck,
  logBoot,
};
