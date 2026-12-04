# Find My Crew Phase 1

Everything new sits behind `FIND_MY_CREW_V2` (default **off**). With it off, the new routes return 404,
no new columns or tables are created, and the existing Find My Crew screens run as before.

## What Phase 1 adds (flag on)

- Pre-permission explainer before the first share, then a setup sheet:
  - **Who:** friends & matches (default) / only matches / only friends / pick people (up to 50).
  - **How long:** until the show ends (6:00 AM MT) / 1 h / 2 h / 4 h.
  - **How exact:** venue area only (~110 m, the default) / exact spot (opt-in).
  - **Keep sharing when Raveheart is closed:** native builds with the plugin only; the web shows "coming in the next app update".
- "Sharing location" pill over every screen with one-tap **Stop** (spot deleted immediately).
- Venue map (no map tiles, no third-party calls) for Utah festival venues: The Great Saltair, Utah State Fairpark,
  America First Field, The Complex (`src/venue-presets.js`). Other venues fall back to the radar view.
- Location updates: foreground `watchPosition` (or the native plugin), at most every 30 s and only after moving 20 m
  (3 min heartbeat). Server rate-limits at 30 s and skips same-spot writes; it answers with a small ack and fans the
  point out over websockets to the chosen audience only (others get `null`).
- "I'm lost": alert in the app + push (`push:true`) to the whole crew. The push says only "<First> is lost at <show>".
  Coordinates on the ping go only to the chosen audience.
- Blocks: blocked either way are never in your crew, so they never see you (unchanged rule, now tested in v2).
- Retention: share ends at the timer, 6:00 AM at the latest. Expired points are hidden on read and wiped by the
  existing 10-minute sweep; audience rows are deleted on stop/leave/expiry/account delete.

## Plans

The basic map and finding stay free. There is no separate Find My Crew add-on; any paid extras later come
bundled with Raveheart+. Nothing paid is built in Phase 1.

## Map tab (flag on only)

A **Map** tab sits between Events and Chats (7 tabs) only when the server reports v2; with the flag off it is not in the
tab bar and `GET /api/show-crew/map` returns 404.

- Opens fitted to a US state: the viewer's own shared spot, else a venue of a show they're going to today, else their
  home city's state, else Utah. A state chip re-fits the view.
- Friends who are sharing with you appear as photo markers. Nearby friends merge into a group marker (stacked faces + count);
  tapping a group zooms in.
- At venue zoom (z 12+) each show's venue gets a pin and name, with that show's friends grouped under it ("2 here").
  Friends who allow an exact spot get their own marker only from z 15.5.
- Privacy: the server builds the list from each show's normal crew snapshot (same crew, block and audience rules), and
  places "venue area only" friends on the venue preset itself (or the ~110 m rounded point if the venue has no preset).
- Tapping a friend opens a card: name, relation, venue, "Last updated X min ago", note, and Open crew / Directions / Profile.
- Refreshes on open, every 60 s while visible, and at most every 10 s on crew websocket updates.

Map stack and cost:
- **MapLibre GL JS 5.24.1** (BSD-3), vendored in `public/vendor/maplibre-gl/` (1 MB, ~280 KB gzipped), loaded only when the
  Map tab opens. Works in WKWebView (WebGL).
- **OpenFreeMap** public vector tiles (`tiles.openfreemap.org`, "dark" style, retinted in code): free, no key, no account,
  no request limits, commercial use allowed, attribution shown (OpenFreeMap / OpenMapTiles / OpenStreetMap). No SLA; it runs
  on donations. If it ever goes away, the same tiles can be self-hosted (they publish weekly planet files) or swapped for a
  paid host by changing `STYLE_URL` in `public/crew-map.js`.
- Utah venue coordinates come from `src/venue-presets.js`; state frames from OSM Nominatim bounding boxes, baked into
  `public/crew-map.js` at build time (no runtime geocoding calls).

### Utah venue presets

`src/venue-presets.js` lists 36 Utah venues (Salt Lake, Park City, Ogden, Provo/Orem,
St. George, and festival grounds). Each one was checked against OpenStreetMap/Nominatim
by name and by street address. The map shows them all as small dots statewide (names from
zoom 9). Friends sharing "venue area only" snap to their show's preset pin. A show is
matched by its venue name when its city is in the venue's area, otherwise by street address.
Festival grounds can also match on the event name. That covers 26 of the 31 venue names in
the show data (148 of 156 shows). Left out until the address can be confirmed: Plumhouse,
International Bar, VIP Event Center, Red Lotus Entertainment, The DLC at Quarters. Shows
there fall back to a rounded (~100 m) point.

### Venue zone maps (tap your zone)

On the Map tab, the venue card has "Inside the venue" for venues with a zone map. It opens a rough
floor map: friends appear on the zone they tapped. Their crew note becomes "📍 Bar", so it needs no
new data and is visible to the same crew at that show. A friend who shares an exact spot also appears
when their GPS point falls inside a zone (blue ring); otherwise they're under "Near the venue". A
friend sharing "venue area only" who hasn't tapped a zone is listed under "Somewhere inside", and we
never guess a zone for them. Venues without a map keep the plain venue card.

- `public/venue-zones.js` is loaded only by the Map tab, so with the flag off it is never requested.
  - Templates: club, narrow, hall, arena, grounds, complex.
  - Per-venue tweaks are in `TWEAKS`.
  - Outlines come from OpenStreetMap (way ids in `osm`, credited in the panel).
  - Zones are boxes we drew. They are not from any venue map.
  - Every map shows "Rough zones" and "Rough zones we drew, not the venue's official map".
- The Complex highlights the room of the show ("Rockwell at The Complex" → Rockwell).
- Tests check that every zone is inside its building, zones don't overlap, labels are unique, and a
  zone tap round-trips through the note.
- **Venues (10, by show count):** The Complex, Soundwell, Delta Center, EVE SLC, The Depot,
  Urban Lounge, The Marquis, The Great Saltair, Metro Music Hall, Utah State Fairpark.
- **Not drawn yet:**
  - Sky SLC: OSM has no matching building at 149 W Pierpont.
  - Downstairs: no building at 625 Main St.
  - Yamila, Four Sound Bar, BarDoof: unnamed or too-small outlines.
  - Maverik Center and America First Field have good outlines but no shows in our data; they're
    easy to add.
- **Ask Boston (or the venue) to sanity-check:** which end the stage is at (we always draw it at the
  top of the long side), especially:
  - Delta Center: the stage end and the floor size.
  - The Complex: which half is Rockwell vs The Grand, and where The Lot is.
  - The Depot: the outline is the whole Union Pacific Depot building, and the venue uses part of it.
  - Utah State Fairpark: the festival layout changes per event.
  - Saltair: the entry wing.

## Background (closed app) path

`@capacitor-community/background-geolocation` 1.3.2 is added to `mobile/` and registered (Podfile, Gradle) by `npx cap sync`.
`public/show-crew.js` uses `Capacitor.Plugins.BackgroundGeolocation` when the native build has it. While hidden, it posts
with a per-share token (`X-Crew-Token`, stored as sha256) using plain `fetch` (iOS) or CapacitorHttp (Android), never
`ctx.api` (a 401 there signs the member out).

Native config (ships only with the next build, **not submitted**):
- iOS `Info.plist`: new When In Use text, new `NSLocationAlwaysAndWhenInUseUsageDescription`, `UIBackgroundModes` = `location`.
- Android: plugin merges `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS` and its foreground
  service (visible notification). No `ACCESS_BACKGROUND_LOCATION`. `android.useLegacyBridge: true` in `capacitor.config.js`
  (the plugin needs it so updates continue past ~5 min in the background).

## Turning it on (later, with Boston's OK)

1. Test on a **Neon dev branch** (never the production branch): point a preview/local server at the dev branch
   `DATABASE_URL`, set `FIND_MY_CREW_V2=1`, boot once (the additive migration `migrateShowCrewV2` runs on boot), run through
   the screens with two accounts.
2. Merge `feature/find-my-crew-phase1` to `main` (flag still off in production; behavior unchanged).
3. The privacy update is already in `public/privacy.html` on this branch, so it goes live with the merge + deploy. Do not deploy the merge before you are ready to turn the flag on.
4. On Render, set `FIND_MY_CREW_V2=1` and redeploy. The boot runs the additive migration (adds 5 nullable columns to
   `crew_show_status`, creates `crew_show_audience`). To turn off: remove the env var and redeploy; old screens come back,
   the extra columns are ignored.
5. Push: "I'm lost" pushes need `PUSH_ENABLED` and the APNs/FCM keys already used by chat pushes.
6. Native (closed-app sharing): in `mobile/`, `npm ci && npx cap sync`, `pod install`, build, TestFlight / internal testing.
   Do not submit to App Review or Play without Boston. App Review will ask about `UIBackgroundModes: location`; Google Play
   needs the foreground-service-location declaration and a demo video.

## Local preview

```
env -u DATABASE_URL KANDI_SQLITE_PATH=/tmp/fmc.sqlite FIND_MY_CREW_V2=1 PORT=8799 node src/server.js
```

## Dev-branch test (Dec 3, 2026)

Neon branch `test-find-my-crew` (br-royal-surf-akzenk89, child of main; production untouched). Local server on that
branch with `FIND_MY_CREW_V2=1`; the additive migration ran cleanly on Postgres. Test accounts `fmctest_ana` (sharer),
`fmctest_ben` (friend), `fmctest_cal` (match) and the show `fmc-devtest-saltair` exist only on that branch.
25/25 flow checks passed: setup (v2 + Saltair preset, friend/match relations), share with defaults (friends & matches,
venue area), small venue-rounded ack, friend and match see it (snapshot + websocket), 30 s throttle, narrow to matches
(friend gets `null` live, match keeps it), I'm lost (crew of 2 notified, push flag set, coordinates only for the audience),
resolve, stop (spot gone), 1 h timer, past-timer hide + 409 `share_ended`, sweeper wipe, no audience rows left.
Note: events inserted by hand need `source` set (and `is_example=0`) or the app treats them as example events.
