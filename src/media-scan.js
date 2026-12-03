"use strict";

// Automated screening of uploaded photos and videos for nudity/sexual content.
// Providers are selected by env; with none configured the hook is a no-op and
// media is shown as usual.
//
//   MEDIA_SCAN_PROVIDER=none|mock|sightengine|hive
//   SIGHTENGINE_API_USER + SIGHTENGINE_API_SECRET
//   HIVE_API_KEY
//   MEDIA_SCAN_MOCK_RESULT=clear|nudity|minor|error   (tests only)
//
// Sightengine's free plan is limited to the nudity-2.1 model (1 op / image).
// Do not add face-age, minor, or other Pro models while on that plan.
// Explicit images (sexual_activity / sexual_display / erotica at or above
// NUDITY_HOLD_THRESHOLD) are held for admin review. Suggestive content is
// allowed. Provider or quota errors fail open: the upload is allowed, the
// error is logged, and the file is marked scan_status=error for manual review.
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
    const err = new Error((data && data.error && data.error.message) || ("Sightengine HTTP " + res.status));
    err.status = res.status;
    throw err;
  }
  return parseSightengine(data);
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
  return decideFromScores({ nudityScore: 0, minorScore: 0, labels: [] });
}

async function scanBuffer(buffer, mime, env = process.env) {
  const provider = configuredProvider(env);
  if (provider === "none") return { action: "skip", provider, reason: "", labels: [] };
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!buf.length) return { action: "skip", provider, reason: "empty", labels: [] };
  if (provider === "mock") return Object.assign({ provider }, mockResult(env));
  if (provider === "sightengine") return Object.assign({ provider }, await callSightengine(buf, mime, env));
  if (provider === "hive") return Object.assign({ provider }, await callHive(buf, mime, env));
  return { action: "skip", provider, reason: "", labels: [] };
}

async function markFile(db, fileId, result) {
  if (!fileId || !db) return;
  const status = result.action === "hold" ? "flagged"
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
  // "pending" and "hold" hide the file. Provider errors must fail open (held=0)
  // while still leaving scan_status=error for manual review.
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
    const row = await db.prepare(`SELECT held, scan_status FROM photo_files WHERE id=?`).get(fileId);
    if (!row) return false;
    return Number(row.held) === 1 || row.scan_status === "flagged" || row.scan_status === "pending";
  } catch (_) {
    return false;
  }
}


async function reviewUpload({ db, user, fileId, buffer, mime, photoUrl, createReport, env }) {
  const E = env || process.env;
  let result;
  try {
    result = await scanBuffer(buffer, mime, E);
  } catch (err) {
    console.error("[media-scan] provider error, allowing upload:", err && err.message);
    result = { action: "error", provider: configuredProvider(E), reason: "provider_error", labels: [] };
  }
  result.provider = result.provider || configuredProvider(E);
  await markFile(db, fileId, result);
  if (result.action === "hold" && typeof createReport === "function" && user) {
    try {
      await createReport({
        reporter: { id: 0, username: "system" },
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
  return result;
}

module.exports = {
  DEFAULT_ALERT_EMAIL,
  SIGHTENGINE_MODELS,
  NUDITY_HOLD_THRESHOLD,
  MINOR_HOLD_THRESHOLD,
  configuredProvider,
  isActive,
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
