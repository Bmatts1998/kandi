"use strict";

// Detect the iOS and Android Capacitor shells from a request.
// Purchase surfaces (Stripe checkout, prices, founding claim) stay off in both
// store apps. iOS-only features (Declared Age Range, IAP later) use isNativeIosClient.

function clientHeader(req) {
  if (!req) return "";
  const fromGet = req.get && req.get("x-kandi-client");
  const fromHeaders = req.headers && (req.headers["x-kandi-client"] || req.headers["X-Kandi-Client"]);
  return String(fromGet || fromHeaders || "").toLowerCase();
}

function userAgent(req) {
  if (!req) return "";
  const fromGet = req.get && req.get("user-agent");
  const fromHeaders = req.headers && (req.headers["user-agent"] || req.headers["User-Agent"]);
  return String(fromGet || fromHeaders || "");
}

function isNativeIosClient(req) {
  const h = clientHeader(req);
  if (h === "ios" || h === "capacitor-ios") return true;
  const ua = userAgent(req);
  return /Capacitor/i.test(ua) && /iPhone|iPad|iPod/i.test(ua);
}

function isNativeAndroidClient(req) {
  const h = clientHeader(req);
  if (h === "android" || h === "capacitor-android") return true;
  const ua = userAgent(req);
  return /Capacitor/i.test(ua) && /Android/i.test(ua);
}

// Page navigations inside the WebView carry no X-Kandi-Client header, so the web app
// (and the first API call) leaves a small "rh_native" cookie. Policy pages use it to
// drop website-purchase wording (Stripe, web prices) for the store apps.
const NATIVE_COOKIE = "rh_native";

function nativeCookie(req) {
  const raw = (req && req.headers && req.headers.cookie) || "";
  const m = /(?:^|;\s*)rh_native=(ios|android)(?:;|$)/.exec(raw);
  return m ? m[1] : "";
}

function nativePlatform(req) {
  if (isNativeIosClient(req)) return "ios";
  if (isNativeAndroidClient(req)) return "android";
  return nativeCookie(req);
}

function isNativeRequest(req) {
  return Boolean(nativePlatform(req));
}

// Set the cookie when the request itself proves it is the native shell.
function markNative(req, res) {
  let plat = "";
  if (isNativeIosClient(req)) plat = "ios";
  else if (isNativeAndroidClient(req)) plat = "android";
  if (!plat || nativeCookie(req) === plat) return;
  const proto = String((req.headers && req.headers["x-forwarded-proto"]) || "").split(",")[0].trim();
  const secure = process.env.KANDI_SECURE_COOKIE === "1" || proto === "https";
  const prev = res.getHeader("Set-Cookie");
  const cookie = NATIVE_COOKIE + "=" + plat + "; Path=/; Max-Age=31536000; SameSite=Lax" + (secure ? "; Secure" : "");
  res.setHeader("Set-Cookie", prev ? [].concat(prev, cookie) : cookie);
}

function hidePurchasesClient(req) {
  return isNativeIosClient(req) || isNativeAndroidClient(req);
}

function purchaseBlockedMessage(req) {
  if (isNativeIosClient(req)) {
    return "Raveheart+ is coming soon and will be sold only through Apple In-App Purchase.";
  }
  if (isNativeAndroidClient(req)) {
    return "Raveheart+ isn't available to purchase in the Android app.";
  }
  return "Raveheart+ isn't available to purchase in this version of the app.";
}

module.exports = {
  isNativeIosClient,
  isNativeAndroidClient,
  hidePurchasesClient,
  purchaseBlockedMessage,
  isNativeRequest,
  nativePlatform,
  markNative,
};
