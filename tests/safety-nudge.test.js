"use strict";

// In-chat safety nudges (CHAT_SAFETY_NUDGES, off by default). Local SQLite only; every record is a test record.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const WebSocket = require("ws");
const nudge = require("../src/safety-nudge");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-nudge-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_SELFIE_GATE: "off", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "CHAT_SAFETY_NUDGES", "SELFIE_BEFORE_MESSAGING"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { child, dir, port, base: "http://127.0.0.1:" + port, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

async function openDb(file) {
  process.env.KANDI_SQLITE_PATH = file;
  delete process.env.DATABASE_URL;
  delete require.cache[require.resolve("../src/db")];
  return require("../src/db").open();
}

function signupBody(username, name) {
  return { username, password: "test-pass-123", name, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" };
}

async function login(srv, username) {
  const res = await fetch(srv.base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password: "test-pass-123" }) });
  const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  const sid = raw.map((l) => String(l).split(";")[0]).find((p) => p.startsWith("kandi_sid="));
  assert.ok(sid, "login cookie");
  const f = async (method, url, body) => {
    const r = await fetch(srv.base + url, { method, headers: { "Content-Type": "application/json", Cookie: sid }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  f.sid = sid;
  return f;
}

// Sender a, recipient b (matched), b's story, a crew with a and b.
async function world(extraEnv) {
  const srv = startServer(extraEnv || {});
  await srv.ready;
  for (const [u, n] of [["nd_a", "Ada"], ["nd_b", "Bea"]]) {
    const r = await fetch(srv.base + "/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(signupBody(u, n)) });
    assert.equal(r.status, 200, await r.text());
  }
  const w = { srv, a: await login(srv, "nd_a"), b: await login(srv, "nd_b") };
  w.a.id = (await w.a("GET", "/api/me")).data.user.id;
  w.b.id = (await w.b("GET", "/api/me")).data.user.id;
  const db = await openDb(path.join(srv.dir, "k.sqlite"));
  await db.prepare("INSERT INTO matches (a_id, b_id) VALUES (?,?)").run(Math.min(w.a.id, w.b.id), Math.max(w.a.id, w.b.id));
  w.storyId = Number((await db.prepare("INSERT INTO stories (user_id, media_id, kind) VALUES (?,?,?)").run(w.b.id, "nd-media", "photo")).lastInsertRowid);
  w.crewId = Number((await db.prepare("INSERT INTO crews (name, created_by, join_mode) VALUES (?,?,?)").run("ND crew", w.a.id, "open")).lastInsertRowid);
  await db.prepare("INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,?)").run(w.crewId, w.a.id, "owner");
  await db.prepare("INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,?)").run(w.crewId, w.b.id, "member");
  if (typeof db.close === "function") await db.close();
  w.rows = async (table) => {
    const d = await openDb(path.join(srv.dir, "k.sqlite"));
    try { return await d.prepare("SELECT * FROM " + table + " ORDER BY id").all(); }
    finally { if (typeof d.close === "function") await d.close(); }
  };
  // Listen on b's socket and collect payloads.
  w.listen = async (who) => {
    const got = [];
    const ws = new WebSocket("ws://127.0.0.1:" + srv.port + "/ws", { headers: { Cookie: who.sid } });
    ws.on("message", (d) => { try { got.push(JSON.parse(String(d))); } catch (_) {} });
    await new Promise((resolve) => { ws.on("open", resolve); ws.on("error", resolve); setTimeout(resolve, 3000); });
    return { got, close: () => ws.terminate(), wait: async (pred) => { for (let i = 0; i < 50; i++) { const m = got.find(pred); if (m) return m; await new Promise((r) => setTimeout(r, 50)); } return null; } };
  };
  return w;
}

describe("classify", () => {
  test("money", () => {
    for (const s of ["can you venmo me $40", "send me $ for the uber", "my cashapp is $rave_kid", "i only take gift cards", "wire me the deposit", "buy bitcoin and I'll show you", "can you lend me 200 until friday", "Zelle me", "PAY ME some cash", "i need money for gas"]) {
      assert.equal(nudge.classify(s), "money", s);
    }
  });
  test("off_app", () => {
    for (const s of ["text me 801-555-0142", "(801) 555 0142", "add me on snapchat", "hmu on insta", "dm me @rave.kid22", "t.me/xyz", "my number is 8015550142", "+1 801.555.0142", "email me at rave@example.com", "whats ur number", "find me on telegram"]) {
      assert.equal(nudge.classify(s), "off_app", s);
    }
  });
  test("money wins when both appear", () => {
    assert.equal(nudge.classify("venmo me then text me 801-555-0142"), "money");
  });
  test("negatives", () => {
    for (const s of ["doors are at 9, see you at the main stage", "tickets are $45 at the door", "that set was insane", "lol ig that works", "I'll text you when I get there", "snap, that drop was crazy", "I'm 25 and I live in Provo", "see you 10:30 at gate 4", "we got 2026-12-10 off", "it's a wire-to-wire win", "", null, undefined]) {
      assert.equal(nudge.classify(s), null, String(s));
    }
  });
  test("folds Unicode and strips zero-width characters", () => {
    assert.equal(nudge.classify("ｖｅｎｍｏ"), "money");
    assert.equal(nudge.classify("ven\u200bmo me"), "money");
    assert.equal(nudge.classify("TELEGRAM"), "off_app");
  });
  test("flag parsing", () => {
    assert.equal(nudge.enabled({}), false);
    for (const v of ["1", "true", "on", "yes"]) assert.equal(nudge.enabled({ CHAT_SAFETY_NUDGES: v }), true, v);
    for (const v of ["0", "off", ""]) assert.equal(nudge.enabled({ CHAT_SAFETY_NUDGES: v }), false, v);
    assert.equal(nudge.label("venmo me", {}), null, "label does nothing while off");
  });
});

describe("migration and admin snapshot", () => {
  test("migrateNudge is idempotent on SQLite and doesn't fail if the column exists", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-nudge-mig-"));
    try {
      const db = await openDb(path.join(dir, "k.sqlite"));
      await nudge.migrateNudge(db);
      await nudge.migrateNudge(db);
      const cols = (t) => db.prepare("PRAGMA table_info(" + t + ")").all();
      assert.ok((await cols("messages")).some((c) => c.name === "nudge_kind"));
      assert.ok((await cols("crew_messages")).some((c) => c.name === "nudge_kind"));
      if (typeof db.close === "function") await db.close();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test("messageSnapshot includes nudgeKind", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "moderation.js"), "utf8");
    const i = src.indexOf("function messageSnapshot(row)");
    assert.ok(i > 0);
    assert.match(src.slice(i, i + 600), /nudgeKind: row\.nudge_kind \|\| null/);
  });
});

describe("CHAT_SAFETY_NUDGES off (default)", () => {
  test("no label is written and no nudge is in any response, including rows labeled earlier", async () => {
    const w = await world({});
    try {
      const sock = await w.listen(w.b);
      let r = await w.a("POST", "/api/chats/" + w.b.id, { text: "can you venmo me $40" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.ok(!("nudge" in r.data.message));
      const pushed = await sock.wait((m) => m.type === "message" && m.message && m.message.id === r.data.message.id);
      assert.ok(pushed, "socket payload");
      assert.ok(!("nudge" in pushed.message));
      r = await w.a("POST", "/api/groups/" + w.crewId + "/messages", { text: "add me on snapchat" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      r = await w.a("POST", "/api/stories/" + w.storyId + "/reply", { text: "text me 801-555-0142" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.ok((await w.rows("messages")).every((x) => x.nudge_kind == null));
      assert.ok((await w.rows("crew_messages")).every((x) => x.nudge_kind == null));
      // A row labeled earlier (while the flag was on) still sends no nudge.
      const db = await openDb(path.join(w.srv.dir, "k.sqlite"));
      await db.prepare("UPDATE messages SET nudge_kind='money'").run();
      await db.prepare("UPDATE crew_messages SET nudge_kind='off_app'").run();
      if (typeof db.close === "function") await db.close();
      const got = await w.b("GET", "/api/chats/" + w.a.id);
      assert.ok(got.data.messages.length >= 2);
      assert.ok(got.data.messages.every((m) => !("nudge" in m) || m.nudge === undefined));
      const crew = await w.b("GET", "/api/groups/" + w.crewId + "/messages");
      assert.ok(crew.data.messages.every((m) => m.nudge === undefined));
      sock.close();
    } finally { w.srv.stop(); }
  });
});

describe("CHAT_SAFETY_NUDGES on", () => {
  test("one-on-one: recipient GET and socket carry nudge; sender POST and GET don't; non-text types get none", async () => {
    const w = await world({ CHAT_SAFETY_NUDGES: "1" });
    try {
      const sock = await w.listen(w.b);
      const r = await w.a("POST", "/api/chats/" + w.b.id, { text: "can you venmo me $40" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.ok(!("nudge" in r.data.message), "sender response has no nudge");
      const pushed = await sock.wait((m) => m.type === "message" && m.message && m.message.id === r.data.message.id);
      assert.equal(pushed && pushed.message.nudge, "money");
      const off = await w.a("POST", "/api/chats/" + w.b.id, { text: "add me on snapchat" });
      const plain = await w.a("POST", "/api/chats/" + w.b.id, { text: "see you at the main stage" });
      const music = await w.a("POST", "/api/chats/" + w.b.id, { type: "music", linkUrl: "https://open.spotify.com/track/abc123", text: "venmo me https://open.spotify.com/track/abc123" });
      assert.equal(music.status, 200, JSON.stringify(music.data));
      const rows = await w.rows("messages");
      const byId = new Map(rows.map((x) => [Number(x.id), x]));
      assert.equal(byId.get(r.data.message.id).nudge_kind, "money");
      assert.equal(byId.get(off.data.message.id).nudge_kind, "off_app");
      assert.equal(byId.get(plain.data.message.id).nudge_kind, null);
      assert.equal(byId.get(music.data.message.id).nudge_kind, null, "music gets none");
      const recv = await w.b("GET", "/api/chats/" + w.a.id);
      const rm = new Map(recv.data.messages.map((m) => [m.id, m]));
      assert.equal(rm.get(r.data.message.id).nudge, "money");
      assert.equal(rm.get(off.data.message.id).nudge, "off_app");
      assert.equal(rm.get(plain.data.message.id).nudge, undefined);
      const mine = await w.a("GET", "/api/chats/" + w.b.id);
      assert.ok(mine.data.messages.every((m) => m.nudge === undefined), "sender's GET has no nudge");
      // A show invite (system-style card) gets none.
      const db = await openDb(path.join(w.srv.dir, "k.sqlite"));
      await db.prepare("INSERT INTO events (id, name, city, date_label, venue) VALUES (?,?,?,?,?)").run("nd-show", "ND Show", "Salt Lake City", "Sat", "Saltair");
      if (typeof db.close === "function") await db.close();
      const inv = await w.a("POST", "/api/events/nd-show/invite", { userId: w.b.id });
      assert.equal(inv.status, 200, JSON.stringify(inv.data));
      assert.equal((await w.rows("messages")).find((x) => Number(x.id) === inv.data.message.id).nudge_kind, null);
      // Admin snapshot carries the label.
      const { messageSnapshot } = require("../src/moderation");
      if (typeof messageSnapshot === "function") assert.equal(messageSnapshot(byId.get(r.data.message.id)).nudgeKind, "money");
      assert.match(w.srv.log(), /\[chat-nudge\] money/);
      assert.doesNotMatch(w.srv.log(), /\[chat-nudge\][^\n]*venmo/);
      sock.close();
    } finally { w.srv.stop(); }
  });

  test("media with no caption gets no label", async () => {
    const w = await world({ CHAT_SAFETY_NUDGES: "1" });
    try {
      const sharp = require("sharp");
      const jpg = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 255, g: 92, b: 0 } } }).jpeg().toBuffer();
      const fd = new FormData();
      fd.append("type", "photo");
      fd.append("media", new Blob([jpg], { type: "image/jpeg" }), "p.jpg");
      const res = await fetch(w.srv.base + "/api/chats/" + w.b.id, { method: "POST", headers: { Cookie: w.a.sid }, body: fd });
      assert.equal(res.status, 200, await res.text());
      const rows = await w.rows("messages");
      assert.equal(rows[rows.length - 1].attach_type, "photo");
      assert.equal(rows[rows.length - 1].nudge_kind, null);
    } finally { w.srv.stop(); }
  });

  test("story replies are classified before the prefix; only the owner gets the nudge", async () => {
    const w = await world({ CHAT_SAFETY_NUDGES: "1" });
    try {
      const sock = await w.listen(w.b);
      const r = await w.a("POST", "/api/stories/" + w.storyId + "/reply", { text: "text me 801-555-0142" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.ok(!("nudge" in r.data.message));
      const pushed = await sock.wait((m) => m.type === "message" && m.message && m.message.id === r.data.message.id);
      assert.equal(pushed && pushed.message.nudge, "off_app");
      const row = (await w.rows("messages")).find((x) => Number(x.id) === r.data.message.id);
      assert.equal(row.nudge_kind, "off_app");
      assert.match(row.text, /^Replied to your story: /);
      const recv = await w.b("GET", "/api/chats/" + w.a.id);
      assert.equal(recv.data.messages.find((m) => m.id === r.data.message.id).nudge, "off_app");
      sock.close();
    } finally { w.srv.stop(); }
  });

  test("crew chat: recipients get nudge (socket and GET); the sender's response and GET don't", async () => {
    const w = await world({ CHAT_SAFETY_NUDGES: "1" });
    try {
      const sock = await w.listen(w.b);
      const r = await w.a("POST", "/api/groups/" + w.crewId + "/messages", { text: "my cashapp is $rave_kid" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.ok(!("nudge" in r.data.message));
      const pushed = await sock.wait((m) => m.type === "crew-message" && m.message && m.message.id === r.data.message.id);
      assert.equal(pushed && pushed.message.nudge, "money");
      assert.equal((await w.rows("crew_messages")).find((x) => Number(x.id) === r.data.message.id).nudge_kind, "money");
      const recv = await w.b("GET", "/api/groups/" + w.crewId + "/messages");
      assert.equal(recv.data.messages.find((m) => m.id === r.data.message.id).nudge, "money");
      const mine = await w.a("GET", "/api/groups/" + w.crewId + "/messages");
      assert.equal(mine.data.messages.find((m) => m.id === r.data.message.id).nudge, undefined);
      sock.close();
    } finally { w.srv.stop(); }
  });
});

describe("client", () => {
  const APP = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  test("exact copy and buttons", () => {
    assert.ok(APP.includes('title: "This message mentions money."'));
    assert.ok(APP.includes('body: "Never send money, gift cards or crypto to someone you haven\'t met in person, even if they have a good reason."'));
    assert.ok(APP.includes('title: "This message moves the chat off Raveheart."'));
    assert.ok(APP.includes('body: "Take your time. Scammers often push people to another app or a phone number fast. You can keep chatting here until you\'re comfortable."'));
    const i = APP.indexOf("function nudgePromptHtml(");
    const fn = APP.slice(i, APP.indexOf("async function apiCore", i));
    assert.match(fn, />Report</);
    assert.match(fn, /data-act="open-safety-tips">Safety tips</);
    assert.match(fn, /data-act="nudge-fine"[^>]*>It's fine</);
  });
  test("recipient only, after the harassment prompt; Report preselects the scam reason", () => {
    assert.match(APP, /const safety = !mine && m\.id && m\.nudge \? nudgePromptHtml\("chat"/);
    assert.match(APP, /\$\{bother\}\$\{safety\}/);
    assert.match(APP, /m\.nudge && Number\(m\.fromId\) !== Number\(state\.me\.id\) && m\.fromId \? nudgePromptHtml\("crew"/);
    const r = APP.indexOf('if (act === "nudge-report-msg")');
    assert.match(APP.slice(r, r + 500), /reason: "Scam or asking for money", messageId: Number\(id\), context: "message"/);
    const u = APP.indexOf('if (act === "nudge-report-user")');
    assert.match(APP.slice(u, u + 300), /reason: "Scam or asking for money"/);
    assert.match(APP, /kind === "crew" \? "nudge:crew:" \+ Number\(msgId\) : "nudge:" \+ Number\(msgId\)/);
  });
});
