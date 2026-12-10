"use strict";

// Push notifications for the iOS and Android apps (Capacitor shell).
//
// iOS tokens go straight to Apple's APNs (HTTP/2, token auth). Android tokens go
// to Firebase Cloud Messaging (HTTP v1). No SDKs: only Node built-ins.
//
// Everything is behind PUSH_ENABLED=1 plus credentials, so it is harmless until
// the keys exist. Tokens are still stored while it is off.
//
// Env:
//   PUSH_ENABLED=1
//   APNS_KEY_P8        APNs auth key (.p8 text, or base64 of it)
//   APNS_KEY_ID        10-character key id
//   APNS_TEAM_ID       Apple team id
//   APNS_BUNDLE_ID     default com.marshandbarb.kandi
//   APNS_ENV           "production" (default; TestFlight and App Store both use it) or "sandbox"
//   FCM_SERVICE_ACCOUNT_JSON   Firebase service account JSON (raw or base64)
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT   Web Push for the website and
//                      Home Screen web app (web-push library). Subject is a mailto: or https: URL.
//
// Privacy: a push only says who it is from, never the message text. People who
// can't see who liked them (free plan) get "Someone liked you".

const crypto = require("crypto");
const http2 = require("http2");

const TOKEN_RE = /^[A-Za-z0-9:_\-.=]{20,4096}$/;
const PLATFORMS = new Set(["ios", "android"]);

function b64u(buf) {
  return Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function maybeBase64(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  if (s.includes("-----BEGIN") || s.startsWith("{")) return s.replace(/\\n/g, "\n");
  try {
    const dec = Buffer.from(s, "base64").toString("utf8");
    if (dec.includes("-----BEGIN") || dec.trim().startsWith("{")) return dec;
  } catch (_) { /* fall through */ }
  return s;
}

function firstName(name) {
  const n = String(name || "").trim().split(/\s+/)[0] || "";
  return n.slice(0, 30);
}

// Turns a websocket payload into the push the recipient should get, or null.
// opts.likeRevealed: recipient may see who liked them.
function describeEvent(payload, opts) {
  opts = opts || {};
  if (!payload || typeof payload !== "object") return null;
  const type = payload.type;
  if (type === "message" && payload.from) {
    const who = firstName(payload.from.name) || "someone";
    return {
      kind: "message",
      title: "Raveheart",
      body: "New message from " + who,
      actorId: Number(payload.from.id),
      collapse: "msg-" + (payload.matchId != null ? payload.matchId : payload.from.id),
      data: { type: "message", userId: String(payload.from.id), matchId: payload.matchId != null ? String(payload.matchId) : "" },
    };
  }
  if (type === "crew-message" && payload.from) {
    const who = firstName(payload.from.name) || "someone";
    return {
      kind: "message",
      title: "Raveheart",
      body: "New crew message from " + who,
      actorId: Number(payload.from.id),
      collapse: "crew-" + payload.crewId,
      data: { type: "crew-message", crewId: String(payload.crewId) },
    };
  }
  if (type === "match" && payload.user) {
    const who = firstName(payload.user.name) || "someone";
    const friend = /friend/i.test(String(payload.matchKind || ""));
    return {
      kind: "match",
      title: "Raveheart",
      body: friend ? "You and " + who + " are friends now" : "You matched with " + who,
      actorId: Number(payload.user.id),
      collapse: "match-" + payload.matchId,
      data: { type: "match", userId: String(payload.user.id), matchId: payload.matchId != null ? String(payload.matchId) : "" },
    };
  }
  if (type === "friend-request" && payload.from) {
    const who = firstName(payload.from.name) || "Someone";
    return {
      kind: "match",
      title: "Raveheart",
      body: who + " wants to be friends",
      actorId: Number(payload.from.id),
      collapse: "friend-req-" + payload.from.id,
      data: { type: "friend-request", userId: String(payload.from.id) },
    };
  }
  if (type === "admin-report") {
    return {
      kind: "report",
      title: "Raveheart admin",
      body: "New report to review" + (payload.reason ? ": " + String(payload.reason).slice(0, 60) : ""),
      actorId: 0,
      collapse: "report-" + payload.reportId,
      data: { type: "admin-report", reportId: String(payload.reportId || "") },
    };
  }
  if (type === "admin-alert") {
    // Operational alert for admins (e.g. the Sightengine free-limit warning).
    return {
      kind: "report",
      title: "Raveheart admin",
      body: String(payload.text || "Admin alert").slice(0, 140),
      actorId: 0,
      collapse: "admin-alert-" + String(payload.key || ""),
      data: { type: "admin-alert" },
    };
  }
  if (type === "fraud-notice") {
    return {
      kind: "safety",
      title: "Raveheart safety notice",
      body: "An account you messaged was banned for suspected fraud. Never send money to a match.",
      actorId: 0,
      collapse: "fraud-" + String(payload.bannedUsername || ""),
      data: { type: "fraud-notice" },
    };
  }
  if (type === "lineup-times" && payload.eventId) {
    const name = String(payload.eventName || "").replace(/\s+/g, " ").trim().slice(0, 60);
    return {
      kind: "lineup",
      title: "Raveheart",
      body: name ? "Set times are up for " + name : "Set times are up for a show you're watching",
      actorId: 0,
      collapse: "lineup-" + payload.eventId,
      data: { type: "lineup", eventId: String(payload.eventId) },
    };
  }
  if (type === "safety") {
    // Safety Buddy. Short and calm; never includes location or notes.
    const kind = String(payload.kind || "");
    const who = firstName(payload.from && payload.from.name) || "Someone";
    const actorId = payload.from && payload.from.id != null ? Number(payload.from.id) : 0;
    const collapse = "safety-" + String(payload.checkId || "") + "-" + kind + (kind === "safety_due" ? "-" + String(payload.stage || 1) : "");
    const data = { type: "safety", kind, checkId: String(payload.checkId || "") };
    const title = "Raveheart Safety Buddy";
    if (kind === "safety_due") {
      return {
        kind: "safety",
        title: payload.stage === 2 ? "Last call: you good?" : "You good?",
        body: payload.stage === 2 ? "Tap to check in, or your buddy gets an alert." : "Tap to check in with your Safety Buddy.",
        actorId: 0, collapse, data,
      };
    }
    if (kind === "safety_help") return { kind: "safety", title, body: who + " needs help. Open Raveheart.", actorId, collapse, data };
    if (kind === "safety_missed") return { kind: "safety", title, body: who + " missed a check-in. Open Raveheart.", actorId, collapse, data };
    if (kind === "safety_started") return { kind: "safety", title, body: who + " picked you as their Safety Buddy tonight.", actorId, collapse, data };
    if (kind === "safety_ok") return { kind: "safety", title, body: who + " checked in. They're good.", actorId, collapse, data };
    if (kind === "safety_ended" && payload.reason === "home") return { kind: "safety", title, body: who + " made it home.", actorId, collapse, data };
    return null;
  }
  if (type === "show-crew" && payload.kind === "lost" && payload.push && payload.from) {
    // Find My Crew "I'm lost" (FIND_MY_CREW_V2). Never includes the note or GPS.
    const who = firstName(payload.from.name) || "Someone in your crew";
    const show = String(payload.eventName || "").replace(/\s+/g, " ").trim().slice(0, 60);
    return {
      kind: "crew",
      title: "Find My Crew",
      body: who + " is lost" + (show ? " at " + show : "") + ". Open Raveheart to help.",
      actorId: Number(payload.from.id),
      collapse: "crew-lost-" + String(payload.eventId || "") + "-" + String(payload.from.id),
      data: { type: "show-crew", eventId: String(payload.eventId || "") },
    };
  }
  if (type === "like" && payload.from) {
    const who = firstName(payload.from.name);
    return {
      kind: "like",
      title: "Raveheart",
      body: opts.likeRevealed && who ? who + " liked you" : "Someone liked you",
      actorId: Number(payload.from.id),
      collapse: "like-" + payload.from.id,
      data: { type: "like" },
    };
  }
  return null;
}

// ---- APNs ----
function makeApns(env) {
  const keyText = maybeBase64(env.APNS_KEY_P8);
  const keyId = String(env.APNS_KEY_ID || "").trim();
  const teamId = String(env.APNS_TEAM_ID || "").trim();
  if (!keyText || !keyId || !teamId) return null;
  const topic = String(env.APNS_BUNDLE_ID || "com.marshandbarb.kandi").trim();
  const host = String(env.APNS_ENV || "production").toLowerCase() === "sandbox" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  const key = crypto.createPrivateKey(keyText);
  let jwt = null;
  let jwtAt = 0;
  let session = null;
  function authToken() {
    const now = Math.floor(Date.now() / 1000);
    if (jwt && now - jwtAt < 45 * 60) return jwt;
    const head = b64u(JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" }));
    const body = b64u(JSON.stringify({ iss: teamId, iat: now }));
    const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key, dsaEncoding: "ieee-p1363" });
    jwt = head + "." + body + "." + b64u(sig);
    jwtAt = now;
    return jwt;
  }
  function conn() {
    if (session && !session.closed && !session.destroyed) return session;
    session = http2.connect(host);
    session.on("error", () => { session = null; });
    session.on("close", () => { session = null; });
    session.on("goaway", () => { try { session && session.close(); } catch (_) {} session = null; });
    session.unref();
    return session;
  }
  function send(token, note) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (r) => { if (!done) { done = true; resolve(r); } };
      let req;
      try {
        const body = JSON.stringify({
          aps: { alert: { title: note.title, body: note.body }, sound: "default", "thread-id": note.collapse },
          ...note.data,
        });
        req = conn().request({
          ":method": "POST",
          ":path": "/3/device/" + token,
          authorization: "bearer " + authToken(),
          "apns-topic": topic,
          "apns-push-type": "alert",
          "apns-priority": "10",
          "apns-collapse-id": String(note.collapse || "").slice(0, 64),
          "content-type": "application/json",
        });
        let status = 0;
        let chunks = "";
        req.setEncoding("utf8");
        req.on("response", (h) => { status = Number(h[":status"]) || 0; });
        req.on("data", (d) => { chunks += d; });
        req.on("end", () => {
          if (status === 200) return finish({ ok: true });
          let reason = "";
          try { reason = (JSON.parse(chunks) || {}).reason || ""; } catch (_) {}
          const dead = status === 410 || (status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic")) || reason === "Unregistered";
          if (status === 403) jwt = null; // force a fresh auth token next time
          finish({ ok: false, dead, status, reason });
        });
        req.on("error", (err) => finish({ ok: false, dead: false, reason: String(err && err.code || err && err.message || "error") }));
        req.setTimeout(10000, () => { try { req.close(http2.constants.NGHTTP2_CANCEL); } catch (_) {} finish({ ok: false, dead: false, reason: "timeout" }); });
        req.end(body);
      } catch (err) {
        finish({ ok: false, dead: false, reason: String(err && err.message || err) });
      }
    });
  }
  return { send };
}

// ---- FCM (HTTP v1) ----
function makeFcm(env) {
  const raw = maybeBase64(env.FCM_SERVICE_ACCOUNT_JSON);
  if (!raw) return null;
  let sa;
  try { sa = JSON.parse(raw); } catch (_) { return null; }
  if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
  let access = null;
  let accessExp = 0;
  async function accessToken() {
    const now = Math.floor(Date.now() / 1000);
    if (access && now < accessExp - 120) return access;
    const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64u(JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }));
    const sig = crypto.sign("RSA-SHA256", Buffer.from(head + "." + claim), sa.private_key);
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + head + "." + claim + "." + b64u(sig),
    });
    const j = await res.json().catch(() => ({}));
    if (!j.access_token) throw new Error("fcm auth failed: " + (j.error || res.status));
    access = j.access_token;
    accessExp = now + Number(j.expires_in || 3600);
    return access;
  }
  async function send(token, note) {
    try {
      const res = await fetch("https://fcm.googleapis.com/v1/projects/" + encodeURIComponent(sa.project_id) + "/messages:send", {
        method: "POST",
        headers: { authorization: "Bearer " + (await accessToken()), "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: note.title, body: note.body },
            data: note.data,
            android: { priority: "HIGH", collapse_key: String(note.collapse || "").slice(0, 60), notification: { tag: String(note.collapse || "").slice(0, 60) } },
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) return { ok: true };
      const j = await res.json().catch(() => ({}));
      const status = (j.error && j.error.status) || "";
      const dead = res.status === 404 || status === "NOT_FOUND" || status === "UNREGISTERED" ||
        (res.status === 400 && status === "INVALID_ARGUMENT" && /registration token/i.test(JSON.stringify(j.error && j.error.message || "")));
      if (res.status === 401) access = null;
      return { ok: false, dead, status: res.status, reason: status };
    } catch (err) {
      return { ok: false, dead: false, reason: String(err && err.message || err) };
    }
  }
  return { send };
}

// ---- Web Push (VAPID) ----
// Only real browser push services, so a subscription can't make the server POST anywhere else.
const WEB_PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^jmt17\.google\.com$/, // Chromium builds without Google API keys (Chrome itself uses fcm.googleapis.com)
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.notify\.windows\.com$/,
];
const B64U_RE = /^[A-Za-z0-9_-]+={0,2}$/;

function cleanWebSubscription(sub) {
  if (!sub || typeof sub !== "object") return null;
  const endpoint = String(sub.endpoint || "").trim();
  const keys = sub.keys || {};
  const p256dh = String(keys.p256dh || "").trim();
  const auth = String(keys.auth || "").trim();
  if (!endpoint || endpoint.length > 1024 || p256dh.length < 40 || p256dh.length > 200 || auth.length < 8 || auth.length > 100) return null;
  if (!B64U_RE.test(p256dh) || !B64U_RE.test(auth)) return null;
  let u;
  try { u = new URL(endpoint); } catch (_) { return null; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  if (!WEB_PUSH_HOSTS.some((re) => re.test(u.hostname.toLowerCase()))) return null;
  return { endpoint, p256dh, auth };
}

function makeWebPush(env, lib) {
  const pub = String(env.VAPID_PUBLIC_KEY || "").trim();
  const priv = String(env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(env.VAPID_SUBJECT || "mailto:raveheart.app@gmail.com").trim();
  if (!pub || !priv) return null;
  const wp = lib || require("web-push");
  const vapidDetails = { subject, publicKey: pub, privateKey: priv };
  // Throws now (at boot) if the keys are malformed, instead of on every send.
  wp.getVapidHeaders("https://fcm.googleapis.com", subject, pub, priv, "aes128gcm");
  async function send(sub, note) {
    try {
      const payload = JSON.stringify({ title: note.title, body: note.body, tag: note.collapse || "", data: note.data || {} });
      const res = await wp.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
        vapidDetails, TTL: 3600, urgency: "high", topic: String(note.collapse || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined, timeout: 10000,
      });
      return { ok: true, status: (res && res.statusCode) || 201 };
    } catch (err) {
      const status = Number(err && err.statusCode) || 0;
      return { ok: false, dead: status === 404 || status === 410, status, reason: status ? "" : String(err && err.code || "error") };
    }
  }
  return { send, publicKey: pub };
}

function createPush({ getDb, env, senders, isPlusUser, canSeeLike, accessAllowed, log }) {
  env = env || process.env;
  log = log || ((...a) => console.log("[push]", ...a));
  const db = () => getDb();
  const flag = String(env.PUSH_ENABLED || "") === "1";
  let apns = null;
  let fcm = null;
  let web = null;
  if (senders) {
    apns = senders.ios || null;
    fcm = senders.android || null;
    web = senders.web || null;
  } else if (flag) {
    try { apns = makeApns(env); } catch (err) { console.error("[push] APNs key unusable:", err.message); }
    try { fcm = makeFcm(env); } catch (err) { console.error("[push] FCM config unusable:", err.message); }
    try { web = makeWebPush(env); } catch (err) { console.error("[push] VAPID keys unusable:", err.message); }
  }
  const senderFor = { ios: apns, android: fcm };
  const active = flag && Boolean(apns || fcm || web);
  const sent = new Map(); // throttle: userId|collapse -> ms

  function status() {
    return { enabled: flag, ios: Boolean(apns), android: Boolean(fcm), web: Boolean(web), active };
  }

  async function tokensFor(userId) {
    return db().prepare(`SELECT token, platform FROM device_tokens WHERE user_id=?`).all(Number(userId));
  }
  async function dropToken(token) {
    try { await db().prepare(`DELETE FROM device_tokens WHERE token=?`).run(token); } catch (_) {}
  }
  async function webSubsFor(userId) {
    if (!web) return [];
    try { return await db().prepare(`SELECT endpoint, p256dh, auth FROM web_push_subs WHERE user_id=?`).all(Number(userId)); } catch (_) { return []; }
  }
  async function dropWebSub(endpoint) {
    try { await db().prepare(`DELETE FROM web_push_subs WHERE endpoint=?`).run(endpoint); } catch (_) {}
  }

  // Called for every websocket event. `online` means the person has the app open and visible.
  async function notify(userId, payload, ctx) {
    try {
      userId = Number(userId);
      const note0 = describeEvent(payload, {});
      if (!note0) return { skipped: "type" };
      const kind = note0.kind || note0.data && note0.data.type || "event";
      if (!active) { log("skipped", "off", "user", userId, "type", kind); return { skipped: "off" }; }
      if (note0.actorId === userId) return { skipped: "self" };
      if (ctx && ctx.online) { log("skipped", "app-visible", "user", userId, "type", kind); return { skipped: "online" }; }
      const row = await db().prepare(`SELECT id, push_enabled FROM users WHERE id=?`).get(userId);
      if (!row) return { skipped: "nouser" };
      // Invite-only gate: accounts that aren't approved get no pushes (APNs, FCM or web push).
      if (accessAllowed && !(await accessAllowed(userId))) { log("skipped", "invite-only", "user", userId, "type", kind); return { skipped: "invite_only" }; }
      if (row.push_enabled != null && Number(row.push_enabled) === 0) { log("skipped", "disabled", "user", userId, "type", kind); return { skipped: "optout" }; }
      let note = note0;
      if (note0.kind === "like") {
        if (canSeeLike && !(await canSeeLike(userId, note0.actorId))) return { skipped: "hidden" };
        const revealed = isPlusUser ? Boolean(await isPlusUser(userId)) : false;
        note = describeEvent(payload, { likeRevealed: revealed });
      }
      const key = userId + "|" + note.collapse;
      const now = Date.now();
      if (now - (sent.get(key) || 0) < 4000) return { skipped: "throttled" };
      sent.set(key, now);
      if (sent.size > 5000) { for (const [k, t] of sent) if (now - t > 60000) sent.delete(k); }
      const tokens = await tokensFor(userId);
      const subs = await webSubsFor(userId);
      if (!tokens.length && !subs.length) { log("skipped", "no-tokens", "user", userId, "type", kind); return { sent: 0 }; }
      let n = 0;
      for (const t of tokens) {
        const sender = senderFor[t.platform];
        if (!sender) { log("skipped", "no-sender", "user", userId, "platform", t.platform); continue; }
        const r = await sender.send(t.token, note);
        if (r && r.ok) { n += 1; log("sent", t.platform, "user", userId, "type", kind, "status", 200); }
        else if (r && r.dead) { log("send failed, token removed", t.platform, "user", userId, r.status || "", r.reason || ""); await dropToken(t.token); }
        else if (r) log("send failed", t.platform, "user", userId, r.status || "", r.reason || "");
      }
      // Never log the endpoint or keys: the endpoint is a bearer address for that browser.
      for (const sub of subs) {
        const r = await web.send(sub, note);
        if (r && r.ok) { n += 1; log("sent", "web", "user", userId, "type", kind, "status", r.status || 201); }
        else if (r && r.dead) { log("send failed, subscription removed", "web", "user", userId, r.status || ""); await dropWebSub(sub.endpoint); }
        else if (r) log("send failed", "web", "user", userId, r.status || "", r.reason || "");
      }
      return { sent: n };
    } catch (err) {
      console.error("[push] notify failed:", err && err.message || err);
      return { error: true };
    }
  }

  async function register(userId, token, platform) {
    token = String(token || "").trim();
    platform = String(platform || "").toLowerCase();
    if (!TOKEN_RE.test(token) || !PLATFORMS.has(platform)) return false;
    const now = new Date().toISOString();
    await db().prepare(`DELETE FROM device_tokens WHERE token=?`).run(token);
    await db().prepare(`INSERT INTO device_tokens (token, user_id, platform, created_at, last_seen) VALUES (?,?,?,?,?)`).run(token, Number(userId), platform, now, now);
    return true;
  }

  async function registerWeb(userId, subscription) {
    const sub = cleanWebSubscription(subscription);
    if (!sub) return false;
    const now = new Date().toISOString();
    await db().prepare(`DELETE FROM web_push_subs WHERE endpoint=?`).run(sub.endpoint);
    await db().prepare(`INSERT INTO web_push_subs (endpoint, user_id, p256dh, auth, created_at, last_seen) VALUES (?,?,?,?,?,?)`).run(sub.endpoint, Number(userId), sub.p256dh, sub.auth, now, now);
    return true;
  }

  function install({ app, auth }) {
    // Public key only; the browser needs it to subscribe. Empty when web push is off.
    app.get("/api/push/web/key", (_req, res) => {
      res.json({ enabled: Boolean(flag && web), publicKey: flag && web ? web.publicKey : "" });
    });
    app.post("/api/push/web/subscribe", auth, async (req, res) => {
      const ok = await registerWeb(req.user.id, req.body && req.body.subscription);
      log("register", ok ? "ok" : "invalid-subscription", "user", Number(req.user.id), "platform", "web");
      if (!ok) return res.status(400).json({ error: "Invalid push subscription." });
      res.json({ ok: true, enabled: req.user.push_enabled == null || Number(req.user.push_enabled) !== 0 });
    });
    app.post("/api/push/web/unsubscribe", auth, async (req, res) => {
      const endpoint = String((req.body && req.body.endpoint) || "").trim().slice(0, 1024);
      if (endpoint) await db().prepare(`DELETE FROM web_push_subs WHERE endpoint=? AND user_id=?`).run(endpoint, Number(req.user.id));
      res.json({ ok: true });
    });
    app.post("/api/push/register", auth, async (req, res) => {
      const ok = await register(req.user.id, req.body && req.body.token, req.body && req.body.platform);
      log("register", ok ? "ok" : "invalid-token", "user", Number(req.user.id), "platform", String((req.body && req.body.platform) || "").toLowerCase().slice(0, 10));
      if (!ok) return res.status(400).json({ error: "Invalid device token." });
      res.json({ ok: true, enabled: req.user.push_enabled == null || Number(req.user.push_enabled) !== 0 });
    });
    app.post("/api/push/unregister", auth, async (req, res) => {
      const token = String((req.body && req.body.token) || "").trim();
      if (token) await db().prepare(`DELETE FROM device_tokens WHERE token=? AND user_id=?`).run(token, Number(req.user.id));
      res.json({ ok: true });
    });
    app.put("/api/me/push-settings", auth, async (req, res) => {
      const b = req.body || {};
      const on = !(b.enabled === false || b.enabled === 0 || b.enabled === "0");
      await db().prepare(`UPDATE users SET push_enabled=? WHERE id=?`).run(on ? 1 : 0, Number(req.user.id));
      res.json({ ok: true, pushEnabled: on });
    });
  }

  return { notify, register, registerWeb, install, status, describeEvent };
}

async function migratePush(db) {
  const pg = db.driver === "postgres";
  await db.exec(`CREATE TABLE IF NOT EXISTS device_tokens (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    platform TEXT NOT NULL,
    created_at TEXT,
    last_seen TEXT
  )`);
  try { await db.exec(`CREATE INDEX IF NOT EXISTS device_tokens_user ON device_tokens (user_id)`); } catch (_) {}
  // Web Push subscriptions (website / Home Screen web app). Additive.
  await db.exec(`CREATE TABLE IF NOT EXISTS web_push_subs (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT,
    last_seen TEXT
  )`);
  try { await db.exec(`CREATE INDEX IF NOT EXISTS web_push_subs_user ON web_push_subs (user_id)`); } catch (_) {}
  if (pg) await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS push_enabled INTEGER DEFAULT 1`);
  else { try { await db.exec(`ALTER TABLE users ADD COLUMN push_enabled INTEGER DEFAULT 1`); } catch (_) {} }
}

function publicSelf(user) {
  return { pushEnabled: !(user && user.push_enabled != null && Number(user.push_enabled) === 0) };
}

module.exports = { createPush, describeEvent, migratePush, publicSelf, makeApns, makeFcm, makeWebPush, cleanWebSubscription, firstName };
