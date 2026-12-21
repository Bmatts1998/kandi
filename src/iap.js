"use strict";

/**
 * Apple StoreKit 2 In-App Purchase verification, entitlement management,
 * and App Store Server Notifications V2 webhook handler.
 *
 * Gated behind IAP_ENABLED=1 (OFF by default).
 *
 * Product IDs (App Store subscription group "Raveheart Plus" / "Kandi Plus"):
 *   com.marshandbarb.kandi.plus.founding  ($4.99/mo — Founding monthly)
 *   com.marshandbarb.kandi.plus.monthly   ($7.99/mo — Monthly)
 *   com.marshandbarb.kandi.plus.3mo       ($19.99 / 3 months)
 *   com.marshandbarb.kandi.plus.6mo       ($34.99 / 6 months)
 *   com.marshandbarb.kandi.plus.yearly    ($69.99/year — Yearly)
 *
 * Cryptographic verification pins the x5c certificate chain in Apple JWS
 * to the official Apple Root CA - G3 root certificate using Node built-in
 * crypto module (zero external dependencies).
 */

const crypto = require("crypto");
const { PLANS, BUNDLE_ID, planByProductId } = require("./plus-plans");

// Official Apple Root CA - G3 (valid Apr 30 2014 -> Apr 30 2039)
// SHA-256: 63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79
const APPLE_ROOT_CA_G3_PEM = [
  "-----BEGIN CERTIFICATE-----",
  "MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwS",
  "QXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9u",
  "IEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcN",
  "MTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBS",
  "b290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9y",
  "aXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49",
  "AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtf",
  "TjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517",
  "IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySr",
  "MA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gA",
  "MGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4",
  "at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM",
  "6BgD56KyKA==",
  "-----END CERTIFICATE-----",
].join("\n");

const DEFAULT_APPLE_ROOT_CERT = new crypto.X509Certificate(APPLE_ROOT_CA_G3_PEM);

function iapError(message, code, status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function iapEnabled(env = process.env) {
  return String(env.IAP_ENABLED || "") === "1";
}

function getIapConfig(env = process.env) {
  const bundleId = String(env.APPLE_BUNDLE_ID || BUNDLE_ID).trim() || BUNDLE_ID;
  const allowSandbox = String(env.APPLE_IAP_ALLOW_SANDBOX || "") === "1";
  const issuerId = String(env.APPLE_IAP_ISSUER_ID || "").trim();
  const keyId = String(env.APPLE_IAP_KEY_ID || "").trim();
  const rawKey = String(env.APPLE_IAP_PRIVATE_KEY || "").trim();
  const privateKey = rawKey ? rawKey.replace(/\\n/g, "\n") : "";
  return {
    enabled: iapEnabled(env),
    bundleId,
    allowSandbox,
    issuerId,
    keyId,
    privateKey,
    serverApiConfigured: Boolean(issuerId && keyId && privateKey),
  };
}

function productIds() {
  return Object.values(PLANS).map((p) => p.productId);
}

function tierForPlan(plan) {
  if (!plan) return null;
  if (plan.plan === "founding") return "founding";
  return plan.interval || "monthly";
}

function b64urlDecode(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s + pad, "base64");
}

function b64urlEncode(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function normalizeTrustedRoots(trustedRoots) {
  if (!trustedRoots || !trustedRoots.length) return [DEFAULT_APPLE_ROOT_CERT];
  return trustedRoots.map((r) => (r instanceof crypto.X509Certificate ? r : new crypto.X509Certificate(r)));
}

/**
 * Cryptographically verify an Apple StoreKit 2 JWS (compact serialization).
 * Checks:
 *  - 3-part compact JWS structure
 *  - alg === "ES256" and x5c certificate chain (>= 2 certs)
 *  - Each cert is within its validity window (validFrom <= now <= validTo)
 *  - Chain signatures & issuer linkage: certs[i] issued & signed by certs[i+1]
 *  - Trust anchor: top cert matches a trusted root OR is issued & signed by a trusted root
 *  - ES256 (IEEE P1363) signature over header.payload verified by leaf cert public key
 */
function verifyAppleJws(jws, { trustedRoots = null, now = Date.now() } = {}) {
  if (typeof jws !== "string" || !jws.trim()) {
    throw iapError("Missing signed Apple JWS payload.", "iap_missing_jws", 400);
  }
  const parts = jws.trim().split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw iapError("Malformed Apple JWS.", "iap_malformed_jws", 400);
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header;
  let payload;
  try {
    header = JSON.parse(b64urlDecode(headerB64).toString("utf8"));
    payload = JSON.parse(b64urlDecode(payloadB64).toString("utf8"));
  } catch (_) {
    throw iapError("Could not decode Apple JWS JSON.", "iap_invalid_json", 400);
  }

  if (!header || header.alg !== "ES256") {
    throw iapError("Unsupported Apple JWS algorithm.", "iap_unsupported_alg", 400);
  }
  if (!Array.isArray(header.x5c) || header.x5c.length < 2 || header.x5c.length > 5) {
    throw iapError("Apple JWS missing valid x5c certificate chain.", "iap_invalid_x5c", 400);
  }

  let certs;
  try {
    certs = header.x5c.map((b64) => {
      if (typeof b64 !== "string" || !b64.trim()) throw new Error("empty cert");
      return new crypto.X509Certificate(Buffer.from(b64, "base64"));
    });
  } catch (_) {
    throw iapError("Invalid X.509 certificate in Apple JWS x5c chain.", "iap_invalid_cert", 400);
  }

  const nowMs = typeof now === "number" ? now : Date.now();
  for (const cert of certs) {
    const fromMs = Date.parse(cert.validFrom);
    const toMs = Date.parse(cert.validTo);
    if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || nowMs < fromMs || nowMs > toMs) {
      throw iapError("Certificate in Apple JWS chain is expired or not yet valid.", "iap_cert_expired", 400);
    }
  }

  for (let i = 0; i < certs.length - 1; i++) {
    const child = certs[i];
    const parent = certs[i + 1];
    if (!child.checkIssued(parent) || !child.verify(parent.publicKey)) {
      throw iapError("Apple JWS certificate chain signature verification failed.", "iap_chain_invalid", 400);
    }
  }

  const roots = normalizeTrustedRoots(trustedRoots);
  const topCert = certs[certs.length - 1];
  const anchored = roots.some((root) => {
    const rootFrom = Date.parse(root.validFrom);
    const rootTo = Date.parse(root.validTo);
    if (nowMs < rootFrom || nowMs > rootTo) return false;
    if (topCert.fingerprint256 === root.fingerprint256 && Buffer.compare(topCert.raw, root.raw) === 0) {
      return true;
    }
    try {
      return topCert.checkIssued(root) && topCert.verify(root.publicKey);
    } catch (_) {
      return false;
    }
  });
  if (!anchored) {
    throw iapError("Apple JWS certificate chain is not anchored to a trusted Apple root.", "iap_untrusted_root", 400);
  }

  const signingInput = Buffer.from(headerB64 + "." + payloadB64, "utf8");
  const signature = b64urlDecode(sigB64);
  if (signature.length !== 64) {
    throw iapError("Invalid ES256 signature length in Apple JWS.", "iap_invalid_signature", 400);
  }

  let verified = false;
  try {
    verified = crypto.verify(
      "sha256",
      signingInput,
      { key: certs[0].publicKey, dsaEncoding: "ieee-p1363" },
      signature
    );
  } catch (_) {
    verified = false;
  }
  if (!verified) {
    throw iapError("Apple JWS signature verification failed.", "iap_invalid_signature", 400);
  }

  return { header, payload, leafCert: certs[0] };
}

function validateEnvironment(environment, config) {
  const env = String(environment || "");
  if (env === "Production") return "Production";
  if (env === "Sandbox") {
    if (config.allowSandbox) return "Sandbox";
    throw iapError("Sandbox Apple transactions are not accepted in this environment.", "iap_sandbox_disallowed", 400);
  }
  throw iapError("Unsupported Apple transaction environment.", "iap_invalid_environment", 400);
}

/**
 * Verify a StoreKit 2 JWSTransactionDecodedPayload.
 * When requireActive is true (default for /verify and /restore), rejects
 * revoked or expired transactions.
 */
function verifyAppleTransaction(signedTransaction, {
  env = process.env,
  trustedRoots = null,
  now = Date.now(),
  requireActive = true,
  skipEnabledCheck = false,
} = {}) {
  const config = getIapConfig(env);
  if (!skipEnabledCheck && !config.enabled) {
    throw iapError("In-app purchases are not enabled in this version.", "iap_disabled", 503);
  }

  const { payload } = verifyAppleJws(signedTransaction, { trustedRoots, now });

  if (!payload || typeof payload !== "object") {
    throw iapError("Invalid Apple transaction payload.", "iap_invalid_payload", 400);
  }
  if (String(payload.bundleId || "") !== config.bundleId) {
    throw iapError("Apple transaction bundleId does not match this app.", "iap_bundle_mismatch", 400);
  }

  const productId = String(payload.productId || "");
  const plan = planByProductId(productId);
  if (!plan) {
    throw iapError("Unknown Apple productId.", "iap_unknown_product", 400);
  }

  const transactionId = payload.transactionId != null ? String(payload.transactionId).trim() : "";
  const originalTransactionId = payload.originalTransactionId != null ? String(payload.originalTransactionId).trim() : "";
  if (!transactionId || !originalTransactionId) {
    throw iapError("Apple transaction is missing transactionId or originalTransactionId.", "iap_missing_tx_id", 400);
  }

  const environment = validateEnvironment(payload.environment, config);
  const nowMs = typeof now === "number" ? now : Date.now();
  const expiresMs = payload.expiresDate != null ? Number(payload.expiresDate) : null;
  const revokedMs = payload.revocationDate != null ? Number(payload.revocationDate) : null;

  if (requireActive) {
    if (revokedMs != null && Number.isFinite(revokedMs)) {
      throw iapError("This Apple transaction has been revoked or refunded.", "iap_revoked", 400);
    }
    if (expiresMs != null && Number.isFinite(expiresMs) && expiresMs <= nowMs) {
      throw iapError("This Apple subscription has expired.", "iap_expired", 400);
    }
  }

  const isRevoked = revokedMs != null && Number.isFinite(revokedMs);
  const isExpired = expiresMs != null && Number.isFinite(expiresMs) && expiresMs <= nowMs;

  return {
    transactionId,
    originalTransactionId,
    productId,
    plan,
    planKey: plan.key,
    tier: tierForPlan(plan),
    bundleId: payload.bundleId,
    environment,
    expiresMs,
    expiresAt: expiresMs != null && Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null,
    revokedMs,
    revokedAt: isRevoked ? new Date(revokedMs).toISOString() : null,
    revocationReason: payload.revocationReason != null ? Number(payload.revocationReason) : null,
    appAccountToken: payload.appAccountToken ? String(payload.appAccountToken) : null,
    active: !isRevoked && !isExpired,
    raw: payload,
  };
}

/**
 * Optional App Store Server API JWT builder + transaction lookup fallback.
 * Uses APPLE_IAP_ISSUER_ID, APPLE_IAP_KEY_ID, APPLE_IAP_PRIVATE_KEY, APPLE_BUNDLE_ID.
 */
function buildAppStoreServerApiToken(config = getIapConfig(), nowSec = Math.floor(Date.now() / 1000)) {
  if (!config.serverApiConfigured) {
    throw iapError("App Store Server API credentials are not configured.", "iap_server_api_unconfigured", 503);
  }
  const header = { alg: "ES256", kid: config.keyId, typ: "JWT" };
  const payload = {
    iss: config.issuerId,
    iat: nowSec,
    exp: nowSec + 300,
    aud: "appstoreconnect-v1",
    bid: config.bundleId,
  };
  const headerB64 = b64urlEncode(JSON.stringify(header));
  const payloadB64 = b64urlEncode(JSON.stringify(payload));
  const sig = crypto.sign(
    "sha256",
    Buffer.from(headerB64 + "." + payloadB64, "utf8"),
    { key: config.privateKey, dsaEncoding: "ieee-p1363" }
  );
  return headerB64 + "." + payloadB64 + "." + b64urlEncode(sig);
}

async function fetchAppleTransactionInfo(transactionId, {
  environment = "Production",
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  const config = getIapConfig(env);
  if (!config.serverApiConfigured) return null;
  const host = environment === "Sandbox"
    ? "https://api.storekit-sandbox.itunes.apple.com"
    : "https://api.storekit.itunes.apple.com";
  const token = buildAppStoreServerApiToken(config);
  const resp = await fetchImpl(host + "/inApps/v1/transactions/" + encodeURIComponent(String(transactionId)), {
    method: "GET",
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
  });
  if (!resp.ok) {
    throw iapError("App Store Server API returned " + resp.status, "iap_server_api_error", 502);
  }
  const data = await resp.json();
  return data && data.signedTransactionInfo ? String(data.signedTransactionInfo) : null;
}

async function migrateIap(db) {
  const userCols = [
    ["apple_original_transaction_id", "TEXT"],
    ["apple_product_id", "TEXT"],
    ["apple_environment", "TEXT"],
  ];
  if (db.driver === "postgres") {
    for (const [col, typ] of userCols) {
      await db.exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS " + col + " " + typ);
    }
    try {
      await db.exec("CREATE INDEX IF NOT EXISTS idx_users_apple_orig_tx ON users(apple_original_transaction_id)");
    } catch (err) {
      console.error("idx_users_apple_orig_tx:", err.message || err);
    }
    await db.exec([
      "CREATE TABLE IF NOT EXISTS apple_iap_transactions (",
      "  original_transaction_id TEXT PRIMARY KEY,",
      "  transaction_id TEXT NOT NULL,",
      "  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,",
      "  product_id TEXT NOT NULL,",
      "  plan_key TEXT NOT NULL,",
      "  tier TEXT NOT NULL,",
      "  status TEXT NOT NULL,",
      "  environment TEXT NOT NULL,",
      "  expires_at TEXT,",
      "  revoked_at TEXT,",
      "  auto_renew_status INTEGER DEFAULT 1,",
      "  app_account_token TEXT,",
      "  last_notification_uuid TEXT,",
      "  updated_at TEXT NOT NULL,",
      "  created_at TEXT NOT NULL",
      ")",
    ].join("\n"));
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_apple_iap_user ON apple_iap_transactions(user_id)"); } catch (_) {}
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_apple_iap_tx ON apple_iap_transactions(transaction_id)"); } catch (_) {}
  } else {
    for (const [col, typ] of userCols) {
      try { await db.exec("ALTER TABLE users ADD COLUMN " + col + " " + typ); } catch (_) {}
    }
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_users_apple_orig_tx ON users(apple_original_transaction_id)"); } catch (_) {}
    await db.exec([
      "CREATE TABLE IF NOT EXISTS apple_iap_transactions (",
      "  original_transaction_id TEXT PRIMARY KEY,",
      "  transaction_id TEXT NOT NULL,",
      "  user_id INTEGER NOT NULL,",
      "  product_id TEXT NOT NULL,",
      "  plan_key TEXT NOT NULL,",
      "  tier TEXT NOT NULL,",
      "  status TEXT NOT NULL,",
      "  environment TEXT NOT NULL,",
      "  expires_at TEXT,",
      "  revoked_at TEXT,",
      "  auto_renew_status INTEGER DEFAULT 1,",
      "  app_account_token TEXT,",
      "  last_notification_uuid TEXT,",
      "  updated_at TEXT NOT NULL,",
      "  created_at TEXT NOT NULL,",
      "  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE",
      ")",
    ].join("\n"));
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_apple_iap_user ON apple_iap_transactions(user_id)"); } catch (_) {}
    try { await db.exec("CREATE INDEX IF NOT EXISTS idx_apple_iap_tx ON apple_iap_transactions(transaction_id)"); } catch (_) {}
  }
}

function hasActiveStripeSub(user) {
  if (!user || !user.stripe_subscription_id) return false;
  const st = String(user.subscription_status || "").toLowerCase();
  return st === "active" || st === "trialing" || st === "past_due";
}

async function applyAppleEntitlement(db, userId, tx, {
  status = "active",
  autoRenewStatus = null,
  notificationUuid = null,
  founding = null,
} = {}) {
  const existing = await db.prepare(
    "SELECT * FROM apple_iap_transactions WHERE original_transaction_id=?"
  ).get(tx.originalTransactionId);

  if (existing && Number(existing.user_id) !== Number(userId)) {
    throw iapError(
      "This Apple subscription is already linked to another Raveheart account.",
      "iap_already_linked",
      409
    );
  }

  const nowIso = new Date().toISOString();
  const autoRenew = autoRenewStatus != null
    ? (autoRenewStatus ? 1 : 0)
    : (existing && existing.auto_renew_status != null ? Number(existing.auto_renew_status) : 1);

  if (existing) {
    await db.prepare(
      "UPDATE apple_iap_transactions SET transaction_id=?, product_id=?, plan_key=?, tier=?, status=?, environment=?, expires_at=?, revoked_at=?, auto_renew_status=?, app_account_token=COALESCE(?, app_account_token), last_notification_uuid=COALESCE(?, last_notification_uuid), updated_at=? WHERE original_transaction_id=?"
    ).run(
      tx.transactionId, tx.productId, tx.planKey, tx.tier, status, tx.environment,
      tx.expiresAt, tx.revokedAt, autoRenew, tx.appAccountToken, notificationUuid, nowIso,
      tx.originalTransactionId
    );
  } else {
    await db.prepare(
      "INSERT INTO apple_iap_transactions (original_transaction_id, transaction_id, user_id, product_id, plan_key, tier, status, environment, expires_at, revoked_at, auto_renew_status, app_account_token, last_notification_uuid, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      tx.originalTransactionId, tx.transactionId, Number(userId), tx.productId, tx.planKey, tx.tier, status,
      tx.environment, tx.expiresAt, tx.revokedAt, autoRenew, tx.appAccountToken,
      notificationUuid, nowIso, nowIso
    );
  }

  const user = await db.prepare("SELECT * FROM users WHERE id=?").get(Number(userId));
  if (!user) return null;

  const grantsPlus = status === "active" || status === "grace_period" || status === "billing_retry";
  const userSubStatus = status === "active"
    ? "active"
    : (status === "grace_period" || status === "billing_retry" ? "past_due" : status);
  const cancelAtEnd = autoRenew === 0 ? 1 : 0;

  if (grantsPlus) {
    await db.prepare(
      "UPDATE users SET subscription=?, subscription_status=?, sub_period_end=?, sub_price_key=?, sub_cancel_at_period_end=?, apple_original_transaction_id=?, apple_product_id=?, apple_environment=? WHERE id=?"
    ).run(
      user.subscription === "vip" ? "vip" : "plus",
      userSubStatus,
      tx.expiresAt,
      tx.planKey,
      cancelAtEnd,
      tx.originalTransactionId,
      tx.productId,
      tx.environment,
      Number(userId)
    );
  } else {
    const keepComp = founding && typeof founding.hasActiveComp === "function" && founding.hasActiveComp(user);
    const keepStripe = hasActiveStripeSub(user);
    const nextSub = (user.subscription === "vip" || keepComp || keepStripe) ? user.subscription : null;
    const nextStatus = keepStripe ? user.subscription_status : userSubStatus;
    await db.prepare(
      "UPDATE users SET subscription=?, subscription_status=?, sub_period_end=?, sub_cancel_at_period_end=?, apple_original_transaction_id=?, apple_product_id=?, apple_environment=? WHERE id=?"
    ).run(
      nextSub,
      nextStatus,
      tx.expiresAt,
      cancelAtEnd,
      tx.originalTransactionId,
      tx.productId,
      tx.environment,
      Number(userId)
    );
  }

  const freshUser = await db.prepare("SELECT * FROM users WHERE id=?").get(Number(userId));
  return {
    user: freshUser,
    entitlement: {
      active: grantsPlus,
      status,
      tier: tx.tier,
      planKey: tx.planKey,
      productId: tx.productId,
      originalTransactionId: tx.originalTransactionId,
      transactionId: tx.transactionId,
      expiresAt: tx.expiresAt,
      revokedAt: tx.revokedAt,
      autoRenew: autoRenew === 1,
      environment: tx.environment,
    },
  };
}

/**
 * Process an Apple App Store Server Notifications V2 payload.
 */
async function handleAppleNotification(db, signedPayload, {
  env = process.env,
  trustedRoots = null,
  now = Date.now(),
  founding = null,
} = {}) {
  const config = getIapConfig(env);
  if (!config.enabled) {
    throw iapError("In-app purchases are not enabled in this version.", "iap_disabled", 503);
  }

  const { payload: notif } = verifyAppleJws(signedPayload, { trustedRoots, now });
  if (!notif || typeof notif !== "object" || !notif.notificationType) {
    throw iapError("Invalid Apple notification payload.", "iap_invalid_notification", 400);
  }

  const notificationType = String(notif.notificationType);
  const subtype = notif.subtype ? String(notif.subtype) : null;
  const notificationUuid = notif.notificationUUID ? String(notif.notificationUUID) : null;
  const data = notif.data && typeof notif.data === "object" ? notif.data : {};

  if (data.bundleId && String(data.bundleId) !== config.bundleId) {
    throw iapError("Apple notification bundleId mismatch.", "iap_bundle_mismatch", 400);
  }
  if (data.environment) {
    validateEnvironment(data.environment, config);
  }

  if (!data.signedTransactionInfo) {
    return { ok: true, notificationType, subtype, handled: false, reason: "no_transaction_info" };
  }

  const tx = verifyAppleTransaction(data.signedTransactionInfo, {
    env,
    trustedRoots,
    now,
    requireActive: false,
    skipEnabledCheck: true,
  });

  let autoRenewStatus = null;
  if (data.signedRenewalInfo) {
    const { payload: renewal } = verifyAppleJws(data.signedRenewalInfo, { trustedRoots, now });
    if (renewal && renewal.autoRenewStatus != null) {
      autoRenewStatus = Number(renewal.autoRenewStatus) === 1;
    }
  }

  let row = await db.prepare(
    "SELECT user_id FROM apple_iap_transactions WHERE original_transaction_id=?"
  ).get(tx.originalTransactionId);
  let userId = row ? Number(row.user_id) : null;
  if (!userId) {
    const u = await db.prepare(
      "SELECT id FROM users WHERE apple_original_transaction_id=?"
    ).get(tx.originalTransactionId);
    if (u) userId = Number(u.id);
  }
  if (!userId) {
    return { ok: true, notificationType, subtype, handled: false, reason: "user_not_found" };
  }

  let nextStatus = null;
  switch (notificationType) {
    case "SUBSCRIBED":
    case "DID_RENEW":
    case "OFFER_REDEEMED":
    case "RENEWAL_EXTENDED":
      nextStatus = "active";
      break;
    case "DID_CHANGE_RENEWAL_STATUS":
      if (autoRenewStatus === null) {
        if (subtype === "AUTO_RENEW_DISABLED") autoRenewStatus = false;
        else if (subtype === "AUTO_RENEW_ENABLED") autoRenewStatus = true;
      }
      nextStatus = tx.active ? "active" : "expired";
      break;
    case "DID_FAIL_TO_RENEW":
      nextStatus = subtype === "GRACE_PERIOD" ? "grace_period" : "billing_retry";
      break;
    case "EXPIRED":
    case "GRACE_PERIOD_EXPIRED":
      nextStatus = "expired";
      autoRenewStatus = false;
      break;
    case "REVOKE":
      nextStatus = "revoked";
      autoRenewStatus = false;
      break;
    case "REFUND":
      nextStatus = "refunded";
      autoRenewStatus = false;
      break;
    default:
      return { ok: true, notificationType, subtype, handled: false, reason: "ignored_type" };
  }

  const applied = await applyAppleEntitlement(db, userId, tx, {
    status: nextStatus,
    autoRenewStatus,
    notificationUuid,
    founding,
  });

  return {
    ok: true,
    notificationType,
    subtype,
    handled: true,
    userId,
    entitlement: applied ? applied.entitlement : null,
  };
}

function installIapRoutes({
  app,
  getDb,
  auth,
  isNativeIosClient,
  publicUser,
  selfBillingExtra,
  founding,
  trustedRoots = null,
}) {
  const dbOf = () => (typeof getDb === "function" ? getDb() : null);
  const formatUser = (user, req) => {
    if (!user || typeof publicUser !== "function") return null;
    const extra = typeof selfBillingExtra === "function" ? selfBillingExtra(user, req) : {};
    return publicUser(user, extra);
  };

  async function verifyHandler(req, res) {
    if (!iapEnabled()) {
      return res.status(503).json({
        error: "Raveheart+ will be sold through the App Store when in-app purchases launch.",
        code: "iap_coming_soon",
      });
    }
    const body = req.body || {};
    const list = Array.isArray(body.signedTransactions)
      ? body.signedTransactions
      : [body.signedTransactionInfo || body.signedTransaction || body.transaction].filter(Boolean);

    if (!list.length) {
      return res.status(400).json({
        error: "Missing signedTransactionInfo.",
        code: "iap_missing_jws",
      });
    }

    const db = dbOf();
    if (!db) {
      return res.status(500).json({ error: "Database unavailable.", code: "iap_db_unavailable" });
    }

    try {
      const verified = list.map((jws) => verifyAppleTransaction(jws, { trustedRoots, requireActive: true }));
      verified.sort((a, b) => (b.expiresMs || 0) - (a.expiresMs || 0));
      const best = verified[0];
      const applied = await applyAppleEntitlement(db, req.user.id, best, {
        status: "active",
        founding,
      });
      return res.json({
        ok: true,
        entitlement: applied.entitlement,
        user: formatUser(applied.user, req),
      });
    } catch (err) {
      return res.status(err.status || 400).json({
        error: err.message || "Could not verify Apple transaction.",
        code: err.code || "iap_error",
      });
    }
  }

  app.post("/api/iap/verify", auth, verifyHandler);
  app.post("/api/billing/iap/verify", auth, verifyHandler);

  app.post("/api/iap/restore", auth, async (req, res) => {
    if (!iapEnabled()) {
      return res.status(503).json({
        error: "Raveheart+ will be sold through the App Store when in-app purchases launch.",
        code: "iap_coming_soon",
      });
    }
    const body = req.body || {};
    const rawList = Array.isArray(body.signedTransactions)
      ? body.signedTransactions
      : (Array.isArray(body.transactions) ? body.transactions : []);

    const db = dbOf();
    if (!db) {
      return res.status(500).json({ error: "Database unavailable.", code: "iap_db_unavailable" });
    }

    if (!rawList.length) {
      const fresh = await db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
      return res.json({
        ok: true,
        restored: false,
        entitlement: null,
        user: formatUser(fresh, req),
      });
    }

    const activeTxs = [];
    const errors = [];
    for (const item of rawList) {
      const jws = typeof item === "string" ? item : (item && (item.signedTransactionInfo || item.jwsRepresentation));
      if (!jws) continue;
      try {
        const tx = verifyAppleTransaction(jws, { trustedRoots, requireActive: true });
        activeTxs.push(tx);
      } catch (err) {
        errors.push({ code: err.code || "iap_error", error: err.message });
      }
    }

    if (!activeTxs.length) {
      const fresh = await db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
      return res.json({
        ok: true,
        restored: false,
        entitlement: null,
        rejected: errors.length,
        user: formatUser(fresh, req),
      });
    }

    activeTxs.sort((a, b) => (b.expiresMs || 0) - (a.expiresMs || 0));
    try {
      const applied = await applyAppleEntitlement(db, req.user.id, activeTxs[0], {
        status: "active",
        founding,
      });
      return res.json({
        ok: true,
        restored: true,
        entitlement: applied.entitlement,
        user: formatUser(applied.user, req),
      });
    } catch (err) {
      return res.status(err.status || 400).json({
        error: err.message || "Could not restore Apple purchase.",
        code: err.code || "iap_error",
      });
    }
  });

  app.post("/api/iap/apple-notifications", async (req, res) => {
    if (!iapEnabled()) {
      return res.status(503).json({
        error: "In-app purchases are not enabled in this version.",
        code: "iap_coming_soon",
      });
    }
    const signedPayload = req.body && req.body.signedPayload;
    if (!signedPayload) {
      return res.status(400).json({ error: "Missing signedPayload.", code: "iap_missing_jws" });
    }
    const db = dbOf();
    if (!db) {
      return res.status(500).json({ error: "Database unavailable.", code: "iap_db_unavailable" });
    }
    try {
      const out = await handleAppleNotification(db, signedPayload, { trustedRoots, founding });
      return res.json(out);
    } catch (err) {
      return res.status(err.status || 400).json({
        error: err.message || "Invalid Apple notification.",
        code: err.code || "iap_error",
      });
    }
  });

  void isNativeIosClient;
}

module.exports = {
  BUNDLE_ID,
  APPLE_ROOT_CA_G3_PEM,
  iapEnabled,
  getIapConfig,
  productIds,
  planByProductId,
  tierForPlan,
  verifyAppleJws,
  verifyAppleTransaction,
  buildAppStoreServerApiToken,
  fetchAppleTransactionInfo,
  migrateIap,
  applyAppleEntitlement,
  handleAppleNotification,
  installIapRoutes,
};
