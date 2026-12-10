"use strict";

// Automatic deletion of closed fraud case and intimate-image takedown records (Boston approved,
// Dec 9 2026 8:31 PM MT): a record is deleted 365 days after the case or request closes, unless a
// law enforcement or legal hold is active:
//   - the record's own police_hold flag (fraud_cases / takedown_requests), or
//   - a fraud case law-enforcement notice delay that hasn't passed yet, or
//   - an active hold in the shared hold store (src/evidence-hold.js: CSAM, preservation or other
//     legal hold, including the police_hold mirrors) on the case's account or on the record itself.
// Open cases (closed_at empty) are never deleted, however old. Each deletion is written to the
// append-only evidence_audit log (case_id NULL, action "retention_delete"), which survives it.

const RETENTION_DAYS = 365;
const DAY_MS = 24 * 3600 * 1000;

function parseTime(s) {
  if (!s) return NaN;
  const str = String(s);
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(str) ? str : str.replace(" ", "T") + "Z");
}

async function activeHoldOn(db, { userId, source, sourceId }) {
  if (userId) {
    const r = await db.prepare(`SELECT c.id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id
      WHERE l.table_name='users' AND l.row_id=? AND c.status='active' AND l.released_at IS NULL LIMIT 1`).get(String(userId));
    if (r) return true;
  }
  if (source) {
    const r = await db.prepare(`SELECT id FROM evidence_cases WHERE source=? AND source_id=? AND status='active' LIMIT 1`).get(source, String(sourceId));
    if (r) return true;
  }
  return false;
}

async function logDelete(db, what, detail) {
  try {
    await db.prepare(`INSERT INTO evidence_audit (case_id, at, actor_id, actor, action, detail) VALUES (NULL,?,NULL,'system','retention_delete',?)`)
      .run(new Date().toISOString(), (what + ": " + detail).slice(0, 500));
  } catch (err) { console.error("[retention] audit:", err && err.message); }
}

// Which records qualify right now (also used for the read-only count).
async function dueRecords(db, now = Date.now()) {
  const cutoff = now - RETENTION_DAYS * DAY_MS;
  const out = { fraud: [], takedown: [] };
  let rows = [];
  try { rows = await db.prepare(`SELECT id, target_id, closed_at, police_hold, le_delay_until FROM fraud_cases WHERE closed_at IS NOT NULL AND closed_at<>''`).all(); } catch (_) { rows = []; }
  for (const r of rows || []) {
    const closed = parseTime(r.closed_at);
    if (!Number.isFinite(closed) || closed > cutoff) continue;
    if (Number(r.police_hold) === 1) continue;
    const le = parseTime(r.le_delay_until);
    if (Number.isFinite(le) && le > now) continue;
    if (await activeHoldOn(db, { userId: r.target_id, source: "fraud_police_hold", sourceId: r.id })) continue;
    out.fraud.push(r);
  }
  try { rows = await db.prepare(`SELECT id, uploader_id, status, closed_at, police_hold FROM takedown_requests WHERE status<>'open' AND closed_at IS NOT NULL AND closed_at<>''`).all(); } catch (_) { rows = []; }
  for (const r of rows || []) {
    const closed = parseTime(r.closed_at);
    if (!Number.isFinite(closed) || closed > cutoff) continue;
    if (Number(r.police_hold) === 1) continue;
    if (await activeHoldOn(db, { userId: r.uploader_id, source: "takedown_police_hold", sourceId: r.id })) continue;
    out.takedown.push(r);
  }
  return out;
}

async function runRetention(db, { now = Date.now() } = {}) {
  const due = await dueRecords(db, now);
  let fraud = 0, takedown = 0;
  for (const r of due.fraud) {
    try {
      for (const t of ["fraud_case_events", "fraud_case_recipients", "fraud_case_evidence", "fraud_case_replies"]) {
        await db.prepare(`DELETE FROM ${t} WHERE case_id=?`).run(r.id);
      }
      await db.prepare(`DELETE FROM fraud_cases WHERE id=?`).run(r.id);
      await logDelete(db, "fraud case #" + r.id, "closed " + String(r.closed_at).slice(0, 10) + ", deleted " + RETENTION_DAYS + " days after closing");
      fraud++;
    } catch (err) { console.error("[retention] fraud case", r.id, err && err.message); }
  }
  for (const r of due.takedown) {
    try {
      for (const t of ["takedown_targets", "takedown_evidence", "takedown_events"]) {
        await db.prepare(`DELETE FROM ${t} WHERE request_id=?`).run(r.id);
      }
      await db.prepare(`DELETE FROM takedown_requests WHERE id=?`).run(r.id);
      await logDelete(db, "takedown request #" + r.id, "closed " + String(r.closed_at).slice(0, 10) + " (" + r.status + "), deleted " + RETENTION_DAYS + " days after closing");
      takedown++;
    } catch (err) { console.error("[retention] takedown", r.id, err && err.message); }
  }
  if (fraud || takedown) console.log("[retention] deleted " + fraud + " fraud case record(s) and " + takedown + " takedown record(s) closed over " + RETENTION_DAYS + " days ago");
  return { fraud, takedown };
}

module.exports = { RETENTION_DAYS, dueRecords, runRetention };
