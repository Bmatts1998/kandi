"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("os");
const path = require("path");
const scan = require("../src/media-scan");
const moderation = require("../src/moderation");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe("media-scan helpers", () => {
  test("decides hold vs clear from scores", () => {
    assert.equal(scan.NUDITY_HOLD_THRESHOLD, 0.8);
    assert.equal(scan.SIGHTENGINE_MODELS, "nudity-2.1");
    assert.equal(scan.decideFromScores({ nudityScore: 0.2, minorScore: 0.1 }).action, "clear");
    assert.equal(scan.decideFromScores({ nudityScore: 0.79, minorScore: 0 }).action, "clear");
    assert.equal(scan.decideFromScores({ nudityScore: 0.8, minorScore: 0 }).action, "hold");
    assert.match(scan.decideFromScores({ nudityScore: 0.8, minorScore: 0 }).reason, /nudity/i);
    assert.equal(scan.decideFromScores({ nudityScore: 0.1, minorScore: 0.7 }).priority, 1);
    assert.match(scan.decideFromScores({ nudityScore: 0.1, minorScore: 0.7 }).reason, /minor/i);
  });

  test("parses Sightengine and Hive payloads", () => {
    const se = scan.parseSightengine({ nudity: { sexual_activity: 0.9, sexual_display: 0.1 }, faces: [] });
    assert.equal(se.action, "hold");
    const hive = scan.parseHive({ classes: [{ class: "general_nsfw", score: 0.91 }] });
    assert.equal(hive.action, "hold");
    const clear = scan.parseSightengine({ nudity: { none: 0.99 }, faces: [] });
    assert.equal(clear.action, "clear");
    const suggestive = scan.parseSightengine({ nudity: { very_suggestive: 0.95, suggestive: 0.9, sexual_activity: 0.1, erotica: 0.2 }, faces: [] });
    assert.equal(suggestive.action, "clear");
    const mid = scan.parseSightengine({ nudity: { erotica: 0.6 }, faces: [] });
    assert.equal(mid.action, "clear");
    const explicit = scan.parseSightengine({ nudity: { sexual_display: 0.81 }, faces: [] });
    assert.equal(explicit.action, "hold");
  });

  test("provider errors fail SAFE: the file is held for manual review (Dec 9 2026)", async () => {
    const updates = [];
    const db = {
      prepare(sql) {
        return {
          run(...args) { updates.push({ sql, args }); return Promise.resolve(); },
          get() { return Promise.resolve(null); },
        };
      },
    };
    const result = await scan.reviewUpload({
      db,
      fileId: "abc",
      buffer: PNG,
      mime: "image/png",
      env: { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "error" },
    });
    assert.equal(result.action, "hold");
    assert.equal(result.failSafe, true);
    assert.match(result.reason, /couldn't check this photo/);
    const mark = updates.find((u) => /scan_status/.test(u.sql));
    assert.ok(mark, "markFile should record scan_status");
    assert.equal(mark.args[0], "error");
    assert.equal(mark.args[3], 1); // held (fail safe, never passes unscanned)
  });

  test("trafficking and under-18 reasons are high priority", () => {
    assert.equal(moderation.isHighPriorityReason("Human trafficking / exploitation"), true);
    assert.equal(moderation.isHighPriorityReason("Under 18"), true);
    assert.equal(moderation.isHighPriorityReason("Spam"), false);
  });

  test("no provider means the hook is skipped", () => {
    assert.equal(scan.configuredProvider({}), "none");
    assert.equal(scan.configuredProvider({ MEDIA_SCAN_PROVIDER: "mock" }), "mock");
    assert.equal(scan.configuredProvider({ SIGHTENGINE_API_USER: "u", SIGHTENGINE_API_SECRET: "s" }), "sightengine");
  });
});

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-scan-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "1", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", NODE_ENV: "production", MEDIA_SCAN_PROVIDER: "mock", ...extraEnv };
  delete env.DATABASE_URL;
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { child, base, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

describe("flagged uploads are held", () => {
  let srv;
  before(async () => { srv = startServer({ MEDIA_SCAN_MOCK_RESULT: "nudity" }); await srv.ready; });
  after(() => srv && srv.stop());

  test("a flagged photo is not visible to other members", async () => {
    let cookie = "";
    const call = async (method, url, body) => {
      const res = await fetch(srv.base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const sc = res.headers.get("set-cookie");
      if (sc) cookie = sc.split(";")[0];
      return { status: res.status, data: await res.json().catch(() => ({})) };
    };
    const r0 = await call("POST", "/api/signup", { username: "scan_up", password: "test-pass-123", name: "Scanner", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "scan_up@example.com", meetIntent: "both" });
    assert.equal(r0.status, 200, JSON.stringify(r0.data));
    const fd = new FormData();
    fd.append("photo", new Blob([PNG], { type: "image/png" }), "x.png");
    const up = await fetch(srv.base + "/api/me/photo", { method: "POST", headers: { Cookie: cookie }, body: fd });
    const data = await up.json();
    assert.equal(up.status, 200, JSON.stringify(data));
    assert.equal(data.held, true);
    const held = (data.user.media || []).filter((p) => p.held);
    assert.ok(held.length >= 1, "owner still sees the held photo");
    const url = held[0].url;
    const selfGet = await fetch(srv.base + url, { headers: { Cookie: cookie } });
    assert.ok(selfGet.status === 200 || selfGet.status === 302, "owner can load held media, got " + selfGet.status);

    const other = await fetch(srv.base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "orion", password: "plur-demo" }) });
    const otherCookie = (other.headers.get("set-cookie") || "").split(";")[0];
    const disc = await fetch(srv.base + "/api/discover", { headers: { Cookie: otherCookie } });
    const people = (await disc.json()).people || [];
    const seen = people.find((p) => p.username === "scan_up");
    if (seen) {
      assert.ok(!(seen.media || []).some((m) => m.held), "held flag is not shown publicly");
      assert.ok(!(seen.media || []).some((m) => m.url === url), "held url is hidden from discover");
    }
    const stranger = await fetch(srv.base + url);
    assert.equal(stranger.status, 404);
  });
});
