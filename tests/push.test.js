"use strict";

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-push-"));
process.env.KANDI_SQLITE_PATH = path.join(dir, "k.sqlite");
delete process.env.DATABASE_URL;
const { open } = require("../src/db");
const push = require("../src/push");

const TOK_A = "a".repeat(64);
const TOK_B = "b".repeat(64);
const TOK_C = "c".repeat(64);

async function setup(opts) {
  const db = await open();
  const mk = (n) => db.prepare(`INSERT INTO users (username,password_hash,name,age) VALUES (?,?,?,?)`).run(n + Math.random().toString(36).slice(2, 6), "x", n, 25);
  const u1 = Number((await mk("Sally")).lastInsertRowid);
  const u2 = Number((await mk("Bob")).lastInsertRowid);
  const calls = [];
  const mkSender = (res) => ({ send: async (token, note) => { calls.push({ token, note }); return typeof res === "function" ? res(token) : res; } });
  const webCalls = [];
  const webSender = { publicKey: "PUB", send: async (sub, note) => { webCalls.push({ sub, note }); return (opts && opts.webResult) || { ok: true, status: 201 }; } };
  const senders = { ios: mkSender((opts && opts.iosResult) || { ok: true }), android: mkSender({ ok: true }), web: opts && opts.noWeb ? null : webSender };
  const logs = [];
  const p = push.createPush({
    getDb: () => db,
    env: { PUSH_ENABLED: (opts && opts.enabled === false) ? "0" : "1" },
    senders,
    isPlusUser: async () => Boolean(opts && opts.plus),
    canSeeLike: async () => !(opts && opts.hideLike),
    log: (...a) => logs.push(a.join(" ")),
  });
  return { db, p, u1, u2, calls, webCalls, logs };
}

describe("push", () => {
  test("describeEvent: short text, no message content", () => {
    const m = push.describeEvent({ type: "message", matchId: 3, message: { text: "secret words" }, from: { id: 5, name: "Sally Ride" } });
    assert.strictEqual(m.body, "New message from Sally");
    assert.ok(!JSON.stringify(m).includes("secret"));
    assert.strictEqual(m.data.userId, "5");
    assert.strictEqual(push.describeEvent({ type: "crew-message", crewId: 9, message: { text: "x" }, from: { id: 5, name: "Sally" } }).data.crewId, "9");
    assert.strictEqual(push.describeEvent({ type: "match", matchId: 1, matchKind: "date", user: { id: 4, name: "Bob" } }).body, "You matched with Bob");
    assert.match(push.describeEvent({ type: "match", matchId: 1, matchKind: "friend", user: { id: 4, name: "Bob" } }).body, /friends now/);
    assert.strictEqual(push.describeEvent({ type: "like", from: { id: 4, name: "Bob" } }, { likeRevealed: false }).body, "Someone liked you");
    assert.strictEqual(push.describeEvent({ type: "like", from: { id: 4, name: "Bob" } }, { likeRevealed: true }).body, "Bob liked you");
    assert.strictEqual(push.describeEvent({ type: "hello" }), null);
  });

  test("register moves a token between users, rejects junk", async () => {
    const { db, p, u1, u2 } = await setup();
    assert.strictEqual(await p.register(u1, TOK_A, "ios"), true);
    assert.strictEqual(await p.register(u2, TOK_A, "ios"), true);
    const rows = await db.prepare(`SELECT user_id FROM device_tokens WHERE token=?`).all(TOK_A);
    assert.deepStrictEqual(rows.map((r) => Number(r.user_id)), [u2]);
    assert.strictEqual(await p.register(u1, "short", "ios"), false);
    assert.strictEqual(await p.register(u1, TOK_B, "windows"), false);
  });

  test("sends to the recipient's devices only", async () => {
    const { p, u1, u2, calls } = await setup();
    await p.register(u2, TOK_A, "ios");
    await p.register(u2, TOK_B, "android");
    await p.register(u1, TOK_C, "ios");
    const r = await p.notify(u2, { type: "message", matchId: 1, message: {}, from: { id: u1, name: "Sally" } }, { online: false });
    assert.strictEqual(r.sent, 2);
    assert.deepStrictEqual(calls.map((c) => c.token).sort(), [TOK_A, TOK_B]);
  });

  test("skips: own action, app visible, opted out, flag off, throttled burst", async () => {
    const { db, p, u1, u2, calls } = await setup();
    await p.register(u2, TOK_A, "ios");
    const ev = (id) => ({ type: "message", matchId: 1, message: {}, from: { id, name: "Sally" } });
    assert.strictEqual((await p.notify(u2, ev(u2), {})).skipped, "self");
    assert.strictEqual((await p.notify(u2, ev(u1), { online: true })).skipped, "online");
    await db.prepare(`UPDATE users SET push_enabled=0 WHERE id=?`).run(u2);
    assert.strictEqual((await p.notify(u2, ev(u1), {})).skipped, "optout");
    await db.prepare(`UPDATE users SET push_enabled=1 WHERE id=?`).run(u2);
    assert.strictEqual((await p.notify(u2, ev(u1), {})).sent, 1);
    assert.strictEqual((await p.notify(u2, ev(u1), {})).skipped, "throttled");
    assert.strictEqual(calls.length, 1);
    const off = await setup({ enabled: false });
    await off.p.register(off.u2, TOK_A, "ios");
    assert.strictEqual((await off.p.notify(off.u2, { type: "like", from: { id: off.u1, name: "S" } }, {})).skipped, "off");
  });

  test("likes: hidden senders skipped, free plan sees 'Someone'", async () => {
    const free = await setup();
    await free.p.register(free.u2, TOK_A, "ios");
    await free.p.notify(free.u2, { type: "like", from: { id: free.u1, name: "Sally" } }, {});
    assert.strictEqual(free.calls[0].note.body, "Someone liked you");
    const plus = await setup({ plus: true });
    await plus.p.register(plus.u2, TOK_A, "ios");
    await plus.p.notify(plus.u2, { type: "like", from: { id: plus.u1, name: "Sally" } }, {});
    assert.strictEqual(plus.calls[0].note.body, "Sally liked you");
    const hid = await setup({ hideLike: true });
    await hid.p.register(hid.u2, TOK_A, "ios");
    assert.strictEqual((await hid.p.notify(hid.u2, { type: "like", from: { id: hid.u1, name: "S" } }, {})).skipped, "hidden");
  });

  test("dead tokens are removed", async () => {
    const { db, p, u1, u2 } = await setup({ iosResult: { ok: false, dead: true, status: 410, reason: "Unregistered" } });
    await p.register(u2, TOK_A, "ios");
    await p.notify(u2, { type: "match", matchId: 2, user: { id: u1, name: "Sally" } }, {});
    const left = await db.prepare(`SELECT COUNT(*) AS c FROM device_tokens WHERE token=?`).get(TOK_A);
    assert.strictEqual(Number(left.c), 0);
  });

  test("makeApns / makeFcm return null without credentials", () => {
    assert.strictEqual(push.makeApns({}), null);
    assert.strictEqual(push.makeFcm({}), null);
  });

  test("APNs key loads from base64 .p8", () => {
    const { generateKeyPairSync } = require("node:crypto");
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" });
    const a = push.makeApns({ APNS_KEY_P8: Buffer.from(pem).toString("base64"), APNS_KEY_ID: "ABCDE12345", APNS_TEAM_ID: "TEAM123456" });
    assert.ok(a && typeof a.send === "function");
  });

  const SUB = (n) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" + n, keys: { p256dh: "B" + "x".repeat(86), auth: "authsecret123456" } });

  test("web subscriptions: only real push services, junk rejected", () => {
    assert.ok(push.cleanWebSubscription(SUB(1)));
    assert.ok(push.cleanWebSubscription({ ...SUB(1), endpoint: "https://web.push.apple.com/QAbc" }));
    assert.ok(push.cleanWebSubscription({ ...SUB(1), endpoint: "https://updates.push.services.mozilla.com/wpush/v2/x" }));
    assert.strictEqual(push.cleanWebSubscription({ ...SUB(1), endpoint: "https://evil.example.com/x" }), null);
    assert.strictEqual(push.cleanWebSubscription({ ...SUB(1), endpoint: "http://fcm.googleapis.com/x" }), null);
    assert.strictEqual(push.cleanWebSubscription({ ...SUB(1), endpoint: "https://fcm.googleapis.com.evil.com/x" }), null);
    assert.strictEqual(push.cleanWebSubscription({ endpoint: SUB(1).endpoint, keys: { p256dh: "short", auth: "a" } }), null);
    assert.strictEqual(push.cleanWebSubscription(null), null);
  });

  test("web push: same notify path, app-visible skip, logs never include the endpoint", async () => {
    const { p, u1, u2, calls, webCalls, logs } = await setup();
    assert.strictEqual(await p.registerWeb(u2, SUB(2)), true);
    assert.strictEqual(await p.registerWeb(u2, { endpoint: "https://evil.example.com/x", keys: SUB(2).keys }), false);
    const ev = { type: "message", matchId: 7, message: { text: "secret words" }, from: { id: u1, name: "Sally Sue" } };
    assert.strictEqual((await p.notify(u2, ev, { online: true })).skipped, "online");
    const r = await p.notify(u2, ev, { online: false });
    assert.strictEqual(r.sent, 1);
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(webCalls.length, 1);
    assert.strictEqual(webCalls[0].note.body, "New message from Sally");
    assert.ok(!JSON.stringify(webCalls[0].note).includes("secret words"));
    assert.ok(logs.some((l) => l.startsWith("sent web user " + u2)));
    assert.ok(logs.some((l) => l.includes("skipped app-visible")));
    assert.ok(!logs.some((l) => l.includes("fcm.googleapis.com") || l.includes("authsecret")));
  });

  test("web push: expired subscription (410) is removed; no tokens logs a skip", async () => {
    const { db, p, u1, u2, logs } = await setup({ webResult: { ok: false, dead: true, status: 410 } });
    await p.registerWeb(u2, SUB(3));
    await p.notify(u2, { type: "match", matchId: 3, user: { id: u1, name: "Sally" } }, {});
    const left = await db.prepare(`SELECT COUNT(*) AS c FROM web_push_subs WHERE endpoint=?`).get(SUB(3).endpoint);
    assert.strictEqual(Number(left.c), 0);
    await p.notify(u2, { type: "match", matchId: 4, user: { id: u1, name: "Sally" } }, {});
    assert.ok(logs.some((l) => l.startsWith("skipped no-tokens user " + u2)));
  });

  test("web push moves between accounts on the same browser", async () => {
    const { db, p, u1, u2 } = await setup();
    await p.registerWeb(u1, SUB(4));
    await p.registerWeb(u2, SUB(4));
    const rows = await db.prepare(`SELECT user_id FROM web_push_subs WHERE endpoint=?`).all(SUB(4).endpoint);
    assert.deepStrictEqual(rows.map((x) => Number(x.user_id)), [u2]);
  });

  test("makeWebPush: null without keys, works with a real VAPID pair", () => {
    assert.strictEqual(push.makeWebPush({}), null);
    const wp = require("web-push");
    const k = wp.generateVAPIDKeys();
    const w = push.makeWebPush({ VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey, VAPID_SUBJECT: "mailto:test@example.com" });
    assert.ok(w && typeof w.send === "function" && w.publicKey === k.publicKey);
    assert.throws(() => push.makeWebPush({ VAPID_PUBLIC_KEY: "bad", VAPID_PRIVATE_KEY: "bad" }));
  });
});
