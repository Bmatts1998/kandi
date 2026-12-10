"use strict";

// Spec A (Utah 13-67-105 / 15 U.S.C. 45g): the 24-hour fraud-ban response protocol.
// Boston approved Dec 8, 2026, 7:21 and 7:23 PM MT (via Launch & Trust Desk).
//
//   - fraud_cases: one open case per reported account; T0 = opened_at.
//   - fraud_case_events: append-only audit log (no update/delete path anywhere).
//   - fraud_case_recipients: frozen recipient list (messaged OR matched).
//   - fraud_case_evidence: full evidence freeze, survives block/report/unmatch/deletion.
//   - fraudCaseSweep (every 5 minutes, src/compliance-jobs.js): S0 alert, S1 T+4h reminder,
//     S2 T+8h responder alert, S3 T+12h automatic protective hold ONLY when FRAUD_HOLD_AUTO=on
//     (default off), S4 repeat every 4h, S5 day-1 flag; then the notice alerts after a fraud ban
//     (+30m, +2h, +20h, +23h, +24h).
//   - recordBan(): the one way a ban is recorded from the report queue, the case decision and
//     admin delete; the fraud question is required; fraud_ban_initiated_at is set once, never moved.
//   - Protective hold: hides the account and freezes member-to-member actions (403
//     account_on_hold); sets no banned_at, no ban_fraud, sends no 105 notices.
//   - Fallback responder: FRAUD_RESPONDER_USERNAMES (empty = none), /api/responder/* only.
//
// HOLDS (Boston has not decided): FRAUD_HOLD_AUTO off; FRAUD_RESPONDER_USERNAMES empty;
// responder reply templates (T1/T2) and the mistaken-ban correction email are stubs that send
// nothing until Boston approves their wording; notice variants A/B stay a stub (src/moderation.js).

const crypto = require("node:crypto");
const mailer = require("./email");
const contact = require("./contact");
const { retentionDays: takedownRetentionDays } = require("./takedown");
const banBlocklist = require("./ban-blocklist");

const ACTIVE = ["open", "held"];
const DECISIONS = new Set(["fraud_ban", "ordinary_ban", "reject"]);
const DEFAULT_ALERT_EMAIL = "raveheart.app@gmail.com";
const DEFAULT_KEYWORDS = "scam|send(ing)? money|gift ?card|crypto|wire|cash ?app|venmo|zelle|romance|catfish";
const DEFAULT_REASONS = ["scam or asking for money"];

// Neutral member message while an account is on hold (Spec A.4 item 5).
// PROPOSED wording: Boston approves the final text.
const HOLD_MESSAGE_PREFIX = "Your account is paused while our safety team reviews a report. You can still see your account. If you think this is a mistake, email ";

// Reply templates for affected members (A.5.2). STUB: no approved text yet, so nothing is sent.
const REPLY_TEMPLATES = {
  T1: { id: "T1", title: "What this notice means and how to report if you sent money", approved: false, text: "" },
  T2: { id: "T2", title: "How to report to the FTC and your bank", approved: false, text: "" },
};
// Mistaken-ban correction email (A.8, G7). STUB: no approved text yet.
const CORRECTION_TEMPLATE = { approved: false, text: "" };

// Spec B.3 "G" rows: every endpoint where one member reaches another. A held account gets
// 403 account_on_hold on all of them (A.4 item 3). Enforced in auth (src/server.js) and at the
// top of sendRequest (src/friend-requests.js).
const HOLD_GUARDED = [
  /^\/api\/chats\/[^/]+$/,
  /^\/api\/chats\/[^/]+\/disappear$/,
  /^\/api\/groups\/[^/]+\/messages$/,
  /^\/api\/groups\/[^/]+\/invite$/,
  /^\/api\/groups\/[^/]+\/join$/,
  /^\/api\/groups\/[^/]+\/requests\/[^/]+\/accept$/,
  /^\/api\/posts\/[^/]+\/comments$/,
  /^\/api\/posts\/[^/]+\/like$/,
  /^\/api\/users\/[^/]+\/follow$/,
  /^\/api\/stories\/[^/]+\/reply$/,
  /^\/api\/like$/,
  /^\/api\/friends\/request$/,
  /^\/api\/friends\/requests\/[^/]+\/respond$/, // accept only (decline is not guarded)
  /^\/api\/friends\/scan$/,
  /^\/api\/events\/[^/]+\/here-now\/add$/,
  /^\/api\/events\/[^/]+\/invite$/,
  /^\/api\/events\/invites\/[^/]+\/respond$/,
  /^\/api\/matches\/[^/]+\/meet$/,
  /^\/api\/trades\/offers\/[^/]+\/join$/,
  /^\/api\/trades\/offers\/[^/]+\/event$/,
  /^\/api\/trades\/offers\/[^/]+\/ready$/,
  /^\/api\/show-crew\/[^/]+\/note$/,
  /^\/api\/show-crew\/[^/]+\/pins$/,
];

function nowIso(ms) { return new Date(ms == null ? Date.now() : ms).toISOString(); }
function isPg(db) { return db && db.driver === "postgres"; }
function clip(s, n) { return String(s == null ? "" : s).trim().slice(0, n); }
function parseJson(raw, fallback) {
  if (raw == null || raw === "") return fallback;
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch (_) { return fallback; }
}
function ms(iso) {
  if (!iso) return NaN;
  let s = String(iso).trim();
  if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s)) s = s.replace(" ", "T") + "Z";
  return Date.parse(s);
}
// Audit rows never carry email addresses (A.8.1).
function scrub(v) {
  if (v == null) return v;
  if (typeof v === "string") return v.replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}/gi, "[email]");
  if (Array.isArray(v)) return v.map(scrub);
  if (typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = scrub(x); return o; }
  return v;
}
function sha256(s) { return crypto.createHash("sha256").update(String(s)).digest("hex"); }

function flagOn(v) { return ["on", "1", "true", "yes"].includes(String(v == null ? "" : v).trim().toLowerCase()); }
function minutes(v, d) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; }
function config(E = process.env) {
  const reasons = String(E.FRAUD_REPORT_REASONS || "").split(/[,;|]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  let keywords;
  try { keywords = new RegExp(String(E.FRAUD_KEYWORDS || DEFAULT_KEYWORDS), "i"); } catch (_) { keywords = new RegExp(DEFAULT_KEYWORDS, "i"); }
  const holdMode = String(E.FRAUD_HOLD_NOTICE_MODE || "none").trim().toLowerCase();
  const hm = /^treat_as_fraud_ban_after_hours:(\d+(?:\.\d+)?)$/.exec(holdMode);
  const ret = Number(E.FRAUD_CASE_RETENTION_DAYS);
  return {
    casesOn: String(E.FRAUD_CASES || "on").trim().toLowerCase() !== "off",
    reasons: reasons.length ? reasons : DEFAULT_REASONS,
    keywords,
    multiCount: Math.max(0, Math.floor(Number(E.FRAUD_MULTI_REPORT_COUNT) || 0)),
    remindMin: minutes(E.FRAUD_REMIND_MIN, 240),
    fallbackMin: minutes(E.FRAUD_FALLBACK_MIN, 480),
    holdMin: minutes(E.FRAUD_HOLD_MIN, 720),
    repeatMin: minutes(E.FRAUD_REPEAT_MIN, 240),
    day1Min: 1440,
    // HOLD: automatic hold stays off unless explicitly turned on (decision P5/P8).
    holdAuto: flagOn(E.FRAUD_HOLD_AUTO),
    holdNoticeAfterHours: hm ? Number(hm[1]) : null,
    responders: responderNames(E),
    responderEmailOverride: clip(E.FRAUD_RESPONDER_EMAIL_OVERRIDE, 200),
    retentionDays: Number.isFinite(ret) && ret > 0 ? Math.floor(ret) : takedownRetentionDays(E),
    freezeOnOpen: flagOn(E.FRAUD_FREEZE_ON_OPEN),
    alertEmail: String(E.REPORT_ALERT_EMAIL || DEFAULT_ALERT_EMAIL).trim(),
  };
}
function responderNames(E = process.env) {
  return new Set(String(E.FRAUD_RESPONDER_USERNAMES || "").split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean));
}

function holdMessage(E = process.env) { return HOLD_MESSAGE_PREFIX + contact.contactEmail(E) + "."; }
function isHeld(user) { return Boolean(user && user.hold_at); }
function holdBlocks(req) {
  if (String(req.method || "").toUpperCase() !== "POST") return false;
  const p = String(req.originalUrl || req.url || "").split("?")[0];
  if (!HOLD_GUARDED.some((re) => re.test(p))) return false;
  if (/^\/api\/friends\/requests\/[^/]+\/respond$/.test(p)) {
    const b = req.body || {};
    return b.accept === true || b.accept === "true" || b.response === "accept";
  }
  return true;
}
function holdError(E) { return { error: holdMessage(E), code: "account_on_hold" }; }
// Express middleware form (requireNotHeld), for routes that want it explicitly.
function requireNotHeld(req, res, next) {
  if (isHeld(req.user)) return res.status(403).json(holdError());
  return next();
}

// "within three days after the day on which the fraud ban is initiated": end of the third
// calendar day after the initiation day, Mountain Time (A.8; confirm with Boston).
function mtYmd(t) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}
function mtOffsetMin(t) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", timeZoneName: "shortOffset" }).formatToParts(new Date(t)).find((x) => x.type === "timeZoneName");
  const m = /GMT([+-])(\d+)(?::(\d+))?/.exec((part && part.value) || "");
  if (!m) return -420;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
}
function endOfMtDayPlus(t, days) {
  const [y, mo, d] = mtYmd(t).split("-").map(Number);
  const wall = Date.UTC(y, mo - 1, d + days, 23, 59, 59, 999);
  const off = mtOffsetMin(wall + 7 * 3600000);
  return wall - off * 60000;
}

async function addColumns(db, table, cols) {
  for (const [col, typ] of cols) {
    if (isPg(db)) {
      try { await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${col} ${typ}`); } catch (err) { console.error("fraud-cases migrate", table, col, err.message || err); }
    } else {
      try { await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${typ}`); } catch (_) { /* exists */ }
    }
  }
}

// Additive only. The backfill inserts derived chat_contacts rows (kind 'match') for existing
// matches and never changes an existing row (ON CONFLICT DO NOTHING).
async function migrateFraudCases(db) {
  const serial = isPg(db) ? "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  await db.exec(`CREATE TABLE IF NOT EXISTS fraud_cases (
    id ${serial},
    target_id INTEGER NOT NULL,
    target_username TEXT,
    opened_at TEXT NOT NULL,
    opened_by TEXT,
    source TEXT,
    trigger_report_ids TEXT,
    state TEXT NOT NULL DEFAULT 'open',
    priority INTEGER DEFAULT 0,
    alert0_at TEXT,
    remind1_at TEXT,
    fallback_at TEXT,
    hold_step_at TEXT,
    repeat_at TEXT,
    day1_at TEXT,
    hold_at TEXT,
    hold_by TEXT,
    hold_lifted_at TEXT,
    hold_lifted_by TEXT,
    decision TEXT,
    decision_at TEXT,
    decided_by INTEGER,
    decision_note TEXT,
    fraud_risk INTEGER,
    fraud_ban_initiated_at TEXT,
    notice_deadline_at TEXT,
    notice_extension_reason TEXT,
    notice_extension_at TEXT,
    notice_extension_by INTEGER,
    le_delay_until TEXT,
    le_delay_note TEXT,
    notified_at TEXT,
    alert_30m_at TEXT,
    alert_2h_at TEXT,
    alert_20h_at TEXT,
    alert_23h_at TEXT,
    alert_24h_at TEXT,
    hold_notice_at TEXT,
    evidence_frozen_at TEXT,
    recipients_frozen_at TEXT,
    closed_at TEXT,
    closed_by INTEGER,
    close_note TEXT,
    retain_until TEXT,
    police_hold INTEGER DEFAULT 0
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS fraud_case_events (
    id ${serial},
    case_id INTEGER,
    at TEXT NOT NULL,
    actor_id INTEGER,
    actor_role TEXT NOT NULL,
    event TEXT NOT NULL,
    detail TEXT,
    clock TEXT
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS fraud_case_recipients (
    id ${serial},
    case_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    username TEXT,
    source TEXT,
    last_message_at TEXT,
    matched_at TEXT,
    frozen_at TEXT,
    status TEXT DEFAULT 'active',
    UNIQUE (case_id, user_id)
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS fraud_case_evidence (
    id ${serial},
    case_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    data TEXT,
    captured_at TEXT,
    UNIQUE (case_id, kind, ref_id)
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS fraud_case_replies (
    id ${serial},
    case_id INTEGER NOT NULL,
    recipient_id INTEGER NOT NULL,
    template TEXT NOT NULL,
    content_hash TEXT,
    sent_at TEXT,
    UNIQUE (case_id, recipient_id, template)
  )`);
  for (const sql of [
    "CREATE INDEX IF NOT EXISTS idx_fraud_cases_target ON fraud_cases(target_id)",
    "CREATE INDEX IF NOT EXISTS idx_fraud_cases_state ON fraud_cases(state)",
    "CREATE INDEX IF NOT EXISTS idx_fraud_case_events_case ON fraud_case_events(case_id)",
    "CREATE INDEX IF NOT EXISTS idx_fraud_case_recipients_case ON fraud_case_recipients(case_id)",
    "CREATE INDEX IF NOT EXISTS idx_fraud_case_evidence_case ON fraud_case_evidence(case_id)",
  ]) { try { await db.exec(sql); } catch (_) {} }
  await addColumns(db, "users", [["hold_at", "TEXT"], ["hold_case_id", "INTEGER"], ["fraud_ban_initiated_at", "TEXT"]]);
  await backfillMatchContacts(db);
}

async function backfillMatchContacts(db) {
  try {
    const rows = await db.prepare(`SELECT a_id, b_id, created_at FROM matches`).all();
    let n = 0;
    for (const m of rows || []) {
      for (const [u, o] of [[m.a_id, m.b_id], [m.b_id, m.a_id]]) {
        const r = await db.prepare(`INSERT INTO chat_contacts (user_id, other_id, last_message_at, kind, matched_at) VALUES (?,?,?,?,?) ON CONFLICT (user_id, other_id) DO NOTHING`).run(Number(u), Number(o), null, "match", m.created_at || null);
        n += Number((r && r.changes) || 0);
      }
    }
    if (n) console.log("[fraud-cases] chat_contacts match backfill inserted " + n + " row(s)");
    return n;
  } catch (err) { console.error("[fraud-cases] match backfill failed:", err && err.message); return 0; }
}

function createFraudCases({ getDb, isAdminUser, isFraudResponder, notifyPush, publicBase, env, moderation, deleteSessions, now: nowFn }) {
  const db = () => getDb();
  const E = env || process.env;
  const clockNow = () => (nowFn ? nowFn() : Date.now());
  const cfg = () => config(E);
  const base = () => ((publicBase && publicBase()) || "https://raveheart.app").replace(/\/$/, "");
  const caseLink = (id) => base() + "/fraud-cases.html#case-" + id;

  async function getCase(id) { return db().prepare(`SELECT * FROM fraud_cases WHERE id=?`).get(Number(id)); }
  async function activeCaseFor(targetId) {
    return db().prepare(`SELECT * FROM fraud_cases WHERE target_id=? AND state IN ('open','held') ORDER BY id DESC LIMIT 1`).get(Number(targetId));
  }
  async function latestCaseFor(targetId) {
    return db().prepare(`SELECT * FROM fraud_cases WHERE target_id=? ORDER BY id DESC LIMIT 1`).get(Number(targetId));
  }

  function clockOf(c, t) {
    if (!c) return { now: nowIso(t) };
    const t0 = ms(c.opened_at);
    return {
      opened_at: c.opened_at || null,
      fraud_ban_initiated_at: c.fraud_ban_initiated_at || null,
      deadline: c.notice_deadline_at || null,
      now: nowIso(t),
      hours_since_T0: Number.isFinite(t0) ? Math.round(((t - t0) / 3600000) * 100) / 100 : null,
    };
  }

  // Append-only audit log (A.8.1). There is no update or delete path for these rows.
  async function logEvent(caseId, event, { actorId = null, role = "system", detail = null, at } = {}) {
    const t = at != null ? at : clockNow();
    const c = caseId ? await getCase(caseId) : null;
    try {
      await db().prepare(`INSERT INTO fraud_case_events (case_id, at, actor_id, actor_role, event, detail, clock) VALUES (?,?,?,?,?,?,?)`)
        .run(caseId ? Number(caseId) : null, nowIso(t), actorId != null ? Number(actorId) : null, role, event, detail ? JSON.stringify(scrub(detail)) : null, JSON.stringify(clockOf(c, t)));
    } catch (err) { console.error("[fraud-cases] log", event, err && err.message); }
  }

  async function adminUsers() {
    const rows = await db().prepare(`SELECT id, username, is_admin, email FROM users`).all();
    return (rows || []).filter((u) => isAdminUser(u));
  }
  async function responderUsers() {
    const names = cfg().responders;
    if (!names.size) return [];
    const rows = await db().prepare(`SELECT id, username, email, is_admin FROM users`).all();
    return (rows || []).filter((u) => names.has(String(u.username || "").toLowerCase()));
  }

  async function sendEmail(to, subject, text, tag) {
    if (!to) return { sent: false, why: "no address" };
    if (!mailer.canSend(E)) { console.log("[fraud-cases] alert not emailed (no mail provider): " + subject); return { sent: false, why: "no mail provider" }; }
    try {
      const html = "<pre style=\"font:14px/1.5 -apple-system,sans-serif;white-space:pre-wrap\">" + String(text).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + "</pre>";
      const r = await mailer.sendMail({ to, subject, text, html, tag: tag || "fraud-case" }, E);
      return { sent: Boolean(r && r.sent) };
    } catch (err) { console.error("[fraud-cases] alert email failed:", err && err.message); return { sent: false, why: "send failed" }; }
  }
  async function pushTo(ids, payload) {
    let sent = 0; let failed = 0;
    if (!notifyPush) return { sent, failed };
    for (const id of ids) {
      try { const r = await notifyPush(id, payload); if (r && Number(r.sent) > 0) sent++; else if (r && r.error) failed++; } catch (_) { failed++; }
    }
    return { sent, failed };
  }
  // Boston = REPORT_ALERT_EMAIL plus push to every admin account.
  async function alertBoston(c, subject, text, { emailOnly = false } = {}) {
    const mail = await sendEmail(cfg().alertEmail, subject, text, "fraud-case");
    const push = emailOnly ? { sent: 0, failed: 0 } : await pushTo((await adminUsers()).map((u) => Number(u.id)), { type: "admin-report", reportId: "case-" + (c ? c.id : ""), reason: subject });
    return { email: mail.sent ? "sent" : "failed", push };
  }
  // The responder gets mail at their own address (A.5.1) or FRAUD_RESPONDER_EMAIL_OVERRIDE.
  async function alertResponders(c, subject, text, { emailOnly = false } = {}) {
    const list = await responderUsers();
    if (!list.length) return null;
    const override = cfg().responderEmailOverride;
    let emailed = 0;
    for (const u of list) {
      const r = await sendEmail(override || u.email, subject, text, "fraud-case");
      if (r.sent) emailed++;
    }
    const push = emailOnly ? { sent: 0, failed: 0 } : await pushTo(list.map((u) => Number(u.id)), { type: "admin-report", reportId: "case-" + (c ? c.id : ""), reason: subject });
    return { responders: list.length, emailed, push };
  }

  function caseSummary(c, extra) {
    return [
      extra || "",
      "",
      "Fraud case #" + c.id + (Number(c.priority) === 1 ? " (HIGH PRIORITY)" : ""),
      "Account: @" + (c.target_username || c.target_id) + " (id " + c.target_id + ")",
      "Opened: " + c.opened_at + " (" + (c.source || "report") + ")",
      "State: " + c.state,
      "Open the case: " + caseLink(c.id),
    ].join("\n");
  }

  // ---- opening (A.3.1) ----
  function reasonIsFraud(report) {
    const r = String(report.reason || "").trim().toLowerCase();
    if (cfg().reasons.includes(r)) return true;
    if (report.kind === "misconduct" && cfg().keywords.test(String(report.details || ""))) return true;
    return false;
  }

  async function maybeOpenFraudCase(report) {
    if (!cfg().casesOn) return null;
    if (!report || !Number(report.target_id)) return null;
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(Number(report.target_id));
    if (!target || isAdminUser(target) || Number(target.is_demo)) return null;
    let trigger = reasonIsFraud(report) ? "reason" : null;
    const existing = await activeCaseFor(target.id);
    if (!trigger && cfg().multiCount > 0) {
      const since = nowIso(clockNow() - 7 * 86400000);
      const rows = await db().prepare(`SELECT DISTINCT reporter_id FROM reports WHERE target_id=? AND created_at>=?`).all(target.id, since);
      if ((rows || []).length >= cfg().multiCount) trigger = "multi_report";
    }
    if (!trigger) {
      // A later report about an account that already has an open case attaches to it.
      if (existing) await attachReport(existing, report);
      return existing || null;
    }
    if (existing) { await attachReport(existing, report); return getCase(existing.id); }
    return openCase({ target, source: trigger === "multi_report" ? "multi_report" : "report", reportIds: [Number(report.id)], highPriority: Number(report.priority) === 1 });
  }

  async function attachReport(c, report) {
    const ids = parseJson(c.trigger_report_ids, []);
    if (ids.includes(Number(report.id))) return;
    ids.push(Number(report.id));
    await db().prepare(`UPDATE fraud_cases SET trigger_report_ids=?, priority=CASE WHEN CAST(? AS integer)=1 THEN 1 ELSE priority END WHERE id=?`).run(JSON.stringify(ids), Number(report.priority) === 1 ? 1 : 0, c.id);
    await logEvent(c.id, "report_attached", { detail: { reportId: Number(report.id), reason: report.reason || "" } });
  }

  async function openCase({ target, source, reportIds, actorId = null, role = "system", note = "", highPriority = false, skipAlert = false }) {
    const t = clockNow();
    const existing = await activeCaseFor(target.id);
    if (existing) return existing;
    const info = await db().prepare(`INSERT INTO fraud_cases (target_id, target_username, opened_at, opened_by, source, trigger_report_ids, state, priority) VALUES (?,?,?,?,?,?,?,?)`)
      .run(Number(target.id), target.username || "", nowIso(t), actorId != null ? String(actorId) : "system", source, JSON.stringify(reportIds || []), "open", highPriority ? 1 : 0);
    let c = info && info.lastInsertRowid ? await getCase(info.lastInsertRowid) : null;
    if (!c) c = await activeCaseFor(target.id);
    await logEvent(c.id, "case_opened", { actorId, role, detail: { source, reportIds: reportIds || [], note: clip(note, 500) } });
    await freezeRecipients(c.id, { actorId, role });
    if (cfg().freezeOnOpen) await freezeEvidence(c.id, { actorId, role, why: "case_opened" });
    if (!skipAlert) await stepS0(await getCase(c.id), t);
    return getCase(c.id);
  }

  // ---- recipients (A.6) ----
  async function freezeRecipients(caseId, { actorId = null, role = "system" } = {}) {
    const c = await getCase(caseId);
    if (!c) return null;
    const list = await moderation.fraudRecipients(c.target_id);
    const at = nowIso(clockNow());
    const counts = {};
    for (const r of list) {
      const u = await db().prepare(`SELECT id, username FROM users WHERE id=?`).get(r.userId);
      const status = u ? "active" : "skipped_deleted";
      const prev = await db().prepare(`SELECT * FROM fraud_case_recipients WHERE case_id=? AND user_id=?`).get(c.id, r.userId);
      if (!prev) {
        await db().prepare(`INSERT INTO fraud_case_recipients (case_id, user_id, username, source, last_message_at, matched_at, frozen_at, status) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (case_id, user_id) DO NOTHING`)
          .run(c.id, r.userId, u ? (u.username || "") : "", r.source, r.lastMessageAt || null, r.matchedAt || null, at, status);
      } else {
        // The list only grows; a later message upgrades "match" to the messaged source.
        const src = prev.source === "match" || r.source !== "match" ? r.source : prev.source;
        const last = String(r.lastMessageAt || "") > String(prev.last_message_at || "") ? r.lastMessageAt : prev.last_message_at;
        await db().prepare(`UPDATE fraud_case_recipients SET source=?, last_message_at=?, matched_at=COALESCE(matched_at, ?) WHERE id=?`).run(src, last || null, r.matchedAt || null, prev.id);
      }
    }
    // Members who deleted their account since the list was frozen.
    const rows = await db().prepare(`SELECT r.id, r.source, r.status, u.id AS uid FROM fraud_case_recipients r LEFT JOIN users u ON u.id=r.user_id WHERE r.case_id=?`).all(c.id);
    for (const r of rows || []) {
      if (!r.uid && r.status !== "skipped_deleted") await db().prepare(`UPDATE fraud_case_recipients SET status='skipped_deleted' WHERE id=?`).run(r.id);
      const key = r.uid ? r.source : "skipped_deleted";
      counts[key] = (counts[key] || 0) + 1;
    }
    await db().prepare(`UPDATE fraud_cases SET recipients_frozen_at=? WHERE id=?`).run(at, c.id);
    await logEvent(c.id, "recipients_frozen", { actorId, role, detail: { total: (rows || []).length, bySource: counts } });
    return counts;
  }

  async function frozenRecipients(caseId) {
    const rows = await db().prepare(`SELECT * FROM fraud_case_recipients WHERE case_id=? ORDER BY id`).all(Number(caseId));
    return rows || [];
  }

  // ---- evidence freeze (A.9) ----
  async function freezeEvidence(caseId, { actorId = null, role = "system", why = "" } = {}) {
    const c = await getCase(caseId);
    if (!c) return null;
    const at = nowIso(clockNow());
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(c.target_id);
    const counts = { profile: 0, messages: 0, crewMessages: 0, chatFilesHeld: 0, photoFilesHeld: 0 };
    const put = async (kind, ref, data) => {
      const r = await db().prepare(`INSERT INTO fraud_case_evidence (case_id, kind, ref_id, data, captured_at) VALUES (?,?,?,?,?) ON CONFLICT (case_id, kind, ref_id) DO NOTHING`)
        .run(c.id, kind, String(ref), JSON.stringify(data), at);
      return Number((r && r.changes) || 0);
    };
    const chatIds = [];
    const photoIds = [];
    if (target) {
      const snap = {
        id: Number(target.id), username: target.username || "", name: target.name || "", age: target.age == null ? null : Number(target.age),
        bio: target.bio || "", homeLocation: target.home_location || "", createdAt: target.created_at || null,
        photos: (parseJson(target.photos, []) || []).filter(Boolean).map((m) => ({ type: m.type || "file", url: m.url || "", poster: m.poster || null, caption: m.caption || "" })),
      };
      counts.profile += await put("profile", "profile:" + sha256(JSON.stringify(snap)).slice(0, 16), snap);
      const uploadId = (u) => { const m = /\/uploads\/([^/?#]+)/.exec(String(u || "")); return m ? decodeURIComponent(m[1]) : ""; };
      for (const ph of snap.photos) { photoIds.push(uploadId(ph.url)); if (ph.poster) photoIds.push(uploadId(ph.poster)); }
    }
    // Every message the target sent or received in every match (no 200-message cap).
    try {
      const matches = await db().prepare(`SELECT id, a_id, b_id FROM matches WHERE a_id=? OR b_id=?`).all(c.target_id, c.target_id);
      for (const m of matches || []) {
        const rows = await db().prepare(`SELECT * FROM messages WHERE match_id=? ORDER BY id`).all(m.id);
        for (const row of rows || []) {
          const data = { id: Number(row.id), matchId: Number(m.id), aId: Number(m.a_id), bId: Number(m.b_id), fromId: Number(row.from_id), text: row.text || "", at: row.created_at || null, attachType: row.attach_type || null, mediaId: row.media_id || null, posterId: row.poster_id || null, linkUrl: row.link_url || null };
          counts.messages += await put("message", row.id, data);
          if (row.media_id) chatIds.push(row.media_id);
          if (row.poster_id) chatIds.push(row.poster_id);
        }
      }
    } catch (err) { console.error("[fraud-cases] evidence messages:", err && err.message); }
    // Every message in every crew the target is in.
    try {
      const crews = await db().prepare(`SELECT crew_id FROM crew_members WHERE user_id=? UNION SELECT crew_id FROM crew_messages WHERE from_id=?`).all(c.target_id, c.target_id);
      for (const cr of crews || []) {
        const rows = await db().prepare(`SELECT * FROM crew_messages WHERE crew_id=? ORDER BY id`).all(cr.crew_id);
        for (const row of rows || []) {
          counts.crewMessages += await put("crew_message", row.id, { id: Number(row.id), crewId: Number(row.crew_id), fromId: Number(row.from_id), text: row.text || "", at: row.created_at || null, mediaId: row.media_id || null });
          if (row.media_id) chatIds.push(row.media_id);
        }
      }
    } catch (_) { /* crews tables differ */ }
    for (const id of Array.from(new Set(chatIds.filter(Boolean)))) {
      try { const r = await db().prepare(`UPDATE chat_files SET held=1 WHERE id=? AND COALESCE(held,0)=0`).run(id); counts.chatFilesHeld += Number((r && r.changes) || 0); } catch (_) {}
    }
    for (const id of Array.from(new Set(photoIds.filter(Boolean)))) {
      try { const r = await db().prepare(`UPDATE photo_files SET held=1 WHERE id=? AND COALESCE(held,0)=0`).run(id); counts.photoFilesHeld += Number((r && r.changes) || 0); } catch (_) {}
    }
    // Device ids / IPs (user_devices) are NOT snapshotted: decision P9 is open.
    await db().prepare(`UPDATE fraud_cases SET evidence_frozen_at=? WHERE id=?`).run(at, c.id);
    await logEvent(c.id, "evidence_frozen", { actorId, role, detail: Object.assign({ why }, counts) });
    return counts;
  }

  // ---- protective hold (A.4) ----
  async function placeHold(caseId, { actorId = null, role = "system", note = "", auto = false } = {}) {
    const c = await getCase(caseId);
    if (!c || !ACTIVE.includes(c.state)) return { error: "This case isn't open.", status: 409 };
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(c.target_id);
    if (!target) return { error: "That account no longer exists.", status: 409 };
    if (isAdminUser(target)) return { error: "Admin accounts can't be put on hold.", status: 400 };
    if (target.banned_at) return { error: "That account is already banned.", status: 409 };
    if (c.state === "held" && target.hold_at) return { ok: true, already: true };
    const at = nowIso(clockNow());
    // No banned_at, no ban_fraud, no 105 notices: a hold is not a fraud ban.
    await db().prepare(`UPDATE users SET hold_at=?, hold_case_id=? WHERE id=?`).run(at, c.id, target.id);
    await db().prepare(`UPDATE fraud_cases SET state='held', hold_at=?, hold_by=?, hold_lifted_at=NULL, hold_lifted_by=NULL WHERE id=?`).run(at, auto ? "auto" : String(actorId), c.id);
    await logEvent(c.id, auto ? "hold_auto_placed" : "hold_placed", { actorId, role, detail: { note: clip(note, 500) } });
    await freezeEvidence(c.id, { actorId, role, why: "hold" });
    return { ok: true };
  }

  async function liftHold(caseId, { actorId = null, role = "system", note = "", nextState = "open", silent = false } = {}) {
    const c = await getCase(caseId);
    if (!c) return { error: "Case not found.", status: 404 };
    const at = nowIso(clockNow());
    await db().prepare(`UPDATE users SET hold_at=NULL, hold_case_id=NULL WHERE id=? AND hold_case_id=?`).run(c.target_id, c.id);
    if (c.hold_at && !c.hold_lifted_at) {
      await db().prepare(`UPDATE fraud_cases SET hold_lifted_at=?, hold_lifted_by=?, state=CASE WHEN state='held' THEN CAST(? AS text) ELSE state END WHERE id=?`).run(at, actorId != null ? String(actorId) : "system", nextState, c.id);
      await logEvent(c.id, "hold_lifted", { actorId, role, detail: { note: clip(note, 500) } });
      // Boston is alerted at once on every lift (A.4 item 7).
      if (!silent) await alertBoston(await getCase(c.id), "Raveheart fraud case #" + c.id + ": hold lifted", caseSummary(await getCase(c.id), "The protective hold on this account was lifted by " + (role === "system" ? "the system" : role + " " + actorId) + ". Note: " + clip(note, 300)));
    }
    return { ok: true };
  }

  // Banned members' email and username go on the one-way signup blocklist. A failure here never undoes the ban.
  async function blocklistBan(target) {
    try { await banBlocklist.recordBan(db(), target); } catch (err) { console.error("[ban-blocklist] store failed:", err && err.message); }
  }

  // ---- recordBan (A.8) ----
  // Every ban from the report queue, the case decision endpoint and admin delete goes through here.
  async function recordBan({ targetId, fraudRisk, note, actorId = null, role = "admin", caseId = null, reason = "", decision = null }) {
    if (fraudRisk !== true && fraudRisk !== false) {
      const err = new Error("Answer the fraud question: is this a ban because of a significant risk the member will try to get money from another member by fraud?");
      err.status = 400; err.code = "fraud_risk_required";
      throw err;
    }
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(Number(targetId));
    if (!target) { const err = new Error("That account no longer exists."); err.status = 409; throw err; }
    const t = clockNow();
    const at = nowIso(t);
    let c = caseId ? await getCase(caseId) : await activeCaseFor(target.id);
    const banReason = clip(note, 500) || clip(reason, 200) || "";
    if (!fraudRisk) {
      await db().prepare(`UPDATE users SET banned_at=?, ban_reason=?, ban_fraud=0, hold_at=NULL, hold_case_id=NULL WHERE id=?`).run(at, banReason, target.id);
      await blocklistBan(target);
      if (deleteSessions) await deleteSessions(target.id);
      if (c && ACTIVE.includes(c.state)) {
        if (c.hold_at && !c.hold_lifted_at) await liftHold(c.id, { actorId, role, note: "ordinary ban recorded", nextState: "ordinary_ban", silent: true });
        await db().prepare(`UPDATE fraud_cases SET state='ordinary_ban', decision='ordinary_ban', decision_at=?, decided_by=?, decision_note=?, fraud_risk=0 WHERE id=?`).run(at, actorId, banReason, c.id);
        await freezeEvidence(c.id, { actorId, role, why: "decision" });
      }
      await logEvent(c ? c.id : null, "decision_recorded", { actorId, role, detail: { targetId: Number(target.id), targetUsername: target.username || "", decision: "ordinary_ban", fraudRisk: false, note: banReason, judgment: "recorded as not fraud-risk by " + role + " " + actorId } });
      return { ok: true, fraud: false, caseId: c ? Number(c.id) : null, notices: 0 };
    }
    // Fraud-risk ban. Make sure there is a case to carry the clock and the audit trail.
    if (!c || !(ACTIVE.includes(c.state) || c.state === "fraud_ban")) {
      c = await openCase({ target, source: "manual", reportIds: [], actorId, role, note: "opened when a fraud ban was recorded", skipAlert: true });
      await db().prepare(`UPDATE fraud_cases SET alert0_at=COALESCE(alert0_at, ?) WHERE id=?`).run(at, c.id);
    }
    const before = await db().prepare(`SELECT fraud_ban_initiated_at FROM users WHERE id=?`).get(target.id);
    await db().prepare(`UPDATE users SET banned_at=?, ban_reason=?, ban_fraud=1, fraud_ban_initiated_at=COALESCE(fraud_ban_initiated_at, ?), hold_at=NULL, hold_case_id=NULL WHERE id=?`).run(at, banReason, at, target.id);
    await blocklistBan(target);
    if (deleteSessions) await deleteSessions(target.id);
    const u = await db().prepare(`SELECT * FROM users WHERE id=?`).get(target.id);
    const initiated = u.fraud_ban_initiated_at || at;
    if (c.hold_at && !c.hold_lifted_at) await liftHold(c.id, { actorId, role, note: "fraud ban recorded", nextState: "fraud_ban", silent: true });
    // Immutable: only set when empty.
    await db().prepare(`UPDATE fraud_cases SET fraud_ban_initiated_at=COALESCE(fraud_ban_initiated_at, ?) WHERE id=?`).run(initiated, c.id);
    c = await getCase(c.id);
    if (!c.notice_deadline_at) {
      await db().prepare(`UPDATE fraud_cases SET notice_deadline_at=? WHERE id=?`).run(nowIso(ms(c.fraud_ban_initiated_at) + 24 * 3600000), c.id);
    }
    await db().prepare(`UPDATE fraud_cases SET state='fraud_ban', decision=COALESCE(CAST(? AS text), 'fraud_ban'), decision_at=?, decided_by=?, decision_note=?, fraud_risk=1 WHERE id=?`).run(decision || "fraud_ban", at, actorId, banReason, c.id);
    await logEvent(c.id, "decision_recorded", { actorId, role, detail: { targetId: Number(target.id), decision: "fraud_ban", fraudRisk: true, note: banReason } });
    if (!before || !before.fraud_ban_initiated_at) await logEvent(c.id, "fraud_ban_initiated", { actorId, role, detail: { at: initiated } });
    await freezeEvidence(c.id, { actorId, role, why: "decision" });
    await freezeRecipients(c.id, { actorId, role });
    const sent = await runCaseNotices(await getCase(c.id));
    return { ok: true, fraud: true, caseId: Number(c.id), notices: sent ? sent.length : 0, held: sent === null };
  }

  // ---- match-only notices held (FRAUD_NOTIFY_MATCH_ONLY, default off) ----
  const MATCH_ONLY_HELD = "held, wording not approved";
  function matchOnlyNoticesOn() { return flagOn(E.FRAUD_NOTIFY_MATCH_ONLY); }

  async function casesForBanned(bannedId, caseId) {
    if (caseId) { const c = await getCase(caseId); return c ? [c] : []; }
    const rows = await db().prepare(`SELECT * FROM fraud_cases WHERE target_id=? AND fraud_ban_initiated_at IS NOT NULL ORDER BY id DESC LIMIT 1`).all(Number(bannedId));
    return rows || [];
  }

  async function heldEventExists(caseId, recipientId) {
    const rows = await db().prepare(`SELECT detail FROM fraud_case_events WHERE event='notice_match_only_held' AND (case_id=? OR (case_id IS NULL AND ? IS NULL))`).all(caseId, caseId);
    return (rows || []).some((e) => { try { return Number(JSON.parse(e.detail || "{}").recipientId) === Number(recipientId); } catch (_) { return false; } });
  }

  // Called by moderation.fraudBanNotify for each match-only recipient it skipped because
  // FRAUD_NOTIFY_MATCH_ONLY is off. Marks the frozen-list row held and logs it once.
  async function onMatchOnlyHeld({ bannedId, caseId = null, recipients = [] }) {
    const cases = await casesForBanned(bannedId, caseId);
    for (const h of recipients) {
      for (const c of cases) {
        await db().prepare(`UPDATE fraud_case_recipients SET status=? WHERE case_id=? AND user_id=? AND status='active'`).run(MATCH_ONLY_HELD, c.id, h.userId);
      }
      const cid = cases.length ? Number(cases[0].id) : null;
      if (await heldEventExists(cid, h.userId)) continue;
      await logEvent(cid, "notice_match_only_held", { detail: { bannedId: Number(bannedId), recipientId: Number(h.userId), source: "match", status: MATCH_ONLY_HELD, flag: "FRAUD_NOTIFY_MATCH_ONLY off" } });
    }
  }

  // Creates and sends the notices for a fraud-ban case from the frozen list. Returns null while a
  // law-enforcement delay holds them.
  async function runCaseNotices(c, t = clockNow()) {
    if (!c || !c.fraud_ban_initiated_at) return [];
    if (c.le_delay_until && t < ms(c.le_delay_until)) {
      await logEvent(c.id, "notices_held_le_delay", { detail: { until: c.le_delay_until } });
      return null;
    }
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(c.target_id) || { id: c.target_id, username: c.target_username };
    // Held match-only recipients are passed again only once the flag is on (and before the deadline).
    const release = matchOnlyNoticesOn() && !(c.notice_deadline_at && t >= ms(c.notice_deadline_at));
    const rows = (await frozenRecipients(c.id)).filter((r) => r.status === "active" || (release && r.status === MATCH_ONLY_HELD));
    const recipients = rows.map((r) => ({ userId: Number(r.user_id), lastMessageAt: r.last_message_at || null, matchedAt: r.matched_at || null, source: r.source }));
    const sent = await moderation.fraudBanNotify(target, { caseId: c.id, deadlineAt: c.notice_deadline_at, recipients, initiatedAt: c.fraud_ban_initiated_at });
    for (const s of sent) await logEvent(c.id, "notice_created", { detail: { recipientId: Number(s.userId), noticeId: s.noticeId, source: s.source, channels: s.channels } });
    // A held recipient that was released (flag turned on) goes back to active on the frozen list.
    const heldBefore = new Set(rows.filter((r) => r.status === MATCH_ONLY_HELD).map((r) => Number(r.user_id)));
    for (const s of sent) {
      if (!heldBefore.has(Number(s.userId))) continue;
      await db().prepare(`UPDATE fraud_case_recipients SET status='active' WHERE case_id=? AND user_id=? AND status=?`).run(c.id, s.userId, MATCH_ONLY_HELD);
      await logEvent(c.id, "notice_match_only_released", { detail: { recipientId: Number(s.userId), noticeId: s.noticeId, flag: "FRAUD_NOTIFY_MATCH_ONLY on" } });
    }
    await db().prepare(`UPDATE fraud_cases SET notified_at=COALESCE(notified_at, ?) WHERE id=?`).run(nowIso(t), c.id);
    return sent;
  }

  // ---- ladder (A.3.2) ----
  async function stepS0(c, t) {
    if (!c || c.alert0_at) return false;
    await db().prepare(`UPDATE fraud_cases SET alert0_at=? WHERE id=? AND alert0_at IS NULL`).run(nowIso(t), c.id);
    const reports = parseJson(c.trigger_report_ids, []);
    let reasons = [];
    let reporters = 0;
    if (reports.length) {
      const rows = await db().prepare(`SELECT reason, reporter_id FROM reports WHERE target_id=?`).all(c.target_id);
      reasons = Array.from(new Set((rows || []).map((r) => r.reason).filter(Boolean)));
      reporters = new Set((rows || []).map((r) => Number(r.reporter_id))).size;
    }
    const holdLine = cfg().holdAuto ? "If no one decides, the account is put on a protective hold automatically at T+" + Math.round(cfg().holdMin / 60) + "h." : "Automatic hold is OFF; if no one decides, reminders continue.";
    const text = caseSummary(c, (Number(c.priority) === 1 ? "HIGH PRIORITY. " : "") + "A fraud case opened. No one has decided yet.\nReason(s): " + (reasons.join(", ") || "(manual)") + "\nReporters: " + reporters + "\n" + holdLine + "\nThe Utah notice clock starts only when a person records a fraud ban.");
    const r = await alertBoston(c, (Number(c.priority) === 1 ? "HIGH PRIORITY: " : "") + "Raveheart fraud case #" + c.id + " opened: @" + (c.target_username || c.target_id), text);
    await logEvent(c.id, "alert_s0_sent", { at: t, detail: r });
    return true;
  }

  async function sweepCase(c, t, result) {
    const C = cfg();
    const t0 = ms(c.opened_at);
    if (!Number.isFinite(t0)) return;
    if (!c.alert0_at) { await stepS0(c, t); result.s0++; c = await getCase(c.id); }
    if (c.state === "open" && !c.remind1_at && t >= t0 + C.remindMin * 60000) {
      await db().prepare(`UPDATE fraud_cases SET remind1_at=? WHERE id=?`).run(nowIso(t), c.id);
      const r = await alertBoston(c, "Reminder: Raveheart fraud case #" + c.id + " still needs a decision", caseSummary(c, "This case is still open after " + Math.round((t - t0) / 3600000) + " hours. No one has decided yet."));
      await logEvent(c.id, "reminder_s1", { at: t, detail: r });
      result.s1++;
    }
    if (!c.fallback_at && t >= t0 + C.fallbackMin * 60000) {
      await db().prepare(`UPDATE fraud_cases SET fallback_at=? WHERE id=?`).run(nowIso(t), c.id);
      const r = await alertResponders(c, "Fraud case #" + c.id + " needs a decision; Boston has not acted in " + Math.round(C.fallbackMin / 60) + " hours", caseSummary(c, "Fraud case #" + c.id + " needs a decision; Boston has not acted in " + Math.round(C.fallbackMin / 60) + " hours. Follow the fraud-case playbook."));
      if (r) await logEvent(c.id, "fallback_alert_s2", { at: t, detail: r });
      else await logEvent(c.id, "no_responder_configured", { at: t });
      result.s2++;
    }
    if (!c.hold_step_at && t >= t0 + C.holdMin * 60000) {
      await db().prepare(`UPDATE fraud_cases SET hold_step_at=?, repeat_at=? WHERE id=?`).run(nowIso(t), nowIso(t), c.id);
      if (C.holdAuto && c.state === "open") {
        const h = await placeHold(c.id, { auto: true, note: "automatic hold at T+" + Math.round(C.holdMin / 60) + "h" });
        const fresh = await getCase(c.id);
        const msg = h.ok ? "Hold placed automatically; no one has decided." : "Automatic hold could not be placed: " + (h.error || "unknown");
        const b = await alertBoston(fresh, "Raveheart fraud case #" + c.id + ": " + (h.ok ? "hold placed automatically" : "automatic hold failed"), caseSummary(fresh, msg));
        const rr = await alertResponders(fresh, "Raveheart fraud case #" + c.id + ": " + (h.ok ? "hold placed automatically" : "automatic hold failed"), caseSummary(fresh, msg));
        await logEvent(c.id, "alert_s3_sent", { at: t, detail: { held: Boolean(h.ok), boston: b, responder: rr } });
      } else {
        // Hold config off: S3 becomes another reminder to both; the case stays open.
        const msg = "Still no decision after " + Math.round(C.holdMin / 60) + " hours. Automatic hold is off, so the account is still active.";
        const b = await alertBoston(c, "Reminder: Raveheart fraud case #" + c.id + " undecided at " + Math.round(C.holdMin / 60) + "h", caseSummary(c, msg));
        const rr = await alertResponders(c, "Reminder: Raveheart fraud case #" + c.id + " undecided at " + Math.round(C.holdMin / 60) + "h", caseSummary(c, msg));
        await logEvent(c.id, "reminder_s3_hold_off", { at: t, detail: { boston: b, responder: rr } });
      }
      result.s3++;
      c = await getCase(c.id);
    } else if (c.hold_step_at && ACTIVE.includes(c.state) && t >= ms(c.repeat_at || c.hold_step_at) + C.repeatMin * 60000) {
      await db().prepare(`UPDATE fraud_cases SET repeat_at=? WHERE id=?`).run(nowIso(t), c.id);
      const msg = "Fraud case #" + c.id + " is still undecided (" + Math.round((t - t0) / 3600000) + " hours since it opened).";
      const b = await alertBoston(c, "Reminder: Raveheart fraud case #" + c.id + " still undecided", caseSummary(c, msg));
      const rr = await alertResponders(c, "Reminder: Raveheart fraud case #" + c.id + " still undecided", caseSummary(c, msg));
      await logEvent(c.id, "reminder_s4", { at: t, detail: { boston: b, responder: rr } });
      result.s4++;
    }
    if (!c.day1_at && ACTIVE.includes(c.state) && t >= t0 + C.day1Min * 60000) {
      await db().prepare(`UPDATE fraud_cases SET day1_at=? WHERE id=?`).run(nowIso(t), c.id);
      const msg = "Case still undecided at 24h.";
      const b = await alertBoston(c, "Raveheart fraud case #" + c.id + ": still undecided at 24h", caseSummary(c, msg), { emailOnly: true });
      const rr = await alertResponders(c, "Raveheart fraud case #" + c.id + ": still undecided at 24h", caseSummary(c, msg), { emailOnly: true });
      await logEvent(c.id, "day1_flag_s5", { at: t, detail: { boston: b, responder: rr } });
      result.s5++;
    }
    // FRAUD_HOLD_NOTICE_MODE=treat_as_fraud_ban_after_hours:N (decision P8; default none).
    if (C.holdNoticeAfterHours != null && c.state === "held" && c.hold_at && !c.hold_notice_at && t >= ms(c.hold_at) + C.holdNoticeAfterHours * 3600000) {
      await db().prepare(`UPDATE fraud_cases SET hold_notice_at=?, fraud_ban_initiated_at=COALESCE(fraud_ban_initiated_at, ?) WHERE id=?`).run(nowIso(t), c.hold_at, c.id);
      await db().prepare(`UPDATE users SET fraud_ban_initiated_at=COALESCE(fraud_ban_initiated_at, ?) WHERE id=?`).run(c.hold_at, c.target_id);
      const fresh = await getCase(c.id);
      if (!fresh.notice_deadline_at) await db().prepare(`UPDATE fraud_cases SET notice_deadline_at=? WHERE id=?`).run(nowIso(ms(fresh.fraud_ban_initiated_at) + 24 * 3600000), c.id);
      await logEvent(c.id, "hold_treated_as_fraud_ban", { at: t, detail: { afterHours: C.holdNoticeAfterHours } });
      await freezeRecipients(c.id);
      await runCaseNotices(await getCase(c.id), t);
    }
  }

  // Notice-delivery alerts after a fraud ban (A.8). Measured from fraud_ban_initiated_at
  // (or from the end of a law-enforcement delay).
  async function unfinishedRecipients(c) {
    const rows = (await frozenRecipients(c.id)).filter((r) => r.status === "active");
    let total = 0; let done = 0; const noEmail = []; const pending = [];
    for (const r of rows) {
      const u = await db().prepare(`SELECT id FROM users WHERE id=?`).get(r.user_id);
      if (!u) continue;
      total++;
      const n = await db().prepare(`SELECT id FROM fraud_notices WHERE user_id=? AND banned_id=? ORDER BY id DESC LIMIT 1`).get(r.user_id, c.target_id);
      const d = n ? await db().prepare(`SELECT status FROM fraud_notice_deliveries WHERE notice_id=? AND channel='email'`).get(n.id) : null;
      if (d && d.status === "sent") { done++; continue; }
      pending.push(Number(r.user_id));
      if (d && d.status === "skipped") noEmail.push(Number(r.user_id));
    }
    return { total, done, unfinished: pending.length, pending, noEmail };
  }

  async function sweepNotices(c, t, result) {
    if (!c.fraud_ban_initiated_at) return;
    if (c.le_delay_until && t < ms(c.le_delay_until)) return;
    const basis = Math.max(ms(c.fraud_ban_initiated_at), c.le_delay_until ? ms(c.le_delay_until) : 0);
    // Crash recovery: notices never created.
    if (!c.notified_at && !(c.le_delay_until && t < ms(c.le_delay_until))) {
      await runCaseNotices(c, t);
      c = await getCase(c.id);
      result.rerun++;
    } else if (c.notified_at && matchOnlyNoticesOn() && c.notice_deadline_at && t < ms(c.notice_deadline_at)) {
      // Held match-only recipients are sent once FRAUD_NOTIFY_MATCH_ONLY is turned on, inside the window.
      const held = (await frozenRecipients(c.id)).some((r) => r.status === MATCH_ONLY_HELD);
      if (held) { await runCaseNotices(c, t); c = await getCase(c.id); result.rerun++; }
    }
    const steps = [
      ["alert_30m_at", 30, "alert_30m"],
      ["alert_2h_at", 120, "alert_2h"],
      ["alert_20h_at", 20 * 60, "alert_20h"],
      ["alert_23h_at", 23 * 60, "alert_23h"],
      ["alert_24h_at", 24 * 60, "alert_24h"],
    ];
    for (const [col, min, event] of steps) {
      if (c[col] || t < basis + min * 60000) continue;
      const st = await unfinishedRecipients(c);
      const fire = col === "alert_30m_at" ? !c.notified_at : st.unfinished > 0;
      await db().prepare(`UPDATE fraud_cases SET ${col}=? WHERE id=?`).run(nowIso(t), c.id);
      if (!fire) continue;
      const msg = {
        alert_30m_at: "Fraud notices have not started.",
        alert_2h_at: st.unfinished + " of " + st.total + " notices not emailed yet.",
        alert_20h_at: st.unfinished + " of " + st.total + " notices still have no email delivered (20 hours since the fraud ban).",
        alert_23h_at: "1 hour left: " + st.unfinished + " of " + st.total + " notices not emailed.",
        alert_24h_at: "Deadline passed. Log the extension decision or send now. " + st.unfinished + " of " + st.total + " notices not emailed.",
      }[col] + (st.noEmail.length ? " " + st.noEmail.length + " member(s) have no email on file and need another way to be contacted (ids " + st.noEmail.join(", ") + ")." : "");
      const b = await alertBoston(c, "Raveheart fraud case #" + c.id + ": " + msg.split(".")[0], caseSummary(c, msg));
      const rr = await alertResponders(c, "Raveheart fraud case #" + c.id + ": " + msg.split(".")[0], caseSummary(c, msg));
      await logEvent(c.id, event, { at: t, detail: { unfinished: st.unfinished, total: st.total, noEmail: st.noEmail.length, boston: b, responder: rr } });
      result.alerts++;
    }
  }

  async function fraudCaseSweep(t = clockNow()) {
    const result = { cases: 0, s0: 0, s1: 0, s2: 0, s3: 0, s4: 0, s5: 0, rerun: 0, alerts: 0 };
    const rows = await db().prepare(`SELECT * FROM fraud_cases WHERE state IN ('open','held') OR (state='fraud_ban' AND closed_at IS NULL) OR (fraud_ban_initiated_at IS NOT NULL AND alert_24h_at IS NULL)`).all();
    for (const c of rows || []) {
      result.cases++;
      try {
        if (ACTIVE.includes(c.state)) await sweepCase(c, t, result);
        const fresh = await getCase(c.id);
        if (fresh.fraud_ban_initiated_at) await sweepNotices(fresh, t, result);
      } catch (err) { console.error("[fraud-cases] sweep case " + c.id + ":", err && err.message); }
    }
    return result;
  }

  // Hook for the 10-minute notice sweep: a fraud-banned account with an open case is re-run here.
  async function rerunForCase(user, t) {
    const c = await latestCaseFor(user.id);
    if (!c || !c.fraud_ban_initiated_at) return false;
    if (c.le_delay_until && t < ms(c.le_delay_until)) return true;
    await runCaseNotices(c, t);
    return true;
  }

  // ---- other human actions ----
  async function extendNotice(caseId, { reason, actorId, role }) {
    const c = await getCase(caseId);
    if (!c) return { status: 404, error: "Case not found." };
    if (!c.fraud_ban_initiated_at) return { status: 409, error: "No fraud ban has been recorded on this case." };
    if (c.notice_extension_at) return { status: 409, error: "The 3-day extension was already logged." };
    const why = clip(reason, 1000);
    if (why.length < 10) return { status: 400, error: "Write why the circumstances require more time (10+ characters)." };
    const deadline = nowIso(endOfMtDayPlus(ms(c.fraud_ban_initiated_at), 3));
    const at = nowIso(clockNow());
    await db().prepare(`UPDATE fraud_cases SET notice_extension_reason=?, notice_extension_at=?, notice_extension_by=?, notice_deadline_at=? WHERE id=?`).run(why, at, actorId, deadline, c.id);
    await db().prepare(`UPDATE fraud_notices SET deadline_at=? WHERE banned_id=? AND (case_id=? OR case_id IS NULL)`).run(deadline, c.target_id, c.id);
    await logEvent(c.id, "notice_extension_logged", { actorId, role, detail: { reason: why, newDeadline: deadline, judgment: "circumstances require (13-67-105(3)(c)(ii))" } });
    return { ok: true, deadline };
  }

  async function setLeDelay(caseId, { until, note, actorId }) {
    const c = await getCase(caseId);
    if (!c) return { status: 404, error: "Case not found." };
    const u = ms(until);
    if (!Number.isFinite(u)) return { status: 400, error: "Send until as a date and time." };
    const n = clip(note, 1000);
    if (n.length < 5) return { status: 400, error: "Add a note (who asked and why)." };
    const untilIso = nowIso(u);
    // Notices must go within 3 days after the delay ends.
    const deadline = nowIso(u + 3 * 86400000);
    await db().prepare(`UPDATE fraud_cases SET le_delay_until=?, le_delay_note=?, notice_deadline_at=CASE WHEN fraud_ban_initiated_at IS NOT NULL THEN CAST(? AS text) ELSE notice_deadline_at END WHERE id=?`).run(untilIso, n, deadline, c.id);
    if (c.fraud_ban_initiated_at) await db().prepare(`UPDATE fraud_notices SET deadline_at=? WHERE banned_id=? AND case_id=?`).run(deadline, c.target_id, c.id);
    await logEvent(c.id, "le_delay_set", { actorId, role: "admin", detail: { until: untilIso, note: n } });
    return { ok: true, until: untilIso };
  }

  async function closeCase(caseId, { note, actorId, role = "admin" }) {
    const c = await getCase(caseId);
    if (!c) return { status: 404, error: "Case not found." };
    if (c.closed_at) return { status: 409, error: "Already closed." };
    const t = clockNow();
    const retain = nowIso(t + cfg().retentionDays * 86400000);
    if (c.hold_at && !c.hold_lifted_at) await liftHold(c.id, { actorId, role, note: "case closed", nextState: "closed_other" });
    await db().prepare(`UPDATE fraud_cases SET closed_at=?, closed_by=?, close_note=?, retain_until=?, state=CASE WHEN state IN ('open','held') THEN 'closed_other' ELSE state END WHERE id=?`).run(nowIso(t), actorId, clip(note, 500), retain, c.id);
    await logEvent(c.id, "case_closed", { actorId, role, detail: { note: clip(note, 500) } });
    await logEvent(c.id, "retention_set", { actorId, role, detail: { retainUntil: retain, days: cfg().retentionDays, policeHold: Number(c.police_hold) === 1 } });
    return { ok: true, retainUntil: retain };
  }

  async function setPoliceHold(caseId, { on, actorId }) {
    const c = await getCase(caseId);
    if (!c) return { status: 404, error: "Case not found." };
    await db().prepare(`UPDATE fraud_cases SET police_hold=? WHERE id=?`).run(on ? 1 : 0, c.id);
    await logEvent(c.id, on ? "police_hold_set" : "police_hold_cleared", { actorId, role: "admin" });
    // Mirrored into the shared hold store, so a police hold counts as held everywhere.
    await require("./evidence-hold").policeHoldChanged();
    return { ok: true };
  }

  // Account deletion by a member with an open/held case: freeze evidence and recipients first
  // (A.4 item 6, G9). Contact rows of a deleted member are removed unless a fraud case on the
  // other account still needs them (A.6).
  async function onAccountDeleting(user) {
    const id = Number(user.id);
    try {
      const c = await activeCaseFor(id);
      if (c) {
        await freezeEvidence(c.id, { why: "target_deleting" });
        await freezeRecipients(c.id);
        await logEvent(c.id, "target_account_deleted", { detail: { targetId: id } });
      }
    } catch (err) { console.error("[fraud-cases] freeze on delete:", err && err.message); }
  }
  async function onAccountDeleted(user) {
    const id = Number(user.id);
    try {
      const now = nowIso(clockNow());
      const keepFor = await db().prepare(`SELECT DISTINCT target_id FROM fraud_cases WHERE closed_at IS NULL OR retain_until IS NULL OR retain_until>? OR police_hold=1`).all(now);
      const keep = new Set((keepFor || []).map((r) => Number(r.target_id)));
      if (!keep.has(id)) await db().prepare(`DELETE FROM chat_contacts WHERE other_id=?`).run(id);
      const rows = await db().prepare(`SELECT other_id FROM chat_contacts WHERE user_id=?`).all(id);
      for (const r of rows || []) {
        if (!keep.has(Number(r.other_id))) await db().prepare(`DELETE FROM chat_contacts WHERE user_id=? AND other_id=?`).run(id, r.other_id);
      }
      await db().prepare(`UPDATE fraud_case_recipients SET status='skipped_deleted' WHERE user_id=?`).run(id);
    } catch (err) { console.error("[fraud-cases] contacts on delete:", err && err.message); }
  }

  async function recordUnban(targetId, { note, actorId }) {
    const u = await db().prepare(`SELECT id, username, ban_fraud FROM users WHERE id=?`).get(Number(targetId));
    if (!u) return;
    const c = await latestCaseFor(u.id);
    // fraud_ban_initiated_at and sent notices are never touched (G7).
    await logEvent(c ? c.id : null, "unban_recorded", { actorId, role: "admin", detail: { targetId: Number(u.id), wasFraudBan: Number(u.ban_fraud) === 1, note: clip(note, 500) } });
  }

  async function onDelivery(d) {
    try {
      const n = await db().prepare(`SELECT case_id FROM fraud_notices WHERE id=?`).get(d.noticeId);
      if (!n || !n.case_id) return;
      const ev = d.channel === "in_app" ? "notice_in_app_created" : "notice_" + d.channel + "_" + d.status;
      await logEvent(n.case_id, ev, { detail: { recipientId: Number(d.userId), noticeId: Number(d.noticeId), providerId: d.providerId, detail: d.detail } });
    } catch (_) {}
  }
  async function onNoticeSeen(noticeId, userId) {
    try {
      const n = await db().prepare(`SELECT case_id FROM fraud_notices WHERE id=? AND user_id=?`).get(Number(noticeId), Number(userId));
      if (n && n.case_id) await logEvent(n.case_id, "notice_in_app_shown", { detail: { recipientId: Number(userId), noticeId: Number(noticeId) } });
    } catch (_) {}
  }

  async function notifyBostonOfResponder(c, actor, what, note) {
    const text = caseSummary(c, "Responder @" + (actor.username || actor.id) + " " + what + " on case #" + c.id + ". Note: " + (clip(note, 500) || "(none)") + "\nYou can reverse everything except notices already sent.");
    const r = await alertBoston(c, "Raveheart: responder @" + (actor.username || actor.id) + " " + what + " (case #" + c.id + ")", text, { emailOnly: false });
    await logEvent(c.id, "responder_action_notified_boston", { actorId: actor.id, role: "responder", detail: { what, email: r.email } });
  }

  return {
    config: cfg, getCase, activeCaseFor, latestCaseFor, logEvent, maybeOpenFraudCase, openCase, attachReport,
    freezeRecipients, frozenRecipients, freezeEvidence, placeHold, liftHold, recordBan, runCaseNotices, onMatchOnlyHeld,
    fraudCaseSweep, rerunForCase, extendNotice, setLeDelay, closeCase, setPoliceHold,
    onAccountDeleting, onAccountDeleted, recordUnban, onDelivery, onNoticeSeen, notifyBostonOfResponder,
    unfinishedRecipients, alertBoston, isFraudResponder,
  };
}

// ---------------- routes ----------------

function installFraudCases({ app, auth, getDb, isAdminUser, isFraudResponder, fraudCases, moderation, env }) {
  const db = () => getDb();
  const E = env || process.env;
  const roleOf = (u) => (isAdminUser(u) ? "admin" : (isFraudResponder(u) ? "responder" : null));
  function requireResponderOrAdmin(req, res) {
    const role = roleOf(req.user);
    if (!role) { res.status(404).json({ error: "Not found." }); return null; }
    return role;
  }
  function requireAdmin(req, res) {
    if (!isAdminUser(req.user)) { res.status(404).json({ error: "Not found." }); return false; }
    return true;
  }
  // Responders see only cases in open/held, or decided/closed in the last 7 days.
  function visibleTo(role, c, t = Date.now()) {
    if (!c) return false;
    if (role === "admin") return true;
    if (ACTIVE.includes(c.state)) return true;
    const end = ms(c.closed_at || c.decision_at);
    return Number.isFinite(end) && t - end <= 7 * 86400000;
  }
  async function loadCase(req, res, role) {
    const c = await fraudCases.getCase(Number(req.params.id));
    if (!c || !visibleTo(role, c)) { res.status(404).json({ error: "Case not found." }); return null; }
    return c;
  }
  async function responderTouch(req, role, c, what, note) {
    if (role === "responder") await fraudCases.notifyBostonOfResponder(c, req.user, what, note);
  }

  // Never emails, phone numbers, IPs, device ids or other member data (A.5.2).
  async function caseView(c, { detail = false } = {}) {
    const recips = await fraudCases.frozenRecipients(c.id);
    const bySource = {};
    for (const r of recips) { const k = r.status === "active" ? r.source : r.status; bySource[k] = (bySource[k] || 0) + 1; }
    const out = {
      id: Number(c.id), state: c.state, source: c.source, priority: Number(c.priority) === 1,
      target: { id: Number(c.target_id), username: c.target_username || "" },
      openedAt: c.opened_at, decision: c.decision || null, decisionAt: c.decision_at || null, decisionNote: c.decision_note || "",
      holdAt: c.hold_at || null, holdBy: c.hold_by || null, holdLiftedAt: c.hold_lifted_at || null,
      fraudBanInitiatedAt: c.fraud_ban_initiated_at || null, noticeDeadlineAt: c.notice_deadline_at || null,
      noticeExtension: c.notice_extension_at ? { at: c.notice_extension_at, reason: c.notice_extension_reason || "" } : null,
      leDelayUntil: c.le_delay_until || null, evidenceFrozenAt: c.evidence_frozen_at || null, recipientsFrozenAt: c.recipients_frozen_at || null,
      closedAt: c.closed_at || null, retainUntil: c.retain_until || null, policeHold: Number(c.police_hold) === 1,
      recipientCount: recips.length, recipientsBySource: bySource,
    };
    if (!detail) return out;
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(c.target_id);
    const ev = await db().prepare(`SELECT data FROM fraud_case_evidence WHERE case_id=? AND kind='profile' ORDER BY id DESC LIMIT 1`).get(c.id);
    const snap = target ? { id: Number(target.id), username: target.username || "", name: target.name || "", age: target.age == null ? null : Number(target.age), bio: target.bio || "", homeLocation: target.home_location || "", photos: (parseJson(target.photos, []) || []).filter(Boolean).map((m) => ({ type: m.type || "file", url: m.url || "" })), bannedAt: target.banned_at || null, onHold: Boolean(target.hold_at) } : (ev ? Object.assign(parseJson(ev.data, {}), { deleted: true }) : null);
    const reports = await db().prepare(`SELECT id, reason, details, kind, created_at, reporter_id, reporter_username, evidence, status FROM reports WHERE target_id=? ORDER BY id`).all(c.target_id);
    out.profile = snap;
    out.reports = (reports || []).map((r) => {
      const e = parseJson(r.evidence, {}) || {};
      return { id: Number(r.id), reason: r.reason || "", details: r.details || "", kind: r.kind || "", createdAt: r.created_at, status: r.status || "open", reporter: { id: Number(r.reporter_id), username: r.reporter_username || "" },
        messages: (e.messages || []).concat(e.message ? [e.message] : []).map((m) => ({ id: m.id, fromId: m.fromId, text: m.text || "", at: m.at || null, attachType: m.attachType || null })) };
    });
    out.recipients = recips.map((r) => ({ userId: Number(r.user_id), username: r.username || "", source: r.source, status: r.status }));
    out.notices = await noticeStatus(c);
    out.replyTemplates = Object.values(REPLY_TEMPLATES).map((x) => ({ id: x.id, title: x.title, approved: x.approved }));
    return out;
  }
  async function noticeStatus(c) {
    const rows = await db().prepare(`SELECT n.id, n.user_id, n.source, n.deadline_at, n.created_at, n.seen_at FROM fraud_notices n WHERE n.banned_id=? ORDER BY n.id`).all(c.target_id);
    const out = [];
    for (const n of rows || []) {
      const ds = await db().prepare(`SELECT channel, status, attempts, updated_at FROM fraud_notice_deliveries WHERE notice_id=?`).all(n.id);
      const u = await db().prepare(`SELECT username FROM users WHERE id=?`).get(n.user_id);
      out.push({ noticeId: Number(n.id), userId: Number(n.user_id), username: (u && u.username) || "", source: n.source || "", deadlineAt: n.deadline_at, createdAt: n.created_at, seenAt: n.seen_at || null,
        channels: (ds || []).map((d) => ({ channel: d.channel, status: d.status, attempts: Number(d.attempts || 1), at: d.updated_at || null })) });
    }
    return out;
  }

  app.get("/api/responder/me", auth, async (req, res) => {
    const role = roleOf(req.user);
    if (!role) return res.status(404).json({ error: "Not found." });
    res.json({ role, holdAuto: fraudCases.config().holdAuto, respondersConfigured: fraudCases.config().responders.size });
  });

  app.get("/api/responder/cases", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const rows = await db().prepare(`SELECT * FROM fraud_cases ORDER BY CASE WHEN state IN ('open','held') THEN 0 ELSE 1 END, id DESC LIMIT 200`).all();
    const list = [];
    for (const c of rows || []) if (visibleTo(role, c)) list.push(await caseView(c));
    res.json({ role, cases: list });
  });

  app.get("/api/responder/cases/:id", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    const view = await caseView(c, { detail: true });
    if (role === "admin") {
      const events = await db().prepare(`SELECT at, actor_id, actor_role, event, detail FROM fraud_case_events WHERE case_id=? ORDER BY id`).all(c.id);
      view.events = (events || []).map((e) => ({ at: e.at, actorId: e.actor_id, role: e.actor_role, event: e.event, detail: parseJson(e.detail, null) }));
    }
    res.json({ role, case: view });
  });

  app.post("/api/responder/cases/:id/decision", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    const b = req.body || {};
    const decision = String(b.decision || "");
    if (!DECISIONS.has(decision)) return res.status(400).json({ error: "Choose fraud_ban, ordinary_ban or reject." });
    const note = clip(b.note, 1000);
    if (note.length < 10) return res.status(400).json({ error: "Write why in the note (10+ characters)." });
    if (!ACTIVE.includes(c.state)) return res.status(409).json({ error: "This case is not open." });
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(c.target_id);
    if (!target) return res.status(409).json({ error: "That account no longer exists." });
    if (isAdminUser(target)) return res.status(400).json({ error: "Admin accounts can't be banned here." });
    if (role === "responder" && isFraudResponder(target)) return res.status(403).json({ error: "Responders can't ban other responders." });
    if (decision === "reject") {
      if (c.hold_at && !c.hold_lifted_at) await fraudCases.liftHold(c.id, { actorId: req.user.id, role, note: "rejected: " + note, nextState: "rejected" });
      await db().prepare(`UPDATE fraud_cases SET state='rejected', decision='reject', decision_at=?, decided_by=?, decision_note=?, fraud_risk=0 WHERE id=?`).run(nowIso(), req.user.id, note, c.id);
      await fraudCases.freezeEvidence(c.id, { actorId: req.user.id, role, why: "decision" });
      await fraudCases.logEvent(c.id, "decision_recorded", { actorId: req.user.id, role, detail: { decision: "reject", fraudRisk: false, note } });
      await responderTouch(req, role, c, "rejected the reports", note);
      return res.json({ ok: true, case: await caseView(await fraudCases.getCase(c.id)) });
    }
    // The fraud question must be answered explicitly and match the decision.
    if (b.fraudRisk !== true && b.fraudRisk !== false) return res.status(400).json({ error: "Answer the fraud question (fraudRisk true or false).", code: "fraud_risk_required" });
    if ((decision === "fraud_ban") !== (b.fraudRisk === true)) return res.status(400).json({ error: "A fraud ban needs fraudRisk true; an ordinary ban needs fraudRisk false." });
    try {
      const r = await fraudCases.recordBan({ targetId: target.id, fraudRisk: b.fraudRisk, note, actorId: req.user.id, role, caseId: c.id, decision });
      const at = nowIso();
      await db().prepare(`UPDATE reports SET status='actioned', resolution='ban', resolution_note=?, resolved_at=?, resolved_by=? WHERE target_id=? AND COALESCE(status,'open')='open'`).run(note, at, req.user.id, target.id);
      await responderTouch(req, role, c, decision === "fraud_ban" ? "recorded a fraud ban" : "recorded an ordinary ban", note);
      res.json({ ok: true, notices: r.notices, case: await caseView(await fraudCases.getCase(c.id)) });
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message || "Couldn't record that.", code: err.code });
    }
  });

  app.post("/api/responder/cases/:id/hold", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    const b = req.body || {};
    if (b.on !== true && b.on !== false) return res.status(400).json({ error: "Send on: true or false." });
    const note = clip(b.note, 500);
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(c.target_id);
    if (b.on && role === "responder" && target && isFraudResponder(target)) return res.status(403).json({ error: "Responders can't hold other responders." });
    const r = b.on ? await fraudCases.placeHold(c.id, { actorId: req.user.id, role, note }) : await fraudCases.liftHold(c.id, { actorId: req.user.id, role, note });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await responderTouch(req, role, c, b.on ? "placed a hold" : "lifted the hold", note);
    res.json({ ok: true, case: await caseView(await fraudCases.getCase(c.id)) });
  });

  app.post("/api/responder/cases/:id/preserve", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    const counts = await fraudCases.freezeEvidence(c.id, { actorId: req.user.id, role, why: "preserve" });
    await responderTouch(req, role, c, "preserved evidence", "");
    res.json({ ok: true, counts });
  });

  app.get("/api/responder/cases/:id/notices", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    res.json({ notices: await noticeStatus(c), deadline: c.notice_deadline_at || null });
  });

  app.post("/api/responder/cases/:id/notices/resend", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    if (!c.fraud_ban_initiated_at) return res.status(409).json({ error: "No fraud ban has been recorded on this case." });
    if (c.le_delay_until && Date.now() < ms(c.le_delay_until)) return res.status(409).json({ error: "A law-enforcement delay is holding these notices." });
    const rows = await db().prepare(`SELECT id FROM fraud_notices WHERE banned_id=?`).all(c.target_id);
    const resent = await moderation.resendFailed((rows || []).map((r) => r.id));
    await fraudCases.logEvent(c.id, "notices_resent", { actorId: req.user.id, role, detail: { attempts: resent } });
    await responderTouch(req, role, c, "re-sent failed notices", "");
    res.json({ ok: true, resent, notices: await noticeStatus(c) });
  });

  app.post("/api/responder/cases/:id/reply", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    const b = req.body || {};
    // Fixed templates only; any free text is refused.
    for (const k of Object.keys(b)) if (!["recipientId", "template"].includes(k)) return res.status(400).json({ error: "Replies use the approved templates only; free text can't be sent." });
    const tpl = REPLY_TEMPLATES[String(b.template || "")];
    if (!tpl) return res.status(400).json({ error: "Choose template T1 or T2." });
    const rid = Number(b.recipientId);
    const rec = await db().prepare(`SELECT * FROM fraud_case_recipients WHERE case_id=? AND user_id=?`).get(c.id, rid);
    if (!rec) return res.status(404).json({ error: "That member isn't on this case's notice list." });
    const prev = await db().prepare(`SELECT id FROM fraud_case_replies WHERE case_id=? AND recipient_id=? AND template=?`).get(c.id, rid, tpl.id);
    if (prev) return res.status(409).json({ error: "That reply was already sent to this member." });
    if (!tpl.approved) {
      // HOLD: Boston has not approved reply wording, so no member email is sent.
      await fraudCases.logEvent(c.id, "member_reply_blocked_unapproved", { actorId: req.user.id, role, detail: { template: tpl.id, recipientId: rid } });
      return res.status(409).json({ error: "This reply template isn't approved yet, so nothing was sent.", code: "template_not_approved" });
    }
    return res.status(409).json({ error: "Template sending isn't enabled.", code: "template_not_approved" });
  });

  app.post("/api/responder/cases/:id/extend-notice", auth, async (req, res) => {
    const role = requireResponderOrAdmin(req, res);
    if (!role) return;
    const c = await loadCase(req, res, role);
    if (!c) return;
    const r = await fraudCases.extendNotice(c.id, { reason: (req.body || {}).reason, actorId: req.user.id, role });
    if (r.error) return res.status(r.status).json({ error: r.error });
    await responderTouch(req, role, c, "logged the 3-day notice extension", (req.body || {}).reason);
    res.json(r);
  });

  // ---- admin-only ----
  app.post("/api/admin/fraud-cases", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const target = await db().prepare(`SELECT * FROM users WHERE id=?`).get(Number(b.targetId));
    if (!target) return res.status(404).json({ error: "Account not found." });
    if (isAdminUser(target) || Number(target.is_demo)) return res.status(400).json({ error: "Admin and sample accounts can't have a fraud case." });
    const source = b.source === "email" ? "email" : "manual";
    const existing = await fraudCases.activeCaseFor(target.id);
    if (existing) return res.json({ ok: true, existing: true, case: await caseView(existing) });
    const reportIds = Number(b.reportId) ? [Number(b.reportId)] : [];
    const c = await fraudCases.openCase({ target, source, reportIds, actorId: req.user.id, role: "admin", note: clip(b.note, 500) });
    res.json({ ok: true, case: await caseView(c) });
  });

  app.post("/api/admin/cases/:id/le-delay", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    const r = await fraudCases.setLeDelay(Number(req.params.id), { until: b.until, note: b.note, actorId: req.user.id });
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(r);
  });

  app.post("/api/admin/fraud-cases/:id/close", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const r = await fraudCases.closeCase(Number(req.params.id), { note: (req.body || {}).note, actorId: req.user.id });
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(r);
  });

  app.post("/api/admin/fraud-cases/:id/police-hold", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const r = await fraudCases.setPoliceHold(Number(req.params.id), { on: Boolean((req.body || {}).on), actorId: req.user.id });
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(r);
  });

  // Mistaken-ban correction email (G7). HOLD: wording not approved, so nothing is sent.
  app.post("/api/admin/fraud-cases/:id/correction", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const c = await fraudCases.getCase(Number(req.params.id));
    if (!c) return res.status(404).json({ error: "Case not found." });
    await fraudCases.logEvent(c.id, "correction_blocked_unapproved", { actorId: req.user.id, role: "admin" });
    if (!CORRECTION_TEMPLATE.approved) return res.status(409).json({ error: "The correction email wording isn't approved yet, so nothing was sent.", code: "template_not_approved" });
    return res.status(409).json({ error: "Correction sending isn't enabled.", code: "template_not_approved" });
  });
}

module.exports = {
  HOLD_GUARDED,
  HOLD_MESSAGE_PREFIX,
  REPLY_TEMPLATES,
  CORRECTION_TEMPLATE,
  config,
  responderNames,
  migrateFraudCases,
  backfillMatchContacts,
  createFraudCases,
  installFraudCases,
  isHeld,
  holdBlocks,
  holdError,
  holdMessage,
  requireNotHeld,
  endOfMtDayPlus,
  scrub,
};
