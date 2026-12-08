"use strict";

// Invite-only gate, part 2 (Boston, Dec 8 2026): while INVITE_ONLY is on, real accounts that are NOT
// access-approved are hidden from everyone else, the same way src/demo-hide.js hides sample profiles:
// Discover, likes, chats list, map, crews and members lists, search, share and profile pages.
// Nothing is deleted or changed; turning the gate off (INVITE_ONLY=0) shows them again exactly as before.
// Sample (is_demo) profiles are left to demo-hide.js.

const inviteOnly = require("./invite-only");

// True when `row` is a blocked (not approved) real account that `viewer` must not see.
function accessHiddenFrom(viewer, row, env) {
  if (!inviteOnly.isOn(env) || !row) return false;
  if (Number(row.is_demo)) return false;
  if (viewer && Number(viewer.id) === Number(row.id)) return false;
  if (row.access_approved === undefined) return false; // caller didn't load the column; ids path covers it
  return !inviteOnly.isApproved(row);
}

// Ids of every blocked real account hidden from this viewer (empty when the gate is off).
async function hiddenBlockedIds(db, viewerId, env) {
  const out = new Set();
  if (!inviteOnly.isOn(env)) return out;
  try {
    const rows = await db.prepare(`SELECT id FROM users WHERE COALESCE(access_approved,0)<>1 AND COALESCE(is_demo,0)=0`).all();
    for (const r of rows || []) if (Number(r.id) !== Number(viewerId)) out.add(Number(r.id));
  } catch (_) { /* column added at boot */ }
  return out;
}

module.exports = { accessHiddenFrom, hiddenBlockedIds };
