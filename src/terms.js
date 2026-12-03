"use strict";

const TERMS_VERSION = "2026-12-03";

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

function publicTerms(user) {
  return {
    termsAcceptedAt: (user && user.terms_accepted_at) || null,
    termsVersion: (user && user.terms_version) || null,
  };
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

module.exports = { TERMS_VERSION, acceptedTerms, stampAcceptance, publicTerms, migrateTerms };
