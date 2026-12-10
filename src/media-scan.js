"use strict";

// Automated screening of uploaded photos and videos for nudity/sexual content.
// Providers are selected by env; with none configured the hook is a no-op and
// media is shown as usual.
//
//   MEDIA_SCAN_PROVIDER=none|mock|sightengine|hive
//   SIGHTENGINE_API_USER + SIGHTENGINE_API_SECRET
//   HIVE_API_KEY
//   MEDIA_SCAN_MOCK_RESULT=clear|nudity|minor|error|quota   (tests only)
//   CHAT_MEDIA_SCAN=1   scan chat photos (and chat video poster frames) before
//                       they are stored. Default OFF until the Privacy Policy
//                       discloses it (Boston, Dec 9 2026).
//
// Sightengine's free plan is limited to the nudity-2.1 model (1 op / image).
// Do not add face-age, minor, or other Pro models while on that plan.
// Explicit images (sexual_activity / sexual_display / erotica at or above
// NUDITY_HOLD_THRESHOLD): profile photos are held for admin review; chat photos,
// posts, stories and crew photos are refused before anything is stored.
// Suggestive content is allowed.
//
// PRODUCTION WITHOUT KEYS (Boston, Dec 9 2026): on the hosted Render service (RENDER=true), if no
// provider keys are set, uploads are refused with "We couldn't check this photo right now, try
// again later." (profile photos are held for review) and admin gets a "keys missing" email + push, at
// most once a day. Dev and tests (no RENDER env) still let uploads through unscanned.
//
// FAIL SAFE (Boston, Dec 9 2026): if a scan errors or the free quota is used up,
// an image never passes unscanned. Profile photos (and profile videos) are held
// for review; chat photos, posts, stories and crew photos are refused with
// "We couldn't check this photo right now, try again later."
//
// Quota: every scan call is counted per calendar month (UTC) and per day in
// media_scan_usage (the provider's own "operations" count is used when it
// returns one). The free plan is 2,000 ops a month and 500 a day; at those caps
// we stop calling the provider (fail safe). Admins get ONE alert per month at
// 80% (1,600 ops) and ONE when the cap is hit, by the admin email + push path.
//
// Repeat offenders: each refused/held explicit image is logged in
// media_scan_blocks. 3+ in 7 days by the same member opens ONE automated report
// in the admin queue. A suspected minor (only when the provider returns a minor
// signal; no face-age model is called) also opens an automated report.
//
// The production Render instance is 512 MB, which is not enough to load a
// reliable local NSFW/age model next to the Node app. Do not set a local
// TensorFlow provider there without upgrading memory. See comments in
// configuredProvider().

const DEFAULT_ALERT_EMAIL = "raveheart.app@gmail.com";
// Free-plan Sightengine model only (1 operation per image).
const SIGHTENGINE_MODELS = "nudity-2.1";
// Hold only clearly explicit images. Suggestive content is allowed.
const NUDITY_HOLD_THRESHOLD = 0.8;
const MINOR_HOLD_THRESHOLD = 0.5;
// Sightengine free plan (Dec 2026): 2,000 operations a month, max 500 a day.
const FREE_MONTHLY_OPS = 2000;
const FREE_DAILY_OPS = 500;
const ALERT_FRACTION = 0.8;
const REPEAT_WINDOW_DAYS = 7;
const REPEAT_THRESHOLD = 3;
const REPEAT_REASON = "Automated: repeated explicit uploads (3+ blocked in 7 days)";

const MSG = {
  chatPhotoBlocked: "This photo can't be sent because it looks like it contains nudity.",
  chatVideoBlocked: "This video can't be sent because it looks like it contains nudity.",
  postPhotoBlocked: "That photo can't be posted because it looks like it contains nudity.",
  postVideoBlocked: "That video can't be posted because it looks like it contains nudity.",
  photoUnavailable: "We couldn't check this photo right now, try again later.",
  videoUnavailable: "We couldn't check this video right now, try again later.",
};

function nowIso() { return new Date().toISOString(); }

function configuredProvider(env = process.env) {
  const forced = String(env.MEDIA_SCAN_PROVIDER || "").trim().toLowerCase();
  if (forced === "off" || forced === "none" || forced === "0" || forced === "false") return "none";
  if (forced === "mock" || forced === "test") return "mock";
  if (forced === "sightengine" && env.SIGHTENGINE_API_USER && env.SIGHTENGINE_API_SECRET) return "sightengine";
  if (forced === "hive" && env.HIVE_API_KEY) return "hive";
  if (!forced) {
    if (env.SIGHTENGINE_API_USER && env.SIGHTENGINE_API_SECRET) return "sightengine";
    if (env.HIVE_API_KEY) return "hive";
  }
  return "none";
}

function isActive(env = process.env) {
  return configuredProvider(env) !== "none";
}

// Production = the hosted Render service. Render sets RENDER=true (and RENDER_SERVICE_ID,
// RENDER_GIT_COMMIT) on every service automatically, so this can't be forgotten. NODE_ENV is NOT
// used: the Dockerfile and many tests run with NODE_ENV=production. Same signal as src/email.js.
function isProduction(env = process.env) {
  return Boolean(env.RENDER || env.RENDER_SERVICE_ID || env.RENDER_GIT_COMMIT);
}

// Production with no usable provider keys (Boston, Dec 9 2026): nothing may pass unscanned.
function keysMissingInProd(env = process.env) {
  return isProduction(env) && configuredProvider(env) === "none";
}

// True when uploads must be scanned: a provider is configured, or we are in production
// (where "no provider" means "fail safe", not "skip"). Dev and tests keep letting uploads through.
function mustScan(env = process.env) {
  return isActive(env) || isProduction(env);
}

const NOKEYS_ALERT_THRESHOLD = "nokeys";

function nokeysAlertText(info) {
  return {
    subject: "Raveheart: photo checks are OFF, Sightengine keys are missing",
    text: [
      "Raveheart is running in production without working Sightengine keys (SIGHTENGINE_API_USER and SIGHTENGINE_API_SECRET), so photo and video checks can't run.",
      "",
      "Until the keys are restored, nothing goes through unchecked: new profile photos are held for review, and chat photos, posts, stories and crew photos are refused with \"" + MSG.photoUnavailable + "\"",
      "",
      "Alert time (UTC): " + info.at + ". You get at most one of these a day.",
    ].join("\n"),
  };
}

// At most one "keys missing" alert a day (media_scan_alerts row keyed by the UTC date).
async function alertKeysMissing(db, now) {
  if (!db) return false;
  const at = (now instanceof Date ? now : new Date(now || Date.now())).toISOString();
  const day = at.slice(0, 10);
  console.error("[media-scan] Sightengine keys are missing in production: refusing uploads (fail safe)");
  let fresh = false;
  try {
    const r = await db.prepare(`INSERT INTO media_scan_alerts (month, threshold, sent_at) VALUES (?,?,?) ON CONFLICT DO NOTHING`)
      .run(day, NOKEYS_ALERT_THRESHOLD, at);
    fresh = Boolean(r && Number(r.changes) > 0);
  } catch (err) {
    console.error("[media-scan] keys-missing alert record failed:", err && err.message);
    return false;
  }
  if (!fresh) return false;
  if (alertHook) {
    try { await alertHook(Object.assign({ threshold: NOKEYS_ALERT_THRESHOLD, month: day, at }, nokeysAlertText({ at }))); }
    catch (err) { console.error("[media-scan] keys-missing alert send failed:", err && err.message); }
  }
  return true;
}

function decideFromScores({ nudityScore, minorScore, labels } = {}) {
  const labelsOut = Array.isArray(labels) ? labels.slice() : [];
  const minor = Number(minorScore) || 0;
  const nudity = Number(nudityScore) || 0;
  if (minor >= MINOR_HOLD_THRESHOLD) {
    return { action: "hold", reason: "Automated: possible minor / underage", priority: 1, nudityScore: nudity, minorScore: minor, labels: labelsOut };
  }
  if (nudity >= NUDITY_HOLD_THRESHOLD) {
    return { action: "hold", reason: "Automated: possible nudity or sexual content", priority: 1, nudityScore: nudity, minorScore: minor, labels: labelsOut };
  }
  return { action: "clear", reason: "", priority: 0, nudityScore: nudity, minorScore: minor, labels: labelsOut };
}

function parseSightengine(data) {
  const n = data && data.nudity ? data.nudity : {};
  // Suggestive / very_suggestive is allowed; only clearly explicit classes count.
  const sexual = Math.max(
    Number(n.sexual_activity) || 0,
    Number(n.sexual_display) || 0,
    Number(n.erotica) || 0
  );
  let minor = 0;
  const faces = (data && (data.faces || data.face || [])) || [];
  const list = Array.isArray(faces) ? faces : [];
  for (const f of list) {
    const attrs = f.attributes || f;
    if (attrs && (attrs.minor || attrs.is_minor)) {
      const v = attrs.minor && typeof attrs.minor === "object" ? Number(attrs.minor.score || attrs.minor.prob || 0) : Number(attrs.minor) || 0;
      if (v > minor) minor = v;
    }
    const age = attrs && (attrs.age || attrs.age_appearance);
    if (age && (Number(age) < 18 || (age.min != null && Number(age.min) < 18))) minor = Math.max(minor, 0.7);
  }
  if (data && data.minor) {
    const m = data.minor;
    minor = Math.max(minor, Number(m.prob || m.score || m) || 0);
  }
  const labels = [];
  if (sexual >= NUDITY_HOLD_THRESHOLD) labels.push("nudity");
  if (minor >= MINOR_HOLD_THRESHOLD) labels.push("minor");
  return decideFromScores({ nudityScore: sexual, minorScore: minor, labels });
}

function parseHive(data) {
  // Hive v2 sync: status / statusArray classes with scores.
  const classes = [];
  const dump = (arr) => { if (Array.isArray(arr)) classes.push(...arr); };
  if (data && data.status && data.status[0] && data.status[0].response) {
    dump(data.status[0].response.output && data.status[0].response.output[0] && data.status[0].response.output[0].classes);
  }
  dump(data && data.classes);
  let nudity = 0;
  let minor = 0;
  const labels = [];
  for (const c of classes) {
    const name = String(c.class || c.name || "").toLowerCase();
    const score = Number(c.score || c.value) || 0;
    if (/nude|nsfw|sexual|porn|genital|sex/.test(name)) nudity = Math.max(nudity, score);
    if (/minor|underage|child|preteen|young/.test(name) && !/childish|children.s.toy/.test(name)) minor = Math.max(minor, score);
  }
  if (nudity >= NUDITY_HOLD_THRESHOLD) labels.push("nudity");
  if (minor >= MINOR_HOLD_THRESHOLD) labels.push("minor");
  return decideFromScores({ nudityScore: nudity, minorScore: minor, labels });
}

async function callSightengine(buffer, mime, env) {
  const form = new FormData();
  form.set("api_user", env.SIGHTENGINE_API_USER);
  form.set("api_secret", env.SIGHTENGINE_API_SECRET);
  form.set("models", SIGHTENGINE_MODELS);
  const blob = new Blob([buffer], { type: mime || "image/jpeg" });
  form.set("media", blob, "upload.jpg");
  const res = await fetch("https://api.sightengine.com/1.0/check.json", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data && data.status === "failure")) {
    const e = (data && data.error) || {};
    const err = new Error(e.message || ("Sightengine HTTP " + res.status));
    err.status = res.status;
    err.quota = res.status === 429 || /usage|limit|quota/i.test(String(e.type || "") + " " + String(e.message || ""));
    throw err;
  }
  const out = parseSightengine(data);
  // Sightengine reports how many operations the call used.
  const ops = Number(data && data.request && data.request.operations);
  out.ops = Number.isFinite(ops) && ops > 0 ? ops : 1;
  return out;
}

async function callHive(buffer, mime, env) {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mime || "image/jpeg" });
  form.set("media", blob, "upload.jpg");
  const res = await fetch("https://api.thehive.ai/api/v2/task/sync", {
    method: "POST",
    headers: { authorization: "token " + env.HIVE_API_KEY },
    body: form,
    signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error("Hive HTTP " + res.status);
    err.status = res.status;
    throw err;
  }
  return parseHive(data);
}

function mockResult(env) {
  const raw = String(env.MEDIA_SCAN_MOCK_RESULT || "clear").trim().toLowerCase();
  if (raw === "nudity" || raw === "sexual") {
    return decideFromScores({ nudityScore: 0.9, minorScore: 0, labels: ["nudity"] });
  }
  if (raw === "minor" || raw === "underage") {
    return decideFromScores({ nudityScore: 0, minorScore: 0.9, labels: ["minor"] });
  }
  if (raw === "error") {
    const err = new Error("mock scan error");
    throw err;
  }
  if (raw === "quota") {
    const err = new Error("mock usage limit reached");
    err.quota = true;
    throw err;
  }
  return decideFromScores({ nudityScore: 0, minorScore: 0, labels: [] });
}

// ---- quota tracking ----
let alertHook = null;
function setAlertHook(fn) { alertHook = typeof fn === "function" ? fn : null; }

function quotaLimits(opts) {
  const o = (opts && opts.limits) || {};
  const monthly = Number(o.monthly) > 0 ? Number(o.monthly) : FREE_MONTHLY_OPS;
  const daily = Number(o.daily) > 0 ? Number(o.daily) : FREE_DAILY_OPS;
  const warn = Number(o.warn) > 0 ? Number(o.warn) : Math.floor(monthly * ALERT_FRACTION);
  return { monthly, daily, warn };
}

function periodKeys(now) {
  const iso = (now instanceof Date ? now : new Date(now || Date.now())).toISOString();
  return { month: iso.slice(0, 7), day: iso.slice(0, 10) };
}

async function readOps(db, period) {
  try {
    const row = await db.prepare(`SELECT ops FROM media_scan_usage WHERE period=?`).get(period);
    return row ? Number(row.ops) || 0 : 0;
  } catch (_) { return 0; }
}

async function addOps(db, period, n) {
  await db.prepare(`INSERT INTO media_scan_usage (period, ops, updated_at) VALUES (?,?,?)
    ON CONFLICT(period) DO UPDATE SET ops = media_scan_usage.ops + excluded.ops, updated_at = excluded.updated_at`)
    .run(period, n, nowIso());
}

async function usage(db, opts = {}) {
  const k = periodKeys(opts.now);
  const lim = quotaLimits(opts);
  return { month: k.month, day: k.day, monthOps: await readOps(db, "m:" + k.month), dayOps: await readOps(db, "d:" + k.day), ...lim };
}

// Sends at most one alert per threshold ("warn" at 80%, "cap" at the limit) per month.
async function maybeAlert(db, threshold, info) {
  let fresh = false;
  try {
    const r = await db.prepare(`INSERT INTO media_scan_alerts (month, threshold, sent_at) VALUES (?,?,?) ON CONFLICT DO NOTHING`)
      .run(info.month, threshold, nowIso());
    fresh = Boolean(r && Number(r.changes) > 0);
  } catch (err) {
    console.error("[media-scan] alert record failed:", err && err.message);
    return false;
  }
  if (!fresh) return false;
  console.log("[media-scan] Sightengine quota alert (" + threshold + "): " + info.monthOps + " of " + info.monthly + " ops used in " + info.month);
  if (alertHook) {
    try { await alertHook(Object.assign({ threshold }, info, alertText(threshold, info))); }
    catch (err) { console.error("[media-scan] alert send failed:", err && err.message); }
  }
  return true;
}

function alertText(threshold, info) {
  const used = Number(info.monthOps || 0).toLocaleString("en-US");
  const limit = Number(info.monthly || FREE_MONTHLY_OPS).toLocaleString("en-US");
  if (threshold === "cap") {
    return {
      subject: "Raveheart: free Sightengine limit reached (" + used + " of " + limit + " checks in " + info.month + ")",
      text: [
        "The free Sightengine photo-check limit for " + info.month + " has been reached (" + used + " of " + limit + " checks).",
        "",
        "Boston needs to approve the Sightengine Starter plan ($29/month for 10,000 checks) to keep photo checks running.",
        "",
        "Until then, nothing goes through unchecked: new profile photos are held for review, and chat photos, posts, stories and crew photos are refused with \"We couldn't check this photo right now, try again later.\"",
      ].join("\n"),
    };
  }
  return {
    subject: "Raveheart: free Sightengine limit nearly reached (" + used + " of " + limit + " checks in " + info.month + ")",
    text: [
      "Raveheart has used " + used + " of the " + limit + " free Sightengine photo checks for " + info.month + " (80%).",
      "",
      "The free Sightengine limit is nearly reached. Boston needs to approve the Sightengine Starter plan ($29/month for 10,000 checks) before the limit runs out.",
      "",
      "When the limit is hit, photo checks stop and nothing goes through unchecked: new profile photos are held for review, and chat photos, posts, stories and crew photos are refused until next month or until the plan is upgraded.",
    ].join("\n"),
  };
}

function quotaError(which) {
  const err = new Error("Sightengine free " + which + " limit reached");
  err.quota = true;
  err.which = which;
  return err;
}

async function callProvider(provider, buf, mime, env) {
  if (provider === "mock") return Object.assign({ provider, ops: 1 }, mockResult(env));
  if (provider === "sightengine") return Object.assign({ provider }, await callSightengine(buf, mime, env));
  if (provider === "hive") return Object.assign({ provider, ops: 1 }, await callHive(buf, mime, env));
  return { action: "skip", provider, reason: "", labels: [] };
}

// opts: { db, limits, now }. With a db, the call is counted and the free caps enforced.
async function scanBuffer(buffer, mime, env = process.env, opts = {}) {
  const provider = configuredProvider(env);
  if (provider === "none") return { action: "skip", provider, reason: "", labels: [] };
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!buf.length) return { action: "skip", provider, reason: "empty", labels: [] };
  const db = opts && opts.db;
  if (!db) return callProvider(provider, buf, mime, env);
  const u = await usage(db, opts);
  if (u.monthOps >= u.monthly) {
    await maybeAlert(db, "cap", u);
    throw quotaError("monthly");
  }
  if (u.dayOps >= u.daily) throw quotaError("daily");
  let result;
  let ops = 1;
  let quotaHit = false;
  try {
    result = await callProvider(provider, buf, mime, env);
    ops = Number(result.ops) > 0 ? Number(result.ops) : 1;
  } catch (err) {
    // The provider says the monthly allowance is used up (a daily limit is not the monthly cap).
    quotaHit = Boolean(err && err.quota) && !/daily|day/i.test(String(err && err.message));
    throw err;
  } finally {
    // Count every call (conservative), using the provider's operation count when it gives one.
    try {
      await addOps(db, "m:" + u.month, ops);
      await addOps(db, "d:" + u.day, ops);
      const after = Object.assign({}, u, { monthOps: u.monthOps + ops, dayOps: u.dayOps + ops });
      if (after.monthOps >= after.warn) await maybeAlert(db, "warn", after);
      if (after.monthOps >= after.monthly || quotaHit) await maybeAlert(db, "cap", after);
    } catch (err) {
      console.error("[media-scan] usage count failed:", err && err.message);
    }
  }
  return result;
}

async function markFile(db, fileId, result) {
  if (!fileId || !db) return;
  const status = result.failSafe ? "error"
    : result.action === "hold" ? "flagged"
    : (result.action === "clear" ? "clear"
    : (result.action === "pending" ? "pending"
    : (result.action === "error" || result.reason === "provider_error" ? "error" : "skipped")));
  const labels = JSON.stringify({
    provider: result.provider || "",
    reason: result.reason || "",
    labels: result.labels || [],
    nudityScore: result.nudityScore,
    minorScore: result.minorScore,
  });
  // "pending" and "hold" hide the file. Fail safe: a provider error or used-up quota
  // comes in as action "hold" with failSafe=true, so the file is hidden (held=1) and
  // marked scan_status=error for manual review.
  const held = result.action === "hold" || result.action === "pending" ? 1 : 0;
  try {
    await db.prepare(`UPDATE photo_files SET scan_status=?, scan_labels=?, scan_at=?, held=CASE WHEN held=1 THEN 1 ELSE ? END WHERE id=?`)
      .run(status, labels, nowIso(), held, fileId);
  } catch (err) {
    console.error("[media-scan] markFile failed:", err && err.message);
  }
  return { held: Boolean(held), status };
}

async function clearHold(db, fileId) {
  if (!fileId || !db) return;
  try {
    await db.prepare(`UPDATE photo_files SET held=0, scan_status=COALESCE(scan_status, 'released'), scan_at=? WHERE id=?`).run(nowIso(), fileId);
  } catch (err) {
    console.error("[media-scan] clearHold failed:", err && err.message);
  }
}

async function migrateMediaScan(db) {
  if (!db) return;
  const isPg = db.driver === "postgres";
  const cols = [
    ["scan_status", "TEXT"],
    ["scan_labels", "TEXT"],
    ["scan_at", "TEXT"],
  ];
  for (const [col, typ] of cols) {
    try {
      if (isPg) await db.exec(`ALTER TABLE photo_files ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
      else await db.exec(`ALTER TABLE photo_files ADD COLUMN ${col} ${typ}`);
    } catch (_) { /* exists */ }
  }
  const serial = isPg ? "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  const stmts = [
    // Ops used per period: "m:YYYY-MM" (calendar month, UTC) and "d:YYYY-MM-DD".
    `CREATE TABLE IF NOT EXISTS media_scan_usage (period TEXT PRIMARY KEY, ops INTEGER NOT NULL DEFAULT 0, updated_at TEXT)`,
    // One row per alert sent: threshold "warn" (80%) or "cap", once per month.
    `CREATE TABLE IF NOT EXISTS media_scan_alerts (month TEXT NOT NULL, threshold TEXT NOT NULL, sent_at TEXT, PRIMARY KEY (month, threshold))`,
    // Each refused or held explicit image, so repeat offenders can be counted.
    `CREATE TABLE IF NOT EXISTS media_scan_blocks (id ${serial}, user_id INTEGER NOT NULL, kind TEXT NOT NULL, reason TEXT, labels TEXT, created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_media_scan_blocks_user ON media_scan_blocks(user_id, created_at)`,
  ];
  for (const sql of stmts) {
    try { await db.exec(sql); } catch (err) { console.error("[media-scan] migrate:", err && err.message); }
  }
}

// ---- refused/held explicit images and the queue rules ----
const SYSTEM_REPORTER = { id: 0, username: "system" };

async function recordBlock(db, { user, kind, result, createReport, now, minorAlreadyReported } = {}) {
  if (!db || !user || !user.id) return { count: 0, reported: false };
  const at = (now instanceof Date ? now : new Date(now || Date.now()));
  try {
    await db.prepare(`INSERT INTO media_scan_blocks (user_id, kind, reason, labels, created_at) VALUES (?,?,?,?,?)`)
      .run(Number(user.id), String(kind || "photo"), (result && result.reason) || "", JSON.stringify((result && result.labels) || []), at.toISOString());
  } catch (err) {
    console.error("[media-scan] block log failed:", err && err.message);
  }
  let count = 0;
  try {
    const since = new Date(at.getTime() - REPEAT_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const row = await db.prepare(`SELECT COUNT(*) AS c FROM media_scan_blocks WHERE user_id=? AND created_at>=?`).get(Number(user.id), since);
    count = Number(row && row.c) || 0;
  } catch (_) { count = 0; }
  let reported = false;
  if (typeof createReport === "function") {
    // Suspected minor: only when the provider actually returned a minor signal.
    if (!minorAlreadyReported && result && Array.isArray(result.labels) && result.labels.includes("minor")) {
      try {
        await createReport({ reporter: SYSTEM_REPORTER, target: user, reason: "Automated: possible minor / underage", kind: "photo", details: "Automated. A " + kind + " was refused before it was stored; the screening provider returned a possible-minor signal." });
        reported = true;
      } catch (err) { console.error("[media-scan] minor report failed:", err && err.message); }
    }
    if (count >= REPEAT_THRESHOLD) {
      let open = null;
      try {
        open = await db.prepare(`SELECT id FROM reports WHERE reporter_id=0 AND target_id=? AND reason=? AND COALESCE(status,'open')='open' LIMIT 1`).get(Number(user.id), REPEAT_REASON);
      } catch (_) { open = null; }
      if (!open) {
        try {
          await createReport({ reporter: SYSTEM_REPORTER, target: user, reason: REPEAT_REASON, kind: "profile", details: "Automated. " + count + " explicit photos or videos from this member were refused or held in the last " + REPEAT_WINDOW_DAYS + " days (latest: " + kind + ")." });
          reported = true;
        } catch (err) { console.error("[media-scan] repeat report failed:", err && err.message); }
      }
    }
  }
  return { count, reported };
}

// Scan an image BEFORE anything is stored (chat photos, posts, stories, crew photos,
// video poster frames). Returns { ok: true, result } or { ok: false, status, code, error }.
// kind: "chat_photo" | "chat_video" | "post_photo" | "post_video" | "story_photo" | "story_video" | "crew_photo"
async function screenBeforeStore({ db, user, buffer, mime, kind, createReport, env, limits, now } = {}) {
  const E = env || process.env;
  const isVideo = /video/.test(String(kind || ""));
  const isChat = /^chat/.test(String(kind || ""));
  if (configuredProvider(E) === "none") {
    if (keysMissingInProd(E)) {
      await alertKeysMissing(db, now);
      return { ok: false, status: 503, code: "scan_unavailable", error: isVideo ? MSG.videoUnavailable : MSG.photoUnavailable, result: { action: "error", reason: "keys_missing" } };
    }
    return { ok: true, result: { action: "skip", provider: "none", reason: "", labels: [] } };
  }
  if (!buffer || !buffer.length) {
    return { ok: false, status: 503, code: "scan_unavailable", error: isVideo ? MSG.videoUnavailable : MSG.photoUnavailable, result: { action: "error", reason: "no_image" } };
  }
  let result;
  try {
    result = await scanBuffer(buffer, mime, E, { db, limits, now });
  } catch (err) {
    console.error("[media-scan] " + (err && err.quota ? "quota" : "provider") + " error, refusing " + kind + " (fail safe):", err && err.message);
    return { ok: false, status: 503, code: "scan_unavailable", error: isVideo ? MSG.videoUnavailable : MSG.photoUnavailable, result: { action: "error", reason: err && err.quota ? "quota" : "provider_error" } };
  }
  if (result.action === "hold") {
    await recordBlock(db, { user, kind, result, createReport, now });
    const error = isChat ? (isVideo ? MSG.chatVideoBlocked : MSG.chatPhotoBlocked) : (isVideo ? MSG.postVideoBlocked : MSG.postPhotoBlocked);
    return { ok: false, status: 422, code: "nudity_blocked", error, result };
  }
  if (result.action === "skip" && result.reason === "empty") {
    return { ok: false, status: 503, code: "scan_unavailable", error: isVideo ? MSG.videoUnavailable : MSG.photoUnavailable, result };
  }
  return { ok: true, result };
}

function chatScanOn(env = process.env) {
  return /^(1|true|on|yes)$/i.test(String(env.CHAT_MEDIA_SCAN || "").trim());
}

function uploadIdFromUrl(url) {
  const m = /\/uploads\/([^/?#]+)/.exec(String(url || ""));
  return m ? decodeURIComponent(m[1]) : "";
}

function stampHeldEntry(entry, result) {
  if (!entry || !result || result.action !== "hold" && result.action !== "pending") return entry;
  return Object.assign({}, entry, { held: true, review: result.reason || "Held for review" });
}

function visibleMedia(list, { includeHeld } = {}) {
  return (Array.isArray(list) ? list : []).filter((ph) => ph && (includeHeld || !ph.held));
}

async function isFileHeld(db, fileId) {
  if (!fileId || !db) return false;
  try {
    const row = await db.prepare(`SELECT * FROM photo_files WHERE id=?`).get(fileId);
    if (!row) return false;
    // A takedown or CSAM quarantine (both stamp takedown_at) keeps the file hidden even if a scan or
    // report hold is cleared. A legal/preservation hold alone (evidence_case_id) never hides anything.
    return Number(row.held) === 1 || row.scan_status === "flagged" || row.scan_status === "pending" || Boolean(row.takedown_at);
  } catch (_) {
    return false;
  }
}


async function reviewUpload({ db, user, fileId, buffer, mime, photoUrl, createReport, env, limits, now }) {
  const E = env || process.env;
  let result;
  try {
    if (keysMissingInProd(E)) {
      // Production with no Sightengine keys: never pass unscanned. Hold for review and alert admin.
      await alertKeysMissing(db, now);
      const err = new Error("Sightengine keys are missing");
      err.keysMissing = true;
      throw err;
    }
    result = await scanBuffer(buffer, mime, E, { db, limits, now });
  } catch (err) {
    // Fail safe: never pass an unscanned image. Hold it for review instead.
    const why = err && err.keysMissing ? "keys_missing" : err && err.quota ? "quota" : "provider_error";
    console.error("[media-scan] " + why + ", holding upload for review (fail safe):", err && err.message);
    result = { action: "hold", failSafe: true, provider: configuredProvider(E), reason: "Automated: couldn't check this photo (" + (why === "quota" ? "scan limit reached" : why === "keys_missing" ? "scanner keys missing" : "scan error") + "); held for review", labels: [why], priority: 0 };
  }
  result.provider = result.provider || configuredProvider(E);
  await markFile(db, fileId, result);
  if (result.action === "hold" && typeof createReport === "function" && user) {
    try {
      await createReport({
        reporter: SYSTEM_REPORTER,
        target: user,
        reason: result.reason,
        kind: "photo",
        photoUrl: photoUrl || ("/uploads/" + fileId),
        details: "Automated upload screen (" + (result.provider || "unknown") + "). Labels: " + (result.labels || []).join(", "),
      });
    } catch (err) {
      console.error("[media-scan] report failed:", err && err.message);
    }
  }
  // Explicit holds count toward the repeat-offender rule (the hold itself is already reported above).
  if (result.action === "hold" && !result.failSafe && user) {
    await recordBlock(db, { user, kind: "profile_photo", result, createReport, now, minorAlreadyReported: true });
  }
  return result;
}

module.exports = {
  DEFAULT_ALERT_EMAIL,
  FREE_MONTHLY_OPS,
  FREE_DAILY_OPS,
  REPEAT_THRESHOLD,
  REPEAT_REASON,
  MSG,
  setAlertHook,
  usage,
  alertText,
  recordBlock,
  screenBeforeStore,
  chatScanOn,
  SIGHTENGINE_MODELS,
  NUDITY_HOLD_THRESHOLD,
  MINOR_HOLD_THRESHOLD,
  configuredProvider,
  isActive,
  isProduction,
  keysMissingInProd,
  mustScan,
  alertKeysMissing,
  nokeysAlertText,
  decideFromScores,
  parseSightengine,
  parseHive,
  scanBuffer,
  markFile,
  clearHold,
  migrateMediaScan,
  uploadIdFromUrl,
  stampHeldEntry,
  visibleMedia,
  isFileHeld,
  reviewUpload,
};
