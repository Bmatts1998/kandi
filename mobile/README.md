# Kandi native apps (iOS + Android)

This folder is a [Capacitor](https://capacitorjs.com/) wrapper around the hosted Kandi web app. It uses the black + neon orange icon and splash, bundle id `com.marshandbarb.kandi`, and a standalone WebView that loads the HTTPS URL in `hosted-url.txt`.

The wrapper does **not** ship a second copy of the Node server. Sign-in, profiles, chat, and photos all live on the hosted backend (Neon). Change `hosted-url.txt` to the permanent Render (or other) URL before any TestFlight or store build. Then run `npx cap sync`.

No developer accounts were created for you. A Mac is not required if you use a cloud build.

## Accounts Boston needs

| Account | Cost | Required for | Notes |
|---|---|---|---|
| Apple ID | Free | Everything Apple | He almost certainly has one. |
| [Apple Developer Program](https://developer.apple.com/programs/) | **$99 / year** | TestFlight, App Store, signing | Enroll as an individual (or a company if he has a legal entity). Apple can take 24–48 hours, sometimes longer, to approve enrollment. This is the only paid Apple requirement. |
| Cloud build | Free on this public repo | Building the `.ipa` without a Mac | **GitHub Actions** (`macos-latest`, Xcode 16+) is the primary path. The repo is public, so macOS runners are free. **Codemagic** is the fallback. Do **not** pay for Expo EAS unless we later rewrite this as an Expo app — EAS is for Expo/React Native, not Capacitor. |
| [App Store Connect](https://appstoreconnect.apple.com) | Included with the Developer Program | TestFlight groups, App Store listing, privacy nutrition labels | Same Apple ID as the Developer Program. |
| Google Play Console (optional, Android) | **$25 one-time** | Publishing on Play | Cheap and worth doing once iOS works. Internal testing does not need a review as strict as production. |

Do not create these accounts from this machine. Boston should enroll himself, then share Team ID / issuer / app-specific API key with the cloud build (or enter them in the Codemagic / GitHub UI). Never commit `.p8`, `.p12`, or provisioning profiles.

## Point the app at the live URL

1. Edit `hosted-url.txt` so the first non-comment line is the live HTTPS origin (no trailing path).
2. `cd mobile && npm install && npx cap sync`
3. Rebuild.

The file currently points at `https://raveheart.app` (Render custom domain; the original host `https://kandi-6rih.onrender.com` still serves the same app).

## Local generate (optional, needs a Mac for iOS run)

```bash
cd /workspace/kandi-app/mobile
npm install
npx cap add ios      # already added if the ios/ folder is present
npx cap add android  # already added if the android/ folder is present
npx npm run assets   # writes icons + splashes into the native projects
npx cap sync
```

Opening Xcode (`npx cap open ios`) only works on a Mac. Cloud build is the path that needs no Mac.

## Path to TestFlight (no Mac)

### A. Enroll in Apple Developer

1. On an iPhone or the [Apple Developer site](https://developer.apple.com/programs/), sign in with his Apple ID and enroll in the Apple Developer Program ($99/year).
2. Wait for Apple’s email that the membership is active.
3. In [App Store Connect](https://appstoreconnect.apple.com) → Users and Access → Integrations → App Store Connect API, create an **API key** with the App Manager or Admin role. Download the `.p8` once, and note the Key ID and Issuer ID. Keep the file off git.
4. In App Store Connect, create the app: name **Kandi**, bundle id **com.marshandbarb.kandi** (create that identifier first under Certificates, Identifiers & Profiles if it is not listed), primary language English (US), SKU something like `kandi-ios`.

### B. GitHub Actions (primary)

1. In App Store Connect, finish the items in section A (API key with **Admin** role, bundle id `com.marshandbarb.kandi`, app record **Kandi**). Also accept the **Free Apps** agreement under Agreements, Tax, and Banking, or the first upload can fail. Copy the 10-character Team ID from [Membership](https://developer.apple.com/account) — it is not the same as the Issuer ID.
2. On a machine that has the `.p8` (do not commit it), set the repo secrets:

   ```bash
   KEY_ID=YOUR_KEY_ID ISSUER_ID=YOUR_ISSUER_UUID TEAM_ID=YOUR_TEAM_ID      P8_PATH=/path/to/AuthKey_YOUR_KEY_ID.p8      ./scripts/set-ios-secrets.sh
   ```

   This sets `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_API_KEY`, and `APPLE_TEAM_ID` on `Bmatts1998/kandi`.
3. In the GitHub repo, open Actions → **Kandi iOS (TestFlight)** → Run workflow. It also runs when you push a tag like `v1.0.0`. Do not start it until the secrets exist.
4. The workflow uses `macos-latest` (Xcode 16+), `npm ci` in `mobile/`, `npx cap sync ios`, CocoaPods if a Podfile is present, automatic signing, marketing version `1.0`, and `github.run_number` as the build number. It archives and uploads to App Store Connect.
5. In App Store Connect → TestFlight, wait for processing (often 5–30 minutes). Add Boston as an **internal tester** (his Apple ID email, under Users and Access first if needed). On his iPhone, install the **TestFlight** app from the App Store, accept the invite, and install Kandi.

Internal TestFlight does not need App Review. External testers do, the first time.

### C. Codemagic (fallback)

If GitHub Actions is not usable, create a free [Codemagic](https://codemagic.io) account, connect this repo, use `mobile/codemagic.yaml`, and add the same App Store Connect API key for signing. Then start the **kandi_ios** workflow and follow the TestFlight steps above.

## Declared Age Range (next native iOS build)

Kandi is 18+. The website still asks people to type their age. In the iOS app we also ask Apple for a declared age range, so a fake typed age is harder to get away with. This uses Apple's [Declared Age Range](https://developer.apple.com/documentation/declaredagerange) framework (`AgeRangeService.requestAgeRange(ageGates:)`) with a single gate of 18. It is **not** an ID check: Apple returns a range the person (or their guardian) already declared on their Apple ID, not a birthdate and not a scanned license.

A small local Capacitor 7 plugin lives at `mobile/plugins/declared-age-range`. The published `@capgo/capacitor-age-range` plugin needs Capacitor 8; this project is on Capacitor 7.

### What the person sees

On iOS 26+, at sign-up and on the next launch for existing accounts, the system sheet asks them to share whether they are 18 or older.

- **Shared, 18+:** they continue as usual. The account is marked `over18`.
- **Shared, under 18:** the account is blocked. They see a "Kandi is 18+" screen and can log out, delete the account, or share again later (for example after they turn 18).
- **Declined:** they can still use the app. The account is marked unverified. We do not keep asking.
- **Unavailable** (iOS 25 or earlier, not signed into iCloud, or a build without the plugin): they can still use the app and are marked unverified. We try again on the next launch. Older iOS is never hard-blocked.

The website and Android are unchanged. The server endpoint `POST /api/age-check` is already live once this lands on main; the system sheet only appears after a new Xcode build that includes the plugin and entitlement.

### What Boston / Xcode must do

The Linux box cannot produce an iOS build. On a Mac (or the GitHub Actions TestFlight workflow):

1. In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), open App ID `com.marshandbarb.kandi` and enable the **Declared Age Range** capability. Save.
2. Regenerate the App Store provisioning profile used for Kandi, then download or refresh it in Xcode.
3. On a Mac: `cd mobile && npm ci && npx cap sync ios`, then open Xcode (`npx cap open ios`).
4. In the App target → **Signing & Capabilities** → **+ Capability** → **Declared Age Range**. The entitlement file `ios/App/App/App.entitlements` already contains `com.apple.developer.declared-age-range`. Confirm `CODE_SIGN_ENTITLEMENTS = App/App.entitlements` is set for Debug and Release.
5. Archive and upload with **Xcode 26 or later**. The DeclaredAgeRange SDK is not in Xcode 16. The plugin is written so an older SDK still compiles and reports `unavailable`, but the system sheet will not appear until the build is made with Xcode 26+.
6. Test on an iPhone running iOS 26+. Sandbox testing is documented in [Testing age assurance in sandbox](https://developer.apple.com/documentation/declaredagerange). You can also set Age Range for Apps under Settings → [your name] → Personal Information.

Other DAT-20 native items still open: install `@capacitor/keyboard` and cap sync (the config is already in `capacitor.config.js`), a branded cold-start page, and StoreKit in-app purchases. `AVAudioSession` `.playback` with `mixWithOthers` and `contentInset: "never"` are already in the project.

## App Store review — what can get Kandi rejected

Apple will review a store build against the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/). The ones that matter most here:

**4.2 Minimum Functionality (the main risk).** A thin WebView that only opens a website is often rejected as “not enough native functionality” or “just a website.” This wrapper is in that danger zone. Mitigations already in the project: native icon and splash, black status bar, standalone (no Safari chrome), and the full Kandi product inside the view (accounts, Discover, likes, matches, chat, events, report/block, account deletion). If Apple still rejects it, the next step is to add a few truly native pieces (push notification permission + device notifications for new matches, Sign in with Apple, or bundling the UI assets in the app binary instead of loading a remote URL). Do not submit a build whose `server.url` is a soon-to-expire preview link.

**Dating / social (Guideline 1.2 and 5.1.1).** Dating apps must have a way to report and block users (Kandi already does, from a profile). Reviewers sometimes check that those controls actually work.

**Age rating 17+.** In App Store Connect, set the age rating to **17+** (frequent/intense Mature/Suggestive Themes, and dating). The in-app gate is 18+. That is consistent: 17+ is the store’s highest bucket; the app itself still refuses under-18 signups. In the Age Rating questionnaire, be honest about sexual content and user-generated photos.

**Privacy nutrition labels and a privacy policy URL.** App Store Connect requires a publicly reachable privacy policy URL. Use `https://<hosted-origin>/privacy` once the host is stable. Also fill the privacy nutrition labels: we collect name, user ID, photos, messages, and other user-generated content, used for the app’s functionality, not for tracking. The privacy policy is in the web app at `/privacy`. Update it with a real support email before submission.

**Account deletion (Guideline 5.1.1).** Users must be able to initiate account deletion *in the app*. This is on the You tab: Delete account, then type the username and `DELETE`. It removes the profile, photos, likes, matches, and messages. Demo profiles cannot be deleted. Apple has rejected dating apps that only offer deletion by email.

**Sign in with Apple.** If we later add a third-party social login (Google, Facebook, etc.), Apple requires Sign in with Apple as an option. Username + password only does **not** require it today. Prefer to keep it that way until we are ready to add both.

**In-app purchases (3.1.1).** Kandi+ is not for sale in the iOS app. The web app can take Stripe Checkout payments, but the iOS Capacitor shell must never show Stripe buttons or any link/text pointing to an outside payment. Until Apple In-App Purchase ships, the iOS UI says “Kandi+ coming soon.” Do not market paid features in the store listing until IAP works. A membership bought on the website still unlocks Kandi+ inside the iOS app.

**Other listing must-haves.** Support URL (can be the same host, or `/privacy` until a support page exists). A real support email in App Store Connect. Accurate screenshots from an iPhone (black + neon orange UI). No placeholder “lorem ipsum” in the listing. Export compliance: HTTPS only, so usually the standard exemption applies.

## Play Age Signals (Android)

Raveheart is 18+. On Android the app asks Google Play for an age range through the [Play Age Signals API](https://developer.android.com/google/play/age-signals/overview) (`com.google.android.play:age-signals:0.0.6`, beta) and mirrors the iOS Declared Age Range behavior. A small local Capacitor 7 plugin lives at `mobile/plugins/play-age-signals` (JS name `PlayAgeSignals`, same `requestAgeRange()` shape as the iOS plugin). The web app posts the result to `POST /api/age-check` with `provider: "google_play"`. Only the status, the age range bounds for 18+ and under-18 results, a short reason, and the provider are stored, never a birthdate or exact age.

| Play result | Sent as | What happens |
| --- | --- | --- |
| Shared, `ageLower` 18+ (not supervised) | `sharing` 18+ | `over18` |
| Shared, `ageUpper` under 18 (includes supervised minors, even with a pending approval) | `sharing` under 18 | `under18`: account blocked and kept, sticky, only an admin clears it (same as iOS) |
| `NOT_SHARED` | `declined` | Usable, unverified; the 18+ birthdate and selfie review stay the baseline; asked again next launch |
| `VERIFICATION_REQUIRED`, any API error (Play Store missing or old, network, app not installed from Play, etc.) | `unavailable` | Same as iOS unavailable |
| Unknown sharing status, shared with no range, supervised account that isn't a minor, `significantChangeStatus` pending or declined, or an open band under 18 | `review` | Restricted, not banned: the existing "verification required" selfie gate is switched on (the admin "Require selfie" flag) until an admin approves the selfie |

Play Console: the "Age signals" page is where Play's own settings live. Do **not** set custom age ranges unless 18 is one of the minimum ages; otherwise the top band is not "18+" and those users go to `review`. The API only answers for builds installed from Google Play. Re-check limits and logging are not built yet (held for Q1 2027).

## Android (optional, cheap)

The same Capacitor project can build an Android App Bundle. Codemagic’s Android workflow in `codemagic.yaml` can sign with a Play upload key (create one in the Codemagic UI; $25 Play Console). Internal testing tracks let Boston install from Play without a full production review.

## What was not done here

- No Apple, Codemagic, Expo, or Google accounts were created.
- No store listing was submitted.
- The iOS/Android projects are generated locally when `npx cap add` has been run; a signed `.ipa` still needs Boston’s Developer enrollment and a cloud (or Mac) build.

## Android release build (Raveheart)

- Package `com.marshandbarb.kandi`, targetSdk/compileSdk 36 (Google Play requires 36 for new apps and updates from Aug 31 2026), minSdk 23, Java 21, AGP 8.10.
- Build: `cd mobile && npm ci && npx cap sync android && cd android && ./gradlew bundleRelease assembleRelease`.
  Output: `app/build/outputs/bundle/release/app-release.aab` (upload to Play) and `app/build/outputs/apk/release/app-release.apk` (sideload).
- Signing: set `CM_KEYSTORE_PATH`, `CM_KEYSTORE_PASSWORD`, `CM_KEY_ALIAS`, `CM_KEY_PASSWORD`, or create `android/keystore.properties` (gitignored) with `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. Keystores and passwords never go in git.
- `RH_VERSION_CODE` sets the Play versionCode (must increase each upload). `versionName` is in `android/app/build.gradle`.
- Push: add `android/app/google-services.json` (CI: base64 secret `GOOGLE_SERVICES_JSON`). Without it the app builds and runs, just without push.
- Icons and splash come from `resources/icon.png` and `resources/splash.png`: `npm run assets -- --android`.
- CI: `.github/workflows/android-build.yml` (GitHub Actions) or the `kandi_android` Codemagic workflow.
