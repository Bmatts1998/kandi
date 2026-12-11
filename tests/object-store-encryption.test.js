"use strict";
// Default server-side encryption (SSE-B2) for the upload bucket, against a local fake S3 endpoint.
// Real credentials are never used; the secret below is a test value and must never appear in output.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");

const SECRET = "test-secret-do-not-log-1234567890";
let mode = "ok"; // ok | denied | already
let encConfigured = false;
const calls = [];
const objects = { "public/photos/1/a": true, "public/photos/1/b": false, "private/selfies/2/c": false, "private/chat/3/d": true, "public/videos/4/e": false };

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  calls.push(req.method + " " + u.pathname + (u.search || ""));
  assert.ok(/AWS4-HMAC-SHA256 Credential=/.test(req.headers.authorization || ""), "requests are signed");
  assert.ok(!String(req.headers.authorization).includes(SECRET), "the secret is never sent");
  const send = (code, body, headers) => { res.writeHead(code, Object.assign({ "Content-Type": "application/xml" }, headers || {})); res.end(body || ""); };
  if (u.pathname === "/bkt" && u.searchParams.has("encryption")) {
    if (req.method === "GET") {
      if (mode === "already" || encConfigured) return send(200, "<ServerSideEncryptionConfiguration><Rule><ApplyServerSideEncryptionByDefault><SSEAlgorithm>AES256</SSEAlgorithm></ApplyServerSideEncryptionByDefault></Rule></ServerSideEncryptionConfiguration>");
      return send(404, "<Error><Code>ServerSideEncryptionConfigurationNotFoundError</Code></Error>");
    }
    if (req.method === "PUT") {
      let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => {
        if (mode === "denied") return send(403, "<Error><Code>AccessDenied</Code><Message>not allowed</Message></Error>");
        assert.match(b, /<SSEAlgorithm>AES256<\/SSEAlgorithm>/);
        assert.ok(req.headers["content-md5"], "Content-MD5 sent");
        encConfigured = true; send(200);
      });
      return;
    }
  }
  if (u.pathname === "/bkt" && u.searchParams.get("list-type") === "2") {
    const keys = Object.keys(objects);
    const tok = u.searchParams.get("continuation-token");
    const page = tok ? keys.slice(2) : keys.slice(0, 2);
    const more = !tok;
    return send(200, "<ListBucketResult><IsTruncated>" + more + "</IsTruncated>" + (more ? "<NextContinuationToken>t1</NextContinuationToken>" : "") + page.map((k) => "<Contents><Key>" + k + "</Key></Contents>").join("") + "</ListBucketResult>");
  }
  if (req.method === "HEAD" && u.pathname.startsWith("/bkt/")) {
    const key = u.pathname.slice(5);
    if (!(key in objects)) return send(404);
    return send(200, "", objects[key] ? { "x-amz-server-side-encryption": "AES256" } : {});
  }
  send(400, "<Error><Code>Unexpected</Code></Error>");
});

let port;
before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
  Object.assign(process.env, { KANDI_S3_ENDPOINT: "http://127.0.0.1:" + port, KANDI_S3_BUCKET: "bkt", KANDI_S3_ACCESS_KEY_ID: "testkey", KANDI_S3_SECRET_ACCESS_KEY: SECRET, KANDI_S3_REGION: "us-west-004", KANDI_S3_FORCE_PATH_STYLE: "true" });
});
after(() => server.close());

describe("object-store default encryption (SSE-B2)", () => {
  const os = require("../src/object-store");

  test("turns on AES256 default encryption when the bucket has none, and verifies it", async () => {
    mode = "ok"; encConfigured = false; calls.length = 0;
    const r = await os.ensureDefaultEncryption();
    assert.equal(r.state, "turned_on");
    assert.deepEqual(calls.map((c) => c.split("?")[0]), ["GET /bkt", "PUT /bkt", "GET /bkt"]);
    assert.ok(!calls.some((c) => /^(DELETE|POST)/.test(c)), "nothing is deleted or rewritten");
  });

  test("leaves a bucket that already has AES256 default encryption alone", async () => {
    mode = "already"; calls.length = 0;
    const r = await os.ensureDefaultEncryption();
    assert.equal(r.state, "already_on");
    assert.deepEqual(calls.map((c) => c.split("?")[0]), ["GET /bkt"]);
  });

  test("a key without permission: reports what is needed, no workaround, no other writes", async () => {
    mode = "denied"; encConfigured = false; calls.length = 0;
    const r = await os.ensureDefaultEncryption();
    assert.equal(r.state, "failed");
    assert.equal(r.status, 403);
    assert.equal(r.code, "AccessDenied");
    assert.match(r.needs, /writeBucketEncryption/);
    assert.ok(!JSON.stringify(r).includes(SECRET));
    assert.deepEqual(calls.filter((c) => !c.startsWith("GET")).map((c) => c.split("?")[0]), ["PUT /bkt"]);
  });

  test("inventory counts encrypted and unencrypted objects across pages, read-only", async () => {
    calls.length = 0;
    const inv = await os.encryptionInventory();
    assert.deepEqual({ state: inv.state, objects: inv.objects, encrypted: inv.encrypted, unencrypted: inv.unencrypted, unknown: inv.unknown }, { state: "ok", objects: 5, encrypted: 2, unencrypted: 3, unknown: 0 });
    assert.ok(calls.every((c) => c.startsWith("GET") || c.startsWith("HEAD")), "read-only");
    assert.ok(!JSON.stringify(inv).includes("selfies"), "no object names in the result");
  });

  test("not configured: does nothing", async () => {
    const saved = process.env.KANDI_S3_BUCKET; delete process.env.KANDI_S3_BUCKET;
    try { assert.equal((await os.ensureDefaultEncryption()).state, "disabled"); } finally { process.env.KANDI_S3_BUCKET = saved; }
  });
});
