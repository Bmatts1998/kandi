"use strict";

const TERMS_VERSION = "2026-12-05";

function acceptedTerms(body) {
  const v = body && body.acceptedTerms;
  return v === true || v === "true" || v === 1 || v === "1";
}

function stampAcceptance() {
  return {
    at: new Date().toISOString(),
    version: TERMS_VERSION,
  };
}

function needsTerms(user) {
  if (!user || Number(user.is_demo)) return false;
  return String(user.terms_version || "") !== TERMS_VERSION;
}

function publicTerms(user) {
  return {
    termsAcceptedAt: (user && user.terms_accepted_at) || null,
    termsVersion: (user && user.terms_version) || null,
    needsTerms: needsTerms(user),
    currentTermsVersion: TERMS_VERSION,
  };
}

// While a member still needs to agree to the current Terms, only these
// authenticated routes work. Login itself is unauthenticated. Terms and
// privacy pages are public HTML and are not behind auth.
function allowedWhileTermsPending(req) {
  const p = String(req.originalUrl || req.url || "").split("?")[0];
  const m = req.method;
  if (m === "GET" && p === "/api/me") return true;
  if (m === "POST" && p === "/api/logout") return true;
  if (m === "DELETE" && p === "/api/account") return true;
  if (m === "POST" && p === "/api/terms/accept") return true;
  if (m === "POST" && p === "/api/age-check") return true;
  return false;
}

const TERMS_REQUIRED_ERROR = "Please agree to the updated Terms of Service to keep using Raveheart.";

function blockIfTermsRequired(req, res) {
  if (!needsTerms(req.user)) return false;
  res.status(403).json({
    error: TERMS_REQUIRED_ERROR,
    code: "terms_required",
    needsTerms: true,
    currentTermsVersion: TERMS_VERSION,
  });
  return true;
}

async function migrateTerms(db) {
  const cols = [
    ["terms_accepted_at", "TEXT"],
    ["terms_version", "TEXT"],
  ];
  if (db.driver === "postgres") {
    for (const [col, typ] of cols) await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  } else {
    for (const [col, typ] of cols) {
      try { await db.exec(`ALTER TABLE users ADD COLUMN ${col} ${typ}`); } catch (_) { /* exists */ }
    }
  }
}

module.exports = {
  TERMS_VERSION,
  acceptedTerms,
  stampAcceptance,
  publicTerms,
  migrateTerms,
  needsTerms,
  allowedWhileTermsPending,
  blockIfTermsRequired,
  TERMS_REQUIRED_ERROR,
};
