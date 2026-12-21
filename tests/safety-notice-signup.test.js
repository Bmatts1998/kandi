"use strict";

// Utah 13-67-104 fixes (S-U1, S-U2, S-U3), Dec 8 2026:
//  - S-U1: the Create account form has a tappable "Online Dating Safety Awareness" card that expands in place
//    and contains all three headings plus "Report misconduct" before submit. It records no ack.
//  - S-U2: a "Safety" link to /safety on the signed-in invite-only screen, the "Check your email" screen
//    and public/verify-email.html.
//  - S-U3: post report reasons include "Sexual or dating violence" and "Scam or asking for money".
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
const noop = () => {};
const el = () => ({ style: { setProperty: noop }, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, dataset: {}, children: [], childNodes: [], setAttribute: noop, getAttribute: () => null, removeAttribute: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], contains: () => false, insertAdjacentHTML: noop, remove: noop, focus: noop, innerHTML: "" });

function loadClient() {
  const document = { getElementById: () => el(), querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, createElement: () => el(), body: el(), documentElement: el(), head: el(), hidden: false, cookie: "" };
  const storage = { getItem: () => null, setItem: noop, removeItem: noop };
  const nav = { userAgent: "node", serviceWorker: { register: () => Promise.resolve({}), addEventListener: noop, getRegistrations: () => Promise.resolve([]) }, language: "en-US" };
  const sandbox = { document, navigator: nav, location: { href: "http://localhost/", search: "", pathname: "/", hash: "", origin: "http://localhost" }, localStorage: storage, sessionStorage: storage, history: { pushState: noop, replaceState: noop, state: null }, fetch: () => new Promise(noop), setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, console, URL, URLSearchParams, Intl, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, IntersectionObserver: function () { return { observe: noop, disconnect: noop }; }, MutationObserver: function () { return { observe: noop, disconnect: noop }; }, CustomEvent: function () {}, Event: function () {}, Image: function () {}, performance: { now: () => Date.now() } };
  sandbox.window = Object.assign({}, sandbox, { addEventListener: noop, removeEventListener: noop, innerWidth: 390, innerHeight: 844, scrollTo: noop });
  sandbox.self = sandbox.window;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const injected = SRC.replace(/\n\}\)\(\);\s*$/, "\n  globalThis.__client = { state, viewAuth, overlays, viewInviteOnly, viewVerify };\n})();\n");
  vm.runInContext(injected, sandbox, { timeout: 10000 });
  assert.ok(sandbox.__client, "could not expose client view functions");
  return sandbox.__client;
}

const HEADINGS = [
  "Online Dating Safety Awareness",
  "Protecting Yourself from Sexual Assault and Dating Violence",
  "Protecting Yourself from Financial Crimes",
];
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("S-U1: safety awareness card on the Create account form", () => {
  test("signup form renders a tappable card with the three headings and Report misconduct before submit", () => {
    const c = loadClient();
    c.state.view = "auth";
    c.state.overlay = { type: "signup" };
    const html = c.viewAuth();
    const cardStart = html.indexOf('<details class="signup-safety-card"');
    assert.ok(cardStart >= 0, "signup form has the safety card");
    const cardEnd = html.indexOf("</details>", cardStart);
    const card = html.slice(cardStart, cardEnd);
    assert.match(card, /<summary>Online Dating Safety Awareness/);
    for (const h of HEADINGS) {
      assert.ok(card.includes(`>${h}</h3>`), "card shows heading: " + h);
    }
    assert.ok(card.includes(">Report misconduct</h3>"), "card shows the Report misconduct section");
    // Before submit: the card is above the Create account button.
    assert.ok(cardStart < html.indexOf('data-act="signup"'), "card is on the form before the Create account button");
    // /safety link kept inside the card.
    assert.match(card, /<a href="\/safety"[^>]*>Read the full safety tips<\/a>/);
    // No required checkbox added for the notice, and nothing records an ack from the form.
    assert.ok(!/type="checkbox"[^>]*safety/i.test(html), "no safety checkbox");
    assert.ok(!/ack-safety-notice/.test(html), "no ack button on the signup form");
    // Collapsed by default (tappable), expanded when remembered open.
    assert.ok(!/<details class="signup-safety-card"[^>]* open/.test(card));
    c.state.signupSafetyOpen = true;
    assert.match(c.viewAuth(), /<details class="signup-safety-card"[^>]* open>/);
  });

  test("the later in-app safety notice overlay is kept", () => {
    assert.match(SRC, /if \(!n\.safetyNoticeAt && !state\.safetyNoticeDeferred\) return \{ type: "safetyNotice" \};/);
    assert.match(SRC, /if \(o\.type === "safetyNotice"\) return viewSafetyNotice\(o\);/);
  });
});

describe("S-U2: Safety link on blocked and waiting screens", () => {
  test("signed-in invite-only screen footer links to /safety", () => {
    const c = loadClient();
    const html = c.viewInviteOnly();
    assert.match(html, /<a href="\/safety"[^>]*>Safety<\/a>/);
  });
  test("'Check your email' screen links to /safety", () => {
    const c = loadClient();
    c.state.me = { email: "x@example.com", username: "x" };
    const html = c.viewVerify();
    assert.match(html, /<h2[^>]*>Check your email<\/h2>/);
    assert.match(html, /<a href="\/safety"[^>]*>Safety<\/a>/);
  });
  test("verify-email.html links to /safety", () => {
    const page = fs.readFileSync(path.join(ROOT, "public", "verify-email.html"), "utf8");
    assert.match(page, /<a href="\/safety">Safety<\/a>/);
  });
});

describe("S-U3: post report reasons", () => {
  test("post report sheet offers violence and scam reasons", () => {
    const c = loadClient();
    c.state.view = "app";
    c.state.overlay = { type: "reportPost", postId: 1 };
    const html = c.overlays();
    assert.match(html, /<h2 class="h2">Report post<\/h2>/);
    for (const r of ["Human trafficking / exploitation", "Sexual or dating violence", "Scam or asking for money", "Under 18", "Spam or selling", "Harassment or threats", "Inappropriate content", "Fake or impersonation", "Hate speech or discrimination", "Something else"]) {
      assert.ok(html.includes(`data-id="${r}"`), "post report reason: " + r);
    }
  });
  test("post menu uses exactly the same labels and reason keys as the profile/chat report list", () => {
    const c = loadClient();
    c.state.view = "app";
    c.state.overlay = { type: "reportPost", postId: 1 };
    const post = c.overlays();
    c.state.overlay = { type: "report", id: 2, reason: "" };
    const person = c.overlays();
    assert.match(person, /Report misconduct or block/);
    const chips = (html) => [...html.matchAll(/data-act="report-reason" data-id="([^"]*)">([^<]*)</g)].map((m) => ({ key: m[1], label: m[2] }));
    const postChips = chips(post);
    const personChips = chips(person);
    for (const label of ["Sexual or dating violence", "Scam or asking for money"]) {
      const a = postChips.find((x) => x.label === label);
      const b = personChips.find((x) => x.label === label);
      assert.ok(a, "post menu includes: " + label);
      assert.ok(b, "profile/chat list includes: " + label);
      assert.equal(a.key, b.key, "same reason key for: " + label);
      assert.equal(a.label, b.label, "same label for: " + label);
    }
  });
  test("server stores the report reason as free text (no allow-list)", () => {
    const feed = fs.readFileSync(path.join(ROOT, "src", "feed-routes.js"), "utf8");
    const route = feed.slice(feed.indexOf('app.post("/api/posts/:id/report"'));
    assert.match(route.slice(0, 600), /String\(req\.body\.reason \|\| "Something else"\)\.slice\(0, 200\)/);
  });
});
