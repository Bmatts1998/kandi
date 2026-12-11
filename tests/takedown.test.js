"use strict";

// TAKE IT DOWN Act: public request form, immediate hide, duplicate (hash) matching,
// 48-hour clock log, 24h/40h admin alerts, uploader suspension, removal with an
// admin-only private evidence copy, dismissal restores, rate limit, and access control.
// Local sqlite only; no production data.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");
const { DatabaseSync } = require("node:sqlite");
const takedownLib = require("../src/takedown");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-td-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL", "MEDIA_SCAN_PROVIDER", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "S3_BUCKET", "OBJECT_STORE_BUCKET"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base, sqlite, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base, ip) {
  const jar = new Map();
  async function raw(method, url, { json, form } = {}) {
    const headers = {};
    if (json) headers["Content-Type"] = "application/json";
    if (ip) headers["X-Forwarded-For"] = ip;
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: json ? JSON.stringify(json) : form, redirect: "manual" });
    const sc = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const line of sc) { const pair = String(line || "").split(";")[0]; const i = pair.indexOf("="); if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    return res;
  }
  async function call(method, url, body) {
    const res = await raw(method, url, { json: body });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  call.raw = raw;
  return call;
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

// A distinct demo image per seed (random blocks), never a real photo.
async function demoImage(seed, size = 480) {
  const cells = 4;
  const px = Buffer.alloc(cells * cells * 3);
  let x = seed * 9301 + 49297;
  for (let i = 0; i < px.length; i++) { x = (x * 9301 + 49297) % 233280; px[i] = Math.floor((x / 233280) * 255); }
  return sharp(px, { raw: { width: cells, height: cells, channels: 3 } }).resize(size, size, { kernel: "cubic" }).blur(8).jpeg({ quality: 90 }).toBuffer();
}

async function uploadPhoto(u, buf) {
  const fd = new FormData();
  fd.append("photo", new Blob([buf], { type: "image/jpeg" }), "p.jpg");
  const res = await u.c.raw("POST", "/api/me/photo", { form: fd });
  const data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  const list = data.user.photos || [];
  return list[list.length - 1].url;
}

function takedownForm(fields, shot) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (shot) fd.append("screenshot", new Blob([shot], { type: "image/jpeg" }), "s.jpg");
  return fd;
}
const GOOD = { fullName: "Jamie Doe", email: "jamie@example.com", statement: "This is an intimate image of me that was shared without my consent.", attest: "1" };

async function submit(base, ip, fields, shot) {
  const anon = client(base, ip);
  const res = await anon.raw("POST", "/api/takedown", { form: takedownForm(fields, shot) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function q(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}

const status = async (c, url) => (await c.raw("GET", url)).status;

describe("unit: hashing and references", () => {
  test("dHash survives re-encoding; SHA-256 does not; hamming works", async () => {
    const a = await demoImage(7);
    const b = await sharp(a).resize(300, 300).jpeg({ quality: 60 }).toBuffer();
    const c = await demoImage(8);
    const [ha, hb, hc] = await Promise.all([takedownLib.dhashHex(a), takedownLib.dhashHex(b), takedownLib.dhashHex(c)]);
    assert.ok(takedownLib.hamming(ha, hb) <= takedownLib.DHASH_MAX_DISTANCE, "re-encoded copy is near-identical");
    assert.ok(takedownLib.hamming(ha, hc) > takedownLib.DHASH_MAX_DISTANCE, "different image is not");
    assert.notEqual(takedownLib.sha256Hex(a), takedownLib.sha256Hex(b));
  });
  test("parseReference understands links and IDs", () => {
    assert.deepEqual(takedownLib.parseReference("https://raveheart.app/uploads/123-abc.jpg"), { kind: "photo", id: "123-abc.jpg" });
    assert.deepEqual(takedownLib.parseReference("message:42"), { kind: "message", id: "42" });
    assert.deepEqual(takedownLib.parseReference("post 9"), { kind: "post", id: "9" });
    assert.deepEqual(takedownLib.parseReference("raveheart.app/u/Sally_1"), { kind: "profile", id: "sally_1" });
    assert.deepEqual(takedownLib.parseReference("profile:11"), { kind: "userid", id: "11" });
    assert.equal(takedownLib.DEADLINE_HOURS, 48);
    assert.equal(takedownLib.DEFAULT_RETENTION_DAYS, 365);
  });
});

describe("TAKE IT DOWN request flow", () => {
  let srv, admin, alice, bob, carol, alicePhoto, bobCopy, carolOther, msgId;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "console", KANDI_ADMINS: "tdadmin", TAKEDOWN_SWEEP_MS: "1500", TAKEDOWN_BACKFILL_DELAY_MS: "3000" });
    await srv.ready;
    admin = await signup(srv.base, "tdadmin");
    alice = await signup(srv.base, "tdalice");
    bob = await signup(srv.base, "tdbob");
    carol = await signup(srv.base, "tdcarol");
    const img = await demoImage(1);
    alicePhoto = await uploadPhoto(alice, img);
    bobCopy = await uploadPhoto(bob, img); // the same image re-posted by someone else
    carolOther = await uploadPhoto(carol, await demoImage(2));
    // alice and bob match; alice sends the same image in chat
    await alice.c("POST", "/api/like", { userId: bob.id, type: "photo", targetId: "0", mode: "friends" });
    await bob.c("POST", "/api/like", { userId: alice.id, type: "photo", targetId: "0", mode: "friends" });
    const fd = new FormData();
    fd.append("type", "photo");
    fd.append("media", new Blob([img], { type: "image/jpeg" }), "c.jpg");
    const r = await alice.c.raw("POST", "/api/chats/" + bob.id, { form: fd });
    const d = await r.json();
    assert.equal(r.status, 200, JSON.stringify(d));
    msgId = d.message.id;
  });
  after(() => srv && srv.stop());

  test("existing images without a hash are backfilled", async () => {
    q(srv.sqlite, "UPDATE photo_files SET sha256=NULL, dhash=NULL WHERE id=?", carolOther.split("/").pop());
    let row;
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 500));
      row = q(srv.sqlite, "SELECT sha256, dhash FROM photo_files WHERE id=?", carolOther.split("/").pop())[0];
      if (row.sha256) break;
    }
    assert.match(row.sha256 || "", /^[0-9a-f]{64}$/);
    assert.match(row.dhash || "", /^[0-9a-f]{16}$/);
  });

  test("public form validates signature, attestation, statement, email and location", async () => {
    const ip = "10.0.0.1";
    assert.equal((await submit(srv.base, ip, { ...GOOD, fullName: "Jamie", reference: alicePhoto })).data.field, "fullName");
    assert.equal((await submit(srv.base, ip, { ...GOOD, attest: "", reference: alicePhoto })).data.field, "attest");
    assert.equal((await submit(srv.base, ip, { ...GOOD, statement: "no", reference: alicePhoto })).data.field, "statement");
    assert.equal((await submit(srv.base, ip, { ...GOOD, email: "nope", reference: alicePhoto })).data.field, "email");
    assert.equal((await submit(srv.base, ip, { ...GOOD })).data.field, "reference");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_requests")[0].c, 0);
  });

  test("a request hides the image immediately, catches the duplicate copies, logs the 48h clock, suspends the uploader", async () => {
    // before: bob and carol can see alice's photo and bob's copy
    assert.equal(await status(carol.c, alicePhoto), 200);
    assert.equal(await status(carol.c, bobCopy), 200);
    const t0 = Date.now();
    const r = await submit(srv.base, "10.0.0.2", { ...GOOD, reference: "https://raveheart.app" + alicePhoto });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const id = r.data.requestId;
    // hidden right away, for everyone but admins (the uploader too)
    assert.equal(await status(carol.c, alicePhoto), 404, "reported photo hidden");
    assert.equal(await status(client(srv.base), alicePhoto), 404, "hidden from logged-out viewers");
    assert.equal(await status(carol.c, bobCopy), 404, "identical copy on another profile hidden");
    assert.equal(await status(admin.c, alicePhoto), 200, "admin can still review it");
    // the chat copy is hidden in bob's chat
    const mrow = q(srv.sqlite, "SELECT takedown_at, media_id FROM messages WHERE id=?", msgId)[0];
    assert.ok(mrow.takedown_at, "chat message carrying the copy is hidden");
    assert.equal(await status(bob.c, "/api/chats/media/" + mrow.media_id), 404, "chat image copy refused to the recipient");
    // clock logged
    const row = q(srv.sqlite, "SELECT * FROM takedown_requests WHERE id=?", id)[0];
    assert.equal(Date.parse(row.deadline_at) - Date.parse(row.received_at), 48 * 3600 * 1000);
    assert.ok(Date.parse(row.received_at) >= t0 - 1000 && row.hidden_at, "received and hidden times logged");
    assert.ok(Date.parse(row.hidden_at) - Date.parse(row.received_at) < 5000, "hidden within seconds of receipt");
    const targets = q(srv.sqlite, "SELECT * FROM takedown_targets WHERE request_id=?", id);
    const by = targets.map((t) => t.source + ":" + t.matched_by).sort();
    assert.deepEqual(by, ["chat:sha256", "photo:reported", "photo:sha256"], JSON.stringify(targets));
    const events = q(srv.sqlite, "SELECT event FROM takedown_events WHERE request_id=?", id).map((e) => e.event);
    for (const e of ["received", "hidden", "copy_hidden", "uploader_suspended"]) assert.ok(events.includes(e), e + " logged: " + events);
    // uploader suspended, neutral message with no reporter info
    const login = await client(srv.base)("POST", "/api/login", { username: "tdalice", password: "test-pass-123" });
    assert.equal(login.status, 403);
    assert.match(login.data.error, /suspended while our safety team reviews/);
    assert.ok(!/Jamie|jamie@example/.test(JSON.stringify(login.data)));
    // carol's unrelated photo untouched
    assert.equal(await status(bob.c, carolOther), 200);
    // reporter confirmation email (console provider)
    await new Promise((res) => setTimeout(res, 500));
    assert.match(srv.log(), /to=jamie@example\.com subject="We received your request/);
  });

  test("admin queue and evidence are admin-only", async () => {
    assert.equal((await bob.c("GET", "/api/admin/takedowns")).status, 404);
    assert.equal((await client(srv.base)("GET", "/api/admin/takedowns")).status, 401);
    const list = await admin.c("GET", "/api/admin/takedowns");
    assert.equal(list.status, 200);
    assert.equal(list.data.open, 1);
    const r = list.data.requests[0];
    assert.ok(r.msLeft > 47 * 3600 * 1000 && r.msLeft <= 48 * 3600 * 1000, "countdown");
    assert.equal(r.reporter.email, "jamie@example.com");
  });

  test("24-hour and 40-hour admin alerts fire", async () => {
    const back = new Date(Date.now() - 41 * 3600 * 1000).toISOString();
    q(srv.sqlite, "UPDATE takedown_requests SET received_at=? WHERE status='open'", back);
    let events = [];
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 500));
      events = q(srv.sqlite, "SELECT event FROM takedown_events").map((e) => e.event);
      if (events.includes("alert_40h")) break;
    }
    assert.ok(events.includes("alert_24h") && events.includes("alert_40h"), events.join(","));
    assert.match(srv.log(), /intimate image takedown #\d+ 24 hours old/);
  });

  test("removal keeps an admin-only evidence copy, removes every copy, logs the time, emails the reporter", async () => {
    const id = q(srv.sqlite, "SELECT id FROM takedown_requests WHERE status='open'")[0].id;
    assert.equal((await bob.c("POST", "/api/admin/takedowns/" + id, { action: "remove" })).status, 404);
    const r = await admin.c("POST", "/api/admin/takedowns/" + id, { action: "remove" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.request.status, "removed");
    assert.ok(r.data.request.removedAt);
    const ev = r.data.request.evidence.filter((e) => e.kind === "removed");
    assert.equal(ev.length, 3);
    const url = ev.find((e) => e.source === "photo").url;
    // admin can read it; nobody else can
    const ok = await admin.c.raw("GET", url);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("cache-control") || "", /no-store/);
    assert.ok((await ok.arrayBuffer()).byteLength > 1000);
    assert.equal(await status(bob.c, url), 404, "member refused");
    assert.equal(await status(client(srv.base), url), 401, "logged-out refused");
    // originals are gone everywhere
    assert.equal(await status(admin.c, alicePhoto), 404);
    assert.equal(await status(admin.c, bobCopy), 404);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM messages WHERE id=?", msgId)[0].c, 0);
    const bobMe = await bob.c("GET", "/api/me");
    assert.ok(!JSON.stringify(bobMe.data.user.photos || []).includes(bobCopy.split("/").pop()));
    // evidence table is not reachable through member media routes
    const fid = ev[0].fileId;
    assert.equal(await status(bob.c, "/uploads/" + fid), 404);
    assert.equal(await status(bob.c, "/api/chats/media/" + fid), 404);
    await new Promise((res) => setTimeout(res, 300));
    assert.match(srv.log(), /to=jamie@example\.com subject="Your request #\d+ is complete/);
  });

  test("a screenshot alone finds a copy; dismissing restores it and lifts the suspension", async () => {
    const dave = await signup(srv.base, "tddave");
    const img = await demoImage(3);
    const davePhoto = await uploadPhoto(dave, img);
    const shot = await sharp(img).resize(360, 360).jpeg({ quality: 70 }).toBuffer(); // re-encoded screenshot
    const r = await submit(srv.base, "10.0.0.3", { ...GOOD, email: "sam@example.com", fullName: "Sam Lee" }, shot);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(await status(bob.c, davePhoto), 404, "found by screenshot hash and hidden");
    const t = q(srv.sqlite, "SELECT matched_by FROM takedown_targets WHERE request_id=?", r.data.requestId);
    assert.deepEqual(t.map((x) => x.matched_by), ["screenshot-dhash"]);
    const d = await admin.c("POST", "/api/admin/takedowns/" + r.data.requestId, { action: "dismiss", note: "Not an intimate image." });
    assert.equal(d.status, 200);
    assert.equal(await status(bob.c, davePhoto), 200, "restored");
    const login = await client(srv.base)("POST", "/api/login", { username: "tddave", password: "test-pass-123" });
    assert.equal(login.status, 200, "suspension lifted");
  });

  test("public endpoint is rate limited per connection", async () => {
    const ip = "10.0.0.9";
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await submit(srv.base, ip, { ...GOOD, email: "r" + i + "@example.com", reference: "@nobody_here" })).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
    // honeypot: silently ignored
    const before = q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_requests")[0].c;
    await submit(srv.base, "10.0.0.10", { ...GOOD, reference: "@x_y_z", website: "spam" });
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_requests")[0].c, before);
  });

  test("nothing found means nobody is suspended; the request is still logged and queued", async () => {
    const erin = await signup(srv.base, "tderin");
    const r = await submit(srv.base, "10.0.0.20", { ...GOOD, email: "erinrep@example.com", reference: "@tderin" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const row = q(srv.sqlite, "SELECT * FROM takedown_requests WHERE id=?", r.data.requestId)[0];
    assert.equal(row.status, "open");
    assert.equal(Number(row.uploader_id), Number(erin.id), "poster recorded for admins");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_targets WHERE request_id=?", row.id)[0].c, 0);
    const events = q(srv.sqlite, "SELECT event FROM takedown_events WHERE request_id=?", row.id).map((e) => e.event);
    assert.ok(events.includes("received"));
    assert.ok(!events.includes("uploader_suspended"), events.join(","));
    const login = await client(srv.base)("POST", "/api/login", { username: "tderin", password: "test-pass-123" });
    assert.equal(login.status, 200, "not suspended");
    const list = await admin.c("GET", "/api/admin/takedowns");
    const item = list.data.requests.find((x) => x.id === Number(row.id));
    assert.ok(item && item.uploader && item.uploader.suspended === false, "admin sees not suspended");
    // close it so the auto-removal test below works on its own request
    const d = await admin.c("POST", "/api/admin/takedowns/" + row.id, { action: "dismiss" });
    assert.equal(d.status, 200);
  });

  test("admin removal sets keep-until 1 year after closing; police hold extends it", async () => {
    const frank = await signup(srv.base, "tdfrank");
    const fPhoto = await uploadPhoto(frank, await demoImage(5));
    const r = await submit(srv.base, "10.0.0.21", { ...GOOD, email: "frankrep@example.com", reference: fPhoto });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(q(srv.sqlite, "SELECT retain_until FROM takedown_requests WHERE id=?", r.data.requestId)[0].retain_until, null, "no keep-until while open");
    const rem = await admin.c("POST", "/api/admin/takedowns/" + r.data.requestId, { action: "remove" });
    assert.equal(rem.status, 200, JSON.stringify(rem.data));
    const row = q(srv.sqlite, "SELECT * FROM takedown_requests WHERE id=?", r.data.requestId)[0];
    const days = (Date.parse(row.retain_until) - Date.parse(row.closed_at)) / 86400000;
    assert.ok(Math.abs(days - 365) < 0.01, "keep until = closed + 365 days, got " + days);
    assert.equal((await bob.c("POST", "/api/admin/takedowns/" + row.id, { action: "police-hold" })).status, 404, "members can't set a police hold");
    const h = await admin.c("POST", "/api/admin/takedowns/" + row.id, { action: "police-hold" });
    assert.equal(h.status, 200);
    assert.equal(h.data.request.policeHold, true);
    assert.ok(h.data.request.events.some((e) => e.event === "police_hold_set"));
    const c = await admin.c("POST", "/api/admin/takedowns/" + row.id, { action: "police-release" });
    assert.equal(c.data.request.policeHold, false);
  });

  test("no admin review within 48 hours: auto-removed, evidence kept, closed as removed, reporter emailed", async () => {
    const gina = await signup(srv.base, "tdgina");
    const img = await demoImage(6);
    const gPhoto = await uploadPhoto(gina, img);
    const copy = await signup(srv.base, "tdcopy");
    const copyPhoto = await uploadPhoto(copy, img);
    const r = await submit(srv.base, "10.0.0.22", { ...GOOD, email: "ginarep@example.com", reference: gPhoto });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const id = r.data.requestId;
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_targets WHERE request_id=?", id)[0].c, 2, "reported + copy");
    // Before the deadline nothing is auto-removed.
    q(srv.sqlite, "UPDATE takedown_requests SET deadline_at=? WHERE id=?", new Date(Date.now() + 3600000).toISOString(), id);
    await new Promise((res) => setTimeout(res, 2500));
    assert.equal(q(srv.sqlite, "SELECT status FROM takedown_requests WHERE id=?", id)[0].status, "open");
    // Past the deadline: the sweep removes it.
    q(srv.sqlite, "UPDATE takedown_requests SET deadline_at=? WHERE id=?", new Date(Date.now() - 60000).toISOString(), id);
    let row;
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 500));
      row = q(srv.sqlite, "SELECT * FROM takedown_requests WHERE id=?", id)[0];
      if (row.status !== "open") break;
    }
    assert.equal(row.status, "removed");
    assert.ok(row.auto_removed_at && row.removed_at && row.closed_at);
    assert.equal(row.closed_by, null);
    const events = q(srv.sqlite, "SELECT event FROM takedown_events WHERE request_id=?", id).map((e) => e.event);
    assert.ok(events.includes("auto_removed"), events.join(","));
    for (const u of [gPhoto, copyPhoto]) {
      const fid = u.split("/").pop();
      assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM photo_files WHERE id=?", fid)[0].c, 0, "image and copy removed");
    }
    const ev = q(srv.sqlite, "SELECT * FROM takedown_evidence WHERE request_id=? AND kind='removed'", id);
    assert.equal(ev.length, 2, "evidence copies kept");
    assert.ok(ev.every((e) => e.data && e.data.length > 1000));
    assert.equal(await status(admin.c, "/api/admin/takedowns/evidence/" + ev[0].id), 200);
    assert.equal(await status(bob.c, "/api/admin/takedowns/evidence/" + ev[0].id), 404);
    const days = (Date.parse(row.retain_until) - Date.parse(row.closed_at)) / 86400000;
    assert.ok(Math.abs(days - 365) < 0.01);
    await new Promise((res) => setTimeout(res, 300));
    assert.match(srv.log(), new RegExp("to=ginarep@example\\.com subject=\"Your request #" + id + " is complete"));
  });

  test("48-hour auto-close with nothing found: not_found outcome, nobody suspended, 'couldn't find it' email", async () => {
    const r = await submit(srv.base, "10.0.0.30", { ...GOOD, email: "nfrep@example.com", reference: "@nobody_here" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const id = r.data.requestId;
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_targets WHERE request_id=?", id)[0].c, 0);
    q(srv.sqlite, "UPDATE takedown_requests SET deadline_at=? WHERE id=?", new Date(Date.now() - 60000).toISOString(), id);
    let row;
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 500));
      row = q(srv.sqlite, "SELECT * FROM takedown_requests WHERE id=?", id)[0];
      if (row.status !== "open") break;
    }
    assert.equal(row.status, "not_found");
    assert.equal(row.removed_at, null);
    assert.equal(row.auto_removed_at, null);
    const events = q(srv.sqlite, "SELECT event FROM takedown_events WHERE request_id=?", id).map((e) => e.event);
    assert.ok(events.includes("auto_closed_not_found"), events.join(","));
    assert.ok(!events.includes("auto_removed") && !events.includes("removed"));
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM users WHERE takedown_suspended_id=?", id)[0].c, 0, "nobody suspended");
    let log = "";
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 300));
      log = srv.log();
      if (log.includes("to=nfrep@example.com subject=\"Your request #" + id + " is complete\"")) break;
    }
    const i = log.indexOf("to=nfrep@example.com subject=\"Your request #" + id + " is complete\"");
    assert.ok(i >= 0, "closing email sent");
    const body = log.slice(i, i + 900).split("\n").slice(1);
    const text = body.slice(0, body.findIndex((l) => l.startsWith("[email:dev]") || l.startsWith("[takedown]") || l.startsWith("[http]"))).join("\n");
    assert.ok(text.includes("We've finished reviewing request #" + id + ". We couldn't find the image you reported."), text);
    assert.ok(text.includes("Please reply to raveheart.app@gmail.com with a link or a screenshot so we can find and remove it."), text);
    assert.ok(!/We removed/.test(text), text);
  });

  test("48-hour auto-removal when the image was found keeps the 'removed' email unchanged", async () => {
    const h = await signup(srv.base, "tdhana");
    const hPhoto = await uploadPhoto(h, await demoImage(9));
    const r = await submit(srv.base, "10.0.0.31", { ...GOOD, email: "hanarep@example.com", reference: hPhoto });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const id = r.data.requestId;
    assert.ok(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_targets WHERE request_id=?", id)[0].c >= 1);
    q(srv.sqlite, "UPDATE takedown_requests SET deadline_at=? WHERE id=?", new Date(Date.now() - 60000).toISOString(), id);
    let row;
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 500));
      row = q(srv.sqlite, "SELECT * FROM takedown_requests WHERE id=?", id)[0];
      if (row.status !== "open") break;
    }
    assert.equal(row.status, "removed");
    let log = "";
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 300));
      log = srv.log();
      if (log.includes("to=hanarep@example.com subject=\"Your request #" + id + " is complete\"")) break;
    }
    const i = log.indexOf("to=hanarep@example.com subject=\"Your request #" + id + " is complete\"");
    assert.ok(i >= 0);
    const text = log.slice(i, i + 900);
    assert.ok(text.includes("We've finished reviewing request #" + id + ". We removed the image and any identical copies we found from Raveheart."), text);
    assert.ok(!text.includes("couldn't find"), text);
  });

  test("public page and links", async () => {
    const page = await (await fetch(srv.base + "/report-image")).text();
    assert.match(page, /Report an intimate image shared without consent/);
    assert.match(page, /within 48 hours/);
    for (const p of ["/safety", "/terms", "/privacy", "/support"]) {
      assert.match(await (await fetch(srv.base + p)).text(), /href="\/report-image"/, p + " links to the form");
    }
    const safety = await (await fetch(srv.base + "/safety")).text();
    assert.match(safety, /Nonconsensual intimate images/);
    assert.match(safety, /76-5b-203/);
  });
});

describe("reporter takedown emails: reply address and Reply-To (fake Resend)", () => {
  const http = require("node:http");
  let srv, fake;
  const calls = [];
  before(async () => {
    fake = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        try { calls.push(JSON.parse(body)); } catch (_) {}
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ id: "fake_" + calls.length }));
      });
    });
    await new Promise((r) => fake.listen(0, "127.0.0.1", r));
    srv = startServer({
      NODE_ENV: "production", EMAIL_VERIFICATION: "off", KANDI_ADMINS: "tdmailadmin", TAKEDOWN_SWEEP_MS: "1500",
      RESEND_API_KEY: "re_test_fake_key", RESEND_API_BASE: "http://127.0.0.1:" + fake.address().port, EMAIL_FROM: "Raveheart <noreply@raveheart.app>",
    });
    await srv.ready;
  });
  after(() => { srv && srv.stop(); fake && fake.close(); });

  async function waitFor(pred) {
    for (let i = 0; i < 30; i++) {
      const hit = calls.find(pred);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 300));
    }
    return null;
  }
  // Resend sets Reply-To from its reply_to field (Reply-To is not allowed in custom headers).
  const replyTo = (m) => m && m.reply_to;
  const noReservedHeader = (m) => !(m.headers && Object.keys(m.headers).some((k) => k.toLowerCase() === "reply-to"));

  test("confirmation on arrival: names raveheart.app@gmail.com and sets Reply-To", async () => {
    const r = await submit(srv.base, "10.1.0.1", { ...GOOD, email: "arr@example.com", reference: "@nobody_here" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const m = await waitFor((c) => (c.to || []).includes("arr@example.com") && /We received your request/.test(c.subject || ""));
    assert.ok(m, "confirmation sent");
    assert.ok(m.text.includes("Questions or more details: reply to raveheart.app@gmail.com and include request #" + r.data.requestId + "."), m.text);
    assert.equal(replyTo(m), "raveheart.app@gmail.com");
    assert.ok(noReservedHeader(m));
  });

  test("closing email, removed: adds 'Questions? Reply to raveheart.app@gmail.com.' and sets Reply-To", async () => {
    const up = await signup(srv.base, "tdmailup");
    const photo = await uploadPhoto(up, await demoImage(21));
    const r = await submit(srv.base, "10.1.0.2", { ...GOOD, email: "rem@example.com", reference: photo });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const admin = await signup(srv.base, "tdmailadmin");
    const rem = await admin.c("POST", "/api/admin/takedowns/" + r.data.requestId, { action: "remove" });
    assert.equal(rem.status, 200, JSON.stringify(rem.data));
    const m = await waitFor((c) => (c.to || []).includes("rem@example.com") && /is complete/.test(c.subject || ""));
    assert.ok(m, "closing email sent");
    assert.ok(m.text.includes("We removed the image and any identical copies we found from Raveheart."));
    assert.ok(m.text.trimEnd().endsWith("Questions? Reply to raveheart.app@gmail.com."), m.text);
    assert.ok(m.html.includes("Questions? Reply to raveheart.app@gmail.com."));
    assert.equal(replyTo(m), "raveheart.app@gmail.com");
    assert.ok(noReservedHeader(m));
  });

  test("closing email, not found: 'Please reply to raveheart.app@gmail.com with a link or a screenshot…' and Reply-To", async () => {
    const r = await submit(srv.base, "10.1.0.3", { ...GOOD, email: "nf2@example.com", reference: "@nobody_else" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    q(srv.sqlite, "UPDATE takedown_requests SET deadline_at=? WHERE id=?", new Date(Date.now() - 60000).toISOString(), r.data.requestId);
    const m = await waitFor((c) => (c.to || []).includes("nf2@example.com") && /is complete/.test(c.subject || ""));
    assert.ok(m, "not-found closing email sent");
    assert.ok(m.text.includes("We couldn't find the image you reported."));
    assert.ok(m.text.includes("Please reply to raveheart.app@gmail.com with a link or a screenshot so we can find and remove it."), m.text);
    assert.ok(!m.text.includes("We removed"));
    assert.equal(replyTo(m), "raveheart.app@gmail.com");
    assert.ok(noReservedHeader(m));
  });
});
