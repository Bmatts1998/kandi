"use strict";

// Utah festival venue presets for the Find My Crew map (FIND_MY_CREW_V2).
//
// These frame the crew map on show day so people see the grounds, not a blank
// screen, before anyone shares a spot. They are not geofences: nothing is
// gated on being inside the circle, and we never compare a member's location
// to a venue on the server.
//
// Coordinates: OpenStreetMap / Nominatim lookups on Dec 3, 2026, rounded to
// 4 decimals. radiusM is a rough footprint for the map frame only.
// Festivals: V2 Presents event pages (Saltair), Salt Lake Tribune 2026 fall
// concert list (America First Field), festivalsinamerica.com (Fairpark 2025).

const VENUES = [
  {
    id: "saltair",
    name: "The Great Saltair",
    address: "12408 W Saltair Dr, Magna, UT 84044",
    lat: 40.7472,
    lng: -112.1881,
    radiusM: 350,
    festivals: ["Das Energi", "Get Freaky", "Get Lucky"],
    match: [/saltair/i, /12408 w(est)?\.? saltair/i],
  },
  {
    id: "fairpark",
    name: "Utah State Fairpark",
    address: "155 N 1000 W, Salt Lake City, UT 84116",
    lat: 40.7737,
    lng: -111.9233,
    radiusM: 450,
    festivals: ["Get Freaky (2025)"],
    match: [/fair\s*park/i, /155 n(orth)?\.? 1000 w/i, /1000 w(est)?\.? north temple/i],
  },
  {
    id: "america-first-field",
    name: "America First Field",
    address: "9256 S State St, Sandy, UT 84070",
    lat: 40.583,
    lng: -111.8933,
    radiusM: 250,
    festivals: ["Breakaway Utah"],
    match: [/america first field/i, /9256 s(outh)?\.? state/i],
  },
  {
    id: "the-complex",
    name: "The Complex",
    address: "536 W 100 S, Salt Lake City, UT 84101",
    lat: 40.7676,
    lng: -111.9066,
    radiusM: 120,
    festivals: [],
    match: [/\bthe complex\b/i, /536 w(est)?\.? 100 s/i],
  },
];

function shapeVenue(v) {
  if (!v) return null;
  return { id: v.id, name: v.name, address: v.address, lat: v.lat, lng: v.lng, radiusM: v.radiusM, festivals: v.festivals.slice() };
}

// Best preset for an events row (venue name + address), or null.
function venueFor(ev) {
  if (!ev) return null;
  const hay = [ev.venue, ev.address, ev.name].filter(Boolean).join(" | ");
  if (!hay) return null;
  // Venue and address first, so a show named after a festival at another venue
  // still frames the right place.
  const place = [ev.venue, ev.address].filter(Boolean).join(" | ");
  for (const v of VENUES) if (v.match.some((re) => re.test(place))) return shapeVenue(v);
  for (const v of VENUES) if (v.match.some((re) => re.test(hay))) return shapeVenue(v);
  return null;
}

function listVenues() { return VENUES.map(shapeVenue); }

module.exports = { venueFor, listVenues };
