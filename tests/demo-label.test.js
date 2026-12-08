"use strict";

// "DEMO PROFILE" tag on sample (is_demo) profiles, for the review account (held/demo-label; SW kandi-v89).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const APP = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "..", "public", "styles.css"), "utf8");

function loadBadge() {
  const m = APP.match(/function demoProfileBadge\(person\) \{[\s\S]*?\n  \}/);
  assert.ok(m, "demoProfileBadge helper exists");
  return new Function(m[0] + "; return demoProfileBadge;")();
}

test("badge shows only on sample profiles, with the text DEMO PROFILE", () => {
  const badge = loadBadge();
  assert.match(badge({ isDemo: true }), /class="demo-profile-badge">DEMO PROFILE<\/span>/);
  assert.equal(badge({ isDemo: false }), "");
  assert.equal(badge({}), "");
  assert.equal(badge(null), "");
});

test("personName (Discover card, Discover photo, profile page, likes) includes the badge", () => {
  const m = APP.match(/function personName\(person\) \{[\s\S]*?\n  \}/);
  assert.ok(m);
  assert.match(m[0], /\$\{demoProfileBadge\(person\)\}/);
});

test("chats list (new chats + messages) and chat header include the badge", () => {
  const matches = APP.match(/function viewMatches\(\) \{[\s\S]*?\n  \}/);
  assert.ok(matches);
  assert.equal((matches[0].match(/\$\{demoProfileBadge\((m\.user|p)\)\}/g) || []).length, 2);
  // chat header: badge on its own row right under the header bar
  assert.match(APP, /<\/div><\/div>\s*\$\{demoProfileBadge\(p\) \? `<div class="chat-demo-row">\$\{demoProfileBadge\(p\)}<\/div>` : ""}\s*\$\{bothGoingLine/);
});

test("badge uses the black / neon-orange style", () => {
  const m = CSS.match(/\.demo-profile-badge \{[^}]*\}/);
  assert.ok(m);
  assert.match(m[0], /background: #000000/);
  assert.match(m[0], /#ff5c00/);
});
