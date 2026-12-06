"use strict";

// Invite a friend from the Show Crew "Where are you?" panel: share link + QR, venue-only text.
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const APP = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
const CREW = fs.readFileSync(path.join(root, "public", "show-crew.js"), "utf8");
const FR = fs.readFileSync(path.join(root, "src", "friend-requests.js"), "utf8");

function loadCrew(extra) {
  const canvases = {};
  const document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: (id) => canvases[id] || null,
    addEventListener() {},
    createElement: () => ({ setAttribute() {}, src: "", async: true, onload: null, onerror: null }),
    head: { appendChild() {} },
  };
  const sandbox = {
    window: { innerWidth: 390, innerHeight: 844, Capacitor: extra && extra.Capacitor },
    document,
    navigator: extra && extra.navigator ? extra.navigator : {},
    location: extra && extra.location ? extra.location : { origin: "https://raveheart.app" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console,
    qrcode: extra && extra.qrcode,
    Intl, Date, Math, String, Number, Boolean, Array, Object, encodeURIComponent, parseInt,
  };
  sandbox.window = Object.assign(sandbox.window, sandbox);
  sandbox.globalThis = sandbox.window;
  if (sandbox.window.Capacitor) sandbox.Capacitor = sandbox.window.Capacitor;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "public", "venue-zones.js"), "utf8"), sandbox);
  vm.runInContext(CREW, sandbox);
  const SC = sandbox.window.KandiShowCrew;
  const events = [
    { id: "eve-show", name: "Seth David", venue: "EVE SLC", address: "609 S State St, Salt Lake City, UT 84111", venueId: "eve-slc" },
    { id: "complex-show", name: "JSTJR", venue: "The Complex", address: "536 W 100 S, Salt Lake City, UT 84101", venueId: "the-complex" },
  ];
  const state = {
    events,
    overlay: { type: "venueMap", id: "eve-show" },
    drafts: {},
    showCrewV2: true,
    referral: extra && extra.referral !== undefined ? extra.referral : { code: "ABCD23", path: "/join/ABCD23" },
    crewInvite: extra && extra.crewInvite,
  };
  const toasts = [];
  const shares = [];
  SC.init({
    state,
    esc: (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])),
    personAvatar: () => "",
    api: extra && extra.api ? extra.api : async () => ({}),
    loadReferral: extra && extra.loadReferral,
    render() {},
    toast(msg, kind) { toasts.push({ msg, kind }); },
  });
  return { SC, state, sandbox, document, canvases, toasts, shares };
}

describe("Invite a friend from the Where are you? panel", () => {
  test("the spot panel has an Invite a friend button inside the card", () => {
    const { SC, state } = loadCrew();
    state.overlay = { type: "venueMap", id: "complex-show" };
    state.showCrew = {
      eventId: "complex-show",
      data: {
        event: state.events[1],
        venue: { id: "the-complex", name: "The Complex" },
        me: { note: "📍 Rail (Rockwell)", noteAt: new Date(Date.now() - 13 * 60000).toISOString(), audience: "all" },
        members: [], pins: [], pings: [], here: [],
      },
    };
    const html = SC.venueMapOverlayHtml(state.overlay);
    assert.match(html, /Where are you\?/);
    assert.match(html, /You're at/);
    assert.match(html, /Rail \(Rockwell\)/);
    assert.match(html, /13 min ago/);
    assert.match(html, /data-act="screw-invite-friend"/);
    assert.match(html, />Invite a friend</);
    const card = html.slice(html.indexOf("sp-card"), html.indexOf("sp-foot"));
    assert.match(card, /data-act="screw-invite-friend"/);
    assert.match(card, /data-act="screw-spot-who"/);
    assert.match(card, />Change who</);
    assert.doesNotMatch(html, /40\.7|111\.8|-111\.8/);
    assert.ok(typeof SC.inviteShareText === "function");
  });

  test("the invite sheet offers Send a link and a QR of the referral URL, with venue-only copy", async () => {
    const { SC, state } = loadCrew();
    await SC.handle("screw-invite-friend", { getAttribute: (k) => k === "data-id" ? "eve-show" : "" });
    assert.equal(state.crewInvite.venue, "EVE SLC");
    const html = SC.venueMapOverlayHtml(state.overlay);
    assert.match(html, /class="sheet sc-sheet sc-invite-sheet"/);
    assert.match(html, />Send a link</);
    assert.match(html, /data-act="screw-invite-share"/);
    assert.match(html, /id="crew-invite-qr"/);
    assert.match(html, /I'm at EVE SLC — join me on Raveheart/);
    assert.match(html, /doesn't share your exact location/);
    assert.doesNotMatch(html, /Rail \(Rockwell\)/);
    assert.doesNotMatch(html, /609 S State/);
    assert.doesNotMatch(html, /40\.760|lat|lng/);
    const text = SC.inviteShareText(state.crewInvite.venue);
    assert.equal(text, "I'm at EVE SLC — join me on Raveheart");
    assert.doesNotMatch(text, /Rail/);
    assert.doesNotMatch(text, /609/);
    const url = SC.inviteShareUrl(state.referral, "https://raveheart.app");
    assert.equal(url, "https://raveheart.app/join/ABCD23");
  });

  test("inviteVenueName uses the venue only, never a zone, address, or coordinates", () => {
    const { SC } = loadCrew();
    assert.equal(SC.inviteVenueName({ venue: { name: "EVE SLC", lat: 40.75, lng: -111.88 } }, { venue: "EVE SLC", address: "609 S State St" }), "EVE SLC");
    assert.equal(SC.inviteVenueName({}, { venue: "The Complex" }), "The Complex");
    assert.equal(SC.inviteVenueName({}, { name: "Seth David", address: "1 Main" }), "");
    const text = SC.inviteShareText("");
    assert.equal(text, "Join me on Raveheart");
    assert.doesNotMatch(text, /I'm at/);
  });

  test("Send a link uses Capacitor Share, then navigator.share, then copy", async () => {
    const capCalls = [];
    const { SC, state } = loadCrew({
      Capacitor: { Plugins: { Share: { async share(payload) { capCalls.push(payload); } } } },
    });
    state.crewInvite = { eventId: "eve-show", venue: "EVE SLC" };
    const used = await SC.shareInvite("EVE SLC");
    assert.equal(used, "capacitor");
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].url, "https://raveheart.app/join/ABCD23");
    assert.equal(capCalls[0].text, "I'm at EVE SLC — join me on Raveheart");
    assert.doesNotMatch(JSON.stringify(capCalls[0]), /Rail|609|lat|lng|40\./);

    const webCalls = [];
    const copyCalls = [];
    const web = loadCrew({
      Capacitor: undefined,
      navigator: {
        share: async (payload) => { webCalls.push(payload); },
        clipboard: { writeText: async (t) => { copyCalls.push(t); } },
      },
    });
    const usedWeb = await web.SC.shareInvite("Sky SLC");
    assert.equal(usedWeb, "web");
    assert.equal(webCalls[0].url, "https://raveheart.app/join/ABCD23");
    assert.equal(webCalls[0].text, "I'm at Sky SLC — join me on Raveheart");

    const copy = loadCrew({
      Capacitor: undefined,
      navigator: {
        clipboard: { writeText: async (t) => { copyCalls.push(t); } },
      },
    });
    const usedCopy = await copy.SC.shareInvite("Soundwell");
    assert.equal(usedCopy, "copy");
    assert.equal(copyCalls[0], "https://raveheart.app/join/ABCD23");
    assert.equal(copy.toasts[0].msg, "Invite link copied");
    assert.doesNotMatch(copyCalls[0], /Soundwell|lat/);
  });

  test("scanning a join link while signed in sends a friend request, not a referral claim", () => {
    assert.match(APP, /api\("\/api\/friends\/request", \{ method: "POST", body: \{ code \} \}/);
    assert.doesNotMatch(APP, /Invite codes are for new accounts/);
    assert.match(FR, /req\.body\.code \|\| req\.body\.referralCode/);
    assert.match(FR, /That's your invite link/);
    assert.doesNotMatch(FR, /attributeSignup|grantRewards|maybeQualifyReferral/);
  });
});
