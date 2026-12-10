"use strict";

// CSAM evidence hold (NCMEC CyberTipline), Boston approved Dec 9 2026 8:16 PM MT.
//
//   - One-click admin "CSAM quarantine" on a member, photo, video, message, story or post:
//     hides the content from everyone but admins, quietly suspends the owner (no notice, email or
//     push; sign-in just fails with a generic message), and opens a sealed evidence case.
//   - The case keeps copies of the originals (encrypted at rest with AES-256-GCM under
//     EVIDENCE_ENCRYPTION_KEY), SHA-256 and perceptual (dHash) hashes, account data, IP/device
//     records with timestamps and the surrounding chat context. Live rows get held flags
//     (evidence_case_id, see src/deletion-holds.js) so account deletion, story expiry and cleanup
//     jobs never touch them, and admins can't delete held accounts or items.
//   - Hold: 1 year after the CyberTipline report date (or the quarantine date until a report is
//     filed; whichever is later). A law-enforcement hold keeps it until released.
//   - Append-only audit log (DB trigger) of every quarantine, view, reveal, export, report edit,
//     LE-hold change, release and destroy.
//   - When the hold ends a scheduled job destroys the copies, hashes and quarantined content; the
//     audit log and a minimal case stub stay. Admins can also destroy on a law enforcement request.
//   - No hash matching and no outside services. Boston files the report on NCMEC's web form.
//
// Chat context window (documented for the case):
//   - Flagged message or chat media: the 25 messages before and the 25 after it in the same chat.
//   - Member, photo, video, story or post: the owner's 20 most recently active chats, last 50
//     messages each.

const crypto = require("crypto");
const objectStore = require("./object-store");
const mailer = require("./email");
const takedownLib = require("./takedown");
const { notHeldSql } = require("./deletion-holds");

let sharp = null;
try { sharp = require("sharp"); } catch (_) { sharp = null; }

const HOLD_DAYS = 365;
const DAY_MS = 24 * 3600 * 1000;
const CONTEXT_BEFORE = 25;
const CONTEXT_AFTER = 25;
const MEMBER_CONTEXT_CHATS = 20;
const MEMBER_CONTEXT_MESSAGES = 50;
const MAX_MEMBER_FILES = 200;
const KINDS = ["member", "photo", "video", "message", "crew_message", "story", "post"];
const SUSPEND_REASON = "Account review";
// What a quietly suspended member sees on sign-in: a generic failure, nothing about a report.
const NEUTRAL_SIGNIN_ERROR = "We couldn't sign you in right now. Please try again later.";
const HIDE_PREFIX = "private/quarantine/";
const EVIDENCE_PREFIX = "private/evidence/";
const MAGIC = Buffer.from("EV1");
const DEFAULT_ALERT_EMAIL = "raveheart.app@gmail.com";

function nowIso() { return new Date().toISOString(); }
function isPg(db) { return db && db.driver === "postgres"; }
function clip(s, n) { return String(s == null ? "" : s).trim().slice(0, n); }
function parseList(raw) {
  if (Array.isArray(raw)) return raw;
  try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; }
}
function uploadIdFromUrl(url) {
  const m = /\/uploads\/([^/?#]+)/.exec(String(url || ""));
  return m ? decodeURIComponent(m[1]) : "";
}
function parseTime(s) {
  if (!s) return NaN;
  const str = String(s);
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(str) ? str : str.replace(" ", "T") + "Z");
}

// ---- encryption (AES-256-GCM) ----
// Key: EVIDENCE_ENCRYPTION_KEY, 32 random bytes as 64 hex chars or base64.
function loadKey(env = process.env) {
  const raw = String(env.EVIDENCE_ENCRYPTION_KEY || "").trim();
  if (!raw) return null;
  let buf = null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) buf = Buffer.from(raw, "hex");
  else { try { buf = Buffer.from(raw, "base64"); } catch (_) { buf = null; } }
  return buf && buf.length === 32 ? buf : null;
}
function encrypt(plain, key, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  if (aad) c.setAAD(Buffer.from(String(aad)));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), ct]);
}
function decrypt(blob, key, aad) {
  if (!Buffer.isBuffer(blob) || blob.length < 31 || !blob.subarray(0, 3).equals(MAGIC)) throw new Error("not an evidence blob");
  const iv = blob.subarray(3, 15);
  const tag = blob.subarray(15, 31);
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  if (aad) d.setAAD(Buffer.from(String(aad)));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(blob.subarray(31)), d.final()]);
}

function holdUntilFor(c) {
  const times = [parseTime(c.quarantined_at), parseTime(c.report_filed_at)].filter(Number.isFinite);
  const base = times.length ? Math.max(...times) : Date.now();
  return new Date(base + HOLD_DAYS * DAY_MS).toISOString();
}

function isEvidenceSuspended(user) { return Boolean(user && user.evidence_suspended_at); }

// ---- schema ----
async function addColumns(db, table, cols) {
  for (const [col, typ] of cols) {
    if (isPg(db)) {
      try { await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${col} ${typ}`); } catch (err) { console.error("evidence migrate", table, col, err.message || err); }
    } else {
      try { await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${typ}`); } catch (_) { /* exists */ }
    }
  }
}

async function migrateEvidence(db) {
  try { await require("./referrals").ensureTables(db); } catch (_) { /* created by migrateReferrals */ }
  for (const t of ["photo_files", "chat_files"]) await addColumns(db, t, [["held", "INTEGER DEFAULT 0"], ["takedown_at", "TEXT"], ["evidence_case_id", "INTEGER"]]);
  for (const t of ["messages", "crew_messages", "stories", "posts", "user_devices", "referrals"]) await addColumns(db, t, [["held", "INTEGER DEFAULT 0"], ["evidence_case_id", "INTEGER"]]);
  for (const t of ["messages", "crew_messages"]) await addColumns(db, t, [["takedown_at", "TEXT"]]);
  await addColumns(db, "users", [["evidence_case_id", "INTEGER"], ["evidence_suspended_at", "TEXT"]]);
  const serial = isPg(db) ? "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  await db.exec(`CREATE TABLE IF NOT EXISTS evidence_cases (
    id ${serial},
    status TEXT NOT NULL DEFAULT 'active',
    target_kind TEXT NOT NULL,
    target_id TEXT,
    subject_user_id INTEGER,
    subject_username TEXT,
    owner_suspended INTEGER DEFAULT 0,
    quarantined_at TEXT NOT NULL,
    quarantined_by INTEGER,
    note TEXT,
    context_window TEXT,
    report_id TEXT,
    report_filed_at TEXT,
    hold_until TEXT,
    le_hold INTEGER DEFAULT 0,
    le_hold_at TEXT,
    le_hold_by INTEGER,
    le_hold_note TEXT,
    unencrypted INTEGER DEFAULT 0,
    released_at TEXT,
    released_by INTEGER,
    release_note TEXT,
    ended_at TEXT,
    end_reason TEXT,
    destroyed_at TEXT,
    destroyed_by INTEGER,
    destroy_note TEXT
  )`);
  // General legal holds share this table (one hold store): hold_type csam | preservation | other.
  await addColumns(db, "evidence_cases", [["hold_type", "TEXT DEFAULT 'csam'"], ["reference", "TEXT"], ["nondisclosure", "INTEGER DEFAULT 0"], ["source", "TEXT"], ["source_id", "TEXT"], ["extended_count", "INTEGER DEFAULT 0"]]);
  await db.exec(`CREATE TABLE IF NOT EXISTS evidence_items (
    id ${serial},
    case_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    source_table TEXT,
    source_id TEXT,
    owner_id INTEGER,
    captured_at TEXT,
    source_created_at TEXT,
    mime TEXT,
    size INTEGER,
    sha256 TEXT,
    dhash TEXT,
    encrypted INTEGER DEFAULT 0,
    storage TEXT,
    object_key TEXT,
    data TEXT,
    missing INTEGER DEFAULT 0,
    destroyed_at TEXT
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS evidence_links (
    id ${serial},
    case_id INTEGER NOT NULL,
    table_name TEXT NOT NULL,
    row_id TEXT NOT NULL,
    role TEXT NOT NULL,
    prev_held INTEGER DEFAULT 0,
    prev_takedown_at TEXT,
    released_at TEXT
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS evidence_audit (
    id ${serial},
    case_id INTEGER,
    at TEXT NOT NULL,
    actor_id INTEGER,
    actor TEXT,
    action TEXT NOT NULL,
    detail TEXT
  )`);
  for (const sql of [
    "CREATE INDEX IF NOT EXISTS idx_evidence_items_case ON evidence_items(case_id)",
    "CREATE INDEX IF NOT EXISTS idx_evidence_links_case ON evidence_links(case_id)",
    "CREATE INDEX IF NOT EXISTS idx_evidence_links_row ON evidence_links(table_name, row_id)",
    "CREATE INDEX IF NOT EXISTS idx_evidence_audit_case ON evidence_audit(case_id)",
    "CREATE INDEX IF NOT EXISTS idx_evidence_cases_status ON evidence_cases(status)",
    "CREATE INDEX IF NOT EXISTS idx_evidence_cases_source ON evidence_cases(source, source_id)",
  ]) { try { await db.exec(sql); } catch (_) {} }
  // Append-only audit log, enforced in the database.
  if (isPg(db)) {
    try {
      await db.exec(`CREATE OR REPLACE FUNCTION evidence_audit_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'evidence_audit is append-only';
END;
$$ LANGUAGE plpgsql`);
      await db.exec(`DROP TRIGGER IF EXISTS evidence_audit_no_change ON evidence_audit`);
      await db.exec(`CREATE TRIGGER evidence_audit_no_change BEFORE UPDATE OR DELETE ON evidence_audit FOR EACH ROW EXECUTE FUNCTION evidence_audit_append_only()`);
      await db.exec(`DROP TRIGGER IF EXISTS evidence_audit_no_truncate ON evidence_audit`);
      await db.exec(`CREATE TRIGGER evidence_audit_no_truncate BEFORE TRUNCATE ON evidence_audit FOR EACH STATEMENT EXECUTE FUNCTION evidence_audit_append_only()`);
    } catch (err) { console.error("evidence audit trigger:", err.message || err); }
  } else {
    try {
      await db.exec(`CREATE TRIGGER IF NOT EXISTS evidence_audit_no_update BEFORE UPDATE ON evidence_audit BEGIN SELECT RAISE(ABORT, 'evidence_audit is append-only'); END`);
      await db.exec(`CREATE TRIGGER IF NOT EXISTS evidence_audit_no_delete BEFORE DELETE ON evidence_audit BEGIN SELECT RAISE(ABORT, 'evidence_audit is append-only'); END`);
    } catch (err) { console.error("evidence audit trigger:", err.message || err); }
  }
}

async function loadBytes(table, row) {
  if (!row) return null;
  if (row.data) return Buffer.isBuffer(row.data) ? row.data : Buffer.from(String(row.data), "base64");
  if (row.object_key && objectStore.enabled()) {
    const got = await objectStore.getObject(row.object_key);
    if (got && got.body) return Buffer.isBuffer(got.body) ? got.body : Buffer.from(got.body);
  }
  return null;
}

function createEvidence({ getDb, isAdminUser, notifyPush, publicBase, uploadDir, env }) {
  const db = () => getDb();
  const E = env || process.env;
  const base = () => String((publicBase && publicBase()) || "https://raveheart.app").replace(/\/$/, "");

  async function audit(caseId, actor, action, detail) {
    await db().prepare(`INSERT INTO evidence_audit (case_id, at, actor_id, actor, action, detail) VALUES (?,?,?,?,?,?)`)
      .run(caseId || null, nowIso(), actor && actor.id ? Number(actor.id) : null, actor ? clip(actor.username || ("id:" + actor.id), 60) : "system", action, detail ? clip(detail, 500) : null);
  }

  async function adminIds() {
    const rows = await db().prepare(`SELECT id, username, is_admin FROM users`).all();
    return (rows || []).filter((u) => isAdminUser(u)).map((u) => Number(u.id));
  }

  // Admin alert with no content details (case number and the problem only).
  async function alertAdmins(subject, lines) {
    const to = String(E.REPORT_ALERT_EMAIL || DEFAULT_ALERT_EMAIL).trim();
    const text = lines.concat(["", "Open evidence holds: " + base() + "/evidence-holds.html"]).join("\n");
    let emailed = false;
    if (mailer.canSend(E)) {
      try { const r = await mailer.sendMail({ to, subject, text, html: "<pre style=\"font:14px/1.5 -apple-system,sans-serif;white-space:pre-wrap\">" + text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + "</pre>", tag: "evidence-alert" }, E); emailed = Boolean(r && r.sent); }
      catch (err) { console.error("[evidence] alert email failed:", err && err.message); }
    }
    if (!emailed) console.log("[evidence] ALERT " + subject + " (alert email not sent)");
    if (notifyPush) for (const id of await adminIds()) { try { notifyPush(id, { type: "admin-report", reportId: "evidence", reason: subject }); } catch (_) {} }
    return emailed;
  }

  // ---- storing copies ----
  async function putItem(caseId, { kind, sourceTable, sourceId, ownerId, sourceCreatedAt, mime, buf, hash }) {
    const at = nowIso();
    if (!buf) {
      const r = await db().prepare(`INSERT INTO evidence_items (case_id, kind, source_table, source_id, owner_id, captured_at, source_created_at, mime, missing) VALUES (?,?,?,?,?,?,?,?,1)`)
        .run(caseId, kind, sourceTable || null, sourceId != null ? String(sourceId) : null, ownerId || null, at, sourceCreatedAt || null, mime || null);
      return { id: r.lastInsertRowid, missing: true };
    }
    let sha = null, dh = null;
    if (hash) {
      sha = takedownLib.sha256Hex(buf);
      dh = String(mime || "").startsWith("image/") ? await takedownLib.dhashHex(buf) : null;
    }
    const r = await db().prepare(`INSERT INTO evidence_items (case_id, kind, source_table, source_id, owner_id, captured_at, source_created_at, mime, size, sha256, dhash, encrypted, storage) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,'pending')`)
      .run(caseId, kind, sourceTable || null, sourceId != null ? String(sourceId) : null, ownerId || null, at, sourceCreatedAt || null, mime || null, buf.length, sha, dh);
    const itemId = r.lastInsertRowid;
    const key = loadKey(E);
    // Fail safe: no key means plaintext in private storage, case flagged unencrypted. Never lose evidence.
    const body = key ? encrypt(buf, key, "evidence:" + caseId + ":" + itemId) : buf;
    let storage = "db", objectKey = null, data = null;
    if (objectStore.enabled()) {
      const k = EVIDENCE_PREFIX + "case-" + caseId + "/" + itemId + "-" + crypto.randomBytes(8).toString("hex") + ".bin";
      try { await objectStore.putObject({ key: k, body, contentType: "application/octet-stream" }); storage = "object"; objectKey = k; }
      catch (err) { console.error("[evidence] object put failed, keeping in db:", err && err.message); }
    }
    if (!objectKey) data = body.toString("base64");
    await db().prepare(`UPDATE evidence_items SET encrypted=?, storage=?, object_key=?, data=? WHERE id=?`).run(key ? 1 : 0, storage, objectKey, data, itemId);
    if (!key) await db().prepare(`UPDATE evidence_cases SET unencrypted=1 WHERE id=?`).run(caseId);
    return { id: itemId, encrypted: Boolean(key) };
  }

  async function readItem(item) {
    let blob = null;
    if (item.object_key) {
      const got = await objectStore.getObject(item.object_key);
      if (got && got.body) blob = Buffer.isBuffer(got.body) ? got.body : Buffer.from(got.body);
    } else if (item.data) blob = Buffer.from(String(item.data), "base64");
    if (!blob) return null;
    if (!Number(item.encrypted)) return blob;
    const key = loadKey(E);
    if (!key) { const e = new Error("EVIDENCE_ENCRYPTION_KEY is not set, so this encrypted item can't be opened."); e.status = 503; throw e; }
    return decrypt(blob, key, "evidence:" + item.case_id + ":" + item.id);
  }

  async function putJson(caseId, kind, obj, ownerId) {
    return putItem(caseId, { kind, sourceTable: null, sourceId: null, ownerId, mime: "application/json", buf: Buffer.from(JSON.stringify(obj, null, 2)), hash: true });
  }

  // ---- links (live-row held flags) ----
  async function link(caseId, table, rowId, role, prev) {
    const exists = await db().prepare(`SELECT id FROM evidence_links WHERE case_id=? AND table_name=? AND row_id=?`).get(caseId, table, String(rowId));
    if (exists) return false;
    await db().prepare(`INSERT INTO evidence_links (case_id, table_name, row_id, role, prev_held, prev_takedown_at) VALUES (?,?,?,?,?,?)`)
      .run(caseId, table, String(rowId), role, prev && Number(prev.held) ? 1 : 0, prev && prev.takedown_at ? prev.takedown_at : null);
    return true;
  }

  async function holdRow(caseId, table, idCol, rowId, role, { hide = false } = {}) {
    const row = await db().prepare(`SELECT * FROM ${table} WHERE ${idCol}=?`).get(rowId);
    if (!row) return null;
    await link(caseId, table, rowId, role, row);
    const at = nowIso();
    if (hide && (table === "photo_files" || table === "chat_files" || table === "messages" || table === "crew_messages")) {
      await db().prepare(`UPDATE ${table} SET held=1, evidence_case_id=?, takedown_at=COALESCE(takedown_at, ?) WHERE ${idCol}=?`).run(caseId, at, rowId);
    } else {
      await db().prepare(`UPDATE ${table} SET held=1, evidence_case_id=? WHERE ${idCol}=?`).run(caseId, rowId);
    }
    return row;
  }

  // Public-bucket objects can be read straight from the bucket, so hidden photos move under private/.
  async function moveObjectsPrivate(fileId) {
    if (!objectStore.enabled()) return;
    const row = await db().prepare(`SELECT object_key, thumb_key FROM photo_files WHERE id=?`).get(fileId);
    if (!row) return;
    for (const col of ["object_key", "thumb_key"]) {
      const k = row[col];
      if (!k || String(k).startsWith("private/")) continue;
      try {
        const got = await objectStore.getObject(k);
        if (!got) continue;
        const dest = HIDE_PREFIX + k;
        await objectStore.putObject({ key: dest, body: got.body, contentType: got.contentType });
        await objectStore.deleteKeys([k]);
        await db().prepare(`UPDATE photo_files SET ${col}=? WHERE id=?`).run(dest, fileId);
      } catch (err) { console.error("[evidence] move object", fileId, err && err.message); }
    }
  }

  async function stampProfileEntries(fileId) {
    const users = await db().prepare(`SELECT id, photos FROM users WHERE photos LIKE ?`).all("%" + fileId + "%");
    for (const u of users || []) {
      const list = parseList(u.photos);
      let changed = false;
      const next = list.map((ph) => {
        if (!ph || (uploadIdFromUrl(ph.url) !== fileId && uploadIdFromUrl(ph.poster) !== fileId)) return ph;
        changed = true;
        return Object.assign({}, ph, { held: true, review: ph.review || "evidence" });
      });
      if (changed) await db().prepare(`UPDATE users SET photos=? WHERE id=?`).run(JSON.stringify(next), u.id);
    }
  }

  // ---- capture helpers ----
  async function capturePhotoFile(caseId, fileId, role) {
    const row = await holdRow(caseId, "photo_files", "id", fileId, role, { hide: true });
    if (!row) return null;
    let buf = null;
    try { buf = await loadBytes("photo_files", row); } catch (err) { console.error("[evidence] read photo", err && err.message); }
    const mime = String(row.mime || "");
    await putItem(caseId, { kind: mime.startsWith("video/") ? "video" : "photo", sourceTable: "photo_files", sourceId: fileId, ownerId: Number(row.user_id) || null, sourceCreatedAt: row.created_at, mime, buf, hash: true });
    for (const extra of [row.poster_id].filter(Boolean)) { try { await capturePhotoFile(caseId, extra, role); } catch (_) {} }
    await moveObjectsPrivate(fileId);
    await stampProfileEntries(fileId);
    return row;
  }

  async function captureChatFile(caseId, fileId, role) {
    const row = await holdRow(caseId, "chat_files", "id", fileId, role, { hide: true });
    if (!row) return null;
    let buf = null;
    try { buf = await loadBytes("chat_files", row); } catch (err) { console.error("[evidence] read chat file", err && err.message); }
    const mime = String(row.mime || "");
    await putItem(caseId, { kind: mime.startsWith("video/") ? "chat_video" : (mime.startsWith("image/") ? "chat_photo" : "chat_file"), sourceTable: "chat_files", sourceId: fileId, ownerId: Number(row.user_id) || null, sourceCreatedAt: row.created_at, mime, buf, hash: true });
    const msgs = await db().prepare(`SELECT id FROM messages WHERE media_id=? OR poster_id=?`).all(fileId, fileId);
    for (const m of msgs || []) await holdRow(caseId, "messages", "id", m.id, role, { hide: true });
    return row;
  }

  async function captureMediaId(caseId, fileId, role) {
    if (!fileId) return null;
    const p = await capturePhotoFile(caseId, fileId, role);
    if (p) return { table: "photo_files", row: p };
    const c = await captureChatFile(caseId, fileId, role);
    if (c) return { table: "chat_files", row: c };
    return null;
  }

  function shapeMessage(m, names) {
    return { id: Number(m.id), matchId: Number(m.match_id), fromId: Number(m.from_id), from: names.get(Number(m.from_id)) || null, text: m.text || "", attachType: m.attach_type || "", mediaId: m.media_id || null, posterId: m.poster_id || null, linkUrl: m.link_url || null, at: m.created_at };
  }

  async function usernames(ids) {
    const names = new Map();
    for (const id of new Set(ids)) {
      const u = await db().prepare(`SELECT username FROM users WHERE id=?`).get(id);
      if (u) names.set(Number(id), u.username);
    }
    return names;
  }

  async function captureContextAround(caseId, msg, ownerId) {
    const before = await db().prepare(`SELECT * FROM messages WHERE match_id=? AND id<? ORDER BY id DESC LIMIT ${CONTEXT_BEFORE}`).all(msg.match_id, msg.id);
    const after = await db().prepare(`SELECT * FROM messages WHERE match_id=? AND id>? ORDER BY id ASC LIMIT ${CONTEXT_AFTER}`).all(msg.match_id, msg.id);
    const rows = before.reverse().concat([msg], after);
    for (const r of rows) if (Number(r.id) !== Number(msg.id)) await holdRow(caseId, "messages", "id", r.id, "context");
    const match = await db().prepare(`SELECT * FROM matches WHERE id=?`).get(msg.match_id);
    const names = await usernames(rows.map((r) => Number(r.from_id)).concat(match ? [Number(match.a_id), Number(match.b_id)] : []));
    await putJson(caseId, "chat_context", {
      window: "the " + CONTEXT_BEFORE + " messages before and the " + CONTEXT_AFTER + " after the flagged message, same chat",
      flaggedMessageId: Number(msg.id),
      chats: [{ matchId: Number(msg.match_id), members: match ? [Number(match.a_id), Number(match.b_id)].map((id) => ({ id, username: names.get(id) || null })) : [], messages: rows.map((r) => shapeMessage(r, names)) }],
    }, ownerId);
  }

  async function captureMemberChats(caseId, userId) {
    const matches = await db().prepare(`SELECT x.*, (SELECT MAX(id) FROM messages m WHERE m.match_id=x.id) AS last_id FROM matches x WHERE x.a_id=? OR x.b_id=?`).all(userId, userId);
    const recent = (matches || []).filter((m) => m.last_id != null).sort((a, b) => Number(b.last_id) - Number(a.last_id)).slice(0, MEMBER_CONTEXT_CHATS);
    const chats = [];
    const ids = [Number(userId)];
    for (const m of recent) {
      const rows = (await db().prepare(`SELECT * FROM messages WHERE match_id=? ORDER BY id DESC LIMIT ${MEMBER_CONTEXT_MESSAGES}`).all(m.id)).reverse();
      for (const r of rows) await holdRow(caseId, "messages", "id", r.id, "context");
      ids.push(Number(m.a_id), Number(m.b_id));
      chats.push({ match: m, rows });
    }
    const names = await usernames(ids.concat(chats.flatMap((c) => c.rows.map((r) => Number(r.from_id)))));
    await putJson(caseId, "chat_context", {
      window: "the member's " + MEMBER_CONTEXT_CHATS + " most recently active chats, last " + MEMBER_CONTEXT_MESSAGES + " messages each",
      chats: chats.map((c) => ({ matchId: Number(c.match.id), members: [Number(c.match.a_id), Number(c.match.b_id)].map((id) => ({ id, username: names.get(id) || null })), messages: c.rows.map((r) => shapeMessage(r, names)) })),
    }, userId);
  }

  // ---- crew (group) chats: text only, crew_messages has no media ----
  function shapeCrewMessage(m, names, crews) {
    const crew = crews && crews.get(Number(m.crew_id));
    return { id: Number(m.id), crewId: Number(m.crew_id), crewName: crew ? crew.name : null, fromId: Number(m.from_id), from: names.get(Number(m.from_id)) || null, text: m.text || "", at: m.created_at };
  }

  async function crewNames(ids) {
    const out = new Map();
    for (const id of new Set(ids.map(Number))) {
      try { const c = await db().prepare(`SELECT id, name FROM crews WHERE id=?`).get(id); if (c) out.set(id, c); } catch (_) {}
    }
    return out;
  }

  // Flagged crew message: the 25 messages before and 25 after it in the same crew chat.
  async function captureCrewContextAround(caseId, msg, ownerId) {
    const before = await db().prepare(`SELECT * FROM crew_messages WHERE crew_id=? AND id<? ORDER BY id DESC LIMIT ${CONTEXT_BEFORE}`).all(msg.crew_id, msg.id);
    const after = await db().prepare(`SELECT * FROM crew_messages WHERE crew_id=? AND id>? ORDER BY id ASC LIMIT ${CONTEXT_AFTER}`).all(msg.crew_id, msg.id);
    const rows = before.reverse().concat([msg], after);
    for (const r of rows) if (Number(r.id) !== Number(msg.id)) await holdRow(caseId, "crew_messages", "id", r.id, "context");
    const names = await usernames(rows.map((r) => Number(r.from_id)));
    const crews = await crewNames([msg.crew_id]);
    await putJson(caseId, "crew_chat_context", {
      window: "the " + CONTEXT_BEFORE + " crew messages before and the " + CONTEXT_AFTER + " after the flagged crew message, same crew chat",
      flaggedCrewMessageId: Number(msg.id),
      crewChats: [{ crewId: Number(msg.crew_id), crewName: (crews.get(Number(msg.crew_id)) || {}).name || null, messages: rows.map((r) => shapeCrewMessage(r, names, crews)) }],
    }, ownerId);
  }

  // Member quarantine: the last 50 messages in each of the member's 20 most recently active crew chats
  // (crew chats they belong to or have posted in), same limits as one-on-one chats.
  async function captureMemberCrewChats(caseId, userId) {
    let crews = [];
    try {
      crews = await db().prepare(`SELECT c.id, c.name, (SELECT MAX(m.id) FROM crew_messages m WHERE m.crew_id=c.id) AS last_id FROM crews c
        WHERE c.id IN (SELECT crew_id FROM crew_members WHERE user_id=?) OR c.id IN (SELECT crew_id FROM crew_messages WHERE from_id=?)`).all(userId, userId);
    } catch (_) { crews = []; }
    const recent = (crews || []).filter((c) => c.last_id != null).sort((a, b) => Number(b.last_id) - Number(a.last_id)).slice(0, MEMBER_CONTEXT_CHATS);
    const chats = [];
    for (const c of recent) {
      const rows = (await db().prepare(`SELECT * FROM crew_messages WHERE crew_id=? ORDER BY id DESC LIMIT ${MEMBER_CONTEXT_MESSAGES}`).all(c.id)).reverse();
      for (const r of rows) await holdRow(caseId, "crew_messages", "id", r.id, "context");
      chats.push({ crew: c, rows });
    }
    if (!chats.length) return 0;
    const names = await usernames(chats.flatMap((c) => c.rows.map((r) => Number(r.from_id))));
    const crewMap = new Map(chats.map((c) => [Number(c.crew.id), c.crew]));
    await putJson(caseId, "crew_chat_context", {
      window: "the member's " + MEMBER_CONTEXT_CHATS + " most recently active crew chats, last " + MEMBER_CONTEXT_MESSAGES + " messages each",
      crewChats: chats.map((c) => ({ crewId: Number(c.crew.id), crewName: c.crew.name || null, messages: c.rows.map((r) => shapeCrewMessage(r, names, crewMap)) })),
    }, userId);
    return chats.length;
  }

  async function captureAccount(caseId, userId) {
    const u = await db().prepare(`SELECT * FROM users WHERE id=?`).get(userId);
    if (!u) return null;
    const account = { id: Number(u.id), username: u.username, email: u.email || null, phone: u.phone || u.phone_number || null, name: u.name || null, createdAt: u.created_at || null, dateOfBirth: u.date_of_birth || u.dob || null, bio: u.bio || "", photos: parseList(u.photos).map((p) => (p && (p.url || p.poster)) || null).filter(Boolean), snapshotAt: nowIso() };
    // The member's Terms acceptance log (user id, version, server UTC time) travels with the account record.
    try { account.termsAcceptances = (await db().prepare(`SELECT terms_version, accepted_at FROM terms_acceptances WHERE user_id=? ORDER BY id`).all(userId) || []).map((t) => ({ version: t.terms_version, at: t.accepted_at })); } catch (_) { account.termsAcceptances = []; }
    await putJson(caseId, "account", account, userId);
    // IP and device records with timestamps.
    const devices = await db().prepare(`SELECT * FROM user_devices WHERE user_id=?`).all(userId).catch(() => []);
    for (const d of devices || []) {
      await link(caseId, "user_devices", Number(userId) + "|" + d.device_id, "ipdevice", d);
      await db().prepare(`UPDATE user_devices SET held=1, evidence_case_id=? WHERE user_id=? AND device_id=?`).run(caseId, userId, d.device_id);
    }
    const refs = await db().prepare(`SELECT * FROM referrals WHERE invitee_id=?`).all(userId).catch(() => []);
    for (const r of refs || []) await holdRow(caseId, "referrals", "id", r.id, "ipdevice");
    let consents = [];
    try { consents = await db().prepare(`SELECT ip, user_agent, created_at, store FROM subscription_consents WHERE user_id=?`).all(userId); } catch (_) { consents = []; }
    let sessions = [];
    try { sessions = await db().prepare(`SELECT created_at FROM sessions WHERE user_id=?`).all(userId); } catch (_) { sessions = []; }
    await putJson(caseId, "ip_device", {
      devices: (devices || []).map((d) => ({ deviceId: d.device_id, ip: d.ip || null, lastSeen: d.last_seen || null })),
      signup: (refs || []).map((r) => ({ signupIp: r.signup_ip || null, deviceId: r.device_id || null, at: r.created_at || null })),
      subscriptionConsents: (consents || []).map((c) => ({ ip: c.ip || null, userAgent: c.user_agent || null, at: c.created_at || null, store: c.store || null })),
      sessionsStarted: (sessions || []).map((s) => s.created_at),
    }, userId);
    return u;
  }

  // Quiet suspension: banned_at hides the account everywhere; sessions end; nothing is sent.
  async function suspendQuietly(caseId, user) {
    if (!user || isAdminUser(user)) return false;
    const at = nowIso();
    await link(caseId, "users", user.id, "account", null);
    await db().prepare(`UPDATE users SET banned_at=COALESCE(banned_at, ?), ban_reason=CASE WHEN banned_at IS NULL THEN ? ELSE ban_reason END, evidence_suspended_at=COALESCE(evidence_suspended_at, ?), evidence_case_id=?, takedown_suspended_id=NULL WHERE id=?`)
      .run(at, SUSPEND_REASON, at, caseId, user.id);
    try { await db().prepare(`DELETE FROM sessions WHERE user_id=?`).run(user.id); } catch (_) {}
    return true;
  }

  // ---- resolve a target ----
  async function resolveTarget(kind, rawId) {
    const id = clip(rawId, 300);
    if (!id) return null;
    if (kind === "member") {
      const u = /^\d+$/.test(id) ? await db().prepare(`SELECT * FROM users WHERE id=?`).get(Number(id)) : await db().prepare(`SELECT * FROM users WHERE lower(username)=?`).get(id.replace(/^@/, "").toLowerCase());
      return u ? { kind, id: String(u.id), ownerId: Number(u.id) } : null;
    }
    if (kind === "photo" || kind === "video") {
      const fid = uploadIdFromUrl(id) || (/\/media\/([A-Za-z0-9._-]+)/.exec(id) || [])[1] || id;
      const p = await db().prepare(`SELECT id, user_id FROM photo_files WHERE id=?`).get(fid);
      if (p) return { kind, id: fid, table: "photo_files", ownerId: Number(p.user_id) || null };
      const c = await db().prepare(`SELECT id, user_id FROM chat_files WHERE id=?`).get(fid);
      if (c) return { kind, id: fid, table: "chat_files", ownerId: Number(c.user_id) || null };
      return null;
    }
    if (kind === "message") {
      const m = await db().prepare(`SELECT * FROM messages WHERE id=?`).get(Number(id));
      return m ? { kind, id: String(m.id), row: m, ownerId: Number(m.from_id) } : null;
    }
    if (kind === "crew_message") {
      const m = await db().prepare(`SELECT * FROM crew_messages WHERE id=?`).get(Number(id));
      return m ? { kind, id: String(m.id), row: m, ownerId: Number(m.from_id) } : null;
    }
    if (kind === "story") {
      const s = await db().prepare(`SELECT * FROM stories WHERE id=?`).get(Number(id));
      return s ? { kind, id: String(s.id), row: s, ownerId: Number(s.user_id) } : null;
    }
    if (kind === "post") {
      const p = await db().prepare(`SELECT * FROM posts WHERE id=?`).get(Number(id));
      return p ? { kind, id: String(p.id), row: p, ownerId: Number(p.user_id) } : null;
    }
    return null;
  }

  function postMediaIds(p) {
    const ids = new Set(parseList(p.photo_ids).map((x) => (typeof x === "string" ? x : (x && x.id) || "")).filter(Boolean));
    for (const k of ["photo_id", "video_id", "poster_id"]) if (p[k]) ids.add(String(p[k]));
    return Array.from(ids);
  }

  async function quarantine({ kind, id, note, actor }) {
    kind = String(kind || "").toLowerCase();
    if (!KINDS.includes(kind)) return { error: "Choose member, photo, video, message, crew_message, story or post.", status: 400 };
    const target = await resolveTarget(kind, id);
    if (!target) return { error: "Couldn't find that " + kind + ".", status: 404 };
    const existing = await db().prepare(`SELECT * FROM evidence_cases WHERE target_kind=? AND target_id=? AND status='active' AND COALESCE(hold_type,'csam')='csam'`).get(kind, target.id);
    if (existing) return { ok: true, existing: true, case: existing };
    const owner = target.ownerId ? await db().prepare(`SELECT * FROM users WHERE id=?`).get(target.ownerId) : null;
    const at = nowIso();
    const ins = await db().prepare(`INSERT INTO evidence_cases (status, hold_type, target_kind, target_id, subject_user_id, subject_username, quarantined_at, quarantined_by, note, hold_until) VALUES ('active','csam',?,?,?,?,?,?,?,?)`)
      .run(kind, target.id, owner ? Number(owner.id) : null, owner ? owner.username : null, at, actor ? Number(actor.id) : null, clip(note, 500) || null, new Date(Date.parse(at) + HOLD_DAYS * DAY_MS).toISOString());
    const caseId = ins.lastInsertRowid;
    // 1) Hide and suspend first (fast), then copy the evidence.
    const suspended = await suspendQuietly(caseId, owner);
    if (kind === "photo" || kind === "video") {
      if (target.table === "photo_files") await capturePhotoFile(caseId, target.id, "target");
      else await captureChatFile(caseId, target.id, "target");
      // Posts and stories that use this file are held with it.
      const posts = await db().prepare(`SELECT id FROM posts WHERE photo_id=? OR video_id=? OR poster_id=? OR (photo_ids IS NOT NULL AND photo_ids LIKE ?)`).all(target.id, target.id, target.id, "%" + target.id + "%");
      for (const p of posts || []) await holdRow(caseId, "posts", "id", p.id, "target");
      const stories = await db().prepare(`SELECT id FROM stories WHERE media_id=? OR poster_id=?`).all(target.id, target.id);
      for (const s of stories || []) await holdRow(caseId, "stories", "id", s.id, "target");
    } else if (kind === "message") {
      await holdRow(caseId, "messages", "id", target.row.id, "target", { hide: true });
      await putJson(caseId, "message", { id: Number(target.row.id), matchId: Number(target.row.match_id), fromId: Number(target.row.from_id), text: target.row.text || "", attachType: target.row.attach_type || "", linkUrl: target.row.link_url || null, at: target.row.created_at }, target.ownerId);
      for (const f of [target.row.media_id, target.row.poster_id].filter(Boolean)) await captureChatFile(caseId, f, "target");
    } else if (kind === "crew_message") {
      await holdRow(caseId, "crew_messages", "id", target.row.id, "target", { hide: true });
      const crew = (await crewNames([target.row.crew_id])).get(Number(target.row.crew_id));
      await putJson(caseId, "crew_message", { id: Number(target.row.id), crewId: Number(target.row.crew_id), crewName: crew ? crew.name : null, fromId: Number(target.row.from_id), text: target.row.text || "", at: target.row.created_at }, target.ownerId);
    } else if (kind === "story") {
      await holdRow(caseId, "stories", "id", target.row.id, "target");
      await putJson(caseId, "story", { id: Number(target.row.id), userId: Number(target.row.user_id), kind: target.row.kind, textOverlay: target.row.text_overlay || "", eventId: target.row.event_id || null, at: target.row.created_at }, target.ownerId);
      for (const f of [target.row.media_id, target.row.poster_id].filter(Boolean)) await captureMediaId(caseId, f, "target");
    } else if (kind === "post") {
      await holdRow(caseId, "posts", "id", target.row.id, "target");
      await putJson(caseId, "post", { id: Number(target.row.id), userId: Number(target.row.user_id), caption: target.row.caption || "", eventId: target.row.event_id || null, media: postMediaIds(target.row), at: target.row.created_at }, target.ownerId);
      for (const f of postMediaIds(target.row)) await captureMediaId(caseId, f, "target");
    } else if (kind === "member") {
      // Everything they uploaded is hidden and copied (bounded), their posts and stories are held.
      const files = await db().prepare(`SELECT id FROM photo_files WHERE user_id=? ORDER BY created_at DESC LIMIT ${MAX_MEMBER_FILES}`).all(target.ownerId);
      for (const f of files || []) await capturePhotoFile(caseId, f.id, "target");
      const chats = await db().prepare(`SELECT id FROM chat_files WHERE user_id=? ORDER BY created_at DESC LIMIT ${MAX_MEMBER_FILES}`).all(target.ownerId);
      for (const f of chats || []) await captureChatFile(caseId, f.id, "target");
      for (const p of await db().prepare(`SELECT id FROM posts WHERE user_id=?`).all(target.ownerId)) await holdRow(caseId, "posts", "id", p.id, "target");
      for (const s of await db().prepare(`SELECT id FROM stories WHERE user_id=?`).all(target.ownerId)) await holdRow(caseId, "stories", "id", s.id, "target");
    }
    // 2) Account snapshot of the member or the item's owner, IP/device records, chat context.
    let windowText;
    if (owner) await captureAccount(caseId, owner.id);
    const flaggedMsg = kind === "message" ? target.row
      : (target.table === "chat_files" ? await db().prepare(`SELECT * FROM messages WHERE media_id=? OR poster_id=? ORDER BY id LIMIT 1`).get(target.id, target.id) : null);
    if (kind === "crew_message") {
      await captureCrewContextAround(caseId, target.row, target.ownerId);
      windowText = CONTEXT_BEFORE + " crew messages before and " + CONTEXT_AFTER + " after the flagged crew message";
    } else if (flaggedMsg) {
      await captureContextAround(caseId, flaggedMsg, target.ownerId);
      windowText = CONTEXT_BEFORE + " messages before and " + CONTEXT_AFTER + " after the flagged message";
    } else if (owner) {
      await captureMemberChats(caseId, owner.id);
      windowText = MEMBER_CONTEXT_CHATS + " most recent chats, last " + MEMBER_CONTEXT_MESSAGES + " messages each";
      // Crew (group) chats: same limits, counted separately from one-on-one chats.
      if (await captureMemberCrewChats(caseId, owner.id)) windowText += "; crew chats: " + MEMBER_CONTEXT_CHATS + " most recent, last " + MEMBER_CONTEXT_MESSAGES + " messages each";
    }
    const unencrypted = !loadKey(E);
    await db().prepare(`UPDATE evidence_cases SET owner_suspended=?, context_window=? WHERE id=?`).run(suspended ? 1 : 0, windowText || null, caseId);
    await audit(caseId, actor, "quarantine", kind + " " + target.id + (suspended ? "; owner suspended" : (owner && isAdminUser(owner) ? "; owner is an admin, not suspended" : "")) + (unencrypted ? "; stored unencrypted (no key)" : ""));
    if (unencrypted) {
      await alertAdmins("Evidence case #" + caseId + " saved without encryption", [
        "EVIDENCE_ENCRYPTION_KEY is not set, so evidence case #" + caseId + " was saved unencrypted in private storage.",
        "The content is hidden and the account is suspended. Set the key so new evidence is encrypted.",
      ]);
      await audit(caseId, null, "alert_unencrypted", "admins alerted");
    }
    const fresh = await db().prepare(`SELECT * FROM evidence_cases WHERE id=?`).get(caseId);
    return { ok: true, case: fresh };
  }

  // ---- hold changes ----
  async function getCase(id) { return db().prepare(`SELECT * FROM evidence_cases WHERE id=?`).get(Number(id)); }

  async function setReport(id, { reportId, reportedAt }, actor) {
    const c = await getCase(id);
    if (!c) return { error: "Case not found.", status: 404 };
    if ((c.hold_type || "csam") !== "csam") return { error: "Report IDs are for CSAM evidence holds.", status: 400 };
    if (c.status !== "active") return { error: "This hold has already ended.", status: 409 };
    const rid = clip(reportId, 80);
    if (!rid) return { error: "Enter the CyberTipline report ID.", status: 400 };
    const t = Date.parse(String(reportedAt || ""));
    if (!Number.isFinite(t) || t > Date.now() + DAY_MS || t < Date.parse("2020-01-01")) return { error: "Enter the date the report was filed.", status: 400 };
    const filed = new Date(t).toISOString();
    const next = Object.assign({}, c, { report_filed_at: filed });
    const until = holdUntilFor(next);
    await db().prepare(`UPDATE evidence_cases SET report_id=?, report_filed_at=?, hold_until=? WHERE id=?`).run(rid, filed, until, c.id);
    await audit(c.id, actor, "report_filed", "CyberTipline report " + rid + " filed " + filed.slice(0, 10) + (c.report_id ? " (was " + c.report_id + ")" : "") + "; hold until " + until.slice(0, 10));
    return { ok: true, case: await getCase(c.id) };
  }

  async function setLeHold(id, { on, note }, actor) {
    const c = await getCase(id);
    if (!c) return { error: "Case not found.", status: 404 };
    if ((c.hold_type || "csam") !== "csam") return { error: "Use extend or release for a legal hold.", status: 400 };
    if (c.status !== "active") return { error: "This hold has already ended.", status: 409 };
    const n = clip(note, 500);
    if (n.length < 3) return { error: "Add a note (agency, case number or request).", status: 400 };
    if (on) await db().prepare(`UPDATE evidence_cases SET le_hold=1, le_hold_at=?, le_hold_by=?, le_hold_note=? WHERE id=?`).run(nowIso(), actor ? actor.id : null, n, c.id);
    else await db().prepare(`UPDATE evidence_cases SET le_hold=0, le_hold_note=? WHERE id=?`).run(n, c.id);
    await audit(c.id, actor, on ? "le_hold_on" : "le_hold_off", n);
    return { ok: true, case: await getCase(c.id) };
  }

  // Clears the live held flags this case placed (rows held by another active case stay held).
  async function releaseLinks(caseId) {
    const links = await db().prepare(`SELECT * FROM evidence_links WHERE case_id=? AND released_at IS NULL`).all(caseId);
    for (const l of links || []) {
      const other = await db().prepare(`SELECT l.case_id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id WHERE l.table_name=? AND l.row_id=? AND l.case_id<>? AND c.status='active' AND l.released_at IS NULL ORDER BY l.case_id DESC LIMIT 1`).get(l.table_name, l.row_id, caseId);
      const nextId = other ? other.case_id : null;
      const nextCsam = other ? Boolean(await db().prepare(`SELECT id FROM evidence_cases WHERE id=? AND COALESCE(hold_type,'csam')='csam'`).get(other.case_id)) : false;
      try {
        if (l.table_name === "users") {
          const csam = await db().prepare(`SELECT l.case_id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id WHERE l.table_name='users' AND l.row_id=? AND l.case_id<>? AND c.status='active' AND COALESCE(c.hold_type,'csam')='csam' AND l.released_at IS NULL ORDER BY l.case_id DESC LIMIT 1`).get(l.row_id, caseId);
          await db().prepare(`UPDATE users SET evidence_case_id=CASE WHEN evidence_case_id=? THEN ? ELSE evidence_case_id END WHERE id=?`).run(caseId, csam ? csam.case_id : null, Number(l.row_id));
        } else if (l.table_name === "terms_acceptances") {
          // Append-only log: never flagged, so there is nothing to clear.
        } else if (l.table_name === "user_devices") {
          const [uid, ...rest] = String(l.row_id).split("|");
          await db().prepare(`UPDATE user_devices SET evidence_case_id=?, held=? WHERE user_id=? AND device_id=?`).run(nextId, nextCsam ? 1 : Number(l.prev_held) || 0, Number(uid), rest.join("|"));
        } else {
          const idVal = ["photo_files", "chat_files"].includes(l.table_name) ? l.row_id : Number(l.row_id);
          await db().prepare(`UPDATE ${l.table_name} SET evidence_case_id=?, held=? WHERE id=?`).run(nextId, nextCsam ? 1 : Number(l.prev_held) || 0, idVal);
        }
      } catch (err) { console.error("[evidence] release link", l.table_name, err && err.message); }
      await db().prepare(`UPDATE evidence_links SET released_at=? WHERE id=?`).run(nowIso(), l.id);
    }
  }

  async function release(id, { confirm, note }, actor) {
    const c = await getCase(id);
    if (!c) return { error: "Case not found.", status: 404 };
    if (c.status !== "active") return { error: "This hold has already ended.", status: 409 };
    if (String(confirm || "") !== "RELEASE") return { error: "Type RELEASE to confirm.", status: 400 };
    const n = clip(note, 500);
    if (n.length < 3) return { error: "Add a note saying why the hold is released.", status: 400 };
    const at = nowIso();
    await releaseLinks(c.id);
    if ((c.hold_type || "csam") !== "csam") {
      await db().prepare(`UPDATE evidence_cases SET status='ended', released_at=?, released_by=?, release_note=?, ended_at=?, end_reason='released' WHERE id=?`).run(at, actor ? actor.id : null, n, at, c.id);
      await audit(c.id, actor, "release", n);
      return { ok: true, case: await getCase(c.id) };
    }
    await db().prepare(`UPDATE evidence_cases SET status='released', released_at=?, released_by=?, release_note=?, ended_at=?, end_reason='released' WHERE id=?`).run(at, actor ? actor.id : null, n, at, c.id);
    await audit(c.id, actor, "release", n);
    return { ok: true, case: await getCase(c.id) };
  }

  // ---- destruction ----
  async function destroyCopies(caseId) {
    const items = await db().prepare(`SELECT id, object_key FROM evidence_items WHERE case_id=? AND destroyed_at IS NULL`).all(caseId);
    let n = 0;
    for (const it of items || []) {
      if (it.object_key) { try { await objectStore.deleteKeys([it.object_key]); } catch (err) { console.error("[evidence] delete object", err && err.message); continue; } }
      await db().prepare(`UPDATE evidence_items SET data=NULL, object_key=NULL, sha256=NULL, dhash=NULL, size=NULL, destroyed_at=? WHERE id=?`).run(nowIso(), it.id);
      n++;
    }
    return n;
  }

  // The quarantined content itself (target rows), after its held flags are cleared.
  async function purgeTargets(caseId) {
    const links = await db().prepare(`SELECT * FROM evidence_links WHERE case_id=? AND role='target'`).all(caseId);
    let n = 0;
    for (const l of links || []) {
      const still = await db().prepare(`SELECT l.case_id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id WHERE l.table_name=? AND l.row_id=? AND l.case_id<>? AND c.status='active' AND l.released_at IS NULL LIMIT 1`).get(l.table_name, l.row_id, caseId);
      if (still) continue;
      try {
        if (l.table_name === "photo_files") {
          const id = l.row_id;
          const users = await db().prepare(`SELECT id, photos FROM users WHERE photos LIKE ?`).all("%" + id + "%");
          for (const u of users || []) {
            const list = parseList(u.photos);
            const next = list.filter((ph) => !ph || (uploadIdFromUrl(ph.url) !== id && uploadIdFromUrl(ph.poster) !== id));
            if (next.length !== list.length) await db().prepare(`UPDATE users SET photos=? WHERE id=?`).run(JSON.stringify(next), u.id);
          }
          const row = await db().prepare(`SELECT object_key, thumb_key FROM photo_files WHERE id=?`).get(id);
          if (row) { try { await objectStore.deleteKeys([row.object_key, row.thumb_key]); } catch (_) {} }
          await db().prepare(`DELETE FROM photo_files WHERE id=?`).run(id);
          try { require("./photo").forgetMedia(id); } catch (_) {}
          if (uploadDir && /^[A-Za-z0-9._-]{1,180}$/.test(id)) { try { require("fs").unlinkSync(require("path").join(uploadDir, id)); } catch (_) {} }
        } else if (l.table_name === "chat_files") {
          const row = await db().prepare(`SELECT object_key, thumb_key FROM chat_files WHERE id=?`).get(l.row_id);
          if (row) { try { await objectStore.deleteKeys([row.object_key, row.thumb_key]); } catch (_) {} }
          await db().prepare(`DELETE FROM chat_files WHERE id=?`).run(l.row_id);
        } else if (l.table_name === "messages") {
          await db().prepare(`DELETE FROM messages WHERE id=? AND ${notHeldSql()}`).run(Number(l.row_id));
        } else if (l.table_name === "crew_messages") {
          await db().prepare(`DELETE FROM crew_messages WHERE id=? AND ${notHeldSql()}`).run(Number(l.row_id));
        } else if (l.table_name === "posts") {
          await db().prepare(`DELETE FROM post_likes WHERE post_id=?`).run(Number(l.row_id));
          await db().prepare(`DELETE FROM comments WHERE post_id=?`).run(Number(l.row_id));
          await db().prepare(`DELETE FROM posts WHERE id=? AND ${notHeldSql()}`).run(Number(l.row_id));
        } else if (l.table_name === "stories") {
          await db().prepare(`DELETE FROM story_views WHERE story_id=?`).run(Number(l.row_id));
          await db().prepare(`DELETE FROM stories WHERE id=? AND ${notHeldSql()}`).run(Number(l.row_id));
        } else continue;
        n++;
      } catch (err) { console.error("[evidence] purge", l.table_name, err && err.message); }
    }
    return n;
  }

  // Minimal stub stays: ids, dates, report ID, status. Username and note are cleared.
  async function finishDestroy(c, actor, reason, note) {
    const at = nowIso();
    if (c.status === "active") await releaseLinks(c.id);
    const copies = await destroyCopies(c.id);
    const purged = reason === "released" ? 0 : await purgeTargets(c.id);
    await db().prepare(`UPDATE evidence_cases SET status='destroyed', ended_at=COALESCE(ended_at, ?), end_reason=COALESCE(end_reason, ?), destroyed_at=?, destroyed_by=?, destroy_note=?, subject_username=NULL, note=NULL, le_hold_note=NULL, release_note=NULL WHERE id=?`)
      .run(at, reason, at, actor ? actor.id : null, note ? clip(note, 500) : null, c.id);
    await audit(c.id, actor, reason === "law_enforcement" ? "destroy_le_request" : "destroy", reason + ": " + copies + " evidence copies and hashes destroyed" + (purged ? ", " + purged + " quarantined items deleted" : "") + (note ? "; " + clip(note, 300) : ""));
    return { copies, purged };
  }

  async function destroyOnLeRequest(id, { confirm, note }, actor) {
    const c = await getCase(id);
    if (!c) return { error: "Case not found.", status: 404 };
    if (c.status === "destroyed") return { error: "Already destroyed.", status: 409 };
    if ((c.hold_type || "csam") !== "csam") return { error: "Legal holds keep no copies; release the hold instead.", status: 400 };
    if (String(confirm || "") !== "DESTROY") return { error: "Type DESTROY to confirm.", status: 400 };
    const n = clip(note, 500);
    if (n.length < 5) return { error: "Add a note: the agency and the request.", status: 400 };
    const out = await finishDestroy(c, actor, "law_enforcement", n);
    return { ok: true, ...out, case: await getCase(c.id) };
  }

  // Scheduled: holds that ended (expired without an LE hold, or released) are destroyed.
  async function sweep(now = Date.now()) {
    const rows = await db().prepare(`SELECT * FROM evidence_cases WHERE status IN ('active','released')`).all();
    let done = 0;
    for (const c of rows || []) {
      if ((c.hold_type || "csam") !== "csam") {
        // Legal holds: nothing is copied, so the end just releases the held flags.
        try {
          const until = parseTime(c.hold_until);
          if (c.status === "active" && !Number(c.le_hold) && Number.isFinite(until) && until <= now) {
            await releaseLinks(c.id);
            await db().prepare(`UPDATE evidence_cases SET status='ended', ended_at=?, end_reason='expired' WHERE id=?`).run(nowIso(), c.id);
            await audit(c.id, null, "expire", (c.hold_type || "") + " hold " + (c.reference || "") + " reached its end date; held flags released");
            done++;
          }
        } catch (err) { console.error("[evidence] legal hold expiry", c.id, err && err.message); }
        continue;
      }
      try {
        if (c.status === "released") { await finishDestroy(c, null, "released"); done++; continue; }
        if (Number(c.le_hold)) continue;
        const until = parseTime(c.hold_until || holdUntilFor(c));
        if (Number.isFinite(until) && until <= now) {
          await db().prepare(`UPDATE evidence_cases SET ended_at=?, end_reason='expired' WHERE id=?`).run(nowIso(), c.id);
          await finishDestroy(c, null, "expired");
          done++;
        }
      } catch (err) { console.error("[evidence] sweep case", c.id, err && err.message); }
    }
    return done;
  }

  let timer = null;
  function start() {
    const every = Math.max(1000, Number(E.EVIDENCE_SWEEP_MS) || 60 * 60 * 1000);
    const tick = async () => {
      try { await syncPoliceHolds(); } catch (err) { console.error("[evidence] police hold sync:", err && err.message); }
      try { await sweep(); } catch (err) { console.error("[evidence] sweep:", err && err.message); }
      try { await require("./record-retention").runRetention(db()); } catch (err) { console.error("[retention] run:", err && err.message); }
    };
    timer = setInterval(tick, every);
    if (timer.unref) timer.unref();
    const t = setTimeout(tick, Math.min(every, 30000));
    if (t.unref) t.unref();
    console.log("[evidence] hold sweep every " + Math.round(every / 1000) + "s (encryption key " + (loadKey(E) ? "set" : "NOT set") + ")");
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  // ---- general legal holds (preservation 18 USC 2703(f), other), same store and flags ----
  const LEGAL_TYPES = ["preservation", "other"];
  const PRESERVATION_DAYS = 90;

  async function flagRow(caseId, table, rowId) {
    const row = await db().prepare(`SELECT * FROM ${table} WHERE id=?`).get(rowId);
    if (!row) return 0;
    if (await link(caseId, table, rowId, "covered", row)) {
      await db().prepare(`UPDATE ${table} SET evidence_case_id=? WHERE id=?`).run(caseId, rowId);
      return 1;
    }
    return 0;
  }

  // An account's records: profile/chat files, messages it sent or received, stories, posts, IP/device.
  async function coverAccount(caseId, userId) {
    const u = await db().prepare(`SELECT id FROM users WHERE id=?`).get(userId);
    if (!u) return 0;
    let n = 0;
    await link(caseId, "users", userId, "account", null);
    const sets = [
      ["photo_files", `SELECT id FROM photo_files WHERE user_id=?`, [userId]],
      ["chat_files", `SELECT id FROM chat_files WHERE user_id=?`, [userId]],
      ["messages", `SELECT m.id FROM messages m JOIN matches x ON x.id=m.match_id WHERE x.a_id=? OR x.b_id=? UNION SELECT id FROM messages WHERE from_id=?`, [userId, userId, userId]],
      ["crew_messages", `SELECT id FROM crew_messages WHERE from_id=? OR crew_id IN (SELECT crew_id FROM crew_members WHERE user_id=?)`, [userId, userId]],
      ["stories", `SELECT id FROM stories WHERE user_id=?`, [userId]],
      ["posts", `SELECT id FROM posts WHERE user_id=?`, [userId]],
      ["referrals", `SELECT id FROM referrals WHERE invitee_id=?`, [userId]],
    ];
    for (const [table, sql, args] of sets) {
      let rows = [];
      try { rows = await db().prepare(sql).all(...args); } catch (_) { rows = []; }
      for (const r of rows || []) n += await flagRow(caseId, table, r.id);
    }
    // Terms acceptance log: append-only and never deleted, so it needs no held flag. It is linked so the
    // hold lists it as covered, and a release has nothing to un-flag.
    let accepts = [];
    try { accepts = await db().prepare(`SELECT id FROM terms_acceptances WHERE user_id=?`).all(userId); } catch (_) { accepts = []; }
    for (const a of accepts || []) if (await link(caseId, "terms_acceptances", a.id, "covered", null)) n++;
    let devices = [];
    try { devices = await db().prepare(`SELECT * FROM user_devices WHERE user_id=?`).all(userId); } catch (_) { devices = []; }
    for (const d of devices || []) {
      if (await link(caseId, "user_devices", Number(userId) + "|" + d.device_id, "covered", d)) {
        await db().prepare(`UPDATE user_devices SET evidence_case_id=? WHERE user_id=? AND device_id=?`).run(caseId, userId, d.device_id);
        n++;
      }
    }
    return n;
  }

  async function coverItem(caseId, kind, id) {
    const t = await resolveTarget(kind, id);
    if (!t) return -1;
    let n = 0;
    if (t.table) {
      n += await flagRow(caseId, t.table, t.id);
      if (t.table === "chat_files") for (const m of await db().prepare(`SELECT id FROM messages WHERE media_id=? OR poster_id=?`).all(t.id, t.id)) n += await flagRow(caseId, "messages", m.id);
    } else if (kind === "message") {
      n += await flagRow(caseId, "messages", Number(t.id));
      for (const f of [t.row.media_id, t.row.poster_id].filter(Boolean)) n += await flagRow(caseId, "chat_files", f);
    } else if (kind === "crew_message") {
      n += await flagRow(caseId, "crew_messages", Number(t.id));
    } else if (kind === "story") {
      n += await flagRow(caseId, "stories", Number(t.id));
      for (const f of [t.row.media_id, t.row.poster_id].filter(Boolean)) n += await flagRow(caseId, "photo_files", f);
    } else if (kind === "post") {
      n += await flagRow(caseId, "posts", Number(t.id));
      for (const f of postMediaIds(t.row)) n += await flagRow(caseId, "photo_files", f);
    } else if (kind === "member") {
      n += await coverAccount(caseId, t.ownerId);
    }
    return n;
  }

  async function resolveAccount(raw) {
    const id = clip(raw, 60).replace(/^@/, "");
    if (!id) return null;
    return /^\d+$/.test(id) ? db().prepare(`SELECT id, username FROM users WHERE id=?`).get(Number(id)) : db().prepare(`SELECT id, username FROM users WHERE lower(username)=?`).get(id.toLowerCase());
  }

  async function createLegalHold({ type, reference, accounts, items, endAt, nondisclosure, note, actor, source, sourceId, indefinite }) {
    type = String(type || "").toLowerCase();
    if (type === "csam") return { error: "Use CSAM quarantine for a CSAM evidence hold.", status: 400 };
    if (!LEGAL_TYPES.includes(type)) return { error: "Choose preservation or other.", status: 400 };
    const ref = clip(reference, 120);
    if (ref.length < 2) return { error: "Enter the reference number.", status: 400 };
    const accts = [];
    for (const a of (Array.isArray(accounts) ? accounts : String(accounts || "").split(/[\s,]+/)).filter(Boolean).slice(0, 50)) {
      const u = await resolveAccount(a);
      if (!u) return { error: "Couldn't find account " + clip(a, 40) + ".", status: 404 };
      accts.push(u);
    }
    const its = (Array.isArray(items) ? items : []).slice(0, 200);
    for (const it of its) if (!it || !KINDS.includes(String(it.kind || "").toLowerCase())) return { error: "Each item needs a kind: photo, video, message, crew_message, story, post or member.", status: 400 };
    if (!accts.length && !its.length) return { error: "Add at least one account or item.", status: 400 };
    const at = nowIso();
    let until = null;
    if (!indefinite) {
      if (type === "preservation") until = new Date(Date.parse(at) + PRESERVATION_DAYS * DAY_MS).toISOString();
      else {
        const t = Date.parse(String(endAt || ""));
        if (!Number.isFinite(t) || t <= Date.now()) return { error: "Enter an end date in the future.", status: 400 };
        until = new Date(t).toISOString();
      }
    }
    const first = accts[0] || null;
    const ins = await db().prepare(`INSERT INTO evidence_cases (status, hold_type, target_kind, target_id, reference, subject_user_id, subject_username, quarantined_at, quarantined_by, note, hold_until, le_hold, nondisclosure, source, source_id) VALUES ('active',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(type, "legal", ref, ref, first ? Number(first.id) : null, first ? first.username : null, at, actor ? Number(actor.id) : null, clip(note, 500) || null, until, indefinite ? 1 : 0, nondisclosure ? 1 : 0, source || null, sourceId != null ? String(sourceId) : null);
    const caseId = ins.lastInsertRowid;
    let rows = 0;
    for (const u of accts) rows += await coverAccount(caseId, u.id);
    for (const it of its) {
      const n = await coverItem(caseId, String(it.kind).toLowerCase(), it.id);
      if (n < 0) {
        await audit(caseId, actor, "create_item_missing", String(it.kind) + " " + clip(it.id, 80) + " not found");
      } else rows += n;
    }
    await audit(caseId, actor, "create", type + " hold " + ref + ": " + accts.length + " account(s), " + its.length + " item(s), " + rows + " record(s) held; " + (indefinite ? "until released" : "ends " + until.slice(0, 10)) + (nondisclosure ? "; nondisclosure (no member notice)" : ""));
    return { ok: true, case: await getCase(caseId) };
  }

  async function extendLegalHold(id, { note, endAt }, actor) {
    const c = await getCase(id);
    if (!c) return { error: "Hold not found.", status: 404 };
    if ((c.hold_type || "csam") === "csam") return { error: "CSAM holds run from the report date.", status: 400 };
    if (c.status !== "active") return { error: "This hold has already ended.", status: 409 };
    if (Number(c.le_hold)) return { error: "This hold has no end date (it runs until released).", status: 400 };
    const cur = Math.max(Date.now(), parseTime(c.hold_until) || 0);
    let until;
    if (c.hold_type === "preservation") until = new Date(cur + PRESERVATION_DAYS * DAY_MS).toISOString();
    else {
      const t = Date.parse(String(endAt || ""));
      if (!Number.isFinite(t) || t <= cur) return { error: "Enter a later end date.", status: 400 };
      until = new Date(t).toISOString();
    }
    await db().prepare(`UPDATE evidence_cases SET hold_until=?, extended_count=COALESCE(extended_count,0)+1 WHERE id=?`).run(until, c.id);
    await audit(c.id, actor, "extend", "ends " + until.slice(0, 10) + (c.hold_type === "preservation" ? " (90-day renewal)" : "") + (note ? "; " + clip(note, 300) : ""));
    return { ok: true, case: await getCase(c.id) };
  }

  async function legalHoldView(id, actor) {
    const c = await getCase(id);
    if (!c) return null;
    const counts = await db().prepare(`SELECT table_name, COUNT(*) AS n FROM evidence_links WHERE case_id=? AND released_at IS NULL GROUP BY table_name`).all(c.id);
    await audit(c.id, actor, "view", "hold opened");
    const auditRows = await db().prepare(`SELECT * FROM evidence_audit WHERE case_id=? ORDER BY id`).all(c.id);
    return Object.assign(publicCase(c, null, auditRows), { covered: Object.fromEntries((counts || []).map((r) => [r.table_name, Number(r.n)])) });
  }

  // Takedown and fraud police_hold flags are mirrored as legal holds (type other, no end date), so a
  // police hold counts as held everywhere; clearing the police hold releases the mirror.
  async function syncPoliceHolds() {
    const want = [];
    try { for (const r of await db().prepare(`SELECT id, uploader_id FROM takedown_requests WHERE police_hold=1`).all()) want.push({ source: "takedown_police_hold", id: r.id, label: "Takedown #" + r.id + " police hold", accounts: r.uploader_id ? [String(r.uploader_id)] : [], items: [] }); } catch (_) {}
    try { for (const r of await db().prepare(`SELECT id, target_id FROM fraud_cases WHERE police_hold=1`).all()) want.push({ source: "fraud_police_hold", id: r.id, label: "Fraud case #" + r.id + " police hold", accounts: r.target_id ? [String(r.target_id)] : [], items: [] }); } catch (_) {}
    const keys = new Set(want.map((w) => w.source + ":" + w.id));
    let created = 0, released = 0;
    for (const w of want) {
      const have = await db().prepare(`SELECT id FROM evidence_cases WHERE source=? AND source_id=? AND status='active'`).get(w.source, String(w.id));
      if (have) continue;
      const accounts = [];
      for (const a of w.accounts) if (await db().prepare(`SELECT id FROM users WHERE id=?`).get(Number(a))) accounts.push(a);
      const items = [];
      for (const it of w.items) if (await resolveTarget(it.kind, it.id)) items.push(it);
      if (!accounts.length && !items.length) {
        // Nothing live left to hold (account and files already gone); the record itself is still kept by its own police_hold.
        const ins = await db().prepare(`INSERT INTO evidence_cases (status, hold_type, target_kind, target_id, reference, quarantined_at, hold_until, le_hold, source, source_id) VALUES ('active','other','legal',?,?,?,NULL,1,?,?)`).run(w.label, w.label, nowIso(), w.source, String(w.id));
        await audit(ins.lastInsertRowid, null, "create", "other hold " + w.label + " mirrored from police_hold (no live records left); until released");
        created++;
        continue;
      }
      const out = await createLegalHold({ type: "other", reference: w.label, accounts, items, note: "Mirrored from police_hold", source: w.source, sourceId: w.id, indefinite: true });
      if (out.ok) created++;
    }
    const mirrors = await db().prepare(`SELECT * FROM evidence_cases WHERE source IN ('takedown_police_hold','fraud_police_hold') AND status='active'`).all();
    for (const m of mirrors || []) {
      if (keys.has(m.source + ":" + m.source_id)) continue;
      await releaseLinks(m.id);
      const at = nowIso();
      await db().prepare(`UPDATE evidence_cases SET status='ended', released_at=?, ended_at=?, end_reason='released' WHERE id=?`).run(at, at, m.id);
      await audit(m.id, null, "release", "police_hold cleared on " + m.source.replace("_police_hold", "") + " #" + m.source_id);
      released++;
    }
    return { created, released };
  }

  // ---- admin views ----
  function publicCase(c, items, auditRows) {
    return {
      id: Number(c.id), status: c.status, targetKind: c.target_kind, targetId: c.target_id,
      subject: c.subject_user_id ? { id: Number(c.subject_user_id), username: c.subject_username || null } : null,
      ownerSuspended: Boolean(Number(c.owner_suspended)), quarantinedAt: c.quarantined_at, quarantinedBy: c.quarantined_by,
      note: c.note || "", contextWindow: c.context_window || "",
      reportId: c.report_id || null, reportFiledAt: c.report_filed_at || null,
      holdUntil: Number(c.le_hold) ? null : c.hold_until, leHold: Boolean(Number(c.le_hold)), leHoldAt: c.le_hold_at || null, leHoldNote: c.le_hold_note || "",
      unencrypted: Boolean(Number(c.unencrypted)), releasedAt: c.released_at || null, releaseNote: c.release_note || "",
      endedAt: c.ended_at || null, endReason: c.end_reason || null, destroyedAt: c.destroyed_at || null, destroyNote: c.destroy_note || "",
      type: c.hold_type || "csam", reference: c.reference || null, nondisclosure: Boolean(Number(c.nondisclosure)), source: c.source || null, sourceId: c.source_id || null, extendedCount: Number(c.extended_count) || 0,
      blurred: true,
      items: items ? items.map((it) => ({ id: Number(it.id), kind: it.kind, sourceTable: it.source_table, sourceId: it.source_id, ownerId: it.owner_id, mime: it.mime, size: it.size, sha256: it.sha256, dhash: it.dhash, encrypted: Boolean(Number(it.encrypted)), missing: Boolean(Number(it.missing)), capturedAt: it.captured_at, sourceCreatedAt: it.source_created_at, destroyed: Boolean(it.destroyed_at) })) : undefined,
      audit: auditRows ? auditRows.map((a) => ({ at: a.at, actor: a.actor, actorId: a.actor_id, action: a.action, detail: a.detail })) : undefined,
    };
  }

  async function listCases() {
    const rows = await db().prepare(`SELECT * FROM evidence_cases ORDER BY id DESC LIMIT 200`).all();
    return (rows || []).map((c) => publicCase(c));
  }

  async function caseView(id, actor) {
    const c = await getCase(id);
    if (!c) return null;
    const items = await db().prepare(`SELECT id, case_id, kind, source_table, source_id, owner_id, mime, size, sha256, dhash, encrypted, missing, captured_at, source_created_at, destroyed_at FROM evidence_items WHERE case_id=? ORDER BY id`).all(c.id);
    await audit(c.id, actor, "view", "case opened (media blurred)");
    const auditRows = await db().prepare(`SELECT * FROM evidence_audit WHERE case_id=? ORDER BY id`).all(c.id);
    return publicCase(c, items, auditRows);
  }

  async function itemFor(caseId, itemId) {
    const it = await db().prepare(`SELECT * FROM evidence_items WHERE id=? AND case_id=?`).get(Number(itemId), Number(caseId));
    if (!it || it.destroyed_at || Number(it.missing)) return null;
    return it;
  }

  // Blurred preview (server-side blur, small): what the review view shows before tap-to-reveal.
  async function previewItem(caseId, itemId, actor) {
    const it = await itemFor(caseId, itemId);
    if (!it) return null;
    if (!String(it.mime || "").startsWith("image/") || !sharp) return { none: true };
    const buf = await readItem(it);
    const out = await sharp(buf, { failOn: "none" }).rotate().resize(48, 48, { fit: "cover" }).blur(6).jpeg({ quality: 50 }).toBuffer();
    await audit(Number(caseId), actor, "view", "blurred preview of item " + it.id);
    return { buf: out, mime: "image/jpeg" };
  }

  async function revealItem(caseId, itemId, actor) {
    const it = await itemFor(caseId, itemId);
    if (!it) return null;
    const buf = await readItem(it);
    await audit(Number(caseId), actor, "reveal", "item " + it.id + " (" + it.kind + ")");
    return { buf, mime: it.mime || "application/octet-stream" };
  }

  async function exportCase(id, actor) {
    const c = await getCase(id);
    if (!c) return null;
    const items = await db().prepare(`SELECT * FROM evidence_items WHERE case_id=? ORDER BY id`).all(c.id);
    const out = [];
    for (const it of items || []) {
      let content = null;
      if (!it.destroyed_at && !Number(it.missing)) {
        const buf = await readItem(it);
        if (buf) content = String(it.mime || "") === "application/json" ? JSON.parse(buf.toString("utf8")) : buf.toString("base64");
      }
      out.push({ id: Number(it.id), kind: it.kind, sourceTable: it.source_table, sourceId: it.source_id, ownerId: it.owner_id, mime: it.mime, size: it.size, sha256: it.sha256, dhash: it.dhash, capturedAt: it.captured_at, sourceCreatedAt: it.source_created_at, missing: Boolean(Number(it.missing)), destroyed: Boolean(it.destroyed_at), encoding: content == null ? null : (String(it.mime || "") === "application/json" ? "json" : "base64"), content });
    }
    await audit(c.id, actor, "export", "case bundle downloaded (" + out.length + " items)");
    const auditRows = await db().prepare(`SELECT * FROM evidence_audit WHERE case_id=? ORDER BY id`).all(c.id);
    return { exportedAt: nowIso(), exportedBy: actor ? actor.username : null, service: "Raveheart (raveheart.app)", case: publicCase(c, null, auditRows), items: out };
  }

  return { createLegalHold, extendLegalHold, legalHoldView, syncPoliceHolds, quarantine, setReport, setLeHold, release, destroyOnLeRequest, sweep, start, stop, listCases, caseView, previewItem, revealItem, exportCase, getCase };
}

function installEvidence({ app, auth, isAdminUser, evidence }) {
  function requireAdmin(req, res) {
    if (!req.user || !isAdminUser(req.user)) { res.status(404).json({ error: "Not found." }); return false; }
    return true;
  }
  const wrap = (fn) => async (req, res) => {
    try {
      if (!requireAdmin(req, res)) return;
      res.setHeader("Cache-Control", "private, no-store");
      await fn(req, res);
    } catch (err) {
      console.error("[evidence] route failed:", err && err.message);
      if (!res.headersSent) res.status(err && err.status ? err.status : 500).json({ error: err && err.status ? err.message : "Something went wrong." });
    }
  };
  const send = (res, out) => { if (out.error) return res.status(out.status || 400).json({ error: out.error }); res.json(out); };

  app.post("/api/admin/evidence/quarantine", auth, wrap(async (req, res) => {
    const b = req.body || {};
    send(res, await evidence.quarantine({ kind: b.kind, id: b.id, note: b.note, actor: req.user }));
  }));
  app.get("/api/admin/evidence/cases", auth, wrap(async (req, res) => { res.json({ cases: await evidence.listCases() }); }));
  app.get("/api/admin/evidence/cases/:id", auth, wrap(async (req, res) => {
    const c = await evidence.caseView(req.params.id, req.user);
    if (!c) return res.status(404).json({ error: "Case not found." });
    res.json({ case: c });
  }));
  app.get("/api/admin/evidence/cases/:id/items/:itemId/preview", auth, wrap(async (req, res) => {
    const out = await evidence.previewItem(req.params.id, req.params.itemId, req.user);
    if (!out) return res.status(404).json({ error: "Not found." });
    if (out.none) return res.status(204).end();
    res.setHeader("Content-Type", out.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(out.buf);
  }));
  app.get("/api/admin/evidence/cases/:id/items/:itemId", auth, wrap(async (req, res) => {
    const out = await evidence.revealItem(req.params.id, req.params.itemId, req.user);
    if (!out) return res.status(404).json({ error: "Not found." });
    res.setHeader("Content-Type", String(out.mime).split(";")[0]);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline");
    res.send(out.buf);
  }));
  app.get("/api/admin/evidence/cases/:id/export", auth, wrap(async (req, res) => {
    const out = await evidence.exportCase(req.params.id, req.user);
    if (!out) return res.status(404).json({ error: "Case not found." });
    res.setHeader("Content-Disposition", "attachment; filename=\"raveheart-evidence-case-" + Number(req.params.id) + ".json\"");
    res.json(out);
  }));
  app.post("/api/admin/evidence/cases/:id/report", auth, wrap(async (req, res) => { send(res, await evidence.setReport(req.params.id, req.body || {}, req.user)); }));
  app.post("/api/admin/evidence/cases/:id/le-hold", auth, wrap(async (req, res) => {
    const b = req.body || {};
    send(res, await evidence.setLeHold(req.params.id, { on: b.on === true, note: b.note }, req.user));
  }));
  app.post("/api/admin/evidence/cases/:id/release", auth, wrap(async (req, res) => { send(res, await evidence.release(req.params.id, req.body || {}, req.user)); }));
  app.post("/api/admin/evidence/cases/:id/destroy", auth, wrap(async (req, res) => { send(res, await evidence.destroyOnLeRequest(req.params.id, req.body || {}, req.user)); }));
  // General legal holds (admin only; no public form: emergency requests stay email-only).
  app.post("/api/admin/legal-holds", auth, wrap(async (req, res) => {
    const b = req.body || {};
    send(res, await evidence.createLegalHold({ type: b.type, reference: b.reference, accounts: b.accounts, items: b.items, endAt: b.endAt, nondisclosure: b.nondisclosure === true, note: b.note, actor: req.user }));
  }));
  app.get("/api/admin/legal-holds", auth, wrap(async (req, res) => { res.json({ holds: await evidence.listCases() }); }));
  app.get("/api/admin/legal-holds/:id", auth, wrap(async (req, res) => {
    const h = await evidence.legalHoldView(req.params.id, req.user);
    if (!h) return res.status(404).json({ error: "Hold not found." });
    res.json({ hold: h });
  }));
  app.post("/api/admin/legal-holds/:id/extend", auth, wrap(async (req, res) => { send(res, await evidence.extendLegalHold(req.params.id, req.body || {}, req.user)); }));
  app.post("/api/admin/legal-holds/:id/release", auth, wrap(async (req, res) => { send(res, await evidence.release(req.params.id, req.body || {}, req.user)); }));
  // The audit log is append-only: there are no update or delete routes for it.
}

// Takedown and fraud-case code call this after a police_hold change; server.js registers the sync.
let policeHoldHook = null;
function setPoliceHoldSync(fn) { policeHoldHook = fn; }
async function policeHoldChanged() {
  if (!policeHoldHook) return;
  try { await policeHoldHook(); } catch (err) { console.error("[evidence] police hold sync:", err && err.message); }
}

// True while an active nondisclosure legal hold or a CSAM evidence hold covers the account:
// member-facing notices about the account (ban/suspension reasons) are suppressed.
async function memberNoticeSuppressed(db, userId) {
  if (!userId) return false;
  try {
    const r = await db.prepare(`SELECT c.id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id
      WHERE l.table_name='users' AND l.row_id=? AND c.status='active' AND l.released_at IS NULL AND (COALESCE(c.nondisclosure,0)=1 OR COALESCE(c.hold_type,'csam')='csam') LIMIT 1`).get(String(userId));
    return Boolean(r);
  } catch (_) { return false; }
}

module.exports = {
  HOLD_DAYS,
  CONTEXT_BEFORE,
  CONTEXT_AFTER,
  MEMBER_CONTEXT_CHATS,
  MEMBER_CONTEXT_MESSAGES,
  NEUTRAL_SIGNIN_ERROR,
  loadKey,
  encrypt,
  decrypt,
  holdUntilFor,
  isEvidenceSuspended,
  migrateEvidence,
  createEvidence,
  installEvidence,
  setPoliceHoldSync,
  policeHoldChanged,
  memberNoticeSuppressed,
};
