"use strict";

// Utah venue presets for the Find My Crew map (FIND_MY_CREW_V2).
//
// They put a pin and name on the map at venue zoom, frame a show's crew map,
// and let the map place "venue area only" friends on the venue itself. They
// are not geofences: nothing is gated on being inside the circle, and we never
// compare a member's location to a venue to decide anything.
//
// Coordinates: OpenStreetMap / Nominatim, Dec 3, 2026, rounded to 4 decimals.
// Each one was looked up by venue name and by street address; we kept it only
// when the named OSM place sits at the show-data address, or the address lookup
// hit that exact house number. Skipped because the sources disagree or have no
// exact point: Plumhouse and International Bar (OSM lists other addresses than
// the show data), VIP Event Center, Red Lotus Entertainment, The DLC at Quarters.
// radiusM is a rough footprint for the map frame only.
// Festivals: V2 Presents event pages (Saltair), Salt Lake Tribune 2026 fall
// concert list (America First Field), festivalsinamerica.com (Fairpark 2025).
//
// Matching: the venue name counts when the show's city or address is in the
// venue's area (so "The Depot" in another town doesn't match); then the street
// address on its own. Festival grounds can also match on the event name.

const SLC = /salt lake|slc|south salt lake|west valley|magna|sandy/i;
const V = (id, name, address, lat, lng, radiusM, names, addrs, city, extra) =>
  ({ id, name, address, lat, lng, radiusM, names, addrs, city, festivals: [], byEventName: false, ...(extra || {}) });

const VENUES = [
  // Festival grounds and big outdoor sites
  V("saltair", "The Great Saltair", "12408 W Saltair Dr, Magna, UT 84044", 40.7472, -112.1881, 350,
    [/saltair/i], [/12408 w(est)?\.? saltair/i], null, { festivals: ["Das Energi", "Get Freaky", "Get Lucky"], byEventName: true }),
  V("fairpark", "Utah State Fairpark", "155 N 1000 W, Salt Lake City, UT 84116", 40.7737, -111.9233, 450,
    [/fair\s*park/i], [/155 n(orth)?\.? 1000 w/i, /1000 w(est)?\.? north temple/i], null, { festivals: ["Get Freaky (2025)"], byEventName: true }),
  V("america-first-field", "America First Field", "9256 S State St, Sandy, UT 84070", 40.583, -111.8933, 250,
    [/america first field/i], [/9256 s(outh)?\.? state/i], null, { festivals: ["Breakaway Utah"], byEventName: true }),
  V("utah-first-amphitheatre", "Utah First Credit Union Amphitheatre", "5150 S 6055 W, West Valley City, UT 84118", 40.6576, -112.0355, 300,
    [/utah first credit union amphitheat/i, /usana amphitheat/i], [/5150 s(outh)?\.? 6055 w/i], null),
  V("red-butte", "Red Butte Garden Amphitheatre", "300 Wakara Way, Salt Lake City, UT 84108", 40.7694, -111.8206, 400,
    [/red butte/i], [/300 wakara/i], null),
  V("deer-valley-snow-park", "Deer Valley Snow Park Amphitheater", "2250 Deer Valley Dr S, Park City, UT 84060", 40.6374, -111.4783, 250,
    [/snow park/i, /deer valley.*amphitheat/i], [/2250 deer valley/i], /park city/i),
  // Salt Lake City clubs, halls and arenas (names as they appear in the show data)
  V("the-complex", "The Complex", "536 W 100 S, Salt Lake City, UT 84101", 40.7676, -111.9066, 120,
    [/\bthe complex\b/i], [/536 w(est)?\.? 100 s/i], null),
  V("delta-center", "Delta Center", "301 W South Temple, Salt Lake City, UT 84101", 40.7683, -111.9011, 150,
    [/delta center/i], [/301 (w(est)?\.? )?s(outh)?\.? temple/i], SLC),
  V("maverik-center", "Maverik Center", "3200 S Decker Lake Dr, West Valley City, UT 84119", 40.7028, -111.9505, 150,
    [/maverik center/i], [/3200 s(outh)?\.? decker lake/i], null),
  V("soundwell", "Soundwell", "149 W 200 S, Salt Lake City, UT 84101", 40.7645, -111.8957, 60,
    [/soundwell/i], [/149 w(est)?\.? 200 s/i], SLC),
  V("sky-slc", "Sky SLC", "149 W Pierpont Ave, Salt Lake City, UT 84101", 40.76366, -111.89574, 60,
    [/\bsky slc\b/i], [/149 w(est)?\.? pierpont/i], SLC),
  V("bardoof", "BarDoof", "145 W Pierpont Ave, Salt Lake City, UT 84101", 40.7637, -111.8956, 50,
    [/bardoof/i], [], SLC),
  V("project-pierpont", "Project Pierpont", "145 W Pierpont Ave, Salt Lake City, UT 84101", 40.7637, -111.8956, 50,
    [/project pierpont/i], [/145 (w(est)?\.? )?pierpont/i], SLC),
  V("metro-music-hall", "Metro Music Hall", "615 W 100 S, Salt Lake City, UT 84101", 40.7668, -111.909, 60,
    [/metro music hall/i], [/615 w(est)?\.? 100 s/i], SLC),
  V("the-depot", "The Depot", "13 N 400 W, Salt Lake City, UT 84101", 40.7697, -111.903, 80,
    [/^the depot$/i], [/13 n(orth)?\.? 400 w/i], SLC),
  V("urban-lounge", "Urban Lounge", "241 S 500 E, Salt Lake City, UT 84102", 40.7638, -111.8764, 50,
    [/urban lounge/i], [/241 s(outh)?\.? 500 e/i], SLC),
  V("eve-slc", "EVE SLC", "609 S State St, Salt Lake City, UT 84111", 40.7559, -111.8878, 60,
    [/\beve slc\b/i], [/609 s(outh)?\.? state/i], SLC),
  V("four-sound-bar", "Four Sound Bar", "837 S Main St, Salt Lake City, UT 84111", 40.7509, -111.8907, 50,
    [/four sound/i], [/837 s(outh)?\.? main/i], SLC),
  V("boomerangs", "Boomerang's Down Under Bar", "160 S Main St, Salt Lake City, UT 84101", 40.7657, -111.8914, 50,
    [/boomerang/i], [/160 s(outh)?\.? main/i], SLC),
  V("ibiza", "Ibiza Nightclub", "180 W 400 S, Salt Lake City, UT 84101", 40.7609, -111.8962, 60,
    [/\bibiza\b/i], [/180 w(est)?\.? 400 s/i], SLC),
  V("the-rest", "The R{e}st", "331 S Main St, Salt Lake City, UT 84111", 40.762, -111.8908, 40,
    [/the r\{?e\}?st\b/i], [/33[01] s(outh)?\.? main/i], SLC),
  V("garden-event-center", "The Garden Event Center", "1420 Major St, Salt Lake City, UT 84115", 40.7388, -111.8901, 80,
    [/garden event center/i], [/1420 major/i], SLC),
  V("kilby-court", "Kilby Court", "741 S Kilby Ct, Salt Lake City, UT 84101", 40.7536, -111.9008, 40,
    [/kilby court/i], [/741 s(outh)?\.? kilby/i], SLC),
  V("the-loft", "The Loft", "1154 S 300 W, Salt Lake City, UT 84101", 40.7438, -111.9002, 50,
    [/^the loft$/i], [/1154 s(outh)?\.? 300 w/i], SLC),
  V("commonwealth-room", "The Commonwealth Room", "195 W 2100 S, South Salt Lake, UT 84115", 40.724, -111.8967, 70,
    [/commonwealth room/i], [/195 w(est)?\.? 2100 s/i], SLC),
  V("yamila", "Yamila Event Center", "916 S Main St, Salt Lake City, UT 84111", 40.7491, -111.8915, 60,
    [/yamila/i], [/916 s(outh)?\.? main/i], SLC),
  // Park City
  V("downstairs-park-city", "Downstairs Park City", "625 Main St, Park City, UT 84060", 40.64609, -111.49748, 40,
    [/downstairs/i], [/625 main st.*park city/i], /park city/i),
  V("the-marquis", "The Marquis", "427 Main St, Park City, UT 84060", 40.6436, -111.4962, 40,
    [/the marquis/i], [/427 main st.*park city/i], /park city/i),
  // Ogden
  V("ogden-amphitheater", "Ogden Amphitheater", "343 E 25th St, Ogden, UT 84401", 41.22, -111.972, 120,
    [/ogden amphitheat/i], [/343 e(ast)?\.? 25th/i], null),
  V("peerys-egyptian", "Peery's Egyptian Theater", "2415 Washington Blvd, Ogden, UT 84401", 41.2218, -111.9711, 60,
    [/peery'?s egyptian/i, /egyptian theat/i], [/2415 washington/i], /ogden/i),
  // Provo / Orem
  V("velour", "Velour Live Music Gallery", "135 N University Ave, Provo, UT 84601", 40.2356, -111.6592, 40,
    [/velour/i], [/135 n(orth)?\.? university/i], /provo/i),
  V("utah-valley-convention-center", "Utah Valley Convention Center", "220 W Center St, Provo, UT 84601", 40.2347, -111.6627, 120,
    [/utah valley convention/i], [/220 w(est)?\.? center st/i], /provo/i),
  V("uccu-center", "UCCU Center", "800 W University Pkwy, Orem, UT 84058", 40.2787, -111.7171, 150,
    [/uccu (events )?center/i], [/800 w(est)?\.? university p/i], null),
  // St. George area
  V("dixie-center", "Dixie Center", "1835 S Convention Center Dr, St. George, UT 84790", 37.0771, -113.5822, 200,
    [/dixie center/i, /dixie convention/i], [/1835 (s(outh)?\.? )?convention center/i], /st\.? george|saint george/i),
  V("greater-zion-stadium", "Greater Zion Stadium", "1100 E 225 S, St. George, UT 84770", 37.0996, -113.5674, 200,
    [/greater zion stadium/i], [], null),
  V("tuacahn", "Tuacahn Amphitheatre", "1100 Tuacahn Dr, Ivins, UT 84738", 37.1911, -113.659, 200,
    [/tuacahn/i], [/1100 tuacahn/i], null),
];

function shapeVenue(v) {
  if (!v) return null;
  return { id: v.id, name: v.name, address: v.address, lat: v.lat, lng: v.lng, radiusM: v.radiusM, festivals: v.festivals.slice() };
}

// Best preset for an events row (venue, address, city, name), or null.
function venueFor(ev) {
  if (!ev) return null;
  const venue = String(ev.venue || "").trim();
  const address = String(ev.address || "");
  const where = [ev.city, address].filter(Boolean).join(" | ");
  if (!venue && !address && !ev.name) return null;
  // Venue name first (two venues can share a building), then the street address.
  for (const v of VENUES) {
    if (!venue || !v.names.some((re) => re.test(venue))) continue;
    if (!v.city || !where || v.city.test(where) || v.addrs.some((re) => re.test(address))) return shapeVenue(v);
  }
  for (const v of VENUES) if (address && v.addrs.some((re) => re.test(address))) return shapeVenue(v);
  // A show named after a festival, with no usable venue or address.
  const name = String(ev.name || "");
  for (const v of VENUES) if (v.byEventName && v.names.some((re) => re.test(name))) return shapeVenue(v);
  return null;
}

function listVenues() { return VENUES.map(shapeVenue); }

module.exports = { venueFor, listVenues };
