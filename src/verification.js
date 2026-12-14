"use strict";

const objectStore = require("./object-store");

const sharp = require("sharp");

const POSES = [
  { id: "thumbs_up", label: "Thumbs up", hint: "Hold a clear thumbs-up next to your face." },
  { id: "peace", label: "Peace sign (two fingers)", hint: "Hold a peace sign next to your face." },
  { id: "hand_on_head", label: "Hand on your head", hint: "Place one hand flat on top of your head." },
  { id: "hand_on_chin", label: "Hand on your chin", hint: "Rest your chin on one hand." },
  { id: "two_fingers_temple", label: "Two fingers at your temple", hint: "Hold two fingers at your temple, like a salute." },
];

function poseById(id) {
  return POSES.find((p) => p.id === String(id || "")) || null;
}

function randomPose() {
  return POSES[Math.floor(Math.random() * POSES.length)];
}

function adminNames() {
  const extra = String(process.env.KANDI_ADMINS || "").split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  return new Set(["boston"].concat(extra));
}

function isAdminUser(user) {
  if (!user) return false;
  if (Number(user.is_admin) === 1) return true;
  return adminNames().has(String(user.username || "").toLowerCase());
}

// Spec A.5: the fallback fraud responder is config only (FRAUD_RESPONDER_USERNAMES, empty by
// default). Read at request time, so removing a name revokes access on the next request.
// A responder is a normal member account, not an admin: isAdminUser is unchanged.
function isFraudResponder(user) {
  if (!user) return false;
  const names = new Set(String(process.env.FRAUD_RESPONDER_USERNAMES || "").split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean));
  return names.has(String(user.username || "").toLowerCase());
}

function mainPhotoKey(photos) {
  const list = Array.isArray(photos) ? photos : (function () {
    try { const v = JSON.parse(photos || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; }
  })();
  const first = list.find((p) => p && p.type !== "video") || list[0];
  if (!first) return "";
  return String(first.url || first.id || first.photoId || "");
}

function publicStatus(user) {
  if (!user) return "";
  const st = String(user.verification_status || "");
  if (user.verified_at || st === "approved") return "approved";
  if (st === "pending" || st === "rejected" || st === "stale") return st;
  return "";
}

// Stored verification_status values are '', pending, approved, rejected, stale.
// Clients and the admin queue see the plain four: unverified, pending, verified, rejected.
function verificationState(user) {
  const st = publicStatus(user);
  if (st === "approved") return "verified";
  if (st === "pending" || st === "rejected") return st;
  return "unverified";
}

// New-account gate is on in production (Postgres) unless KANDI_SELFIE_GATE=off.
// Local SQLite runs and tests keep it off unless KANDI_SELFIE_GATE=on.
function selfieGateActive(env) {
  const e = env || process.env;
  const v = String(e.KANDI_SELFIE_GATE || "").trim().toLowerCase();
  if (v === "on" || v === "1" || v === "true") return true;
  if (v === "off" || v === "0" || v === "false") return false;
  return Boolean(e.DATABASE_URL);
}

// SELFIE_BEFORE_MESSAGING: when on, every member who isn't verified (including accounts from before the
// new-account gate) must have an approved selfie to send messages. Off unless 1/true/on/yes, read per request.
// Off = exactly today's behavior.
function messagingSelfieEnabled(env) {
  const e = env || process.env;
  return ["1", "true", "on", "yes"].includes(String(e.SELFIE_BEFORE_MESSAGING == null ? "" : e.SELFIE_BEFORE_MESSAGING).trim().toLowerCase());
}

function selfieExempt(user) {
  return !user || Boolean(Number(user.is_demo)) || isAdminUser(user);
}

// What the signed-in user's own client needs to show the banner / blocking screen.
function selfieState(user) {
  const state = verificationState(user);
  const exempt = selfieExempt(user);
  const verified = state === "verified";
  const required = !exempt && !verified && Number(user && user.verification_required) === 1;
  const gated = !exempt && !verified && (required || Number(user && user.verification_gate) === 1);
  return {
    state,
    required,
    mustVerify: gated,
    blocked: required && state !== "pending",
    messagingLocked: messagingLocked(user),
    showBanner: !exempt && !verified,
    submittedAt: (user && user.verification_submitted_at) || null,
    reviewedAt: (user && user.verification_reviewed_at) || null,
  };
}

const SELFIE_REQUIRED_ERROR = "Verify you're real with a quick selfie to start liking and messaging.";

// Same style as the email/age gates: a 403 with a code the client turns into the selfie screen.
function blockIfSelfieRequired(req, res) {
  const s = selfieState(req.user);
  if (!s.mustVerify) return false;
  res.status(403).json({
    error: s.state === "pending" ? "Your selfie is in review. You can like and message as soon as it's approved." : SELFIE_REQUIRED_ERROR,
    code: "selfie_required",
    selfie: s,
  });
  return true;
}

// Locked out of sending messages by SELFIE_BEFORE_MESSAGING: not exempt (demo, admin) and not verified.
// "stale" (main photo changed) reads as unverified, so it counts as not verified.
function messagingLocked(user, env) {
  if (!messagingSelfieEnabled(env)) return false;
  if (selfieExempt(user)) return false;
  return verificationState(user) !== "verified";
}

function messagingSelfieError(state) {
  if (state === "pending") return "Your selfie is in review. You can send messages as soon as it's approved.";
  if (state === "rejected") return "Your last selfie didn't match your profile photos. Take a new one to send messages.";
  return "Verify with a quick selfie to send messages. You can still read messages, and you can reply once you're approved.";
}

// Gate for the routes that send a message to another member (DMs, story replies, show invites, crew chat).
// Already-gated accounts get exactly today's answer; with the flag on, any other unverified member gets
// selfie_required with reason "messaging".
function blockIfSelfieRequiredToMessage(req, res) {
  if (blockIfSelfieRequired(req, res)) return true;
  if (!messagingLocked(req.user)) return false;
  const s = selfieState(req.user);
  res.status(403).json({ error: messagingSelfieError(s.state), code: "selfie_required", selfie: s, reason: "messaging" });
  return true;
}

async function shrinkSelfie(buffer) {
  const out = await sharp(buffer, { failOn: "none", limitInputPixels: 40e6 })
    .rotate()
    .resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 68, mozjpeg: true, chromaSubsampling: "4:2:0" })
    .toBuffer();
  if (!out || out.length < 40) {
    const err = new Error("Couldn't process that selfie. Try again.");
    err.status = 400;
    throw err;
  }
  return out;
}

async function migrateVerification(db) {
  const userCols = [
    ["verified_at", "TEXT"],
    ["verified_photo", "TEXT DEFAULT ''"],
    ["verification_status", "TEXT DEFAULT ''"],
    ["is_admin", "INTEGER DEFAULT 0"],
    // Selfie check v2: admin can flag an account as "verification required" (blocking
    // screen until a selfie is sent), and accounts created while the gate is on must be
    // verified before they can like or message. The submitted/reviewed columns mirror the
    // latest request so the admin queue and the client don't need a join.
    ["verification_required", "INTEGER DEFAULT 0"],
    ["verification_gate", "INTEGER DEFAULT 0"],
    ["verification_submitted_at", "TEXT"],
    ["verification_reviewed_at", "TEXT"],
    ["verification_reviewer_id", "INTEGER"],
    ["verification_selfie_key", "TEXT"],
  ];
  const tablePg = `CREATE TABLE IF NOT EXISTS verification_requests (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pose TEXT NOT NULL,
    selfie_data TEXT NOT NULL,
    selfie_mime TEXT NOT NULL DEFAULT 'image/jpeg',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    reviewed_at TEXT,
    reviewer_id INTEGER,
    reason TEXT DEFAULT ''
  )`;
  const tableSqlite = `CREATE TABLE IF NOT EXISTS verification_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pose TEXT NOT NULL,
    selfie_data TEXT NOT NULL,
    selfie_mime TEXT NOT NULL DEFAULT 'image/jpeg',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    reviewed_at TEXT,
    reviewer_id INTEGER,
    reason TEXT DEFAULT ''
  )`;
  if (db.driver === "postgres") {
    for (const [col, typ] of userCols) await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
    await db.exec(tablePg);
    await db.exec("CREATE INDEX IF NOT EXISTS idx_verification_status ON verification_requests(status, created_at)");
  } else {
    for (const [col, typ] of userCols) {
      try { await db.exec(`ALTER TABLE users ADD COLUMN ${col} ${typ}`); } catch (_) { /* exists */ }
    }
    await db.exec(tableSqlite);
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_verification_status ON verification_requests(status, created_at)"); } catch (_) { /* exists */ }
  }
  if (db.driver === "postgres") {
    await db.exec("ALTER TABLE verification_requests ADD COLUMN IF NOT EXISTS selfie_key TEXT");
    await db.exec("ALTER TABLE verification_requests ADD COLUMN IF NOT EXISTS selfie_storage TEXT");
    await db.exec("ALTER TABLE verification_requests ADD COLUMN IF NOT EXISTS selfie_deleted_at TEXT");
  } else {
    for (const sql of [
      "ALTER TABLE verification_requests ADD COLUMN selfie_key TEXT",
      "ALTER TABLE verification_requests ADD COLUMN selfie_storage TEXT",
      "ALTER TABLE verification_requests ADD COLUMN selfie_deleted_at TEXT",
    ]) { try { await db.exec(sql); } catch (_) { /* exists */ } }
  }
  try {
    const r = await db.prepare(`UPDATE users SET is_admin=1 WHERE lower(username)='boston' AND COALESCE(is_admin,0)=0`).run();
    if (r && r.changes) console.log("Granted admin to " + r.changes + " account(s) (boston).");
  } catch (err) {
    console.error("admin backfill:", err.message || err);
  }
}

async function maybeStaleVerification(db, user, nextPhotos) {
  if (!user) return;
  const approved = Boolean(user.verified_at) || String(user.verification_status || "") === "approved";
  if (!approved) return;
  const next = mainPhotoKey(nextPhotos);
  const prev = String(user.verified_photo || "") || mainPhotoKey(user.photos);
  if (next && prev && next !== prev) {
    await db.prepare(`UPDATE users SET verified_at=NULL, verification_status='stale' WHERE id=?`).run(user.id);
  }
}

function profilePhotoUrls(photosJson) {
  try {
    const list = JSON.parse(photosJson || "[]");
    return (Array.isArray(list) ? list : []).filter((p) => p && p.type !== "video" && p.url).slice(0, 6).map((p) => p.url);
  } catch (_) {
    return [];
  }
}

function installVerification({ app, getDb, auth, upload, deleteAccount, cancelBilling, recordBan }) {
  const db = () => getDb();

  function requireAdmin(req, res) {
    if (!isAdminUser(req.user)) {
      res.status(404).json({ error: "Not found." });
      return false;
    }
    return true;
  }

  app.get("/api/verification", auth, async (req, res) => {
    const user = await db().prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
    const latest = await db().prepare(
      `SELECT id, pose, status, created_at, reviewed_at, reason FROM verification_requests WHERE user_id=? ORDER BY id DESC LIMIT 1`
    ).get(req.user.id);
    const pose = latest && latest.status === "pending" ? (poseById(latest.pose) || randomPose()) : randomPose();
    res.json({
      status: publicStatus(user),
      verified: publicStatus(user) === "approved",
      selfie: selfieState(user),
      pose,
      poses: POSES,
      latest: latest ? {
        id: Number(latest.id),
        pose: latest.pose,
        status: latest.status,
        at: latest.created_at,
        reviewedAt: latest.reviewed_at,
        reason: latest.reason || "",
      } : null,
    });
  });

  app.post("/api/verification", auth, (req, res) => {
    upload.single("selfie")(req, res, async (err) => {
      try {
        if (err) return res.status(400).json({ error: err.message || "Upload failed" });
        if (!req.file || !req.file.buffer) return res.status(400).json({ error: "Take a live selfie to continue." });
        const pose = poseById(req.body && req.body.pose);
        if (!pose) return res.status(400).json({ error: "Choose the pose shown on the screen, then try again." });
        if (req.file.buffer.length > 12 * 1024 * 1024) {
          return res.status(400).json({ error: "That photo is too large. Try again from your camera." });
        }
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const recent = await db().prepare(
          `SELECT COUNT(*) AS n FROM verification_requests WHERE user_id=? AND created_at>=?`
        ).get(req.user.id, since);
        if (Number(recent && recent.n) >= 6) {
          return res.status(429).json({ error: "You've sent a few selfies already today. Try again tomorrow." });
        }
        const small = await shrinkSelfie(req.file.buffer);
        const now = new Date().toISOString();
        await db().prepare(`UPDATE verification_requests SET status='superseded' WHERE user_id=? AND status='pending'`).run(req.user.id);
        let selfieData = small.toString("base64");
        let selfieKey = null;
        let selfieStorage = null;
        if (objectStore.enabled()) {
          try {
            const tmpId = "pending-" + req.user.id + "-" + Date.now();
            selfieKey = objectStore.keyFor({ visibility: "private", kind: "selfies", userId: req.user.id, fileId: tmpId + ".jpg" });
            await objectStore.putObject({ key: selfieKey, body: small, contentType: "image/jpeg" });
            selfieData = "";
            selfieStorage = "s3";
          } catch (err) {
            console.error("verification object-store put failed, using db:", err.message || err);
            selfieKey = null;
            selfieStorage = null;
            selfieData = small.toString("base64");
          }
        }
        const info = await db().prepare(
          `INSERT INTO verification_requests (user_id, pose, selfie_data, selfie_mime, status, created_at, reason, selfie_key, selfie_storage) VALUES (?,?,?,?,?,?,?,?,?)`
        ).run(req.user.id, pose.id, selfieData, "image/jpeg", "pending", now, "", selfieKey, selfieStorage);
        await db().prepare(`UPDATE users SET verification_status='pending', verification_submitted_at=?, verification_selfie_key=?, verified_at=NULL WHERE id=?`)
          .run(now, selfieKey || ("db:" + Number(info.lastInsertRowid)), req.user.id);
        const fresh = await db().prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
        res.json({
          ok: true,
          status: "pending",
          selfie: selfieState(fresh),
          id: Number(info.lastInsertRowid),
          pose,
          message: "Thanks — we'll review your selfie and add a verified badge if it matches your profile photos.",
        });
      } catch (e) {
        console.error("verification upload:", e && (e.message || e));
        res.status(e.status || 400).json({ error: e.message || "Couldn't save that selfie. Try again." });
      }
    });
  });

  app.get("/api/verification/photo/:id", auth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(404).json({ error: "Not found." });
    const row = await db().prepare(`SELECT id, user_id, selfie_data, selfie_mime, selfie_key, selfie_deleted_at FROM verification_requests WHERE id=?`).get(id);
    if (!row) return res.status(404).json({ error: "Not found." });
    const mine = Number(row.user_id) === Number(req.user.id);
    if (!mine && !isAdminUser(req.user)) return res.status(404).json({ error: "Not found." });
    // Selfies are removed 30 days after review (src/selfie-retention.js); the request and badge stay.
    if (row.selfie_deleted_at) return res.status(410).json({ error: "Selfie deleted after 30 days.", deleted: true });
    if (row.selfie_key && objectStore.enabled()) {
      const signed = objectStore.presignGet(row.selfie_key, { expires: 10 * 60 });
      res.setHeader("Cache-Control", "private, max-age=60");
      return res.redirect(302, signed.url);
    }
    let body;
    try { body = Buffer.from(String(row.selfie_data || ""), "base64"); } catch (_) { body = null; }
    if (!body || !body.length) return res.status(404).json({ error: "Not found." });
    res.setHeader("Content-Type", row.selfie_mime || "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(body);
  });

  function cityOf(u) {
    return String((u && (u.home_location || u.city)) || "");
  }
  function adminUserFields(u) {
    return {
      userId: Number(u.user_id || u.id),
      username: u.username,
      name: u.name,
      age: u.age == null ? null : Number(u.age),
      city: cityOf(u),
      signedUpAt: u.created_at_user || u.created_at || null,
      required: Number(u.verification_required) === 1,
      gated: Number(u.verification_gate) === 1,
      state: verificationState(u),
      profilePhotos: profilePhotoUrls(u.photos),
    };
  }

  const LIST_COLS = `v.id, v.user_id, v.pose, v.status, v.created_at, v.reviewed_at, v.reason, v.reviewer_id, v.selfie_deleted_at,
    u.username, u.name, u.age, u.home_location, u.photos, u.verified_at, u.verification_status, u.verification_required,
    u.verification_gate, u.created_at AS created_at_user, r.username AS reviewer_username`;

  app.get("/api/admin/verifications", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const status = String(req.query.status || "pending");
    const want = ["pending", "approved", "rejected", "all", "unverified"].includes(status) ? status : "pending";
    if (want === "unverified") {
      // Real accounts with no badge and nothing waiting for review, newest first.
      const users = await db().prepare(`SELECT u.* FROM users u
        WHERE COALESCE(u.is_demo,0)=0 AND u.verified_at IS NULL
          AND COALESCE(u.verification_status,'') <> 'pending' AND COALESCE(u.verification_status,'') <> 'approved'
        ORDER BY u.id DESC LIMIT 120`).all();
      return res.json({
        requests: (users || []).filter((u) => !isAdminUser(u)).map((u) => Object.assign(adminUserFields(u), {
          id: null,
          status: "unverified",
          at: u.verification_submitted_at || null,
          reviewedAt: u.verification_reviewed_at || null,
          reason: "",
          selfieUrl: "",
        })),
      });
    }
    const base = `SELECT ${LIST_COLS} FROM verification_requests v JOIN users u ON u.id=v.user_id LEFT JOIN users r ON r.id=v.reviewer_id`;
    const rows = want === "all"
      ? await db().prepare(`${base} WHERE v.status<>'superseded' ORDER BY v.id DESC LIMIT 80`).all()
      : await db().prepare(`${base} WHERE v.status=? ORDER BY v.id ${want === "pending" && messagingSelfieEnabled() ? "ASC" : "DESC"} LIMIT 80`).all(want);
    res.json({
      requests: (rows || []).map((r) => Object.assign(adminUserFields(r), {
        id: Number(r.id),
        pose: r.pose,
        poseLabel: (poseById(r.pose) && poseById(r.pose).label) || r.pose,
        poseHint: (poseById(r.pose) && poseById(r.pose).hint) || "",
        status: r.status,
        at: r.created_at,
        reviewedAt: r.reviewed_at,
        reviewer: r.reviewer_username || null,
        reason: r.reason || "",
        selfieUrl: r.selfie_deleted_at ? "" : "/api/verification/photo/" + Number(r.id),
        selfieDeleted: Boolean(r.selfie_deleted_at),
      })),
    });
  });

  // Flag (or unflag) an account so it gets the blocking selfie screen on next open.
  app.post("/api/admin/users/:id/verification", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = Number(req.params.id);
    const action = String((req.body && req.body.action) || "").toLowerCase();
    if (!Number.isInteger(id) || id < 1 || (action !== "require" && action !== "clear")) {
      return res.status(400).json({ error: "Choose require or clear." });
    }
    const user = await db().prepare(`SELECT * FROM users WHERE id=?`).get(id);
    if (!user) return res.status(404).json({ error: "Account not found." });
    if (Number(user.is_demo)) return res.status(400).json({ error: "Sample profiles don't need verification." });
    if (isAdminUser(user)) return res.status(400).json({ error: "Admins don't need verification." });
    if (action === "require") {
      // Requiring a fresh check also pulls an existing badge.
      await db().prepare(`UPDATE users SET verification_required=1, verified_at=NULL,
        verification_status=CASE WHEN verification_status='pending' THEN 'pending' ELSE '' END,
        verification_reviewed_at=?, verification_reviewer_id=? WHERE id=?`).run(new Date().toISOString(), req.user.id, id);
    } else {
      await db().prepare(`UPDATE users SET verification_required=0 WHERE id=?`).run(id);
    }
    const fresh = await db().prepare(`SELECT * FROM users WHERE id=?`).get(id);
    res.json({ ok: true, user: adminUserFields(fresh) });
  });

  // Admin account removal reuses the same cleanup as self-delete.
  app.delete("/api/admin/users/:id", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Bad account id." });
    const user = await db().prepare(`SELECT * FROM users WHERE id=?`).get(id);
    if (!user) return res.status(404).json({ error: "Account not found." });
    if (Number(user.id) === Number(req.user.id)) return res.status(400).json({ error: "Use Settings to delete your own account." });
    if (Number(user.is_demo)) return res.status(400).json({ error: "Sample profiles can't be deleted here." });
    if (isAdminUser(user)) return res.status(400).json({ error: "Admin accounts can't be deleted here." });
    // CSAM evidence hold: refused before anything (billing, ban record) changes.
    if (await require("./deletion-holds").accountDeletionHeld(db(), user.id)) {
      return res.status(409).json({ error: "This account is under an evidence hold and can't be deleted until the hold ends or is released.", code: "evidence_hold" });
    }
    const confirm = String((req.body && req.body.confirm) || "").trim().toLowerCase();
    if (confirm !== String(user.username || "").toLowerCase()) {
      return res.status(400).json({ error: "Type their username to confirm." });
    }
    if (typeof deleteAccount !== "function") return res.status(500).json({ error: "Account deletion isn't available." });
    // S-U6: admin delete must answer "is this a fraud ban?" (required). A yes, or an account
    // already banned for fraud, records the fraud ban through recordBan() and sends the notices
    // (using the stored username) before the account is deleted.
    const fraudRisk = req.body && req.body.fraudRisk;
    if (fraudRisk !== true && fraudRisk !== false) {
      return res.status(400).json({ error: "Answer the fraud question: is this a fraud ban (a significant risk they'll try to get money from another member by fraud)?", code: "fraud_risk_required" });
    }
    // Billing is cancelled before anything else is recorded or deleted; if Stripe can't cancel, nothing changes.
    let billingCanceled = false;
    if (typeof cancelBilling === "function") {
      try { await cancelBilling(user); billingCanceled = true; } catch (err) {
        return res.status(err.status || 502).json({ error: err.message || "We couldn't cancel their membership.", code: err.code || "billing_cancel_failed" });
      }
    }
    if (recordBan) {
      try {
        await recordBan({ targetId: user.id, fraudRisk: fraudRisk === true || Number(user.ban_fraud) === 1, note: String((req.body && req.body.note) || "").slice(0, 500) || "Account deleted by admin", actorId: req.user.id, role: "admin" });
      } catch (err) { return res.status(err.status || 500).json({ error: err.message || "Couldn't record the ban." }); }
    }
    try { await deleteAccount(user, { billingCanceled }); } catch (err) {
      if (err && err.code === "billing_cancel_failed") return res.status(502).json({ error: err.message, code: err.code });
      throw err;
    }
    console.log("admin " + req.user.id + " deleted account " + id);
    res.json({ ok: true, deleted: id });
  });

  app.post("/api/admin/verifications/:id", auth, async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = Number(req.params.id);
    const action = String((req.body && req.body.action) || "").toLowerCase();
    if (!Number.isInteger(id) || (action !== "approve" && action !== "reject")) {
      return res.status(400).json({ error: "Choose approve or reject." });
    }
    const row = await db().prepare(`SELECT * FROM verification_requests WHERE id=?`).get(id);
    if (!row) return res.status(404).json({ error: "Request not found." });
    if (row.status !== "pending") return res.status(409).json({ error: "This one was already reviewed." });
    const reason = String((req.body && req.body.reason) || "").trim().slice(0, 200);
    const now = new Date().toISOString();
    const next = action === "approve" ? "approved" : "rejected";
    await db().prepare(`UPDATE verification_requests SET status=?, reviewed_at=?, reviewer_id=?, reason=? WHERE id=?`)
      .run(next, now, req.user.id, reason, id);
    const user = await db().prepare(`SELECT * FROM users WHERE id=?`).get(row.user_id);
    if (action === "approve") {
      await db().prepare(`UPDATE users SET verified_at=?, verification_status='approved', verified_photo=?, verification_required=0,
        verification_reviewed_at=?, verification_reviewer_id=? WHERE id=?`)
        .run(now, mainPhotoKey(user && user.photos), now, req.user.id, row.user_id);
    } else {
      await db().prepare(`UPDATE users SET verified_at=NULL, verification_status='rejected', verification_reviewed_at=?, verification_reviewer_id=? WHERE id=?`)
        .run(now, req.user.id, row.user_id);
    }
    res.json({ ok: true, status: next, state: next === "approved" ? "verified" : "rejected" });
  });
}

module.exports = {
  isFraudResponder,
  POSES,
  isAdminUser,
  mainPhotoKey,
  migrateVerification,
  maybeStaleVerification,
  publicStatus,
  verificationState,
  selfieState,
  selfieGateActive,
  blockIfSelfieRequired,
  blockIfSelfieRequiredToMessage,
  messagingSelfieEnabled,
  messagingLocked,
  installVerification,
};
