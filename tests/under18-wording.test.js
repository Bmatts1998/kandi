"use strict";

// Under-18 wording alignment (Boston, Dec 17 2026: "Do whatever the big apps do").
//  - Terms Appeals: under-18 blocks can't be appealed unless the member believes the age check was a mistake
//    (then email safety@ for a review), matching the block screen's review offer.
//  - Block screen viewAgeBlocked(): Apple, Google Play and birthday-under-18 blocks each get accurate wording.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

function renderAgeBlocked(me) {
  const app = read("public/app.js");
  const start = app.indexOf("  function viewAgeBlocked() {");
  const end = app.indexOf("\n  }\n", start) + 4;
  const fnSrc = app.slice(start, end);
  const dobStart = app.indexOf("  function ageFromDobStr(iso) {");
  const dobEnd = app.indexOf("\n  }\n", dobStart) + 4;
  const dobSrc = app.slice(dobStart, dobEnd);
  const esc = (s) => String(s == null ? "" : s);
  const beads = () => "";
  const state = { me, err: "", info: "" };
  const make = new Function("state", "esc", "beads", dobSrc + "\n" + fnSrc + "\nreturn viewAgeBlocked;");
  return make(state, esc, beads)();
}

const line = (html) => {
  const m = /<p class="sub">(.*?)<\/p>/.exec(html);
  return m ? m[1] : null;
};

test("Terms Appeals allows a review of a mistaken under-18 age check and keeps trafficking/minor-content bans non-appealable", () => {
  const terms = read("public/terms.html");
  assert.ok(!terms.includes("Bans for being under 18, trafficking, or sexual content involving minors cannot be appealed."));
  assert.ok(terms.includes('Bans for trafficking or sexual content involving minors cannot be appealed. Under-18 blocks cannot be appealed unless you believe our age check was a mistake, in which case you can email <a href="mailto:safety@raveheart.app">safety@raveheart.app</a> from your account email to request a review.'));
  assert.equal(require("../src/terms").TERMS_VERSION, "2026-12-10");
});

test("block screen: Apple under-18 keeps the Apple wording", () => {
  assert.equal(line(renderAgeBlocked({ username: "a", ageCheck: { status: "under18", provider: "apple" }, dateOfBirth: "1998-02-12" })),
    "Apple's age check shows this Apple ID is under 18, so this account can't be used on Raveheart.");
});

test("block screen: Google Play under-18 keeps the Google Play wording", () => {
  assert.equal(line(renderAgeBlocked({ username: "g", ageCheck: { status: "under18", provider: "google_play" }, dateOfBirth: "" })),
    "Google Play's age check shows this Google account is under 18, so this account can't be used on Raveheart.");
});

test("block screen: a birthday under 18 (saved as provider apple) says the date of birth, not Apple", () => {
  const young = new Date();
  young.setUTCFullYear(young.getUTCFullYear() - 16);
  const dob = young.toISOString().slice(0, 10);
  assert.equal(line(renderAgeBlocked({ username: "b", ageCheck: { status: "under18", provider: "apple" }, dateOfBirth: dob })),
    "Your date of birth shows you are under 18, so this account can't be used on Raveheart.");
});

test("block screen: an unknown provider with no under-18 birthday says our age check", () => {
  assert.equal(line(renderAgeBlocked({ username: "u", ageCheck: { status: "under18" } })),
    "Our age check shows you are under 18, so this account can't be used on Raveheart.");
});

test("block screen still offers the mistake review by email", () => {
  const html = renderAgeBlocked({ username: "a", ageCheck: { status: "under18", provider: "apple" } });
  assert.match(html, /If you think that's a mistake, email/);
  assert.match(html, /safety@raveheart\.app/);
});
