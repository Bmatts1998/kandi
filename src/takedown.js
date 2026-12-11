"use strict";

// TAKE IT DOWN Act (47 U.S.C. 223a, in effect May 19, 2026): notice-and-removal for
// intimate images shared without consent.
//
//   - Public request form at /report-image (no account needed) -> POST /api/takedown.
//     Signature (typed full name + attestation), a way to find the image (link / ID /
//     screenshot), a good-faith statement, and an email address.
//   - On receipt the reported image is hidden at once from everyone except admins,
//     known identical copies (same SHA-256, or a near-identical 64-bit dHash) are found
//     across profile photos, posts, stories and chat images and hidden too, and the
//     uploader is suspended pending review (never told who reported).
//   - 48-hour removal clock for every state (Utah included). Received / hidden / removed
//     times are logged in takedown_requests and takedown_events. Admins get alerts on
//     receipt, at 24 hours and at 40 hours.
//   - On removal a private copy of each removed file goes into takedown_evidence (a
//     database table, never served by any member or public route; only
//     /api/admin/takedowns/evidence/:id, which checks isAdminUser). Nothing here deletes
//     evidence automatically; TAKEDOWN_RETENTION_DAYS only sets the "keep until" date
//     shown to admins, pending Boston's decision on the retention period.
//   - Reporter gets a transactional confirmation email on receipt and another when
//     the request is closed.

const crypto = require("crypto");
const mailer = require("./email");
const contact = require("./contact");
const objectStore = require("./object-store");
const banBlocklist = require("./ban-blocklist");
const { notHeldSql, csamHeld } = require("./deletion-holds");

let sharp = null;
try { sharp = require("sharp"); } catch (_) { sharp = null; }

const DEADLINE_HOURS = 48;
const ALERT_HOURS = [24, 40];
const DHASH_MAX_DISTANCE = 4;
const DEFAULT_RETENTION_DAYS = 365;
const DEFAULT_ALERT_EMAIL = "raveheart.app@gmail.com";
// Error lines on the /report-image form point to safety@ (Boston approved Dec 10 2026). Outgoing reporter emails keep contact.contactEmail().
const SAFETY_EMAIL = "safety@raveheart.app";
const SUSPEND_REASON = "Suspended pending review of a content report";
const SUSPENDED_ERROR = "This account is suspended while our safety team reviews a report about content shared on it. If you think this is a mistake, email ";

function nowIso() { return new Date().toISOString(); }
function isPg(db) { return db && db.driver === "postgres"; }
function clip(s, n) { return String(s == null ? "" : s).trim().slice(0, n); }
function retentionDays(env = process.env) {
  const n = Number(env.TAKEDOWN_RETENTION_DAYS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_RETENTION_DAYS;
}
function parseList(raw) {
  if (Array.isArray(raw)) return raw;
  try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; }
}
function uploadIdFromUrl(url) {
  const m = /\/uploads\/([^/?#]+)/.exec(String(url || ""));
  return m ? decodeURIComponent(m[1]) : "";
}
function decodeData(d) {
  if (!d) return null;
  if (Buffer.isBuffer(d)) return d;
  return Buffer.from(String(d), "base64");
}

// ---- hashing ----
function sha256Hex(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }

async function dhashHex(buf) {
  if (!sharp || !buf || !buf.length) return null;
  try {
    const raw = await sharp(buf, { failOn: "none" }).rotate().grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let bits = "";
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += raw[y * 9 + x] > raw[y * 9 + x + 1] ? "1" : "0";
    let hex = "";
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  } catch (_) { return null; }
}

function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return 99;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

function isImageMime(mime) { return String(mime || "").toLowerCase().startsWith("image/"); }

async function hashesFor(buf, mime) {
  if (!buf || !buf.length) return { sha256: null, dhash: null };
  return { sha256: sha256Hex(buf), dhash: isImageMime(mime) ? await dhashHex(buf) : null };
}

// Called right after a photo or chat file is stored.
async function recordHash(db, table, id, buf, mime) {
  if (!db || !id || !buf || (table !== "photo_files" && table !== "chat_files")) return;
  try {
    const h = await hashesFor(buf, mime);
    await db.prepare(`UPDATE ${table} SET sha256=?, dhash=? WHERE id=?`).run(h.sha256, h.dhash, id);
  } catch (err) { console.error("[takedown] hash", table, id, err && err.message); }
}

async function loadBytes(row) {
  if (!row) return null;
  if (row.data) return decodeData(row.data);
  if (row.object_key && objectStore.enabled()) {
    const got = await objectStore.getObject(row.object_key);
    if (got && got.body) return Buffer.isBuffer(got.body) ? got.body : Buffer.from(got.body);
  }
  return null;
}

// Hash every stored image that has no hash yet (existing uploads). Videos are hashed
// at upload only. Rows that can't be read get sha256='' so they are not retried.
async function backfillHashes(db, { limit = 2000 } = {}) {
  let done = 0;
  for (const table of ["photo_files", "chat_files"]) {
    for (;;) {
      if (done >= limit) return done;
      let rows;
      try {
        rows = await db.prepare(`SELECT id, mime, data, object_key FROM ${table} WHERE sha256 IS NULL AND mime LIKE 'image/%' LIMIT 10`).all();
      } catch (err) { console.error("[takedown] backfill query", table, err && err.message); break; }
      if (!rows || !rows.length) break;
      for (const r of rows) {
        let h = { sha256: "", dhash: null };
        try {
          const buf = await loadBytes(r);
          if (buf) h = await hashesFor(buf, r.mime);
        } catch (err) { console.error("[takedown] backfill read", table, r.id, err && err.message); }
        try { await db.prepare(`UPDATE ${table} SET sha256=?, dhash=? WHERE id=?`).run(h.sha256 || "", h.dhash, r.id); } catch (_) {}
        done++;
      }
    }
  }
  if (done) console.log("[takedown] hash backfill done: " + done + " files");
  return done;
}

// ---- schema (idempotent; same style as moderation) ----
async function addColumns(db, table, cols) {
  for (const [col, typ] of cols) {
    if (isPg(db)) {
      try { await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${col} ${typ}`); } catch (err) { console.error("takedown migrate", table, col, err.message || err); }
    } else {
      try { await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${typ}`); } catch (_) { /* exists */ }
    }
  }
}

async function migrateTakedown(db) {
  await addColumns(db, "photo_files", [["sha256", "TEXT"], ["dhash", "TEXT"], ["takedown_at", "TEXT"], ["held", "INTEGER DEFAULT 0"]]);
  await addColumns(db, "chat_files", [["sha256", "TEXT"], ["dhash", "TEXT"], ["takedown_at", "TEXT"], ["held", "INTEGER DEFAULT 0"]]);
  await addColumns(db, "messages", [["takedown_at", "TEXT"]]);
  await addColumns(db, "users", [["takedown_suspended_id", "INTEGER"]]);
  const serial = isPg(db) ? "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  await db.exec(`CREATE TABLE IF NOT EXISTS takedown_requests (
    id ${serial},
    status TEXT NOT NULL DEFAULT 'open',
    source TEXT,
    reporter_user_id INTEGER,
    signature_name TEXT NOT NULL,
    attested_at TEXT NOT NULL,
    reporter_email TEXT NOT NULL,
    statement TEXT NOT NULL,
    reference TEXT,
    ref_kind TEXT,
    ref_id TEXT,
    uploader_id INTEGER,
    uploader_username TEXT,
    ip_hash TEXT,
    received_at TEXT NOT NULL,
    deadline_at TEXT NOT NULL,
    hidden_at TEXT,
    removed_at TEXT,
    closed_at TEXT,
    closed_by INTEGER,
    close_note TEXT,
    alert_24_at TEXT,
    alert_40_at TEXT,
    confirm_sent_at TEXT,
    done_sent_at TEXT,
    retain_until TEXT
  )`);
  await addColumns(db, "takedown_requests", [["police_hold", "INTEGER DEFAULT 0"], ["police_hold_at", "TEXT"], ["police_hold_by", "INTEGER"], ["auto_removed_at", "TEXT"]]);
  await db.exec(`CREATE TABLE IF NOT EXISTS takedown_targets (
    id ${serial},
    request_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    file_id TEXT,
    message_id INTEGER,
    owner_id INTEGER,
    matched_by TEXT,
    prev_held INTEGER DEFAULT 0,
    hidden_at TEXT,
    removed_at TEXT,
    restored_at TEXT
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS takedown_evidence (
    id ${serial},
    request_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    source TEXT,
    file_id TEXT,
    owner_id INTEGER,
    mime TEXT,
    sha256 TEXT,
    dhash TEXT,
    meta TEXT,
    data TEXT,
    created_at TEXT
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS takedown_events (
    id ${serial},
    request_id INTEGER NOT NULL,
    at TEXT NOT NULL,
    event TEXT NOT NULL,
    detail TEXT
  )`);
  for (const sql of [
    "CREATE INDEX IF NOT EXISTS idx_takedown_status ON takedown_requests(status)",
    "CREATE INDEX IF NOT EXISTS idx_takedown_targets_req ON takedown_targets(request_id)",
    "CREATE INDEX IF NOT EXISTS idx_takedown_evidence_req ON takedown_evidence(request_id)",
    "CREATE INDEX IF NOT EXISTS idx_takedown_events_req ON takedown_events(request_id)",
    "CREATE INDEX IF NOT EXISTS idx_photo_files_sha256 ON photo_files(sha256)",
    "CREATE INDEX IF NOT EXISTS idx_chat_files_sha256 ON chat_files(sha256)",
  ]) { try { await db.exec(sql); } catch (_) {} }
}

// ---- references ----
// Accepts what a reporter can paste: a raveheart.app/uploads/... photo link, a chat
// media link, "message 123", "post 45", a /u/username profile link, @username, or a
// bare file ID. In-app entry points send the same strings (?ref=...).
function parseReference(raw) {
  const s = clip(raw, 500);
  if (!s) return null;
  let m;
  if ((m = /\/api\/(?:admin\/reports|chats)\/media\/([A-Za-z0-9._-]{1,180})/.exec(s))) return { kind: "chatfile", id: m[1] };
  if ((m = /\/uploads\/([A-Za-z0-9._-]{1,180})/.exec(s))) return { kind: "photo", id: m[1] };
  if ((m = /^(?:message|msg)\s*[:#]?\s*(\d{1,12})$/i.exec(s))) return { kind: "message", id: m[1] };
  if ((m = /^post\s*[:#]?\s*(\d{1,12})$/i.exec(s))) return { kind: "post", id: m[1] };
  if ((m = /\/u\/([A-Za-z0-9_]{3,20})/.exec(s))) return { kind: "profile", id: m[1].toLowerCase() };
  if ((m = /^(?:profile|user)\s*[:#]\s*(\d{1,12})$/i.exec(s))) return { kind: "userid", id: m[1] };
  if ((m = /^@([A-Za-z0-9_]{3,20})$/.exec(s))) return { kind: "profile", id: m[1].toLowerCase() };
  if ((m = /^([0-9]{10,14}-[0-9a-f]{6,24}(?:\.[a-z0-9]{2,5})?)$/i.exec(s))) return { kind: "file", id: m[1] };
  if ((m = /^([A-Za-z0-9_]{3,20})$/.exec(s))) return { kind: "profile", id: m[1].toLowerCase() };
  return { kind: "text", id: s };
}

function createTakedown({ getDb, isAdminUser, notifyPush, publicBase, removePhotoFile, uploadDir, env }) {
  const db = () => getDb();
  const E = env || process.env;
  const base = () => String((publicBase && publicBase()) || "https://raveheart.app").replace(/\/$/, "");

  async function logEvent(requestId, event, detail) {
    try { await db().prepare(`INSERT INTO takedown_events (request_id, at, event, detail) VALUES (?,?,?,?)`).run(requestId, nowIso(), event, detail ? clip(detail, 500) : null); } catch (err) { console.error("[takedown] log", err && err.message); }
  }

  async function adminIds() {
    const rows = await db().prepare(`SELECT id, username, is_admin FROM users`).all();
    return (rows || []).filter((u) => isAdminUser(u)).map((u) => Number(u.id));
  }

  async function alertAdmins(reqRow, label) {
    const to = String(E.REPORT_ALERT_EMAIL || DEFAULT_ALERT_EMAIL).trim();
    const subject = "URGENT: intimate image takedown #" + reqRow.id + " " + label;
    const text = [
      "TAKE IT DOWN Act request #" + reqRow.id + " " + label + ".",
      "Received: " + reqRow.received_at,
      "Remove by (48-hour deadline): " + reqRow.deadline_at,
      "The reported image is hidden from members while it's reviewed.",
      "",
      "Open the queue: " + base() + "/admin/reports",
    ].join("\n");
    let emailed = false;
    if (mailer.canSend(E)) {
      try { const r = await mailer.sendMail({ to, subject, text, html: "<pre style=\"font:14px/1.5 -apple-system,sans-serif;white-space:pre-wrap\">" + text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + "</pre>", tag: "takedown-alert" }, E); emailed = Boolean(r && r.sent); }
      catch (err) { console.error("[takedown] alert email failed:", err && err.message); }
    }
    if (!emailed) console.log("[takedown] " + subject + " (alert email not sent to " + to + ")");
    if (notifyPush) {
      for (const id of await adminIds()) notifyPush(id, { type: "admin-report", reportId: "takedown-" + reqRow.id, reason: "Intimate image takedown #" + reqRow.id + " " + label });
    }
    return emailed;
  }

  async function emailReporter(reqRow, kind) {
    const support = contact.contactEmail(E);
    let subject, text;
    if (kind === "received") {
      subject = "We received your request (#" + reqRow.id + ")";
      text = [
        "Thank you, " + reqRow.signature_name + ". We received your request to remove an intimate image shared without consent (request #" + reqRow.id + ").",
        "",
        "What happens next:",
        "- If we found the image, it is already hidden from everyone on Raveheart while we review it.",
        "- We remove valid requests within 48 hours (by " + reqRow.deadline_at.replace("T", " ").slice(0, 16) + " UTC), along with any identical copies we can find.",
        "- We never tell the person who posted it who made the request.",
        "- We'll email you again when we're done.",
        "",
        "You can also report this to the police. In Utah, sharing intimate images without consent is a crime (Utah Code 76-5b-203).",
        "",
        "Questions or more details: reply to raveheart.app@gmail.com and include request #" + reqRow.id + ".",
      ].join("\n");
    } else if (reqRow.status === "not_found") {
      subject = "Your request #" + reqRow.id + " is complete";
      text = [
        "Hi " + reqRow.signature_name + ",",
        "",
        "We've finished reviewing request #" + reqRow.id + ". We couldn't find the image you reported.",
        "",
        "Please reply to raveheart.app@gmail.com with a link or a screenshot so we can find and remove it.",
        "You can also report this to the police. In Utah, sharing intimate images without consent is a crime (Utah Code 76-5b-203).",
      ].join("\n");
    } else {
      subject = "Your request #" + reqRow.id + " is complete";
      const removed = reqRow.status === "removed";
      text = [
        "Hi " + reqRow.signature_name + ",",
        "",
        removed
          ? "We've finished reviewing request #" + reqRow.id + ". We removed the image" + " and any identical copies we found from Raveheart."
          : "We've finished reviewing request #" + reqRow.id + ". We couldn't match it to an image on Raveheart that we could remove under our policy." + (reqRow.close_note ? " Note from our team: " + reqRow.close_note : ""),
        "",
        removed ? "" : "If you have a link, an ID, or a screenshot that helps us find it, send a new request at " + base() + "/report-image or email " + support + ".",
        "You can also report this to the police. In Utah, sharing intimate images without consent is a crime (Utah Code 76-5b-203).",
      ].filter((l, i) => !(l === "" && i === 3)).join("\n") + (removed ? "\n\nQuestions? Reply to raveheart.app@gmail.com." : "");
    }
    if (!mailer.canSend(E)) { console.log("[takedown] reporter email (" + kind + ") for #" + reqRow.id + " not sent: no mail provider"); return false; }
    try {
      const html = "<div style=\"background:#000;color:#fff7f0;padding:24px;font:15px/1.5 -apple-system,sans-serif\"><div style=\"font-size:24px;font-weight:800;color:#ff8a1a\">Raveheart</div><pre style=\"white-space:pre-wrap;font:inherit;color:#fff7f0\">" + text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + "</pre></div>";
      const r = await mailer.sendMail({ to: reqRow.reporter_email, subject, text, html, tag: "takedown-" + kind, headers: { "Reply-To": "raveheart.app@gmail.com" } }, E);
      return Boolean(r && r.sent);
    } catch (err) { console.error("[takedown] reporter email failed:", err && err.message); return false; }
  }

  // ---- locating ----
  async function photoTarget(fileId, matchedBy) {
    const row = await db().prepare(`SELECT id, user_id, sha256, dhash, held FROM photo_files WHERE id=?`).get(fileId);
    return row ? { source: "photo", fileId: row.id, ownerId: Number(row.user_id) || null, sha256: row.sha256, dhash: row.dhash, held: Number(row.held) || 0, matchedBy } : null;
  }
  async function chatTarget(fileId, matchedBy) {
    const row = await db().prepare(`SELECT id, user_id, sha256, dhash, held FROM chat_files WHERE id=?`).get(fileId);
    return row ? { source: "chat", fileId: row.id, ownerId: Number(row.user_id) || null, sha256: row.sha256, dhash: row.dhash, held: Number(row.held) || 0, matchedBy } : null;
  }

  // Returns { targets, uploaderId } for a parsed reference.
  async function resolveReference(ref) {
    const out = { targets: [], uploaderId: null };
    if (!ref) return out;
    const add = (t) => { if (t) out.targets.push(t); };
    if (ref.kind === "photo") add(await photoTarget(ref.id, "reported"));
    else if (ref.kind === "chatfile") add(await chatTarget(ref.id, "reported"));
    else if (ref.kind === "file") add((await photoTarget(ref.id, "reported")) || (await chatTarget(ref.id, "reported")));
    else if (ref.kind === "message") {
      const msg = await db().prepare(`SELECT id, from_id, media_id, poster_id FROM messages WHERE id=?`).get(Number(ref.id));
      if (msg) {
        out.uploaderId = Number(msg.from_id);
        if (msg.media_id) { const t = await chatTarget(msg.media_id, "reported"); if (t) { t.messageId = Number(msg.id); add(t); } }
        if (msg.poster_id) { const t = await chatTarget(msg.poster_id, "reported"); if (t) { t.messageId = Number(msg.id); add(t); } }
        if (!msg.media_id && !msg.poster_id) add({ source: "message", fileId: null, messageId: Number(msg.id), ownerId: Number(msg.from_id), matchedBy: "reported" });
      }
    } else if (ref.kind === "post") {
      const post = await db().prepare(`SELECT * FROM posts WHERE id=?`).get(Number(ref.id));
      if (post) {
        out.uploaderId = Number(post.user_id);
        const ids = new Set(parseList(post.photo_ids).map((x) => (typeof x === "string" ? x : (x && x.id) || "")).filter(Boolean));
        for (const k of ["photo_id", "video_id", "poster_id"]) if (post[k]) ids.add(String(post[k]));
        for (const id of ids) add(await photoTarget(id, "reported"));
        if (!out.targets.length) out.foundEmptyPost = true;
      }
    } else if (ref.kind === "profile" || ref.kind === "userid") {
      const u = ref.kind === "profile"
        ? await db().prepare(`SELECT id FROM users WHERE lower(username)=?`).get(ref.id)
        : await db().prepare(`SELECT id FROM users WHERE id=?`).get(Number(ref.id));
      if (u) out.uploaderId = Number(u.id);
    }
    if (!out.uploaderId) { const first = out.targets.find((t) => t.ownerId); if (first) out.uploaderId = first.ownerId; }
    return out;
  }

  // Known identical copies: same SHA-256, or a dHash within DHASH_MAX_DISTANCE bits.
  async function findCopies(hashes, skip) {
    const found = [];
    const seen = new Set(skip || []);
    for (const [table, source] of [["photo_files", "photo"], ["chat_files", "chat"]]) {
      let rows = [];
      try { rows = await db().prepare(`SELECT id, user_id, sha256, dhash, held FROM ${table} WHERE (sha256 IS NOT NULL AND sha256<>'') OR dhash IS NOT NULL`).all(); } catch (_) { rows = []; }
      for (const r of rows || []) {
        const key = source + ":" + r.id;
        if (seen.has(key)) continue;
        let by = null;
        for (const h of hashes) {
          if (h.sha256 && r.sha256 && h.sha256 === r.sha256) { by = "sha256"; break; }
          if (h.dhash && r.dhash && hamming(h.dhash, r.dhash) <= DHASH_MAX_DISTANCE) by = by || "dhash";
        }
        if (by) { seen.add(key); found.push({ source, fileId: r.id, ownerId: Number(r.user_id) || null, sha256: r.sha256, dhash: r.dhash, held: Number(r.held) || 0, matchedBy: by }); }
      }
    }
    return found;
  }

  // ---- hide / restore / remove ----
  async function stampProfileEntries(fileId, held) {
    const like = "%" + fileId + "%";
    const users = await db().prepare(`SELECT id, photos FROM users WHERE photos LIKE ?`).all(like);
    for (const u of users || []) {
      const list = parseList(u.photos);
      let changed = false;
      const next = list.map((ph) => {
        if (!ph || (uploadIdFromUrl(ph.url) !== fileId && uploadIdFromUrl(ph.poster) !== fileId)) return ph;
        changed = true;
        if (held) return Object.assign({}, ph, { held: true, review: "takedown" });
        if (ph.review === "takedown") { const c = Object.assign({}, ph); delete c.held; delete c.review; return c; }
        return ph;
      });
      if (changed) await db().prepare(`UPDATE users SET photos=? WHERE id=?`).run(JSON.stringify(next), u.id);
    }
  }

  // Public-bucket photos can be read straight from the bucket URL, so a hidden photo's
  // objects move under private/takedown/ (signed, admin-only access) and move back if
  // the request is dismissed.
  const HIDE_PREFIX = "private/takedown/";
  async function moveObjects(fileId, toPrivate) {
    if (!objectStore.enabled()) return;
    const row = await db().prepare(`SELECT object_key, thumb_key FROM photo_files WHERE id=?`).get(fileId);
    if (!row || !row.object_key) return;
    const next = {};
    for (const col of ["object_key", "thumb_key"]) {
      const key = row[col];
      if (!key) continue;
      const hidden = key.startsWith(HIDE_PREFIX);
      if (toPrivate === hidden) continue;
      const dest = toPrivate ? HIDE_PREFIX + key : key.slice(HIDE_PREFIX.length);
      try {
        const got = await objectStore.getObject(key);
        if (!got) continue;
        await objectStore.putObject({ key: dest, body: got.body, contentType: got.contentType });
        await objectStore.deleteKeys([key]);
        next[col] = dest;
      } catch (err) { console.error("[takedown] move object", fileId, err && err.message); }
    }
    if (next.object_key) await db().prepare(`UPDATE photo_files SET object_key=? WHERE id=?`).run(next.object_key, fileId);
    if (next.thumb_key) await db().prepare(`UPDATE photo_files SET thumb_key=? WHERE id=?`).run(next.thumb_key, fileId);
  }

  async function hideTarget(t, at) {
    if (t.source === "photo") {
      await db().prepare(`UPDATE photo_files SET takedown_at=?, held=1 WHERE id=?`).run(at, t.fileId);
      await moveObjects(t.fileId, true);
      await stampProfileEntries(t.fileId, true);
    } else if (t.source === "chat") {
      await db().prepare(`UPDATE chat_files SET takedown_at=?, held=1 WHERE id=?`).run(at, t.fileId);
      await db().prepare(`UPDATE messages SET takedown_at=? WHERE media_id=? OR poster_id=?`).run(at, t.fileId, t.fileId);
    } else if (t.source === "message") {
      await db().prepare(`UPDATE messages SET takedown_at=? WHERE id=?`).run(at, t.messageId);
    }
  }

  // CSAM evidence hold wins over a takedown: a held row is never restored, altered or removed here.
  async function evidenceHeldTarget(t) {
    try {
      if ((t.source === "photo" || t.source === "chat") && t.file_id) return await csamHeld(db(), t.source === "photo" ? "photo_files" : "chat_files", t.file_id);
      if (t.source === "message" && t.message_id) return await csamHeld(db(), "messages", t.message_id);
    } catch (_) { /* column added at boot */ }
    return false;
  }

  async function restoreTarget(t) {
    if (await evidenceHeldTarget(t)) return;
    if (t.source === "photo" && t.file_id) {
      const still = await db().prepare(`SELECT COUNT(*) AS c FROM takedown_targets tt JOIN takedown_requests r ON r.id=tt.request_id WHERE tt.file_id=? AND tt.source='photo' AND r.status='open' AND tt.request_id<>?`).get(t.file_id, t.request_id);
      if (Number(still && still.c)) return;
      await db().prepare(`UPDATE photo_files SET takedown_at=NULL, held=? WHERE id=?`).run(Number(t.prev_held) || 0, t.file_id);
      await moveObjects(t.file_id, false);
      await stampProfileEntries(t.file_id, false);
    } else if (t.source === "chat" && t.file_id) {
      const still = await db().prepare(`SELECT COUNT(*) AS c FROM takedown_targets tt JOIN takedown_requests r ON r.id=tt.request_id WHERE tt.file_id=? AND tt.source='chat' AND r.status='open' AND tt.request_id<>?`).get(t.file_id, t.request_id);
      if (Number(still && still.c)) return;
      await db().prepare(`UPDATE chat_files SET takedown_at=NULL, held=? WHERE id=?`).run(Number(t.prev_held) || 0, t.file_id);
      await db().prepare(`UPDATE messages SET takedown_at=NULL WHERE media_id=? OR poster_id=?`).run(t.file_id, t.file_id);
    } else if (t.source === "message" && t.message_id) {
      await db().prepare(`UPDATE messages SET takedown_at=NULL WHERE id=?`).run(t.message_id);
    }
  }

  async function storeEvidence(requestId, t) {
    let row = null;
    let meta = {};
    if (t.source === "photo") row = await db().prepare(`SELECT * FROM photo_files WHERE id=?`).get(t.file_id);
    if (t.source === "chat") {
      row = await db().prepare(`SELECT * FROM chat_files WHERE id=?`).get(t.file_id);
      meta.messages = await db().prepare(`SELECT id, match_id, from_id, text, created_at, attach_type FROM messages WHERE media_id=? OR poster_id=?`).all(t.file_id, t.file_id);
    }
    if (t.source === "message") meta.messages = await db().prepare(`SELECT id, match_id, from_id, text, created_at, attach_type, link_url FROM messages WHERE id=?`).all(t.message_id);
    let buf = null;
    try { buf = row ? await loadBytes(row) : null; } catch (err) { console.error("[takedown] evidence read", err && err.message); }
    meta.matchedBy = t.matched_by;
    await db().prepare(`INSERT INTO takedown_evidence (request_id, kind, source, file_id, owner_id, mime, sha256, dhash, meta, data, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(requestId, "removed", t.source, t.file_id || null, t.owner_id || null, row ? row.mime : null, row ? row.sha256 : null, row ? row.dhash : null, JSON.stringify(meta), buf ? buf.toString("base64") : null, nowIso());
  }

  async function removeTarget(t) {
    if (await evidenceHeldTarget(t)) return;
    if (t.source === "photo" && t.file_id) {
      const id = t.file_id;
      // Profiles: drop the entry.
      const users = await db().prepare(`SELECT id, photos FROM users WHERE photos LIKE ?`).all("%" + id + "%");
      for (const u of users || []) {
        const list = parseList(u.photos);
        const next = list.filter((ph) => !ph || (uploadIdFromUrl(ph.url) !== id && uploadIdFromUrl(ph.poster) !== id));
        if (next.length !== list.length) await db().prepare(`UPDATE users SET photos=? WHERE id=?`).run(JSON.stringify(next), u.id);
      }
      // Posts: drop the photo; a post with nothing left (or a video post) is deleted.
      const posts = await db().prepare(`SELECT * FROM posts WHERE photo_id=? OR video_id=? OR poster_id=? OR (photo_ids IS NOT NULL AND photo_ids LIKE ?)`).all(id, id, id, "%" + id + "%");
      for (const p of posts || []) {
        const ids = parseList(p.photo_ids).filter((x) => (typeof x === "string" ? x : (x && x.id)) !== id);
        const photoId = p.photo_id === id ? (ids[0] ? (typeof ids[0] === "string" ? ids[0] : ids[0].id) : null) : p.photo_id;
        if (p.video_id === id || p.poster_id === id || (!photoId && !ids.length && !p.video_id)) {
          await db().prepare(`DELETE FROM posts WHERE id=? AND ${notHeldSql()}`).run(p.id);
        } else {
          await db().prepare(`UPDATE posts SET photo_id=?, photo_ids=? WHERE id=?`).run(photoId, JSON.stringify(ids), p.id);
        }
      }
      try { await db().prepare(`DELETE FROM stories WHERE (media_id=? OR poster_id=?) AND ${notHeldSql()}`).run(id, id); } catch (_) {}
      if (removePhotoFile) await removePhotoFile(db(), id);
      else await db().prepare(`DELETE FROM photo_files WHERE id=?`).run(id);
      // The local disk copy would otherwise still be served by the /uploads static fallback.
      if (uploadDir && /^[A-Za-z0-9._-]{1,180}$/.test(id)) { try { require("fs").unlinkSync(require("path").join(uploadDir, id)); } catch (_) { /* not on disk */ } }
    } else if (t.source === "chat" && t.file_id) {
      await db().prepare(`DELETE FROM messages WHERE (media_id=? OR poster_id=?) AND ${notHeldSql()}`).run(t.file_id, t.file_id);
      try {
        const row = await db().prepare(`SELECT object_key, thumb_key FROM chat_files WHERE id=?`).get(t.file_id);
        if (row) await objectStore.deleteKeys([row.object_key, row.thumb_key]);
      } catch (err) { console.error("[takedown] chat object delete", err && err.message); }
      await db().prepare(`DELETE FROM chat_files WHERE id=?`).run(t.file_id);
    } else if (t.source === "message" && t.message_id) {
      await db().prepare(`DELETE FROM messages WHERE id=? AND ${notHeldSql()}`).run(t.message_id);
    }
  }

  async function suspendUploader(requestId, uploaderId, at) {
    if (!uploaderId) return false;
    const u = await db().prepare(`SELECT * FROM users WHERE id=?`).get(uploaderId);
    if (!u || isAdminUser(u) || u.banned_at) return false;
    await db().prepare(`UPDATE users SET banned_at=?, ban_reason=?, ban_fraud=0, takedown_suspended_id=? WHERE id=?`).run(at, SUSPEND_REASON, requestId, uploaderId);
    try { await db().prepare(`DELETE FROM sessions WHERE user_id=?`).run(uploaderId); } catch (_) {}
    return true;
  }

  async function liftSuspension(requestId, uploaderId) {
    if (!uploaderId) return false;
    const u = await db().prepare(`SELECT id, email, username, takedown_suspended_id FROM users WHERE id=?`).get(uploaderId);
    if (!u || Number(u.takedown_suspended_id) !== Number(requestId)) return false;
    const other = await db().prepare(`SELECT id FROM takedown_requests WHERE uploader_id=? AND status='open' AND id<>? ORDER BY id LIMIT 1`).get(uploaderId, requestId);
    if (other) { await db().prepare(`UPDATE users SET takedown_suspended_id=? WHERE id=?`).run(other.id, uploaderId); return false; }
    await db().prepare(`UPDATE users SET banned_at=NULL, ban_reason=NULL, ban_fraud=0, takedown_suspended_id=NULL WHERE id=?`).run(uploaderId);
    // Lifting the suspension clears banned_at, so drop any blocklist entry too (Boston, Dec 9 2026: unbanning removes it).
    try { await banBlocklist.removeBan(db(), u); } catch (err) { console.error("[ban-blocklist] remove on suspension lift failed:", err && err.message); }
    return true;
  }

  // ---- intake ----
  async function submit({ name, email, statement, attest, reference, screenshot, reporterUser, ip, source }) {
    const at = nowIso();
    const deadline = new Date(Date.parse(at) + DEADLINE_HOURS * 3600 * 1000).toISOString();
    const ref = parseReference(reference);
    const resolved = await resolveReference(ref);
    let targets = resolved.targets.slice();
    let shotHashes = null;
    if (screenshot && screenshot.buffer && screenshot.buffer.length) shotHashes = await hashesFor(screenshot.buffer, screenshot.mime || "image/jpeg");
    const hashes = targets.filter((t) => t.sha256 || t.dhash).map((t) => ({ sha256: t.sha256, dhash: t.dhash }));
    if (shotHashes) hashes.push(shotHashes);
    if (hashes.length) {
      const copies = await findCopies(hashes, targets.filter((t) => t.fileId).map((t) => t.source + ":" + t.fileId));
      for (const c of copies) { if (shotHashes && !resolved.targets.length && c.matchedBy) c.matchedBy = "screenshot-" + c.matchedBy; }
      targets = targets.concat(copies);
    }
    let uploaderId = resolved.uploaderId;
    if (!uploaderId) { const first = targets.find((t) => t.ownerId); if (first) uploaderId = first.ownerId; }
    const uploader = uploaderId ? await db().prepare(`SELECT id, username FROM users WHERE id=?`).get(uploaderId) : null;
    const ipHash = ip ? crypto.createHash("sha256").update("takedown:" + ip).digest("hex").slice(0, 24) : null;
    const info = await db().prepare(`INSERT INTO takedown_requests (status, source, reporter_user_id, signature_name, attested_at, reporter_email, statement, reference, ref_kind, ref_id, uploader_id, uploader_username, ip_hash, received_at, deadline_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run("open", source || "web", reporterUser ? reporterUser.id : null, name, at, email, statement, reference || null, ref ? ref.kind : null, ref ? String(ref.id) : null, uploader ? uploader.id : null, uploader ? uploader.username : null, ipHash, at, deadline);
    const id = Number(info.lastInsertRowid);
    await logEvent(id, "received", "via " + (source || "web") + (ref ? "; reference " + ref.kind : "") + (screenshot ? "; screenshot attached" : ""));
    if (screenshot && screenshot.buffer) {
      await db().prepare(`INSERT INTO takedown_evidence (request_id, kind, source, mime, sha256, dhash, meta, data, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(id, "screenshot", "reporter", screenshot.mime || "image/jpeg", shotHashes && shotHashes.sha256, shotHashes && shotHashes.dhash, JSON.stringify({ name: clip(screenshot.name, 120) }), screenshot.buffer.toString("base64"), at);
    }
    const hideAt = nowIso();
    for (const t of targets) {
      await hideTarget(t, hideAt);
      await db().prepare(`INSERT INTO takedown_targets (request_id, source, file_id, message_id, owner_id, matched_by, prev_held, hidden_at) VALUES (?,?,?,?,?,?,?,?)`)
        .run(id, t.source, t.fileId || null, t.messageId || null, t.ownerId || null, t.matchedBy || "reported", t.held || 0, hideAt);
      await logEvent(id, t.matchedBy === "reported" ? "hidden" : "copy_hidden", t.source + " " + (t.fileId || ("message " + t.messageId)) + " (" + (t.matchedBy || "reported") + ")");
    }
    if (targets.length) await db().prepare(`UPDATE takedown_requests SET hidden_at=? WHERE id=?`).run(hideAt, id);
    // Only suspend when the reported image was actually found (matched to a stored file or post).
    const found = targets.length > 0 || Boolean(resolved.foundEmptyPost);
    if (uploader && found && await suspendUploader(id, uploader.id, hideAt)) await logEvent(id, "uploader_suspended", "user " + uploader.id);
    else if (uploader && !found) await logEvent(id, "no_suspension", "nothing found to match; user " + uploader.id + " not suspended");
    const row = await db().prepare(`SELECT * FROM takedown_requests WHERE id=?`).get(id);
    alertAdmins(row, "received").catch(() => {});
    emailReporter(row, "received").then(async (sent) => {
      if (sent) { await db().prepare(`UPDATE takedown_requests SET confirm_sent_at=? WHERE id=?`).run(nowIso(), id); await logEvent(id, "confirmation_email", "sent"); }
    }).catch(() => {});
    return { row, hidden: targets.length };
  }

  function plusDays(iso, days) { return new Date(Date.parse(iso) + days * 86400000).toISOString(); }

  // Remove every hidden image in the request, keep a private evidence copy of each,
  // and close the request as removed. Used by "Valid: remove" and by the 48-hour auto-removal.
  // 48-hour auto-close when the reported image was never found: nothing to remove.
  async function autoCloseNotFound(id, at) {
    await logEvent(id, "auto_closed_not_found", "no admin review within " + DEADLINE_HOURS + " hours; the reported image was never found; nothing removed");
    await db().prepare(`UPDATE takedown_requests SET status='not_found', closed_at=?, closed_by=NULL, retain_until=? WHERE id=?`)
      .run(at, plusDays(at, retentionDays(E)), id);
    const row = await db().prepare(`SELECT uploader_id FROM takedown_requests WHERE id=?`).get(id);
    if (row && await liftSuspension(id, row.uploader_id)) await logEvent(id, "suspension_lifted", "auto-closed as not found");
  }

  async function removeAllAndClose(id, at, byAdminId, note, auto) {
    const targets = await db().prepare(`SELECT * FROM takedown_targets WHERE request_id=?`).all(id);
    for (const t of targets) {
      if (t.removed_at) continue;
      await storeEvidence(id, t);
      await removeTarget(t);
      await db().prepare(`UPDATE takedown_targets SET removed_at=? WHERE id=?`).run(at, t.id);
      await logEvent(id, "removed", t.source + " " + (t.file_id || ("message " + t.message_id)));
    }
    if (auto) {
      await logEvent(id, "auto_removed", "no admin review within " + DEADLINE_HOURS + " hours; removed " + targets.length + " item(s); evidence copies kept");
      await db().prepare(`UPDATE takedown_requests SET status='removed', removed_at=?, closed_at=?, closed_by=NULL, auto_removed_at=?, close_note=?, retain_until=? WHERE id=?`)
        .run(at, at, at, note, plusDays(at, retentionDays(E)), id);
    } else {
      await db().prepare(`UPDATE takedown_requests SET status='removed', removed_at=?, closed_at=?, closed_by=?, close_note=?, retain_until=? WHERE id=?`)
        .run(at, at, byAdminId, note, plusDays(at, retentionDays(E)), id);
    }
  }

  async function sendDoneEmail(id) {
    const fresh = await db().prepare(`SELECT * FROM takedown_requests WHERE id=?`).get(id);
    if (await emailReporter(fresh, "done")) {
      await db().prepare(`UPDATE takedown_requests SET done_sent_at=? WHERE id=?`).run(nowIso(), id);
      await logEvent(id, "done_email", "sent");
    }
  }

  async function close(id, action, adminUser, note) {
    const row = await db().prepare(`SELECT * FROM takedown_requests WHERE id=?`).get(id);
    if (!row) return { error: "Request not found.", status: 404 };
    const at = nowIso();
    if (action === "police-hold" || action === "police-release") {
      const on = action === "police-hold";
      if (!on && Number(row.police_hold) !== 1) return { ok: true, unchanged: true };
      await db().prepare(`UPDATE takedown_requests SET police_hold=?, police_hold_at=?, police_hold_by=? WHERE id=?`).run(on ? 1 : 0, at, adminUser.id, id);
      await logEvent(id, on ? "police_hold_set" : "police_hold_cleared", "by admin " + adminUser.id);
      // Mirrored into the shared hold store, so a police hold counts as held everywhere.
      await require("./evidence-hold").policeHoldChanged();
      return { ok: true };
    }
    if (action === "lift") {
      const lifted = await liftSuspension(id, row.uploader_id);
      if (lifted) await logEvent(id, "suspension_lifted", "by admin " + adminUser.id);
      return { ok: true, lifted };
    }
    if (row.status !== "open") return { error: "This request is already closed.", status: 409 };
    if (action === "remove") {
      await removeAllAndClose(id, at, adminUser.id, clip(note, 500), false);
    } else if (action === "dismiss") {
      const targets = await db().prepare(`SELECT * FROM takedown_targets WHERE request_id=?`).all(id);
      for (const t of targets) {
        await restoreTarget(t);
        await db().prepare(`UPDATE takedown_targets SET restored_at=? WHERE id=?`).run(at, t.id);
      }
      await db().prepare(`UPDATE takedown_requests SET status='dismissed', closed_at=?, closed_by=?, close_note=?, retain_until=? WHERE id=?`).run(at, adminUser.id, clip(note, 500), plusDays(at, retentionDays(E)), id);
      await logEvent(id, "dismissed", note ? clip(note, 200) : "");
      if (await liftSuspension(id, row.uploader_id)) await logEvent(id, "suspension_lifted", "request dismissed");
    } else {
      return { error: "Send action: remove, dismiss, or lift.", status: 400 };
    }
    await sendDoneEmail(id);
    const fresh = await db().prepare(`SELECT * FROM takedown_requests WHERE id=?`).get(id);
    return { ok: true, request: fresh };
  }

  // 24h and 40h admin alerts for open requests.
  async function sweep(now = Date.now()) {
    const rows = await db().prepare(`SELECT * FROM takedown_requests WHERE status='open'`).all();
    let sent = 0;
    for (const r of rows || []) {
      const age = (now - Date.parse(r.received_at)) / 3600000;
      for (const h of ALERT_HOURS) {
        const col = "alert_" + h + "_at";
        if (age >= h && !r[col]) {
          await db().prepare(`UPDATE takedown_requests SET ${col}=? WHERE id=?`).run(nowIso(), r.id);
          await alertAdmins(r, h + " hours old (" + (DEADLINE_HOURS - h) + " hours left)");
          await logEvent(r.id, "alert_" + h + "h", "admins alerted");
          sent++;
        }
      }
      if (now >= Date.parse(r.deadline_at)) {
        // No admin review within 48 hours. If the reported image was never found, close
        // the request honestly as not found. Otherwise remove the image and every hidden
        // copy, keep the evidence copies, close as removed. Either way, email the reporter.
        try {
          const n = await db().prepare(`SELECT COUNT(*) AS c FROM takedown_targets WHERE request_id=?`).get(r.id);
          if (!Number(n && n.c)) {
            await autoCloseNotFound(r.id, nowIso());
            await sendDoneEmail(r.id);
            console.log("[takedown] request #" + r.id + " auto_closed_not_found at the " + DEADLINE_HOURS + "-hour deadline");
            continue;
          }
          await removeAllAndClose(r.id, nowIso(), null, "Automatically removed after " + DEADLINE_HOURS + " hours without review.", true);
          await sendDoneEmail(r.id);
          console.log("[takedown] request #" + r.id + " auto_removed at the " + DEADLINE_HOURS + "-hour deadline");
        } catch (err) { console.error("[takedown] auto-remove failed for #" + r.id + ":", err && err.message); }
      }
    }
    return sent;
  }

  let timer = null;
  function start() {
    if (timer) return;
    const tick = () => sweep().catch((err) => console.error("[takedown] sweep", err && err.message));
    const every = Math.max(1000, Number(E.TAKEDOWN_SWEEP_MS) || 5 * 60 * 1000);
    timer = setInterval(tick, every);
    if (timer.unref) timer.unref();
    setTimeout(tick, 15000).unref?.();
    const fill = () => backfillHashes(db()).catch((err) => console.error("[takedown] backfill", err && err.message));
    setTimeout(fill, Math.max(0, Number(E.TAKEDOWN_BACKFILL_DELAY_MS) || 20000)).unref?.();
    // Files uploaded straight to the bucket have no bytes on the server at upload time.
    const t2 = setInterval(fill, 10 * 60 * 1000);
    if (t2.unref) t2.unref();
  }

  return { submit, close, sweep, start, resolveReference, findCopies, backfillHashes: () => backfillHashes(db()), logEvent };
}

function msLeft(r, now = Date.now()) { return Date.parse(r.deadline_at) - now; }

async function publicRequest(db, r0) {
  let r = r0;
  if (r.uploader_id) {
    try { const u = await db.prepare(`SELECT takedown_suspended_id FROM users WHERE id=?`).get(r.uploader_id); r = Object.assign({}, r, { uploader_suspended_id: u && u.takedown_suspended_id }); } catch (_) {}
  }
  const targets = await db.prepare(`SELECT * FROM takedown_targets WHERE request_id=? ORDER BY id`).all(r.id);
  const evidence = await db.prepare(`SELECT id, kind, source, file_id, owner_id, mime, sha256, created_at, CASE WHEN data IS NULL OR data='' THEN 0 ELSE 1 END AS has_data FROM takedown_evidence WHERE request_id=? ORDER BY id`).all(r.id);
  const events = await db.prepare(`SELECT at, event, detail FROM takedown_events WHERE request_id=? ORDER BY id`).all(r.id);
  return {
    id: Number(r.id),
    status: r.status,
    source: r.source,
    receivedAt: r.received_at,
    deadlineAt: r.deadline_at,
    hiddenAt: r.hidden_at || null,
    removedAt: r.removed_at || null,
    closedAt: r.closed_at || null,
    closeNote: r.close_note || "",
    msLeft: r.status === "open" ? msLeft(r) : null,
    alert24At: r.alert_24_at || null,
    alert40At: r.alert_40_at || null,
    retainUntil: r.retain_until || null,
    policeHold: Number(r.police_hold) === 1,
    autoRemovedAt: r.auto_removed_at || null,
    reporter: { name: r.signature_name, email: r.reporter_email, userId: r.reporter_user_id != null ? Number(r.reporter_user_id) : null, attestedAt: r.attested_at, confirmSentAt: r.confirm_sent_at || null, doneSentAt: r.done_sent_at || null },
    statement: r.statement,
    reference: r.reference || "",
    uploader: r.uploader_id ? { id: Number(r.uploader_id), username: r.uploader_username || "", suspended: Boolean(r.uploader_suspended_id && Number(r.uploader_suspended_id) === Number(r.id)) } : null,
    targets: (targets || []).map((t) => ({
      id: Number(t.id), source: t.source, fileId: t.file_id, messageId: t.message_id != null ? Number(t.message_id) : null, ownerId: t.owner_id != null ? Number(t.owner_id) : null,
      matchedBy: t.matched_by, hiddenAt: t.hidden_at, removedAt: t.removed_at, restoredAt: t.restored_at,
      previewUrl: t.removed_at ? null : (t.source === "photo" && t.file_id ? "/uploads/" + encodeURIComponent(t.file_id) : (t.source === "chat" && t.file_id ? "/api/admin/reports/media/" + encodeURIComponent(t.file_id) : null)),
    })),
    evidence: (evidence || []).map((e) => ({ id: Number(e.id), kind: e.kind, source: e.source, fileId: e.file_id, ownerId: e.owner_id != null ? Number(e.owner_id) : null, mime: e.mime, sha256: e.sha256, at: e.created_at, url: Number(e.has_data) ? "/api/admin/takedowns/evidence/" + Number(e.id) : null })),
    events: events || [],
  };
}

function installTakedown({ app, auth, getDb, getUserFromReq, isAdminUser, takedown, upload }) {
  const db = () => getDb();
  function requireAdmin(req, res) {
    if (!isAdminUser(req.user)) { res.status(404).json({ error: "Not found." }); return false; }
    return true;
  }

  const maybeShot = (req, res, next) => {
    if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("multipart/")) return next();
    upload.single("screenshot")(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "That screenshot is too big. Try a smaller one." : "Attach a screenshot image (JPG, PNG, or HEIC)." });
      next();
    });
  };

  app.post("/api/takedown", maybeShot, async (req, res) => {
    try {
      const b = req.body || {};
      const ip = String(req.ip || "");
      // Honeypot field real people never see.
      if (clip(b.website, 200)) return res.json({ ok: true });
      for (const [key, max, win] of [["td-ip-h:" + ip, 5, 3600000], ["td-ip-d:" + ip, 20, 86400000]]) {
        const rl = mailer.rateLimit(key, max, win);
        if (!rl.ok) return res.status(429).json({ error: "Too many requests from this connection. Try again later, or email " + SAFETY_EMAIL + "." });
      }
      const name = clip(b.fullName, 120);
      const emailCheck = mailer.validateEmail(b.email);
      const statement = clip(b.statement, 2000);
      const reference = clip(b.reference, 500);
      const attest = b.attest === true || b.attest === "1" || b.attest === "true" || b.attest === "on";
      const file = req.file && req.file.buffer && req.file.buffer.length ? req.file : null;
      if (name.length < 3 || !/\S+\s+\S+/.test(name)) return res.status(400).json({ error: "Type your full name (first and last) as your signature.", field: "fullName" });
      if (emailCheck.error) return res.status(400).json({ error: "Enter an email address so we can update you.", field: "email" });
      if (statement.length < 10) return res.status(400).json({ error: "Add a short statement that the image is intimate and was shared without consent.", field: "statement" });
      if (!attest) return res.status(400).json({ error: "Check the box to sign your request.", field: "attest" });
      if (!reference && !file) return res.status(400).json({ error: "Add a link or ID for the image, or upload a screenshot.", field: "reference" });
      const rlEmail = mailer.rateLimit("td-email:" + emailCheck.value, 5, 86400000);
      if (!rlEmail.ok) return res.status(429).json({ error: "Too many requests for this email today. Email " + SAFETY_EMAIL + " and we'll help." });
      if (file) {
        const { sniffImageMime } = require("./photo");
        const mime = sniffImageMime(file.buffer);
        if (!mime) return res.status(400).json({ error: "Attach a screenshot image (JPG, PNG, or HEIC).", field: "screenshot" });
        file.mime = mime;
      }
      let reporterUser = null;
      try { reporterUser = getUserFromReq ? await getUserFromReq(req) : null; } catch (_) {}
      const out = await takedown.submit({
        name, email: emailCheck.value, statement, attest, reference,
        screenshot: file ? { buffer: file.buffer, mime: file.mime, name: file.originalname } : null,
        reporterUser, ip, source: reporterUser ? "app" : "web",
      });
      res.json({ ok: true, requestId: Number(out.row.id), receivedAt: out.row.received_at, deadlineAt: out.row.deadline_at });
    } catch (err) {
      console.error("[takedown] submit failed:", err && err.message);
      res.status(500).json({ error: "We couldn't save that. Try again, or email " + SAFETY_EMAIL + "." });
    }
  });

  app.get("/api/admin/takedowns", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const want = ["open", "closed", "all"].includes(String(req.query.status)) ? String(req.query.status) : "open";
    const where = want === "open" ? "WHERE status='open'" : (want === "closed" ? "WHERE status<>'open'" : "");
    const rows = await db().prepare(`SELECT * FROM takedown_requests ${where} ORDER BY CASE WHEN status='open' THEN 0 ELSE 1 END, deadline_at ASC, id DESC LIMIT 100`).all();
    const open = await db().prepare(`SELECT COUNT(*) AS c FROM takedown_requests WHERE status='open'`).get();
    const list = [];
    for (const r of rows || []) list.push(await publicRequest(db(), r));
    res.json({ status: want, open: Number((open && open.c) || 0), deadlineHours: DEADLINE_HOURS, retentionDays: retentionDays(), requests: list, now: nowIso() });
  });

  // Private evidence copy: admins only, never cached, never a public URL.
  app.get("/api/admin/takedowns/evidence/:id", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const row = await db().prepare(`SELECT mime, data FROM takedown_evidence WHERE id=?`).get(Number(req.params.id));
    if (!row || !row.data) return res.status(404).json({ error: "Not found." });
    res.setHeader("Content-Type", String(row.mime || "application/octet-stream").split(";")[0]);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline");
    res.send(Buffer.from(String(row.data), "base64"));
  });

  app.post("/api/admin/takedowns/:id", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const action = String((req.body && req.body.action) || "").toLowerCase();
    const out = await takedown.close(Number(req.params.id), action, req.user, req.body && req.body.note);
    if (out.error) return res.status(out.status || 400).json({ error: out.error });
    const fresh = await db().prepare(`SELECT * FROM takedown_requests WHERE id=?`).get(Number(req.params.id));
    res.json({ ok: true, lifted: out.lifted, request: fresh ? await publicRequest(db(), fresh) : null });
  });
}

module.exports = {
  DEADLINE_HOURS,
  ALERT_HOURS,
  DHASH_MAX_DISTANCE,
  DEFAULT_RETENTION_DAYS,
  SUSPEND_REASON,
  SUSPENDED_ERROR,
  retentionDays,
  sha256Hex,
  dhashHex,
  hamming,
  recordHash,
  backfillHashes,
  migrateTakedown,
  parseReference,
  createTakedown,
  installTakedown,
};
