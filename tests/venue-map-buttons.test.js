"use strict";

// Event-card "View venue map" and "View in Maps" buttons.
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const APP = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
const CREW = fs.readFileSync(path.join(root, "public", "show-crew.js"), "utf8");
const SERVER = fs.readFileSync(path.join(root, "src", "server.js"), "utf8");
const { venueFor } = require("../src/venue-presets");

describe("View venue map and View in Maps on the show card", () => {
  test("eventActions adds both buttons, styled like the existing row, and Maps uses the address link", () => {
    const fn = APP.match(/function eventActions\(e\) \{[\s\S]*?\n  \}/);
    assert.ok(fn, "eventActions is in app.js");
    const body = fn[0];
    assert.match(body, /data-act="venue-map-open"/);
    assert.match(body, />View venue map</);
    assert.match(body, />View in Maps</);
    assert.match(body, /class="btn sm ghost" data-act="venue-map-open"/);
    assert.match(body, /class="btn sm ghost event-maps-btn"/);
    assert.match(body, /eventMapsHref\(e\)/);
    assert.match(body, /\$\{invite\}\$\{tix\}\$\{ics\}\$\{gcal\}\$\{venueMap\}\$\{maps\}/);
    // Same Apple Maps target as the address line; no Maps button without an address.
    const hrefFn = APP.match(/function eventMapsHref\(e\) \{[\s\S]*?\n  \}/);
    assert.ok(hrefFn, "eventMapsHref is shared with the address link");
    assert.match(hrefFn[0], /maps\.apple\.com\/\?q=/);
    assert.match(hrefFn[0], /if \(!e \|\| !e\.address\) return ""/);
    assert.match(APP, /function eventAddressLine\(e\) \{[\s\S]*eventMapsHref\(e\)/);
    assert.match(APP, /if \(act === "venue-map-open"\)/);
    assert.match(APP, /INSTANT = new Set\(\[[\s\S]*"venue-map-open"/);
    assert.match(APP, /if \(o\.type === "venueMap"\) return SC \? SC\.venueMapOverlayHtml\(o\) : ""/);
  });

  test("the server tells the client which drawn venue map to open", () => {
    assert.match(SERVER, /const \{ venueFor \} = require\("\.\/venue-presets"\)/);
    assert.match(SERVER, /ev\.venueId = \(venueFor\(e\) \|\| \{\}\)\.id \|\| ""/);
    const eve = venueFor({
      venue: "EVE SLC",
      address: "609 S State St, Salt Lake City, UT 84111",
      city: "Salt Lake City",
    });
    assert.equal(eve && eve.id, "eve-slc");
  });

  test("show-crew opens the existing zone map, with the generic layout when there is no drawn plan", () => {
    assert.match(CREW, /async function openVenueMap\(eventId\)/);
    assert.match(CREW, /function venueMapOverlayHtml\(o\)/);
    assert.match(CREW, /spotPicker\(d, ev, me\)/);
    assert.match(CREW, /o\.type === "showCrew" \|\| o\.type === "venueMap"/);
    assert.match(CREW, /openVenueMap,/);

    const sandbox = {
      window: { innerWidth: 390, innerHeight: 844 },
      document: {
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() {},
        createElement: () => ({ setAttribute() {}, src: "", async: true, onload: null, onerror: null }),
        head: { appendChild() {} },
      },
      navigator: {},
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      Intl, Date, Math, String, Number, Boolean, Array, Object, encodeURIComponent, parseInt,
    };
    sandbox.window = Object.assign(sandbox.window, sandbox);
    sandbox.globalThis = sandbox.window;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "public", "venue-zones.js"), "utf8"), sandbox);
    vm.runInContext(CREW, sandbox);
    const SC = sandbox.window.KandiShowCrew;
    assert.ok(SC && SC.venueMapOverlayHtml && SC.openVenueMap);

    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const events = [
      { id: "eve-show", name: "Seth David", venue: "EVE SLC", address: "609 S State St", venueId: "eve-slc" },
      { id: "unknown-show", name: "A Party", venue: "Mystery Hall", address: "1 Main St" },
    ];
    const state = { events, overlay: { type: "venueMap", id: "eve-show" }, drafts: {}, showCrewV2: true };
    SC.init({
      state,
      esc,
      personAvatar: () => "",
      api: async () => ({}),
      render() {},
      toast() {},
    });

    const eveHtml = SC.venueMapOverlayHtml(state.overlay);
    assert.match(eveHtml, /class="overlay/);
    assert.match(eveHtml, /EVE SLC/);
    assert.match(eveHtml, /Where are you\?/);
    assert.match(eveHtml, /data-act="screw-spot"/);
    assert.match(eveHtml, />Rail</);
    assert.match(eveHtml, />Bar</);
    assert.match(eveHtml, /Stage tables/);
    assert.match(eveHtml, /Rough zones we drew/);
    assert.doesNotMatch(eveHtml, /Generic layout/);

    state.overlay = { type: "venueMap", id: "unknown-show" };
    const genHtml = SC.venueMapOverlayHtml(state.overlay);
    assert.match(genHtml, /Generic layout/);
    assert.match(genHtml, /Mystery Hall/);
    assert.match(genHtml, />Dance floor</);
    assert.match(genHtml, /data-act="screw-spot"/);
  });
});
