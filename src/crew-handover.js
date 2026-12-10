"use strict";

// When a Rave group's creator deletes their account, the group is handed to someone else instead of
// disappearing with them (Boston, Dec 9 2026):
//   1. the remaining admin who has been in the group longest,
//   2. otherwise the longest-standing member (promoted to owner),
//   3. the group is deleted only when nobody else is in it.
// "Longest admin tenure" is measured by how long the admin has been in the group (crew_members.created_at):
// the table doesn't record when someone was made admin.
// Runs before the user row is removed, so the crews.created_by foreign key never cascades a group away.
async function handOverCrewsForUser(db, userId) {
  const id = Number(userId);
  const out = { transferred: [], deleted: [] };
  let crews = [];
  try { crews = await db.prepare(`SELECT id FROM crews WHERE created_by=?`).all(id); } catch (_) { return out; }
  for (const c of crews || []) {
    const crewId = Number(c.id);
    const others = await db.prepare(`
      SELECT user_id, role FROM crew_members WHERE crew_id=? AND user_id!=?
      ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, created_at ASC, user_id ASC
    `).all(crewId, id);
    if (!others.length) {
      await db.prepare(`DELETE FROM crew_messages WHERE crew_id=?`).run(crewId);
      await db.prepare(`DELETE FROM crew_requests WHERE crew_id=?`).run(crewId);
      await db.prepare(`DELETE FROM crew_members WHERE crew_id=?`).run(crewId);
      await db.prepare(`DELETE FROM crews WHERE id=?`).run(crewId);
      out.deleted.push(crewId);
      continue;
    }
    const next = others[0];
    await db.prepare(`UPDATE crew_members SET role='owner' WHERE crew_id=? AND user_id=?`).run(crewId, next.user_id);
    await db.prepare(`UPDATE crews SET created_by=? WHERE id=?`).run(next.user_id, crewId);
    out.transferred.push({ crewId, to: Number(next.user_id), was: next.role });
  }
  return out;
}

module.exports = { handOverCrewsForUser };
