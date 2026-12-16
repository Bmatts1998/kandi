"use strict";

// Inline profile editing (Dec 15 2026): source checks that the own-profile page edits in place,
// saves through the existing PUT /api/me and photo endpoints, and never offers editing on other people's profiles.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
const sw = fs.readFileSync(path.join(__dirname, "..", "public", "sw.js"), "utf8");

test("inline editing only turns on for your own profile, never the as-others preview", () => {
  assert.match(app, /const ie = isMe && !opts\.asOthers && Boolean\(state\.me\) && Number\(p\.id\) === Number\(state\.me\.id\);/);
  assert.match(app, /function ieOwnPageShown\(\)/);
  assert.match(app, /if \(!ieOwnPageShown\(\)\) return;/);
});

test("inline saves use the existing profile endpoint and client checks", () => {
  const save = app.slice(app.indexOf("async function ieSave("), app.indexOf("function ieAboutBody("));
  assert.match(save, /api\("\/api\/me", \{ method: "PUT", body: got\.body \}\)/);
  assert.match(app, /Raveheart is 18\+\. Enter an age between 18 and 99\./);
  assert.match(app, /Each My Tunes link needs to be a Spotify, SoundCloud, or Apple Music track, playlist, or album\./);
  // Photos reuse the existing editor (same upload, moderation, remove and reorder endpoints).
  assert.match(app, /profileAvatarEditor\(me\) \+ "<\/div>" \+ photoEditor\(mediaOf\(me\)\)/);
});

test("the Edit Profile screen stays reachable as a fallback", () => {
  assert.match(app, /data-act="edit-profile">Edit profile<\/button>/);
});

test("service worker cache is v126 or later", () => {
  const m = sw.match(/const CACHE = "kandi-v(\d+)"/);
  assert.ok(m && Number(m[1]) >= 126, "SW cache should be kandi-v126 or later");
});
