# @kandi/play-age-signals

Local Capacitor 7 plugin (Android only) that wraps the Google Play Age Signals API
(`com.google.android.play:age-signals`). Mirrors `@kandi/declared-age-range` on iOS.

```js
const r = await Capacitor.Plugins.PlayAgeSignals.requestAgeRange({ ageGate: 18 });
// { status: "sharing"|"declined"|"unavailable"|"review", lowerBound?, upperBound?, declaration?, reason?, provider: "google_play" }
```

Flow: `requestAgeSignalsAccess(activity)` (Play may show its own sharing prompt) then,
when shared, `checkAgeSignals()`. The mapping to the server statuses lives in
`AgeSignalsMapper.java` and is unit tested (`./gradlew :kandi-play-age-signals:testDebugUnitTest`).
See the "Play Age Signals (Android)" section of `mobile/README.md` for the full table.

Never read or sent: birthdate, exact age, install id, significant-change approval date.
The library declares minSdk 24; the app keeps minSdk 23 (`tools:overrideLibrary` in the app
manifest) and the plugin returns `unavailable` below API 24.
