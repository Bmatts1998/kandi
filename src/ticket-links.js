"use strict";

// Ticket-link policy for shows.
//
// Every Tickets button must point at a seller people can trust. This module owns that rule:
//   * an allowlist of ticketing platforms, resale marketplaces and known venue/promoter sites
//   * https only, no tracking/affiliate parameters, no search or "all events" pages
//   * a ranking that sends people to the cheapest legit option we can actually verify
// Nothing here talks to the network or needs a member/admin to type anything.

// Primary ticket platforms: they sell at face value, which is the cheapest legit price
// unless a show is sold out.
const PRIMARY = {
  "axs.com": "AXS",
  "ticketmaster.com": "Ticketmaster",
  "livenation.com": "Live Nation",
  "ticketweb.com": "TicketWeb",
  "etix.com": "Etix",
  "eventbrite.com": "Eventbrite",
  "dice.fm": "DICE",
  "seetickets.com": "See Tickets",
  "seetickets.us": "See Tickets",
  "tixr.com": "Tixr",
  "ticketsauce.com": "Ticketsauce",
  "tickettailor.com": "Ticket Tailor",
  "24tix.com": "24tix",
  "2myticket.com": "2MyTicket",
  "posh.vip": "Posh",
  "showclix.com": "ShowClix",
  "ticketleap.com": "Ticketleap",
  "prekindle.com": "Prekindle",
  "universe.com": "Universe",
  "ticketfairy.com": "Ticket Fairy",
  "feverup.com": "Fever",
  "ticketfly.com": "Ticketfly",
  "eventliveus.com": "EventLive",
};

// Reputable resale marketplaces. Prices float with demand and fees are added, so they are
// only used when nothing primary exists, or when a lower price was actually seen.
const RESALE = {
  "seatgeek.com": "SeatGeek",
  "stubhub.com": "StubHub",
  "vividseats.com": "Vivid Seats",
  "gametime.co": "Gametime",
  "tickpick.com": "TickPick",
};

// Official venue / promoter sites for the places Raveheart lists shows. Their event pages are
// the venue's own and hand off to the primary seller.
const VENUE = {
  "deltacenter.com": "Delta Center",
  "skyslc.com": "Sky SLC",
  "soundwellslc.com": "Soundwell",
  "thecomplexslc.com": "The Complex",
  "eveinslc.com": "EVE SLC",
  "v2presents.com": "V2 Presents",
  "otherworldofc.com": "Otherworld",
  "thestateroompresents.com": "The State Room",
  "redfoot.productions": "Redfoot Productions",
  "thedepotslc.com": "The Depot",
  "kilbycourt.com": "Kilby Court",
  "metromusichall.com": "Metro Music Hall",
  "urbanloungeslc.com": "Urban Lounge",
  "saltair.com": "Saltair",
  "usanaamp.com": "USANA Amphitheatre",
  "thecommonwealthroom.com": "The Commonwealth Room",
  "vivintarena.com": "Delta Center",
};

// Event listing sites. Fine as a last resort, never preferred over a seller.
const LISTING = {
  "ra.co": "Resident Advisor",
};

const RANK = { primary: 100, venue: 90, listing: 40, resale: 30 };

const TRACKING_PARAM = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|igshid|mc_cid|mc_eid|_ga|_gl|irclickid|irgwc|clickid|aff|aff_id|affid|affiliate|affiliate_id|partner_id|cjevent|cjdata|ranmid|ranearid|ransiteid|sscid|ref|ref_id|referrer|referral|camefrom|trk|tracking|fb_source|s_kwcid|ttclid|twclid|epik|wbraid|gbraid)$/i;

const SEARCH_PARAM = /^(q|query|search|s|keyword|keywords|term|text|k)$/i;
const ID_PARAM = /^(id|event|eventid|event_id|eid|e|slug|performance|pid|productid)$/i;
const GENERIC_SEGMENT = new Set([
  "", "events", "event", "calendar", "shows", "show", "tickets", "ticket", "e", "buy", "buy-tickets",
  "listing", "listings", "search", "home", "index", "index.html", "index.php", "schedule", "upcoming", "all",
  "concerts", "browse", "discover", "explore", "venue", "venues", "city", "cities",
]);

function rootOf(host, table) {
  const parts = host.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const cand = parts.slice(i).join(".");
    if (Object.prototype.hasOwnProperty.call(table, cand)) return cand;
  }
  return null;
}

// The seller table a hostname belongs to, or null if it is not on the allowlist.
function sellerFor(host) {
  host = String(host || "").toLowerCase().replace(/\.$/, "");
  let r;
  if ((r = rootOf(host, PRIMARY))) return { kind: "primary", seller: PRIMARY[r], root: r };
  if ((r = rootOf(host, VENUE))) return { kind: "venue", seller: VENUE[r], root: r };
  if ((r = rootOf(host, RESALE))) return { kind: "resale", seller: RESALE[r], root: r };
  if ((r = rootOf(host, LISTING))) return { kind: "listing", seller: LISTING[r], root: r };
  return null;
}

function isGenericPage(u, kind) {
  const segs = u.pathname.split("/").map((s) => s.toLowerCase()).filter(Boolean);
  let hasId = false;
  let hasSearch = false;
  for (const [k, v] of u.searchParams) {
    if (!v) continue;
    if (ID_PARAM.test(k)) hasId = true;
    if (SEARCH_PARAM.test(k)) hasSearch = true;
  }
  if (hasSearch && !hasId) return true;
  if (kind === "resale" && /^\/(search|s|find|browse|explore|performer|performers|venue|category|categories)\b/i.test(u.pathname) && !/\/(event|events|e)\/\d/i.test(u.pathname)) return true;
  if (!segs.length) return !hasId;
  if (segs.every((s) => GENERIC_SEGMENT.has(s))) return !hasId;
  return false;
}

// Returns { url, seller, kind, host } for a link we will show, or null.
function checkTicketUrl(raw) {
  if (!raw || typeof raw !== "string") return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol === "http:") u.protocol = "https:";
  if (u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "443") return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || /^\d+(\.\d+){3}$/.test(host) || host.includes(":") || host.split(".").some((p) => p.startsWith("xn--"))) return null;
  const info = sellerFor(host);
  if (!info) return null;
  for (const k of Array.from(u.searchParams.keys())) {
    if (TRACKING_PARAM.test(k)) u.searchParams.delete(k);
  }
  u.hash = "";
  if (isGenericPage(u, info.kind)) return null;
  let url = u.toString();
  if (url.endsWith("?")) url = url.slice(0, -1);
  return { url, seller: info.seller, kind: info.kind, host };
}

function parseInfo(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try { const v = JSON.parse(value); return v && typeof v === "object" ? v : null; } catch { return null; }
}

const PRICE_FRESH_MS = 48 * 3600 * 1000;

// Price facts for one URL out of the stored check record, only when they are about this URL and recent.
function priceFor(info, url, now) {
  info = parseInfo(info);
  if (!info || !url || info.url !== url) return null;
  const cents = Number(info.cents);
  if (!Number.isFinite(cents) || cents <= 0 || info.soldOut) return null;
  const at = Date.parse(info.checkedAt || "");
  if (!Number.isFinite(at) || (now || Date.now()) - at > PRICE_FRESH_MS || at - (now || Date.now()) > 3600 * 1000) return null;
  return { cents, currency: info.currency || "USD", checkedAt: info.checkedAt };
}

function isDead(info, url) {
  info = parseInfo(info);
  return !!(info && info.url === url && info.dead);
}

// Choose the best legit link from every candidate we know for a show.
//   candidates: [url, ...]   prices: Map(url -> cents) of real, fresh prices (optional)
// 1. clean + allowlist every candidate, drop dead ones
// 2. if two or more have a real fresh price, take the lowest (ties go to the higher-ranked seller)
// 3. otherwise take the highest-ranked seller: official primary at face value beats resale
function chooseTicketLink(candidates, { prices, dead } = {}) {
  const seen = new Set();
  const ok = [];
  for (const raw of candidates || []) {
    const c = checkTicketUrl(raw);
    if (!c || seen.has(c.url)) continue;
    seen.add(c.url);
    if (dead && (dead.has(c.url) || dead.has(raw))) continue;
    c.order = ok.length;
    ok.push(c);
  }
  if (!ok.length) return null;
  const priced = prices ? ok.filter((c) => prices.get(c.url) > 0) : [];
  const pool = priced.length >= 2 ? priced : ok;
  pool.sort((a, b) => {
    if (priced.length >= 2) {
      const d = prices.get(a.url) - prices.get(b.url);
      if (d) return d;
    }
    return (RANK[b.kind] - RANK[a.kind]) || (a.order - b.order);
  });
  const best = pool[0];
  return { url: best.url, seller: best.seller, kind: best.kind, host: best.host };
}

// Ticket fields for an events row, ready to send to clients. Sanitizes on every read so a stale or
// bad stored link can never reach a Tickets button.
function publicTicket(row, now) {
  const stored = row.ticket_url || row.ticketUrl || "";
  const info = row.ticket_info !== undefined ? row.ticket_info : row.ticketInfo;
  const dead = new Set();
  const parsed = parseInfo(info);
  if (parsed && parsed.dead && parsed.url) dead.add(parsed.url);
  const best = chooseTicketLink([stored], { dead });
  if (!best) return { ticketUrl: "", ticketSeller: "", ticketKind: "", ticketPrice: null };
  const p = priceFor(info, best.url, now);
  return {
    ticketUrl: best.url,
    ticketSeller: best.seller,
    ticketKind: best.kind,
    ticketPrice: p ? { from: p.cents / 100, currency: p.currency, checkedAt: p.checkedAt } : null,
  };
}

// ---- Price + liveness check of a public event page (no keys, no scraping behind logins) ----

function jsonLdBlocks(html) {
  const out = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try { out.push(JSON.parse(m[1].trim())); } catch { /* ignore */ }
  }
  return out;
}

function collectOffers(node, acc) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((n) => collectOffers(n, acc)); return; }
  const t = node["@type"];
  const types = Array.isArray(t) ? t : [t];
  if (types.some((x) => /^(Offer|AggregateOffer)$/i.test(String(x)))) acc.push(node);
  for (const k of Object.keys(node)) {
    if (k === "@context") continue;
    const v = node[k];
    if (v && typeof v === "object") collectOffers(v, acc);
  }
}

// The lowest real, in-stock USD price on the page, or null. Never guesses: a missing, zero or
// non-USD price means "no price", and a page where every offer is sold out is flagged soldOut.
function extractPrice(html) {
  const offers = [];
  for (const b of jsonLdBlocks(html || "")) collectOffers(b, offers);
  if (!offers.length) return { cents: 0, soldOut: false };
  let best = 0;
  let anyInStock = false;
  let anySold = false;
  for (const o of offers) {
    const avail = String(o.availability || "");
    const cur = String(o.priceCurrency || "").toUpperCase();
    if (/soldout|discontinued|outofstock/i.test(avail)) { anySold = true; continue; }
    if (avail) anyInStock = true;
    if (cur && cur !== "USD") continue;
    for (const v of [o.price, o.lowPrice]) {
      const n = Number(String(v == null ? "" : v).replace(/[^0-9.]/g, ""));
      if (Number.isFinite(n) && n > 0 && n < 5000) {
        const c = Math.round(n * 100);
        if (!best || c < best) best = c;
      }
    }
  }
  return { cents: best, soldOut: anySold && !anyInStock };
}

// Sites that refuse automated requests (checked from our server: 401/403). We do not try to get
// around them; their links are trusted from the venue/importer feed and left unchecked.
const NO_FETCH = new Set(["axs.com", "ticketmaster.com", "livenation.com", "tixr.com", "seatgeek.com", "stubhub.com", "vividseats.com", "posh.vip", "eventbrite.com", "dice.fm", "gametime.co", "tickpick.com", "etix.com", "ticketweb.com", "ra.co", "feverup.com"]);

function canCheck(host) {
  const info = sellerFor(host);
  return !!info && !NO_FETCH.has(info.root);
}

module.exports = {
  PRIMARY, RESALE, VENUE, LISTING, RANK, PRICE_FRESH_MS,
  sellerFor, checkTicketUrl, chooseTicketLink, publicTicket, priceFor, isDead, parseInfo,
  extractPrice, canCheck,
};
