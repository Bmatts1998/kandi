"use strict";

// Selfie retention: verification selfies are deleted 30 days after the decision.
//   - approved: 30 days after approval (verification_requests.reviewed_at)
//   - rejected / any other closed request that wasn't approved: 30 days after the last review action
//     (reviewed_at). A request that was replaced by a newer selfie before anyone reviewed it
//     ('superseded') has no review action, so its clock starts when the newer selfie arrived.
//   - pending (not reviewed yet) requests are never deleted by this job.
// The file is removed from object storage and the stored reference is cleared (selfie_key NULL,
// selfie_deleted_at set). The request row, its status and the member's verified badge stay.
// Account deletion still removes selfies right away (deleteAccountData in server.js).
// Logs counts only: no keys, user ids, images or other personal data.

const objectStore = require("./object-store");

const RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_RUN_MS = 2 * 60 * 1000;

let timers = [];

function ms(iso) {
  const t = Date.parse(String(iso || ""));
  return Number.isFinite(t) ? t : null;
}

// When the retention clock started for a closed request, in ms (null = no clock yet).
function clockStart(row, nextCreatedAt) {
  const status = String(row.status || "");
  if (status === "pending") return null;
  if (status === "superseded") return ms(row.reviewed_at) ?? ms(nextCreatedAt);
  return ms(row.reviewed_at);
}

async function runOnce({ db, store, now, retentionDays, log } = {}) {
  const out = { deleted: 0, failed: 0, skipped: 0 };
  const say = log || ((line) => console.log(line));
  const st = store || objectStore;
  const nowMs = now == null ? Date.now() : (typeof now === "number" ? now : Date.parse(now));
  const cutoff = nowMs - (retentionDays == null ? RETENTION_DAYS : retentionDays) * DAY_MS;
  let rows;
  try {
    rows = await db.prepare(
      `SELECT v.id, v.user_id, v.status, v.reviewed_at, v.selfie_key,
         CASE WHEN v.selfie_data IS NOT NULL AND v.selfie_data<>'' THEN 1 ELSE 0 END AS has_data,
         (SELECT MIN(n.created_at) FROM verification_requests n WHERE n.user_id=v.user_id AND n.id>v.id) AS next_created_at
       FROM verification_requests v
       WHERE v.selfie_deleted_at IS NULL AND v.status<>'pending'
         AND ((v.selfie_key IS NOT NULL AND v.selfie_key<>'') OR (v.selfie_data IS NOT NULL AND v.selfie_data<>''))`
    ).all();
  } catch (err) {
    say("[selfie-retention] query failed: " + (err && err.message ? String(err.message).slice(0, 120) : "error"));
    out.failed = 1;
    return out;
  }
  for (const row of rows || []) {
    const start = clockStart(row, row.next_created_at);
    if (start == null || start > cutoff) continue;
    const key = row.selfie_key ? String(row.selfie_key) : "";
    try {
      if (key) {
        if (!st.enabled()) { out.skipped++; continue; }
        await st.deleteObjectStrict(key);
      }
      await db.prepare(
        `UPDATE verification_requests SET selfie_key=NULL, selfie_storage=NULL, selfie_data='', selfie_deleted_at=? WHERE id=?`
      ).run(new Date(nowMs).toISOString(), row.id);
      // The member's "latest selfie" pointer, if it points at the file we just deleted.
      await db.prepare(`UPDATE users SET verification_selfie_key=NULL WHERE id=? AND verification_selfie_key IN (?,?)`)
        .run(row.user_id, key || "-", "db:" + Number(row.id));
      out.deleted++;
    } catch (_) {
      out.failed++;
    }
  }
  if (out.deleted || out.failed || out.skipped) {
    say("[selfie-retention] deleted " + out.deleted + ", failed " + out.failed + (out.skipped ? ", skipped " + out.skipped + " (object storage not configured)" : ""));
  } else {
    say("[selfie-retention] deleted 0, failed 0");
  }
  return out;
}

function start({ getDb, env = process.env, firstRunMs } = {}) {
  stop();
  const run = async () => {
    const db = getDb();
    if (!db) return;
    try { await runOnce({ db }); } catch (err) { console.error("[selfie-retention] run failed:", err && err.message ? String(err.message).slice(0, 120) : "error"); }
  };
  const first = firstRunMs == null ? FIRST_RUN_MS : firstRunMs;
  timers.push(setTimeout(run, first));
  timers.push(setInterval(run, DAY_MS));
  for (const t of timers) if (t && t.unref) t.unref();
  console.log("[selfie-retention] scheduled: daily, selfies deleted " + RETENTION_DAYS + " days after review (first run in " + Math.round(first / 1000) + "s)");
}

function stop() {
  for (const t of timers) { clearTimeout(t); clearInterval(t); }
  timers = [];
}

module.exports = { start, stop, runOnce, clockStart, RETENTION_DAYS };
