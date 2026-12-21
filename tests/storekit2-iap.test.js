"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const express = require("express");

const iap = require("../src/iap");
const plusPlans = require("../src/plus-plans");
const stripeBilling = require("../src/stripe-billing");
const founding = require("../src/founding");
process.env.DATABASE_URL = "";
process.env.SEED_ON_BOOT = "0";
const earlyTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-iap-test-"));
process.env.KANDI_SQLITE_PATH = path.join(earlyTmpDir, "test.db");
const { open } = require("../src/db");

const rootDir = path.join(__dirname, "..");

function b64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToDerB64(pem) {
  return pem.replace(/-----BEGIN CERTIFICATE-----/g, "")
    .replace(/-----END CERTIFICATE-----/g, "")
    .replace(/\s+/g, "");
}

/**
 * Generate a real P-256 X.509 cert chain (Root CA -> Intermediate CA -> Leaf)
 * using openssl in a temporary directory.
 */
function generateCertChain(tmpDir, label = "apple-test") {
  const dir = path.join(tmpDir, label);
  fs.mkdirSync(dir, { recursive: true });
  const run = (args) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });

  // Root CA
  run(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", "root.key"]);
  fs.writeFileSync(path.join(dir, "ca.ext"), "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n");
  run(["req", "-new", "-x509", "-key", "root.key", "-sha256", "-days", "30", "-subj", "/CN=Test Apple Root " + label, "-out", "root.pem", "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"]);

  // Intermediate CA
  run(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", "inter.key"]);
  run(["req", "-new", "-key", "inter.key", "-subj", "/CN=Test Apple Inter " + label, "-out", "inter.csr"]);
  run(["x509", "-req", "-in", "inter.csr", "-CA", "root.pem", "-CAkey", "root.key", "-CAcreateserial", "-sha256", "-days", "30", "-extfile", "ca.ext", "-out", "inter.pem"]);

  // Leaf
  run(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", "leaf.key"]);
  run(["req", "-new", "-key", "leaf.key", "-subj", "/CN=Test Apple Leaf " + label, "-out", "leaf.csr"]);
  fs.writeFileSync(path.join(dir, "leaf.ext"), "basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature\n");
  run(["x509", "-req", "-in", "leaf.csr", "-CA", "inter.pem", "-CAkey", "inter.key", "-CAcreateserial", "-sha256", "-days", "30", "-extfile", "leaf.ext", "-out", "leaf.pem"]);

  const rootPem = fs.readFileSync(path.join(dir, "root.pem"), "utf8");
  const interPem = fs.readFileSync(path.join(dir, "inter.pem"), "utf8");
  const leafPem = fs.readFileSync(path.join(dir, "leaf.pem"), "utf8");
  const leafKeyPem = fs.readFileSync(path.join(dir, "leaf.key"), "utf8");

  return {
    rootPem,
    interPem,
    leafPem,
    leafKeyPem,
    x5c: [pemToDerB64(leafPem), pemToDerB64(interPem), pemToDerB64(rootPem)],
  };
}

function signJws(payload, chain, { alg = "ES256", x5c = chain.x5c } = {}) {
  const header = { alg, x5c };
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const sig = crypto.sign("sha256", Buffer.from(h + "." + p, "utf8"), {
    key: chain.leafKeyPem,
    dsaEncoding: "ieee-p1363",
  });
  return h + "." + p + "." + b64url(sig);
}

describe("StoreKit 2 Apple IAP — JWS verification, endpoints, notifications & UI", () => {
  let tmpDir;
  let trustedChain;
  let untrustedChain;
  let db;
  let server;
  let baseUrl;
  let currentUserId = 1;
  let prevIapEnabled;
  let prevAllowSandbox;

  before(async () => {
    prevIapEnabled = process.env.IAP_ENABLED;
    prevAllowSandbox = process.env.APPLE_IAP_ALLOW_SANDBOX;
    tmpDir = earlyTmpDir;
    trustedChain = generateCertChain(tmpDir, "trusted");
    untrustedChain = generateCertChain(tmpDir, "untrusted");

    db = await open();
    await db.prepare("INSERT INTO users (id, username, name, age, password_hash, email, is_founder) VALUES (1, ?, ?, 25, ?, ?, 1)").run("alice", "Alice", "hash", "alice@example.com");
    await db.prepare("INSERT INTO users (id, username, name, age, password_hash, email) VALUES (2, ?, ?, 26, ?, ?)").run("bob", "Bob", "hash", "bob@example.com");

    const app = express();
    app.use(express.json());
    const fakeAuth = async (req, res, next) => {
      const uid = Number(req.headers["x-test-user"] || currentUserId);
      const user = await db.prepare("SELECT * FROM users WHERE id=?").get(uid);
      if (!user) return res.status(401).json({ error: "unauthorized" });
      req.user = user;
      next();
    };
    iap.installIapRoutes({
      app,
      getDb: () => db,
      auth: fakeAuth,
      isNativeIosClient: (req) => req.headers["x-kandi-client"] === "ios",
      publicUser: (u, extra) => ({ id: u.id, username: u.username, subscription: u.subscription, ...(extra || {}) }),
      selfBillingExtra: (u, req) => ({
        billing: stripeBilling.publicBillingForUser(u, stripeBilling.getConfig(), { ios: req.headers["x-kandi-client"] === "ios" }),
      }),
      founding,
      trustedRoots: [trustedChain.rootPem],
    });
    server = app.listen(0);
    const addr = server.address();
    baseUrl = "http://127.0.0.1:" + addr.port;
  });

  after(async () => {
    if (prevIapEnabled === undefined) delete process.env.IAP_ENABLED;
    else process.env.IAP_ENABLED = prevIapEnabled;
    if (prevAllowSandbox === undefined) delete process.env.APPLE_IAP_ALLOW_SANDBOX;
    else process.env.APPLE_IAP_ALLOW_SANDBOX = prevAllowSandbox;
    if (server) await new Promise((r) => server.close(r));
    if (db && db.close) await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function postJson(urlPath, body, headers = {}) {
    const resp = await fetch(baseUrl + urlPath, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const json = await resp.json();
    return { status: resp.status, json };
  }

  test("embedded Apple Root CA - G3 certificate matches official Apple SHA-256 fingerprint", () => {
    const cert = new crypto.X509Certificate(iap.APPLE_ROOT_CA_G3_PEM);
    assert.equal(cert.fingerprint256, "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79");
  });

  test("IAP_ENABLED off keeps endpoints returning 503 and iOS /api/plans as iap_coming_soon", async () => {
    delete process.env.IAP_ENABLED;
    assert.equal(iap.iapEnabled(), false);
    const r1 = await postJson("/api/iap/verify", { signedTransactionInfo: "a.b.c" });
    assert.equal(r1.status, 503);
    assert.equal(r1.json.code, "iap_coming_soon");
    const r2 = await postJson("/api/iap/restore", { signedTransactions: [] });
    assert.equal(r2.status, 503);
    const r3 = await postJson("/api/iap/apple-notifications", { signedPayload: "a.b.c" });
    assert.equal(r3.status, 503);
    const plans = stripeBilling.publicPlans(stripeBilling.getConfig(), { ios: true });
    assert.equal(plans.store, "iap_coming_soon");
    assert.equal(plans.paymentsEnabled, false);
  });

  test("valid JWS activates Plus for founding, monthly, and yearly and is idempotent", async () => {
    process.env.IAP_ENABLED = "1";
    delete process.env.APPLE_IAP_ALLOW_SANDBOX;
    const future = Date.now() + 30 * 24 * 3600 * 1000;

    // 1. Founding ($4.99/mo)
    const foundingJws = signJws({
      transactionId: "tx-1001",
      originalTransactionId: "orig-1000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.founding",
      environment: "Production",
      expiresDate: future,
    }, trustedChain);
    const res1 = await postJson("/api/iap/verify", { signedTransactionInfo: foundingJws }, { "x-test-user": "1", "x-kandi-client": "ios" });
    assert.equal(res1.status, 200);
    assert.equal(res1.json.ok, true);
    assert.equal(res1.json.entitlement.tier, "founding");
    assert.equal(res1.json.entitlement.planKey, "founding_monthly");
    assert.equal(res1.json.user.subscription, "plus");
    assert.equal(res1.json.user.billing.store, "apple");
    assert.equal(res1.json.user.billing.iapEnabled, true);

    // Idempotent re-verify by same user
    const res1b = await postJson("/api/iap/verify", { signedTransactionInfo: foundingJws }, { "x-test-user": "1" });
    assert.equal(res1b.status, 200);
    assert.equal(res1b.json.entitlement.originalTransactionId, "orig-1000");

    // 2. Monthly ($7.99/mo) and Yearly ($69.99/yr)
    const monthlyJws = signJws({
      transactionId: "tx-2001",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: future,
    }, trustedChain);
    const res2 = await postJson("/api/iap/verify", { signedTransactionInfo: monthlyJws }, { "x-test-user": "2" });
    assert.equal(res2.status, 200);
    assert.equal(res2.json.entitlement.tier, "monthly");
    assert.equal(res2.json.user.subscription, "plus");

    const yearlyJws = signJws({
      transactionId: "tx-2002",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.yearly",
      environment: "Production",
      expiresDate: future + 335 * 24 * 3600 * 1000,
    }, trustedChain);
    const res3 = await postJson("/api/iap/verify", { signedTransactionInfo: yearlyJws }, { "x-test-user": "2" });
    assert.equal(res3.status, 200);
    assert.equal(res3.json.entitlement.tier, "yearly");
    assert.equal(res3.json.entitlement.planKey, "plus_yearly");
  });

  test("rejects tampered JWS, untrusted root, wrong bundleId, unknown productId, expired, revoked, sandbox when disallowed, and cross-user replay", async () => {
    process.env.IAP_ENABLED = "1";
    delete process.env.APPLE_IAP_ALLOW_SANDBOX;
    const future = Date.now() + 7 * 24 * 3600 * 1000;

    // Tampered payload
    const validJws = signJws({
      transactionId: "tx-3001",
      originalTransactionId: "orig-3000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: future,
    }, trustedChain);
    const parts = validJws.split(".");
    const tamperedPayload = b64url(JSON.stringify({
      transactionId: "tx-3001",
      originalTransactionId: "orig-3000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.yearly",
      environment: "Production",
      expiresDate: future,
    }));
    const rTamper = await postJson("/api/iap/verify", { signedTransactionInfo: parts[0] + "." + tamperedPayload + "." + parts[2] }, { "x-test-user": "1" });
    assert.equal(rTamper.status, 400);
    assert.equal(rTamper.json.code, "iap_invalid_signature");

    // Untrusted root CA
    const untrustedJws = signJws({
      transactionId: "tx-3002",
      originalTransactionId: "orig-3002",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: future,
    }, untrustedChain);
    const rUntrusted = await postJson("/api/iap/verify", { signedTransactionInfo: untrustedJws }, { "x-test-user": "1" });
    assert.equal(rUntrusted.status, 400);
    assert.equal(rUntrusted.json.code, "iap_untrusted_root");

    // Wrong bundleId
    const badBundle = signJws({
      transactionId: "tx-3003",
      originalTransactionId: "orig-3003",
      bundleId: "com.evil.otherapp",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: future,
    }, trustedChain);
    const rBundle = await postJson("/api/iap/verify", { signedTransactionInfo: badBundle }, { "x-test-user": "1" });
    assert.equal(rBundle.status, 400);
    assert.equal(rBundle.json.code, "iap_bundle_mismatch");

    // Unknown productId
    const badProd = signJws({
      transactionId: "tx-3004",
      originalTransactionId: "orig-3004",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.lifetime.fake",
      environment: "Production",
      expiresDate: future,
    }, trustedChain);
    const rProd = await postJson("/api/iap/verify", { signedTransactionInfo: badProd }, { "x-test-user": "1" });
    assert.equal(rProd.status, 400);
    assert.equal(rProd.json.code, "iap_unknown_product");

    // Expired transaction
    const expiredJws = signJws({
      transactionId: "tx-3005",
      originalTransactionId: "orig-3005",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: Date.now() - 60000,
    }, trustedChain);
    const rExp = await postJson("/api/iap/verify", { signedTransactionInfo: expiredJws }, { "x-test-user": "1" });
    assert.equal(rExp.status, 400);
    assert.equal(rExp.json.code, "iap_expired");

    // Revoked transaction
    const revokedJws = signJws({
      transactionId: "tx-3006",
      originalTransactionId: "orig-3006",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: future,
      revocationDate: Date.now() - 1000,
    }, trustedChain);
    const rRev = await postJson("/api/iap/verify", { signedTransactionInfo: revokedJws }, { "x-test-user": "1" });
    assert.equal(rRev.status, 400);
    assert.equal(rRev.json.code, "iap_revoked");

    // Sandbox rejected when APPLE_IAP_ALLOW_SANDBOX is not 1, accepted when 1
    const sandboxJws = signJws({
      transactionId: "tx-3007",
      originalTransactionId: "orig-3007",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Sandbox",
      expiresDate: future,
    }, trustedChain);
    const rSandOff = await postJson("/api/iap/verify", { signedTransactionInfo: sandboxJws }, { "x-test-user": "1" });
    assert.equal(rSandOff.status, 400);
    assert.equal(rSandOff.json.code, "iap_sandbox_disallowed");
    process.env.APPLE_IAP_ALLOW_SANDBOX = "1";
    const rSandOn = await postJson("/api/iap/verify", { signedTransactionInfo: sandboxJws }, { "x-test-user": "1" });
    assert.equal(rSandOn.status, 200);
    assert.equal(rSandOn.json.entitlement.environment, "Sandbox");
    delete process.env.APPLE_IAP_ALLOW_SANDBOX;

    // Replay across different user rejected with 409
    const replayJws = signJws({
      transactionId: "tx-1001",
      originalTransactionId: "orig-1000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.founding",
      environment: "Production",
      expiresDate: future,
    }, trustedChain);
    const rReplay = await postJson("/api/iap/verify", { signedTransactionInfo: replayJws }, { "x-test-user": "2" });
    assert.equal(rReplay.status, 409);
    assert.equal(rReplay.json.code, "iap_already_linked");
  });

  test("restore endpoint selects latest active entitlement and skips expired ones", async () => {
    process.env.IAP_ENABLED = "1";
    const expiredJws = signJws({
      transactionId: "tx-4001",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.monthly",
      environment: "Production",
      expiresDate: Date.now() - 5000,
    }, trustedChain);
    const activeJws = signJws({
      transactionId: "tx-4002",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.yearly",
      environment: "Production",
      expiresDate: Date.now() + 90 * 24 * 3600 * 1000,
    }, trustedChain);
    const res = await postJson("/api/iap/restore", { signedTransactions: [expiredJws, activeJws] }, { "x-test-user": "2" });
    assert.equal(res.status, 200);
    assert.equal(res.json.restored, true);
    assert.equal(res.json.entitlement.tier, "yearly");
    assert.equal(res.json.user.subscription, "plus");
  });

  test("App Store Server Notifications V2 handles DID_RENEW, EXPIRED, REVOKE, and REFUND", async () => {
    process.env.IAP_ENABLED = "1";
    const nextExpiry = Date.now() + 60 * 24 * 3600 * 1000;

    // DID_RENEW extends expiry and keeps Plus active
    const renewTx = signJws({
      transactionId: "tx-5001",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.yearly",
      environment: "Production",
      expiresDate: nextExpiry,
    }, trustedChain);
    const renewInfo = signJws({ autoRenewStatus: 1 }, trustedChain);
    const renewNotif = signJws({
      notificationType: "DID_RENEW",
      notificationUUID: "uuid-renew-1",
      data: {
        bundleId: "com.marshandbarb.kandi",
        environment: "Production",
        signedTransactionInfo: renewTx,
        signedRenewalInfo: renewInfo,
      },
    }, trustedChain);
    const rRenew = await postJson("/api/iap/apple-notifications", { signedPayload: renewNotif });
    assert.equal(rRenew.status, 200);
    assert.equal(rRenew.json.handled, true);
    assert.equal(rRenew.json.entitlement.status, "active");
    let bob = await db.prepare("SELECT * FROM users WHERE id=2").get();
    assert.equal(bob.subscription, "plus");
    assert.equal(bob.subscription_status, "active");

    // EXPIRED removes Plus
    const expiredTx = signJws({
      transactionId: "tx-5001",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.yearly",
      environment: "Production",
      expiresDate: Date.now() - 1000,
    }, trustedChain);
    const expNotif = signJws({
      notificationType: "EXPIRED",
      notificationUUID: "uuid-exp-1",
      data: {
        bundleId: "com.marshandbarb.kandi",
        environment: "Production",
        signedTransactionInfo: expiredTx,
      },
    }, trustedChain);
    const rExp = await postJson("/api/iap/apple-notifications", { signedPayload: expNotif });
    assert.equal(rExp.status, 200);
    assert.equal(rExp.json.entitlement.active, false);
    bob = await db.prepare("SELECT * FROM users WHERE id=2").get();
    assert.equal(bob.subscription, null);
    assert.equal(bob.subscription_status, "expired");

    // Re-subscribe then REFUND revokes Plus
    const subNotif = signJws({
      notificationType: "SUBSCRIBED",
      notificationUUID: "uuid-sub-2",
      data: { bundleId: "com.marshandbarb.kandi", environment: "Production", signedTransactionInfo: renewTx },
    }, trustedChain);
    await postJson("/api/iap/apple-notifications", { signedPayload: subNotif });
    bob = await db.prepare("SELECT * FROM users WHERE id=2").get();
    assert.equal(bob.subscription, "plus");

    const refundTx = signJws({
      transactionId: "tx-5001",
      originalTransactionId: "orig-2000",
      bundleId: "com.marshandbarb.kandi",
      productId: "com.marshandbarb.kandi.plus.yearly",
      environment: "Production",
      expiresDate: nextExpiry,
      revocationDate: Date.now(),
    }, trustedChain);
    const refundNotif = signJws({
      notificationType: "REFUND",
      notificationUUID: "uuid-ref-1",
      data: { bundleId: "com.marshandbarb.kandi", environment: "Production", signedTransactionInfo: refundTx },
    }, trustedChain);
    const rRef = await postJson("/api/iap/apple-notifications", { signedPayload: refundNotif });
    assert.equal(rRef.status, 200);
    assert.equal(rRef.json.entitlement.status, "refunded");
    bob = await db.prepare("SELECT * FROM users WHERE id=2").get();
    assert.equal(bob.subscription, null);
    assert.equal(bob.subscription_status, "refunded");
  });

  test("native Swift StoreKit 2 plugin files, Xcode project, and SW cache kandi-v135 are wired", () => {
    const pluginSwift = fs.readFileSync(path.join(rootDir, "mobile/ios/App/App/RaveheartIAPPlugin.swift"), "utf8");
    assert.ok(pluginSwift.includes("import StoreKit"));
    assert.ok(pluginSwift.includes("Product.products(for:"));
    assert.ok(pluginSwift.includes("AppStore.sync()"));
    assert.ok(pluginSwift.includes("Transaction.currentEntitlements"));
    assert.ok(pluginSwift.includes("AppStore.showManageSubscriptions"));
    assert.ok(pluginSwift.includes("Transaction.updates"));
    assert.ok(pluginSwift.includes("finishTransaction"));

    const vcSwift = fs.readFileSync(path.join(rootDir, "mobile/ios/App/App/RaveheartViewController.swift"), "utf8");
    assert.ok(vcSwift.includes("RaveheartIAPPlugin()"));

    const pbx = fs.readFileSync(path.join(rootDir, "mobile/ios/App/App.xcodeproj/project.pbxproj"), "utf8");
    assert.ok(pbx.includes("RaveheartIAPPlugin.swift in Sources"));
    assert.ok(pbx.includes("RaveheartViewController.swift in Sources"));

    const sw = fs.readFileSync(path.join(rootDir, "public/sw.js"), "utf8");
    assert.ok(sw.includes('const CACHE = "kandi-v135";'));
  });
});
