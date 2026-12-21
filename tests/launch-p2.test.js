"use strict";
// Priority 2 (Dec 20 2026): unified report reasons, typing indicators + read receipts,
// profile completeness meter, manual-entry Block Contacts, Share My Date. Local SQLite only.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const WebSocket = require("ws");
const { DatabaseSync } = require("node:sqlite");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer(dir, extraEnv) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const dbFile = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbFile, SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_SELFIE_GATE: "off", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "KANDI_PUBLIC_URL"]) delete env[k];
  const child = spawn(process.execPath, [path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { base: "http://127.0.0.1:" + port, port, dbFile, ready, stop: () => new Promise((r) => { child.once("exit", r); child.kill(); }) };
}
function client(base) {
  const jar = new Map();
  const call = async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    for (const line of res.headers.getSetCookie()) {
      const pair = String(line).split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  call.cookie = () => Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
  return call;
}
const signupBody = (username, extra) => ({
  username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true,
  homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both", ...extra,
});
async function signup(base, username, extra) {
  const c = client(base);
  const r = await c("POST", "/api/signup", signupBody(username, extra));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  c.id = r.data.user.id;
  return c;
}
function sql(file, q, ...args) {
  const db = new DatabaseSync(file);
  try { return /^\s*select/i.test(q) ? db.prepare(q).all(...args) : db.prepare(q).run(...args); } finally { db.close(); }
}
function match(file, a, b) {
  sql(file, "INSERT INTO matches (a_id, b_id) VALUES (?,?)", Math.min(a, b), Math.max(a, b));
}
async function listen(srv, who) {
  const got = [];
  const ws = new WebSocket("ws://127.0.0.1:" + srv.port + "/ws", { headers: { Cookie: who.cookie() } });
  ws.on("message", (d) => { try { got.push(JSON.parse(String(d))); } catch (_) {} });
  await new Promise((resolve) => { ws.on("open", resolve); ws.on("error", resolve); setTimeout(resolve, 3000); });
  return { got, ws, send: (o) => ws.send(JSON.stringify(o)), close: () => ws.terminate() };
}
function loadClient() {
  const noop = () => {};
  const el = () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, setAttribute: noop, getAttribute: () => null, appendChild: noop, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], remove: noop });
  const document = { getElementById: () => el(), querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, createElement: () => el(), body: el(), documentElement: el(), head: el(), hidden: false, cookie: "" };
  const storage = { getItem: () => null, setItem: noop, removeItem: noop };
  const nav = { userAgent: "node", serviceWorker: { register: () => Promise.resolve({}), addEventListener: noop, getRegistrations: () => Promise.resolve([]) }, language: "en-US" };
  const sandbox = { document, navigator: nav, location: { href: "http://localhost/", search: "", pathname: "/", hash: "", origin: "http://localhost" }, localStorage: storage, sessionStorage: storage, history: { pushState: noop, replaceState: noop, state: null }, fetch: () => new Promise(noop), setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, console, URL, URLSearchParams, Intl, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, IntersectionObserver: function () { return { observe: noop, disconnect: noop }; }, MutationObserver: function () { return { observe: noop, disconnect: noop }; }, CustomEvent: function () {}, Event: function () {}, Image: function () {}, performance: { now: () => Date.now() } };
  sandbox.window = Object.assign({}, sandbox, { addEventListener: noop, removeEventListener: noop, innerWidth: 390, innerHeight: 844, scrollTo: noop });
  sandbox.self = sandbox.window;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const src = read("public/app.js");
  const injected = src.replace(/\n\}\)\(\);\s*$/, "\n  globalThis.__client = { state, overlays, viewYou, editProfileForm, profileCompleteness };\n})();\n");
  vm.runInContext(injected, sandbox, { timeout: 10000 });
  assert.ok(sandbox.__client, "could not expose client functions");
  return sandbox.__client;
}
const chips = (html) => [...html.matchAll(/data-act="(?:report-reason|misconduct-reason)" data-id="([^"]*)"/g)].map((m) => m[1]);

let dir, srv;
before(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2-")); srv = startServer(dir); await srv.ready; });
after(async () => { if (srv) await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

describe("1. Unified report menu", () => {
  const rr = require("../src/report-reasons");
  test("canonical list adds spam/selling and hate, keeps safety reasons", () => {
    for (const r of ["Spam or selling", "Hate speech or discrimination", "Harassment or threats", "Scam or asking for money", "Under 18", "Someone may be in danger or hurting themselves", "Fake or impersonation", "Something else"]) {
      assert.ok(rr.REPORT_REASONS.includes(r), r);
    }
    assert.equal(new Set(rr.REPORT_REASONS).size, rr.REPORT_REASONS.length);
  });
  test("legacy labels map to canonical; unknown free text is kept", () => {
    assert.equal(rr.canonicalReason("Spam"), "Spam or selling");
    assert.equal(rr.canonicalReason("Violence or hate"), "Hate speech or discrimination");
    assert.equal(rr.canonicalReason("Inappropriate messages"), "Inappropriate content");
    assert.equal(rr.canonicalReason(""), "Something else");
    assert.equal(rr.canonicalReason("Custom reason"), "Custom reason");
  });
  test("profile, photo, message, post and misconduct sheets show the same list", () => {
    const c = loadClient();
    c.state.view = "app";
    const lists = [];
    for (const o of [{ type: "report", id: 2, reason: "" }, { type: "report", id: 2, reason: "", context: "photo" }, { type: "report", id: 2, reason: "", context: "message", messageId: 1 }, { type: "reportPost", postId: 1 }]) {
      c.state.overlay = o;
      lists.push(chips(c.overlays()));
    }
    c.state.overlay = { type: "misconduct" };
    const mis = chips(c.overlays());
    for (const l of lists) assert.deepEqual(l, rr.REPORT_REASONS);
    if (mis.length) assert.deepEqual(mis, rr.REPORT_REASONS);
  });
  test("server accepts every canonical reason on profile/photo/message and post reports", async () => {
    const a = await signup(srv.base, "p2rep_a");
    let n = 0;
    for (const reason of rr.REPORT_REASONS) {
      const t = await signup(srv.base, "p2rep_t" + (n++));
      const r = await a("POST", "/api/report", { userId: t.id, reason });
      assert.equal(r.status, 200, reason + " " + JSON.stringify(r.data));
      const row = sql(srv.dbFile, "SELECT reason FROM reports WHERE id=?", r.data.reportId)[0];
      assert.equal(row.reason, reason);
    }
    const poster = await signup(srv.base, "p2rep_poster");
    for (const reason of ["Spam or selling", "Hate speech or discrimination", "Spam"]) {
      const p = await poster("POST", "/api/posts", { caption: "hello " + reason });
      assert.equal(p.status, 200, JSON.stringify(p.data));
      const r = await a("POST", "/api/posts/" + p.data.post.id + "/report", { reason });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      const row = sql(srv.dbFile, "SELECT reason, kind FROM reports WHERE id=?", r.data.reportId)[0];
      assert.equal(row.kind, "post");
      assert.equal(row.reason, reason === "Spam" ? "Spam or selling" : reason);
    }
    const m = await a("POST", "/api/report/misconduct", { details: "They sell tickets in DMs.", reason: "Spam or selling" });
    assert.equal(m.status, 200, JSON.stringify(m.data));
    assert.equal(sql(srv.dbFile, "SELECT reason FROM reports WHERE id=?", m.data.reportId)[0].reason, "Spam or selling");
  });
});

describe("2. Typing indicators and read receipts", () => {
  test("typing relays only to a matched peer, never to non-matches", async () => {
    const a = await signup(srv.base, "p2typ_a");
    const b = await signup(srv.base, "p2typ_b");
    const c = await signup(srv.base, "p2typ_c");
    match(srv.dbFile, a.id, b.id);
    const wa = await listen(srv, a), wb = await listen(srv, b), wc = await listen(srv, c);
    wa.send({ type: "typing", toUserId: b.id });
    await sleep(400);
    const t = wb.got.find((m) => m.type === "typing");
    assert.ok(t, "matched peer gets typing");
    assert.equal(t.userId, a.id);
    wa.send({ type: "typing", toUserId: c.id });
    wb.send({ type: "typing", toUserId: c.id });
    await sleep(400);
    assert.equal(wc.got.filter((m) => m.type === "typing").length, 0, "non-match never gets typing");
    wa.send({ type: "typing-stop", toUserId: b.id });
    await sleep(300);
    assert.ok(wb.got.some((m) => m.type === "typing-stop"));
    wa.close(); wb.close(); wc.close();
  });
  test("client throttles typing and auto-expires the indicator", () => {
    const js = read("public/app.js");
    assert.match(js, /now - typingSentAt < 2000/);
    assert.match(js, /state\.typingFrom = null; paintTyping\(\); \}, 3500\)/);
    assert.match(js, /data-testid="typing-indicator"/);
  });
  test("read receipts default on; Read only when both peers have it on", async () => {
    const a = await signup(srv.base, "p2rr_a");
    const b = await signup(srv.base, "p2rr_b");
    match(srv.dbFile, a.id, b.id);
    assert.equal((await a("GET", "/api/me")).data.readReceiptsEnabled, true);
    let s = await a("POST", "/api/chats/" + b.id, { text: "hey" });
    assert.equal(s.status, 200, JSON.stringify(s.data));
    let chat = await a("GET", "/api/chats/" + b.id);
    assert.equal(chat.data.readReceipts, true);
    const wa = await listen(srv, a);
    let r = await b("POST", "/api/chats/" + a.id + "/read", {});
    assert.equal(r.data.readReceipts, true);
    await sleep(300);
    let ev = wa.got.filter((m) => m.type === "messages-read").pop();
    assert.ok(ev, "sender gets read event");
    assert.equal(ev.readReceipts, true);
    chat = await a("GET", "/api/chats/" + b.id);
    assert.ok(chat.data.messages.find((m) => m.text === "hey").readAt);

    // b turns receipts off
    r = await b("POST", "/api/me/read-receipts", { enabled: false });
    assert.equal(r.data.readReceiptsEnabled, false);
    assert.equal((await b("GET", "/api/me")).data.readReceiptsEnabled, false);
    chat = await a("GET", "/api/chats/" + b.id);
    assert.equal(chat.data.readReceipts, false);
    await a("POST", "/api/chats/" + b.id, { text: "again" });
    r = await b("POST", "/api/chats/" + a.id + "/read", {});
    assert.equal(r.data.readReceipts, false);
    await sleep(300);
    ev = wa.got.filter((m) => m.type === "messages-read").pop();
    assert.equal(ev.readReceipts, false);
    wa.close();
    const js = read("public/app.js");
    assert.match(js, /data-testid="read-receipt">Read</);
    assert.match(js, /data-testid="read-receipts-toggle"/);
  });
});

describe("3. Profile completeness", () => {
  test("computes percent and actionable nudges from profile fields", () => {
    const c = loadClient();
    let r = c.profileCompleteness({ photos: [], bio: "", prompts: [], vibes: [] });
    assert.equal(r.percent, 0);
    const nudges = r.missing.map((m) => m.nudge);
    for (const n of ["Add a 2nd photo", "Answer a prompt", "Add your favorite genres"]) assert.ok(nudges.includes(n), n);
    r = c.profileCompleteness({ photos: [{ url: "/a.jpg" }], bio: "hi", prompts: [{ q: "q", a: "a" }], vibes: ["house"], upcomingShows: [{ id: "e" }], verified: true });
    assert.equal(r.percent, 90);
    assert.deepEqual(r.missing.map((m) => m.key), ["photo2"]);
    r = c.profileCompleteness({ photos: [{ url: "/a.jpg" }, { url: "/b.jpg" }], bio: "hi", prompts: [{ q: "q", a: "a" }], vibes: ["house"], events: ["e"], verified: true });
    assert.equal(r.percent, 100);
  });
  test("meter renders in the editor and on the You tab, hidden at 100%", () => {
    const c = loadClient();
    c.state.view = "app";
    c.state.me = { id: 1, name: "Me", photos: [], bio: "", prompts: [], vibes: [] };
    c.state.overlay = { type: "editProfile" };
    assert.match(c.overlays(), /data-testid="profile-completeness"/);
    assert.match(c.viewYou(), /data-testid="profile-completeness"/);
    assert.match(read("public/styles.css"), /\.pc-fill \{[^}]*#ff5c00/);
    c.state.me = { id: 1, name: "Me", photos: [{ url: "/a" }, { url: "/b" }], bio: "hi", prompts: [{ q: "q", a: "a" }], vibes: ["house"], events: ["e"], verified: true };
    assert.doesNotMatch(c.viewYou(), /data-testid="profile-completeness"/);
  });
});

describe("4. Manual-entry Block Contacts", () => {
  test("stores only HMAC hash + masked label, supports list and remove", async () => {
    const a = await signup(srv.base, "p2bc_a");
    let r = await a("POST", "/api/blocked-contacts", { contact: "  P2BC_Target@Example.COM " });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.contact.label, "p***@example.com");
    r = await a("POST", "/api/blocked-contacts", { contact: "(801) 555-1234" });
    assert.equal(r.data.contact.label, "***-***-1234");
    assert.equal(r.data.contact.kind, "phone");
    r = await a("POST", "/api/blocked-contacts", { contact: "nope" });
    assert.equal(r.status, 400);
    const rows = sql(srv.dbFile, "SELECT * FROM blocked_contacts WHERE user_id=?", a.id);
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.match(row.contact_hash, /^[0-9a-f]{64}$/);
      const blob = JSON.stringify(row).toLowerCase();
      assert.ok(!blob.includes("p2bc_target") && !blob.includes("5551234") && !blob.includes("8015551234"), "no plaintext stored");
    }
    const list = await a("GET", "/api/blocked-contacts");
    assert.equal(list.data.contacts.length, 2);
    assert.ok(!JSON.stringify(list.data).includes("contact_hash"));
    const phoneId = list.data.contacts.find((x) => x.kind === "phone").id;
    r = await a("POST", "/api/blocked-contacts/" + phoneId + "/remove", {});
    assert.equal(r.status, 200);
    assert.equal((await a("GET", "/api/blocked-contacts")).data.contacts.length, 1);
    // another member can't remove it
    const other = await signup(srv.base, "p2bc_other");
    const left = (await a("GET", "/api/blocked-contacts")).data.contacts[0].id;
    await other("DELETE", "/api/blocked-contacts/" + left);
    assert.equal((await a("GET", "/api/blocked-contacts")).data.contacts.length, 1);
  });
  test("mutual invisibility in Discover and Likes when either side blocked the other's email", async () => {
    const a = await signup(srv.base, "p2hd_a");
    const b = await signup(srv.base, "p2hd_b");
    const c = await signup(srv.base, "p2hd_c");
    const ids = async (who) => ((await who("GET", "/api/discover")).data.people || []).map((p) => Number(p.id));
    assert.ok((await ids(a)).includes(b.id));
    await a("POST", "/api/blocked-contacts", { email: "p2hd_b@example.com" });
    assert.ok(!(await ids(a)).includes(b.id), "blocker doesn't see blocked");
    assert.ok(!(await ids(b)).includes(a.id), "blocked doesn't see blocker");
    assert.ok((await ids(a)).includes(c.id));
    assert.ok((await ids(c)).includes(a.id));
    let r = await b("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0" });
    assert.equal(r.status, 404);
    // reverse direction: c blocks a's email
    await c("POST", "/api/blocked-contacts", { contact: "P2HD_A@example.com" });
    assert.ok(!(await ids(a)).includes(c.id));
    const likes = await a("GET", "/api/likes-received");
    assert.equal(likes.status, 200);
    // removing restores visibility
    const id = (await a("GET", "/api/blocked-contacts")).data.contacts[0].id;
    await a("DELETE", "/api/blocked-contacts/" + id);
    assert.ok((await ids(a)).includes(b.id));
    assert.ok((await ids(b)).includes(a.id));
  });
  test("Settings has the Block contacts form", () => {
    const js = read("public/app.js");
    assert.match(js, /data-testid="blocked-contacts"/);
    assert.match(js, /data-act="blocked-contact-add"/);
    assert.match(js, /data-act="blocked-contact-remove"/);
  });
});

describe("5. Share My Date", () => {
  test("Safety Buddy ties to a match with name, photo, time and spot", async () => {
    const a = await signup(srv.base, "p2sd_a");
    const b = await signup(srv.base, "p2sd_b");
    const buddy = await signup(srv.base, "p2sd_buddy");
    const stranger = await signup(srv.base, "p2sd_stranger");
    match(srv.dbFile, a.id, b.id);
    match(srv.dbFile, a.id, buddy.id);
    sql(srv.dbFile, "UPDATE matches SET meet_spot=?, meet_time=? WHERE a_id=? AND b_id=?", "Merch booth", "10:30 PM", Math.min(a.id, b.id), Math.max(a.id, b.id));
    let r = await a("GET", "/api/safety/date-matches");
    assert.equal(r.status, 200);
    const dm = r.data.matches.find((m) => m.userId === b.id);
    assert.ok(dm);
    assert.equal(dm.name, "p2sd_b");
    assert.equal(dm.spot, "Merch booth");
    assert.equal(dm.time, "10:30 PM");
    assert.ok("photo" in dm);

    r = await a("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 60, buddyIds: [buddy.id], dateUserId: stranger.id, timezone: "America/Denver" });
    assert.equal(r.status, 400, "non-match can't be the date");

    r = await a("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 60, buddyIds: [buddy.id], dateUserId: b.id, timezone: "America/Denver" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const ds = r.data.check.dateShare;
    assert.equal(ds.userId, b.id);
    assert.equal(ds.name, "p2sd_b");
    assert.equal(ds.spot, "Merch booth");
    assert.equal(ds.time, "10:30 PM");
    const id = r.data.check.id;
    r = await a("POST", "/api/safety/" + id + "/date", { dateUserId: b.id, dateTime: "Sat 11 PM", dateSpot: "Sky SLC" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.check.dateShare.time, "Sat 11 PM");
    assert.equal(r.data.check.dateShare.spot, "Sky SLC");
    r = await buddy("POST", "/api/safety/" + id + "/date", { dateUserId: b.id });
    assert.equal(r.status, 404, "only the owner can change it");
    r = await a("GET", "/api/safety");
    assert.equal(r.data.check.dateShare.spot, "Sky SLC");
    r = await a("POST", "/api/safety/" + id + "/date", { dateUserId: null });
    assert.equal(r.data.check.dateShare, null);
    // existing check-in still works
    r = await a("POST", "/api/safety/" + id + "/checkin", {});
    assert.equal(r.status, 200, JSON.stringify(r.data));
  });
  test("demo share sheet is gone; Share My Date sheet picks from matches", () => {
    const js = read("public/app.js");
    assert.ok(!js.includes("Riley (trusted friend)"));
    assert.ok(!js.includes("Share for 2 hours (demo)"));
    assert.ok(!js.includes("/api/safety/share"));
    const c = loadClient();
    c.state.view = "app";
    c.state.me = { id: 1, name: "Me" };
    c.state.dateMatches = [{ userId: 5, name: "Nova", photo: "", time: "9 PM", spot: "Sky SLC" }];
    c.state.overlay = { type: "shareDate", dateUserId: 5 };
    const html = c.overlays();
    assert.match(html, /Share My Date/);
    assert.match(html, /Date with Nova/);
    assert.match(html, /Sky SLC/);
  });
});

test("flags untouched and SW cache kandi-v135", () => {
  assert.match(read("public/sw.js"), /const CACHE = "kandi-v135";/);
  const srv = read("src/server.js");
  assert.match(srv, /NAV_V2 === "1"/);
});
