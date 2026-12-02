"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-health-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT"]) delete env[k];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 50);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

describe("health checks and request logs", () => {
  let srv;
  before(async () => {
    srv = startServer();
    await srv.ready;
  });
  after(() => srv && srv.stop());

  test("/api/health stays a fast liveness probe without a db field", async () => {
    const t0 = Date.now();
    const res = await fetch(srv.base + "/api/health");
    const ms = Date.now() - t0;
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.name, "kandi");
    assert.equal(data.db, undefined);
    assert.ok(ms < 2000, "liveness should be fast, took " + ms + "ms");
  });

  test("/api/health/deep pings the database and reports latency", async () => {
    const res = await fetch(srv.base + "/api/health/deep");
    const data = await res.json();
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.equal(data.ok, true);
    assert.equal(data.name, "kandi");
    assert.ok(data.db && data.db.ok === true, JSON.stringify(data));
    assert.equal(typeof data.db.ms, "number");
    assert.ok(data.db.ms >= 0 && data.db.ms < 2000, "ping ms " + data.db.ms);
    assert.ok(["sqlite", "postgres"].includes(data.db.driver));
    assert.equal(data.db.error, undefined);
    const raw = JSON.stringify(data);
    assert.ok(!/postgres:\/\//i.test(raw) && !/DATABASE_URL/i.test(raw), "must not expose connection details");
  });

  test("stdout logs method, path, status, and duration, without query strings", async () => {
    await fetch(srv.base + "/api/health/deep?token=supersecretqueryvalue");
    // Give the finish handler a moment to write.
    await new Promise((r) => setTimeout(r, 80));
    const out = srv.log();
    assert.match(out, /\[http\] GET \/api\/health\/deep 200 \d+ms/);
    assert.doesNotMatch(out, /supersecretqueryvalue/);
    assert.doesNotMatch(out, /token=super/);
  });
});
