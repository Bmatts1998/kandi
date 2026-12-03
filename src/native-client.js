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
};
