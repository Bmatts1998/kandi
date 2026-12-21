"use strict";
// Login brute-force protection (Priority 1 launch gap, Dec 2026).
// Tracks FAILED password logins per account (normalized username) and per IP in memory
// (one Render instance). Too many failures in the window -> 429 + Retry-After until the
// oldest counted failure leaves the window. A successful login clears that account's failures.
// Nothing is written to the database and no account is locked or changed.

const ACCOUNT_MAX = Number(process.env.LOGIN_MAX_FAILS_ACCOUNT || 10); // failures per account per window
const IP_MAX = Number(process.env.LOGIN_MAX_FAILS_IP || 50); // failures per IP per window (shared wifi / carrier NAT)
const WINDOW_MS = Number(process.env.LOGIN_FAIL_WINDOW_MS || 15 * 60 * 1000);

const accountFails = new Map(); // key -> [timestamps]
const ipFails = new Map();

function normalizeAccount(raw) {
  return String(raw == null ? "" : raw).trim().toLowerCase().slice(0, 254);
}
function normalizeIp(raw) {
  let ip = String(raw == null ? "" : raw).trim().toLowerCase();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  return ip || "unknown";
}
function fresh(map, key, now) {
  const list = (map.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length) map.set(key, list); else map.delete(key);
  return list;
}
function sweep(now) {
  if (accountFails.size + ipFails.size < 20000) return;
  for (const m of [accountFails, ipFails]) for (const [k, v] of m) if (!v.some((t) => now - t < WINDOW_MS)) m.delete(k);
}

// Returns { blocked: false } or { blocked: true, retryAfterSec, scope: "account" | "ip" }.
function check(account, ip, now = Date.now()) {
  const a = fresh(accountFails, normalizeAccount(account), now);
  const i = fresh(ipFails, normalizeIp(ip), now);
  let retry = 0;
  let scope = "";
  if (normalizeAccount(account) && a.length >= ACCOUNT_MAX) { retry = Math.max(retry, WINDOW_MS - (now - a[0])); scope = "account"; }
  if (i.length >= IP_MAX) { const r = WINDOW_MS - (now - i[0]); if (r > retry) retry = r; scope = scope || "ip"; }
  if (!scope) return { blocked: false };
  return { blocked: true, retryAfterSec: Math.max(1, Math.ceil(retry / 1000)), scope };
}
function recordFailure(account, ip, now = Date.now()) {
  const ak = normalizeAccount(account);
  if (ak) { const a = fresh(accountFails, ak, now); a.push(now); accountFails.set(ak, a); }
  const ik = normalizeIp(ip);
  const i = fresh(ipFails, ik, now); i.push(now); ipFails.set(ik, i);
  sweep(now);
}
function recordSuccess(account) {
  accountFails.delete(normalizeAccount(account));
}
function reset() { accountFails.clear(); ipFails.clear(); }
function message(retryAfterSec) {
  const mins = Math.max(1, Math.ceil(retryAfterSec / 60));
  return "Too many sign-in attempts. Please wait " + mins + " minute" + (mins === 1 ? "" : "s") + " and try again, or reset your password.";
}

module.exports = { ACCOUNT_MAX, IP_MAX, WINDOW_MS, normalizeAccount, normalizeIp, check, recordFailure, recordSuccess, reset, message };
