"use strict";

// One place for per-row "held" exemptions when content is deleted (account deletion today; a future
// CSAM evidence hold will extend this). A row with held=1 is evidence attached to a safety report,
// fraud case or takedown and is kept for the reviewer.
//
// notHeldSql(alias) is the SQL condition "this row is not held". Every delete in the account-deletion
// path that skips held rows goes through it, so adding another hold (for example held content,
// messages, or IP/device records) means extending this file only.
//
// Note: messages, stories and referral IP/device columns have no held flag today, so account deletion
// and story expiry delete them unconditionally. Nothing here changes that.
function notHeldSql(alias = "") {
  const col = alias ? alias + ".held" : "held";
  return "COALESCE(" + col + ",0)=0";
}

module.exports = { notHeldSql };
