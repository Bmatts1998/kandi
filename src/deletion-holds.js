"use strict";

// One place for per-row "held" exemptions when content is deleted or cleaned up.
//
// Two kinds of hold share the same SQL condition:
//   - held=1: evidence attached to a safety report, fraud case or takedown (kept for the reviewer).
//   - evidence_case_id: a CSAM evidence hold (src/evidence-hold.js, NCMEC). Set on photo_files,
//     chat_files, messages, stories, posts and the IP/device records (user_devices, referrals).
//     It is independent of held=1, so clearing a report or scan hold (held=0) never releases it.
//
// notHeldSql(alias) is the SQL condition "this row is not held". Account deletion, the 24h story
// expiry, disappearing-message cleanup, unmatch/block/report chat cleanup and takedown removal all go
// through it (or isRowHeld for rows already loaded), so a held row is never deleted or altered.
// Every table in HELD_TABLES has both columns (added at boot by src/evidence-hold.js migrate).

const HELD_TABLES = ["photo_files", "chat_files", "messages", "crew_messages", "stories", "posts", "user_devices", "referrals"];

function notHeldSql(alias = "") {
  const p = alias ? alias + "." : "";
  return "(COALESCE(" + p + "held,0)=0 AND " + p + "evidence_case_id IS NULL)";
}

// Same test for a row already loaded with SELECT *.
function isRowHeld(row) {
  return Boolean(row && (Number(row.held) === 1 || (row.evidence_case_id != null && row.evidence_case_id !== "")));
}

// Only the evidence (CSAM) hold, for paths where held=1 has another meaning (takedown removal).
function isEvidenceHeld(row) {
  return Boolean(row && row.evidence_case_id != null && row.evidence_case_id !== "");
}

// True when an active CSAM evidence hold (not just a legal/preservation hold) covers this row.
// Takedown removal of a live intimate image still runs under a legal hold (its private copy is kept
// in takedown_evidence); only a CSAM quarantine stops it.
async function csamHeld(db, table, rowId) {
  if (rowId == null || rowId === "") return false;
  const r = await db.prepare(`SELECT l.case_id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id
    WHERE l.table_name=? AND l.row_id=? AND c.status='active' AND l.released_at IS NULL AND COALESCE(c.hold_type,'csam')='csam' LIMIT 1`).get(table, String(rowId));
  return Boolean(r);
}

// A chat whose messages include held ones: delete only the unheld messages and keep the match row,
// because deleting the match would cascade (ON DELETE CASCADE) to the held messages.
async function matchHasHeld(db, matchId) {
  if (!matchId) return false;
  const row = await db.prepare(`SELECT COUNT(*) AS c FROM messages WHERE match_id=? AND NOT ${notHeldSql()}`).get(matchId);
  return Number(row && row.c) > 0;
}

// Deletes a chat's unheld messages; deletes the match only when nothing held is left in it.
async function clearChat(db, matchId, { deleteMatch = true } = {}) {
  if (!matchId) return { keptMatch: false };
  await db.prepare(`DELETE FROM messages WHERE match_id=? AND ${notHeldSql()}`).run(matchId);
  const keep = await matchHasHeld(db, matchId);
  if (deleteMatch && !keep) await db.prepare(`DELETE FROM matches WHERE id=?`).run(matchId);
  return { keptMatch: keep };
}

// True when deleting this account (self-delete, admin delete, any path) would destroy held evidence:
// the account is under an active CSAM evidence hold, or held messages were sent by it or sit in one of
// its chats (deleting the user row or its matches would cascade to them).
async function accountDeletionHeld(db, userId) {
  const id = Number(userId);
  if (!id) return false;
  const acct = await db.prepare(`SELECT l.case_id FROM evidence_links l JOIN evidence_cases c ON c.id=l.case_id
    WHERE l.table_name='users' AND l.row_id=? AND c.status='active' LIMIT 1`).get(String(id));
  if (acct) return true;
  const msg = await db.prepare(`SELECT m.id FROM messages m LEFT JOIN matches x ON x.id=m.match_id
    WHERE m.evidence_case_id IS NOT NULL AND (m.from_id=? OR x.a_id=? OR x.b_id=?) LIMIT 1`).get(id, id, id);
  if (msg) return true;
  // Held crew messages this member sent (users -> crew_messages cascades), or held crew messages in a
  // crew the handover would delete because nobody else is left in it.
  try {
    const crew = await db.prepare(`SELECT id FROM crew_messages WHERE from_id=? AND evidence_case_id IS NOT NULL LIMIT 1`).get(id);
    if (crew) return true;
    const owned = await db.prepare(`SELECT c.id FROM crews c WHERE c.created_by=?`).all(id);
    for (const c of owned || []) {
      const others = await db.prepare(`SELECT COUNT(*) AS n FROM crew_members WHERE crew_id=? AND user_id!=?`).get(c.id, id);
      if (Number(others && others.n) === 0 && await crewHasHeld(db, c.id)) return true;
    }
  } catch (_) { /* crew tables/columns not migrated yet */ }
  for (const [table, col] of [["stories", "user_id"], ["posts", "user_id"], ["photo_files", "user_id"], ["chat_files", "user_id"], ["user_devices", "user_id"], ["referrals", "invitee_id"]]) {
    const r = await db.prepare(`SELECT 1 AS x FROM ${table} WHERE ${col}=? AND evidence_case_id IS NOT NULL LIMIT 1`).get(id);
    if (r) return true;
  }
  return false;
}

// A crew (group chat) whose messages include held ones: delete only the unheld crew messages, and
// delete the crew itself only when nothing held is left, because deleting the crew would cascade
// (ON DELETE CASCADE) to the held crew messages.
async function crewHasHeld(db, crewId) {
  if (!crewId) return false;
  const row = await db.prepare(`SELECT COUNT(*) AS c FROM crew_messages WHERE crew_id=? AND NOT ${notHeldSql()}`).get(crewId);
  return Number(row && row.c) > 0;
}

async function clearCrewChat(db, crewId) {
  if (!crewId) return { keptCrew: false };
  await db.prepare(`DELETE FROM crew_messages WHERE crew_id=? AND ${notHeldSql()}`).run(crewId);
  const keep = await crewHasHeld(db, crewId);
  if (!keep) {
    await db.prepare(`DELETE FROM crew_requests WHERE crew_id=?`).run(crewId);
    await db.prepare(`DELETE FROM crew_members WHERE crew_id=?`).run(crewId);
    await db.prepare(`DELETE FROM crews WHERE id=?`).run(crewId);
  }
  return { keptCrew: keep };
}

module.exports = { HELD_TABLES, notHeldSql, isRowHeld, isEvidenceHeld, csamHeld, matchHasHeld, clearChat, accountDeletionHeld, crewHasHeld, clearCrewChat };
