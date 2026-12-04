const fs = require("fs");
const path = require("path");

function hostedUrl() {
  const file = path.join(__dirname, "hosted-url.txt");
  const fallback = "https://workspace-ndancq.openpouch.sh";
  if (!fs.existsSync(file)) return fallback;
  const line = fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#"));
  return line || fallback;
}

const url = hostedUrl();

/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: "com.marshandbarb.kandi",
  appName: "Raveheart",
  webDir: "www",
  server: {
    url,
    cleartext: false,
    allowNavigation: [
      "raveheart.app",
      "www.raveheart.app",
      "*.raveheart.app",
      "workspace-ndancq.openpouch.sh",
      "*.openpouch.sh",
      "*.onrender.com",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1400,
      launchAutoHide: true,
      backgroundColor: "#000000",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#000000",
    },
    // Next native iOS build (DAT-20 + Declared Age Range):
    // - cd mobile && npm ci && npx cap sync ios
    // - Install @capacitor/keyboard, then cap sync (config is already here).
    // - Declared Age Range: the local plugin is included, but the App Store
    //   Connect API on this account does not yet accept DECLARED_AGE_RANGE as a
    //   bundle ID capability, so 1.1 ships without the entitlement. The website
    //   still asks for age. Re-add com.apple.developer.declared-age-range when
    //   the capability can be enabled on App ID com.marshandbarb.kandi.
    // - Apple Developer portal: App ID com.marshandbarb.kandi → enable
    //   Declared Age Range, regenerate the provisioning profile, archive
    //   with Xcode 26+. iOS 26+ is required for the system age sheet;
    //   older iOS is allowed through and marked unverified.
    // - AVAudioSession .playback with mixWithOthers is already in AppDelegate.
    // - contentInset "never" is already set below.
    // - Still open: branded cold-start page, StoreKit in-app purchases.
    // resize: "none" stops WKWebView from resizing the whole app when the
    // keyboard opens (that resize fights the chat log). The web chat screen
    // already insets the composer with visualViewport + --kb.
    // Find My Crew Phase 1 (next native build, not submitted): the web app uses
    // Capacitor.Plugins.BackgroundGeolocation when present. Needs `npm ci && npx cap sync`.
    Keyboard: {
      resize: "none",
      resizeOnFullScreen: false,
    },
  },
  ios: {
    scheme: "Kandi",
    contentInset: "never",
    preferredContentMode: "mobile",
    backgroundColor: "#000000",
  },
  android: {
    backgroundColor: "#000000",
    allowMixedContent: false,
    // targetSdk 35+ forces edge-to-edge; this keeps the web app below the status bar
    // and above the gesture bar like the old behavior.
    adjustMarginsForEdgeToEdge: "auto",
    // Find My Crew background sharing (@capacitor-community/background-geolocation):
    // without the legacy bridge, Android halts location callbacks after ~5 min in
    // the background. Test chat, push and uploads on a device before shipping.
    useLegacyBridge: true,
  },
};

module.exports = config;
