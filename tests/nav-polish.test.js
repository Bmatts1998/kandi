"use strict";

// Nav v2 polish module (public/nav-polish.js): show-night countdown logic, gating, privacy.
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "public", "nav-polish.js"), "utf8");
const APP = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
const INDEX = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");

function load(v2 = true, events = []) {
  const listeners = [];
  const sandbox = {
    window: {}, navigator: {}, setInterval, clearInterval, setTimeout,
    document: {
      addEventListener: (t, f) => listeners.push(t), querySelectorAll: () => [], querySelector: () => null,
      createElement: () => ({ style: { setProperty() {} }, setAttribute() {}, appendChild() {}, remove() {} }), body: { appendChild() {} }, hidden: false,
    },
    Intl, Date, Math, String, Number, Boolean, Set,
  };
  sandbox.window.matchMedia = () => ({ matches: false });
  vm.createContext(sandbox);
  vm.runInContext(SRC.replace("window.KandiPolish = P;", "window.KandiPolish = P;"), sandbox);
  const P = sandbox.window.KandiPolish;
  const state = { events, me: { id: 1 }, view: "app", tab: "home" };
  P.init({ state, esc: (s) => String(s), personAvatar: (p) => `<i>${p.name}</i>`, navV2: () => v2, eventIsOver: () => false, crewEnabled: () => true, SC: {} });
  return { P, state, listeners };
}

const H = 3600e3;
const iso = (t) => new Date(t).toISOString();

describe("nav polish", () => {
  test("countdown points at doors, then your starred set, then the next set", () => {
    const { P } = load();
    const now = Date.parse("2026-12-05T02:00:00Z");
    const e = { startsAt: iso(now + H), sets: [
      { artist: "Wooli", startsAt: iso(now + 2 * H), endsAt: iso(now + 3 * H) },
      { artist: "Subtronics", startsAt: iso(now + 4 * H), endsAt: iso(now + 5 * H), imCatching: true },
    ] };
    assert.equal(P._test.nextMoment(e, now).label, "Doors");
    const afterDoors = P._test.nextMoment(e, now + 1.5 * H);
    assert.equal(afterDoors.label, "Subtronics · your set");
    assert.equal(afterDoors.at, now + 4 * H);
    const during = P._test.nextMoment(e, now + 2.5 * H);
    assert.equal(during.live, "Wooli");
    const plain = P._test.nextMoment({ startsAt: iso(now - H), sets: [{ artist: "A", startsAt: iso(now + H) }] }, now);
    assert.equal(plain.label, "A");
  });

  test("T-minus format", () => {
    const { P } = load();
    assert.equal(P._test.fmtCount(2 * H + 14 * 60e3 + 9e3), "T−02:14:09");
    assert.equal(P._test.fmtCount(-5), "T−00:00:00");
  });

  test("tonight means starting within 18h (or same Denver day), or started under 10h ago", () => {
    const { P } = load();
    const now = Date.now();
    assert.equal(P._test.isTonight({ startsAt: iso(now + 3 * H) }, now), true);
    assert.equal(P._test.isTonight({ startsAt: iso(now - 4 * H) }, now), true);
    assert.equal(P._test.isTonight({ startsAt: iso(now + 72 * H) }, now), false);
    assert.equal(P._test.isTonight({ startsAt: iso(now - 12 * H) }, now), false);
    assert.equal(P._test.isTonight({}, now), false);
  });

  test("show-night card only for a show you're going to; ticker otherwise; nothing in classic nav", () => {
    const now = Date.now();
    const mine = { id: "a", name: "Subtronics", venue: "Saltair", imGoing: true, startsAt: iso(now + H), going: [{ id: 2, name: "Luna" }], goingCount: 3, sets: [] };
    const other = { id: "b", name: "Dom Dolla", venue: "Union", imGoing: false, startsAt: iso(now + 2 * H), goingCount: 9 };
    let html = load(true, [mine, other]).P.tonightHtml("home");
    assert.match(html, /np-night/);
    assert.match(html, /data-act="screw-open" data-id="a"/);
    assert.match(html, /data-np-count=/);
    html = load(true, [{ ...mine, imGoing: false }, other]).P.tonightHtml("shows");
    assert.match(html, /np-ticker/);
    assert.doesNotMatch(html, /np-night/);
    assert.equal(load(false, [mine]).P.tonightHtml("home"), "");
  });

  test("privacy: no network, location, storage, or third-party calls in the module", () => {
    assert.doesNotMatch(SRC, /\bfetch\(|XMLHttpRequest|geolocation|localStorage|sessionStorage|https?:\/\//);
  });

  test("app.js only uses the polish module in nav v2 and keeps the classic show page", () => {
    assert.match(APP, /if \(navV2\(\) && KP\) return eventPageV2\(e\);/);
    assert.match(APP, /const tonight = v2 && KP \? KP\.tonightHtml\("home"\) : "";/);
    assert.match(APP, /Open at-the-show live mode/); // classic page untouched
    assert.match(INDEX, /<script src="\/nav-polish\.js" defer><\/script>[\s\S]*<script src="\/app\.js"/);
    const polishCss = fs.readFileSync(path.join(__dirname, "..", "public", "nav-polish.css"), "utf8");
    const rules = polishCss.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter((sel) => sel && !sel.startsWith("@") && !/^(from|to|\d+%)/.test(sel));
    for (const sel of rules) for (const part of sel.split(",")) assert.match(part.trim(), /^(\.nav-v2|\.np-burst)/, `unscoped selector: ${part}`);
  });

  test("iOS compliance: the v2 show page never prints prices or Stripe itself", () => {
    assert.doesNotMatch(SRC, /Stripe|\$\d|ticketPrice|price/i);
    const fn = APP.slice(APP.indexOf("function eventPageV2(e)"), APP.indexOf("function viewEvents()"));
    assert.ok(fn.length > 100);
    assert.match(fn, /hidePurchases\(\)/);
    assert.match(fn, /tickets: eventTicketLine\(e\)/);
    assert.doesNotMatch(fn, /ticketPrice|Stripe|\$\d/);
  });

  test("haptics fall back quietly without a native plugin", () => {
    const { P } = load();
    assert.doesNotThrow(() => { P.haptic("success"); P.haptic("light"); P.haptic("select"); });
  });
});
