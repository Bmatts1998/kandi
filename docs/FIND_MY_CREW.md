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
never guess a zone for them. Venues without a drawn map use a generic stage layout (Stage, Rail, Bar, Dance floor, Restrooms, Exit, Outside) so a tapped spot still shows on the map, instead of under "Somewhere inside".

- `public/venue-zones.js` is loaded only by the Map tab, so with the flag off it is never requested.
  - Templates: club, narrow, hall, arena, grounds, complex.
  - Per-venue tweaks are in `TWEAKS`.
  - Outlines come from OpenStreetMap (way ids in `osm`, credited in the panel).
  - Zones are boxes we drew. They are not from any venue map.
  - Every plan includes a Rail: a thin strip along the front of the dance floor at the stage barrier. At The Complex there is one in Rockwell and one in The Grand.
  - Rail is marked low-confidence (dashed, with a footnote) at Saltair, Soundwell, Metro Music Hall and Fairpark, where the stage end or festival layout is uncertain.
  - A "📍 <spot>" crew note is matched by exact label, then by generic aliases (e.g. "📍 Dance floor" → "Floor (GA)", "📍 Rail" → "Rail (Rockwell)").
  - Every map shows "Rough zones" (or "Generic layout") and a credit line.
- The Complex highlights the room of the show ("Rockwell at The Complex" → Rockwell).
- Each venue sets `up` (compass direction of the plan's top, where the stage is drawn), so stage
  ends, doors and patios face the real way. `back` adds a second outside band above the building
  (back patio, The Lot). The Depot's outline is the OSM depot building cut down by us to its north
  wing (`trimmed`, noted in the panel credit).
- Tests check that every zone is inside its building, zones don't overlap, labels are unique, a
  zone tap round-trips through the note, and that key stages, doors and patios face the researched
  direction.
- **Venues (12):** The Complex, Soundwell, Delta Center, EVE SLC, The Depot, Urban Lounge,
  The Marquis, The Great Saltair, Metro Music Hall, Utah State Fairpark, Sky SLC, Downstairs Park City.
- **Not drawn yet:** Yamila, Four Sound Bar, BarDoof (unnamed or too-small outlines). Maverik Center
  and America First Field have good outlines but no shows in our data.

### "Where are you?" spot picker (Dec 2026)

The crew screen's "Where are you?" card no longer has a text box or preset chips (rail left/right etc.).
You tap your spot on the venue map instead: the rough zone plan for venues in `public/venue-zones.js`
(loaded on demand), or a generic stage layout (Stage, Rail, Bar, Dance floor, Restrooms, Exit, Outside)
for venues without a plan. Every drawn plan includes a Rail at the stage barrier. A tap saves
"📍 <spot>" as the crew note, so audience, rate limits and end-of-show deletion are unchanged and
the Map tab shows the same spot (including generic-layout picks, which now land on matching labels
instead of "Somewhere inside"). Old free-text notes still show read-only ("Old note: ...") until a
spot replaces them or Clear is tapped. No "leaving soon" toggle. No server change.

The "Meet-up pins" section no longer offers preset festival landmark chips
(Ferris wheel, merch tent, sound booth, and the rest). You can still type a
custom name and drop a pin. Pins already saved, including old landmark names,
still show and can be deleted by the person who dropped them.


#### Layout research (Dec 2026), used as reference only

We read venue sites, FAQs, rental pages, news, event listings and aerial imagery, and drew our own
rough boxes. No venue map is copied into the app.

| Venue | Layout we drew | Confidence | Sources |
| --- | --- | --- | --- |
| The Depot | North wing only (not the whole depot or hotel). Stage at the north end, center bar, back bar and lobby at the south end by the Grand Hall, balcony upstairs. | Wing high; stage end med-high | utahrails.net, KSL (2024), Deseret News (2006: 75 ft wide, 67 ft stage to back bar), Live Nation floor plan (reference), aerial |
| The Complex | Lobby/entry on 100 S, Rockwell (big room) behind it, The Grand off the lobby, The Lot outside to the north. | Lot and entry med; which part is Rockwell vs The Grand low | thecomplexslc.com rental/venue pages, Cvent, aerial |
| Delta Center | Arena sits diagonally; end-stage concerts at its "south end" (faces SW), GA floor in front, seats on three sides. | Med | deltacenter.com seating maps, ticketing seat guides, aerial |
| The Great Saltair | Stage at the SW end, mezzanine (21+, Saltair Sky bar) at the back, entry wing on the SE (lot) side, lake terrace/amphitheater outside. | Building/entry high; stage end low | thesaltair.com, LNE Presents, aerial |
| Soundwell | Entry on 200 S, bar near the door, stage at the north end. | Med-low | venue listings, aerial |
| EVE SLC | Entry from State St, long bar, DJ mid-floor, VIP along the side, stage tables at the back, rooftop upstairs. | Med-low | eveinslc.com venue map (reference), aerial |
| Urban Lounge | Front door on 500 E (west), stage at the back (east), back patio. | Med | theurbanloungeslc.com FAQ |
| Metro Music Hall | Front door on 100 S (north), stage at the back, back patio (the cut corner). | Med-low | metromusichall.com FAQ, aerial |
| The Marquis | Upstairs over ChefDance; GA floor at the stage, VIP Sky Deck upstairs, box office at the Main St door. | Med-low | themarquispc.com venue info |
| Utah State Fairpark | Last EDM festival there: Get Freaky 2025 (Oct 24-26). No public stage map found; generic stages plus silent disco, gate on 1000 W. | Low | V2 Presents, Get Freaky listings |
| Sky SLC | Building confirmed on aerial (glass roof, Pierpont Ave). Door on Pierpont, rooftop on the 3rd floor. | Building high; inside low | skyslc.com, aerial, OSM way 227710676 |
| Downstairs Park City | Basement under the Main & Heber corner building (OSM bar and Sotheby's points inside it), stairs from Main. | Building med; inside low | downstairspc.com, OSM way 227957991 |

**Ask Boston (or the venue) to sanity-check:** Saltair's stage end (Rail is marked approximate there), Rockwell vs The Grand inside
The Complex, Soundwell's and Metro's stage ends (Rail approximate), and the Fairpark festival layout for each event (Rail approximate).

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
