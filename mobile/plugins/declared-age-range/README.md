# @kandi/declared-age-range

Local Capacitor 7 plugin that wraps Apple's DeclaredAgeRange framework
(`AgeRangeService.requestAgeRange(ageGates:in:)`). There is a third-party
package (`@capgo/capacitor-age-range`), but it requires Capacitor 8. Kandi
is on Capacitor 7, so this plugin lives in the repo.

The hosted web app calls it through `window.Capacitor.Plugins.DeclaredAgeRange`
and does not import this package.

## Native requirements

- iOS 26+ and Xcode 26+ for the system sheet to appear. On older iOS, or when
  compiled with an older SDK, `requestAgeRange()` resolves with
  `{ status: "unavailable" }` and no dialog.
- Entitlement `com.apple.developer.declared-age-range` on the App target, and
  the **Declared Age Range** capability enabled on the App ID in the Apple
  Developer portal. Then regenerate the provisioning profile and archive again.

Call:

```js
const result = await Capacitor.Plugins.DeclaredAgeRange.requestAgeRange({ ageGate: 18 });
// { status: "sharing"|"declined"|"unavailable", lowerBound?, upperBound?, declaration?, reason?, eligible? }
// declaration is one of selfDeclared | guardianDeclared | confirmed | other.
// eligible (iOS 26.2+) is Apple's isEligibleForAgeFeatures; informational only, never used to skip the request.
// reason for unavailable: ios_version, sdk, no_view_controller, not_available, invalid_request,
// declined_onboarding, invalid_account, network, unknown_response, error.
const { eligible } = await Capacitor.Plugins.DeclaredAgeRange.isEligible(); // true | false | null
```

The server keeps only the status, time, provider and reason; the range bounds and declaration are used to
decide over 18 / under 18 and are not stored.

## Significant Change API (Texas SB 2420 guidance, June 2026)

```js
const reg = await Capacitor.Plugins.DeclaredAgeRange.getRegulatoryFeatures();
// { status: "ok"|"unavailable", compiled, features: [...], adultNotification, parentalConsent, ageRangeRequired }
const r = await Capacitor.Plugins.DeclaredAgeRange.requestSignificantChange({ description: "…", isMinor: false });
// { status: "acknowledged"|"asked_parent"|"not_required"|"unavailable"|"error", reason? }
```

Uses `AgeRangeService.requiredRegulatoryFeatures` and
`showSignificantUpdateAcknowledgment(in:updateDescription:)` (iOS 26.4) for
adults, and PermissionKit `AskCenter.ask(_:in:)` with a
`SignificantAppUpdateTopic` (iOS 26.2) for minors. Compiled only with Xcode
26.4+ (Swift 6.3); older SDKs build without it and return `reason: "sdk"`.
The web app asks once per change id in `SIGNIFICANT_CHANGE` (public/app.js)
and records the result with `POST /api/significant-change`.
