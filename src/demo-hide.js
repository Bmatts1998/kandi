"use strict";

// Sample (is_demo=1) profiles are visible ONLY to Apple's App Review accounts (see founding.isReviewAccount:
// "appreview" and "applereview").
// Every other member, signed in or not, never sees them: not in Discover, likes, matches, chats, shows,
// feeds, stories, crews, trades or notifications. Nothing is deleted; the rows stay as they are.

const { isReviewAccount } = require("./founding");

// True when this viewer is allowed to see sample profiles (the App Review account).
function canSeeDemos(viewer) {
  return isReviewAccount(viewer);
}

// True when `row` is a sample profile that `viewer` must not see.
function demoHiddenFrom(viewer, row) {
  return Boolean(row) && Boolean(Number(row.is_demo)) && !canSeeDemos(viewer);
}

// Ids of every sample profile hidden from this viewer (empty for the review account).
async function hiddenDemoIds(db, viewerId) {
  const out = new Set();
  let viewer = null;
  try {
    viewer = viewerId == null ? null : await db.prepare(`SELECT id, username FROM users WHERE id=?`).get(Number(viewerId));
  } catch (_) { viewer = null; }
  if (canSeeDemos(viewer)) return out;
  try {
    const rows = await db.prepare(`SELECT id FROM users WHERE is_demo=1`).all();
    for (const r of rows || []) if (Number(r.id) !== Number(viewerId)) out.add(Number(r.id));
  } catch (_) { /* column added at boot */ }
  return out;
}

module.exports = { canSeeDemos, demoHiddenFrom, hiddenDemoIds };
