"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test, describe } = require("node:test");

const {
  isNativeIosClient,
  isNativeAndroidClient,
  hidePurchasesClient,
  purchaseBlockedMessage,
} = require("../src/native-client");

function req(headers) {
  const lower = {};
  for (const [k, v] of Object.entries(headers || {})) lower[String(k).toLowerCase()] = v;
  return {
    headers: lower,
    get(name) { return lower[String(name).toLowerCase()]; },
  };
}

describe("native client detection", () => {
  test("web browsers are not store apps and may purchase", () => {
    const r = req({ "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0" });
    assert.equal(isNativeIosClient(r), false);
    assert.equal(isNativeAndroidClient(r), false);
    assert.equal(hidePurchasesClient(r), false);
  });

  test("iOS Capacitor is detected by header and by UA", () => {
    assert.equal(isNativeIosClient(req({ "x-kandi-client": "ios" })), true);
    assert.equal(isNativeIosClient(req({ "x-kandi-client": "capacitor-ios" })), true);
    assert.equal(isNativeAndroidClient(req({ "x-kandi-client": "ios" })), false);
    assert.equal(hidePurchasesClient(req({ "x-kandi-client": "ios" })), true);
    const ua = req({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Capacitor/7.0.0" });
    assert.equal(isNativeIosClient(ua), true);
    assert.equal(hidePurchasesClient(ua), true);
    assert.equal(isNativeAndroidClient(ua), false);
  });

  test("Android Capacitor is detected by header and by UA", () => {
    assert.equal(isNativeAndroidClient(req({ "x-kandi-client": "android" })), true);
    assert.equal(isNativeAndroidClient(req({ "x-kandi-client": "capacitor-android" })), true);
    assert.equal(isNativeIosClient(req({ "x-kandi-client": "android" })), false);
    assert.equal(hidePurchasesClient(req({ "x-kandi-client": "android" })), true);
    const ua = req({ "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Capacitor/7.0.0" });
    assert.equal(isNativeAndroidClient(ua), true);
    assert.equal(hidePurchasesClient(ua), true);
    assert.equal(isNativeIosClient(ua), false);
  });

  test("an Android phone browser without Capacitor can still buy on the website", () => {
    const r = req({ "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36" });
    assert.equal(isNativeAndroidClient(r), false);
    assert.equal(hidePurchasesClient(r), false);
  });

  test("blocked-purchase messages do not mention the other store", () => {
    const ios = purchaseBlockedMessage(req({ "x-kandi-client": "ios" }));
    const android = purchaseBlockedMessage(req({ "x-kandi-client": "android" }));
    assert.match(ios, /Apple In-App Purchase/);
    assert.match(android, /Android/);
    assert.equal(/Apple/i.test(android), false);
    assert.equal(/Play Billing|Google Play/i.test(ios), false);
  });
});

describe("the web app hides purchase surfaces in the Android shell", () => {
  const appJs = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");

  test("detects Android and sets the Android client header", () => {
    assert.match(appJs, /function isNativeAndroid\(/);
    assert.match(appJs, /function hidePurchases\(/);
    assert.match(appJs, /getPlatform\(\) === "android"/);
    assert.match(appJs, /headers\["X-Kandi-Client"\] = "android"/);
  });

  test("upgrade entry points and Stripe checkout go through hidePurchases", () => {
    assert.match(appJs, /hidePurchases\(\) \? "" : `<button type="button" class="btn sm ghost" data-act="upgrade">(Raveheart Plus|\$\{navV2\(\) \? "Plus" : "Raveheart Plus"\})/);
    assert.match(appJs, /function paymentsEnabled\(\) \{\s*if \(hidePurchases\(\)\) return false;/);
    assert.match(appJs, /function viewUpgrade\(\) \{\s*if \(hidePurchases\(\)\) \{/);
    assert.match(appJs, /if \(hidePurchases\(\)\) \{\s*plusRow = "";/);
    const buy = appJs.split('if (act === "buy")')[1] || "";
    assert.match(buy, /hidePurchases\(\)/);
    assert.match(buy, /\/api\/billing\/checkout/);
    const beforeCheckout = buy.split("/api/billing/checkout")[0];
    assert.match(beforeCheckout, /hidePurchases\(\)/);
  });
});

describe("the Settings footer reports the real app version", () => {
  const appJs = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");

  test("uses App.getInfo for the installed version and falls back to the web build", () => {
    assert.match(appJs, /function appVersionLabel\(/);
    assert.match(appJs, /state\.appInfo = \{ version: String\(info\.version/);
    assert.match(appJs, /api\("\/api\/version"/);
    assert.match(appJs, /\$\{appVersionLabel\(\)\}/);
    assert.doesNotMatch(appJs, /Raveheart \$\{navV2\(\) && state\.navV2Native \? "v1\.3" : "v1\.2"\}/);
    assert.doesNotMatch(appJs, /Raveheart v1\.2/);
    // Nav v2 is still gated on iOS build 13+; the footer no longer hardcodes that as the version.
    assert.match(appJs, /NAV_V2_MIN_IOS_BUILD = 13/);
    assert.match(appJs, /state\.navV2Native = Number\.isFinite\(build\) && build >= NAV_V2_MIN_IOS_BUILD/);
  });
});
