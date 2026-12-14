"use strict";

const { foundingCap, FOUNDING_FREE_MONTHS, BETA_FREE_MONTHS } = require("./plus-plans");

// Salt Lake County + Utah County metro (cities, counties, and ZIP prefixes/codes).
const SLC_CITIES = [
  "salt lake city", "salt lake", "slc", "s.l.c", "s.l.c.",
  "west valley", "west valley city", "wvc",
  "west jordan", "south jordan", "south salt lake", "ssl",
  "sandy", "taylorsville", "murray", "millcreek",
  "cottonwood heights", "cottonwood", "holladay", "midvale",
  "draper", "riverton", "herriman", "kearns", "magna",
  "copperton", "bluffdale", "white city", "emigration canyon",
  "canyon rim", "east millcreek", "millcreek canyon",
  "provo", "orem", "lehi", "american fork", "pleasant grove",
  "spanish fork", "springville", "payson", "saratoga springs",
  "eagle mountain", "highland", "alpine", "lindon", "mapleton",
  "salem", "santaquin", "vineyard", "cedar hills", "elk ridge",
  "genola", "goshen", "woodland hills", "fairfield", "cedar fort",
  "benjamin", "lake shore", "palmyra", "west mountain",
  "sundance", "utah valley",
];
const SLC_REGIONS = [
  "salt lake county", "salt lake co", "sl county", "sl co",
  "utah county", "utah co", "utah co.",
  "salt lake valley", "silicon slopes",
];
const SLC_ZIPS = new Set([
  // Salt Lake County
  "84006", "84009", "84020", "84044", "84047", "84065", "84070", "84081", "84084",
  "84088", "84092", "84093", "84094", "84095", "84096",
  // Utah County
  "84003", "84004", "84005", "84042", "84043", "84045", "84057", "84058", "84062",
  "84097", "84601", "84602", "84603", "84604", "84605", "84606", "84626", "84633",
  "84651", "84653", "84655", "84660", "84663", "84664",
]);

function normalizeLocation(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[#.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractZips(text) {
  return String(text || "").match(/\b(84\d{3})\b/g) || [];
}

function isSlcMetro(location) {
  const text = normalizeLocation(location);
  if (!text) return false;
  for (const zip of extractZips(text)) {
    if (SLC_ZIPS.has(zip) || /^841\d{2}$/.test(zip)) return true;
  }
  for (const region of SLC_REGIONS) {
    if (text.includes(region)) return true;
  }
  // "Utah" alone is too broad (the whole state). Require county/city/metro cues.
  for (const city of SLC_CITIES) {
    const re = new RegExp(`(?:^|\\s)${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|,|$)`);
    if (re.test(text)) return true;
  }
  return false;
}

function parseDob(raw) {
  const text = String(raw || "").trim();
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  if (year < 1900 || year > new Date().getUTCFullYear()) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function ageFromDob(dob, now = new Date()) {
  const parsed = parseDob(dob);
  if (!parsed) return null;
  const [y, mo, da] = parsed.split("-").map(Number);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  let age = year - y;
  if (month < mo || (month === mo && day < da)) age -= 1;
  return age;
}

function isAdultDob(dob, now = new Date()) {
  const age = ageFromDob(dob, now);
  return age != null && age >= 18 && age <= 120;
}

function plusUntilFrom(now = new Date(), months = FOUNDING_FREE_MONTHS) {
  const d = new Date(now.getTime());
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

function hasActiveComp(user, now = new Date()) {
  if (!user || !user.plus_until) return false;
  const t = Date.parse(user.plus_until);
  return Number.isFinite(t) && t > now.getTime();
}

// Apple's App Review accounts: the original "appreview" and the fresh "applereview" made for iOS 1.3
// (Boston approved Dec 14 2026). Both get the same review treatment: they see the labeled sample
// (is_demo) profiles and never take a founding slot.
const REVIEW_USERNAMES = Object.freeze(["appreview", "applereview"]);

function isReviewAccount(user) {
  return REVIEW_USERNAMES.includes(String((user && user.username) || "").toLowerCase());
}

function isFoundingExcluded(user) {
  if (!user) return true;
  if (Number(user.is_demo)) return true;
  if (isReviewAccount(user)) return true;
  return false;
}

function isPayingStripe(user) {
  const status = String((user && user.subscription_status) || "").toLowerCase();
  return status === "active" || status === "trialing" || status === "past_due" || status === "paused";
}

function isEligible(user, _now = new Date()) {
  if (isFoundingExcluded(user)) return false;
  if (Number(user.is_founder) && user.founding_number) return false;
  return true;
}

async function spots(db, env = process.env) {
  const cap = foundingCap(env);
  await ensureMeta(db, cap);
  const row = await db.prepare(`SELECT claimed, cap FROM founding_meta WHERE id=1`).get();
  const claimed = row ? Number(row.claimed) || 0 : 0;
  const limit = row && row.cap != null ? Number(row.cap) : cap;
  const left = Math.max(0, limit - claimed);
  return { cap: limit, claimed, left, open: left > 0 };
}

async function ensureMeta(db, cap) {
  const row = await db.prepare(`SELECT id, cap FROM founding_meta WHERE id=1`).get();
  if (!row) {
    await db.prepare(`INSERT INTO founding_meta (id, claimed, cap) VALUES (1, 0, ?)`).run(cap);
    return;
  }
  if (cap && Number(row.cap) !== Number(cap)) {
    await db.prepare(`UPDATE founding_meta SET cap=? WHERE id=1`).run(cap);
  }
}

// Free months this person already earned through referrals (as the invited friend or as the
// inviter). A founding claim adds them on top of the founding months instead of replacing them.
async function referralMonthsEarned(db, userId, months = 1) {
  try {
    const row = await db.prepare(
      `SELECT (SELECT COUNT(*) FROM referrals WHERE invitee_id=? AND invitee_rewarded_at IS NOT NULL) +
              (SELECT COUNT(*) FROM referrals WHERE inviter_id=? AND inviter_rewarded_at IS NOT NULL) AS c`
    ).get(userId, userId);
    return (row ? Number(row.c) || 0 : 0) * months;
  } catch (_) {
    return 0; // referrals table not created yet
  }
}

async function claimFounding(db, user, opts = {}) {
  const now = opts.now || new Date();
  const env = opts.env || process.env;
  if (!user || !user.id) return { ok: false, reason: "no_user" };
  if (Number(user.is_founder) && user.founding_number) {
    return { ok: true, already: true, foundingNumber: Number(user.founding_number), plusUntil: user.plus_until };
  }
  if (Number(user.is_demo)) return { ok: false, reason: "demo" };
  if (isReviewAccount(user)) return { ok: false, reason: "review" };
  // New sign-ups: wait until email is confirmed so unverified accounts don't use a slot.
  // Backfill of existing accounts can skip this.
  if (opts.requireVerified !== false && require("./email").isLocked(user, env)) {
    return { ok: false, reason: "unverified" };
  }

  const cap = foundingCap(env);
  const run = async (tx) => {
    await ensureMeta(tx, cap);
    const slot = await tx.prepare(
      `UPDATE founding_meta SET claimed = claimed + 1 WHERE id=1 AND claimed < cap RETURNING claimed`
    ).get();
    if (!slot || slot.claimed == null) return { ok: false, reason: "full" };
    // Founder numbers stay unique and increasing even after a founder deletes
    // their account and frees a slot (claimed counts current founders only).
    const top = await tx.prepare(`SELECT MAX(founding_number) AS n FROM users`).get();
    let last = 0;
    try { const m = await tx.prepare(`SELECT last_number FROM founding_meta WHERE id=1`).get(); last = Number(m && m.last_number) || 0; } catch (_) {}
    const foundingNumber = Math.max(Number(slot.claimed), (Number(top && top.n) || 0) + 1, last + 1);
    try { await tx.prepare(`UPDATE founding_meta SET last_number=? WHERE id=1`).run(foundingNumber); } catch (_) {}
    const existing = await tx.prepare(`SELECT is_founder, founding_number, subscription, plus_until, subscription_status FROM users WHERE id=?`).get(user.id);
    if (existing && Number(existing.is_founder) && existing.founding_number) {
      // Lost a slot to a race with ourselves; put it back.
      await tx.prepare(`UPDATE founding_meta SET claimed = claimed - 1 WHERE id=1 AND claimed > 0`).run();
      return { ok: true, already: true, foundingNumber: Number(existing.founding_number), plusUntil: user.plus_until };
    }
    const paying = isPayingStripe(existing || user);
    if (paying) {
      // Badge and number only — leave Stripe and plus_until alone so we don't
      // change a paid subscription. Boston can decide on any refund later.
      await tx.prepare(`UPDATE users SET is_founder=1, founding_number=? WHERE id=?`).run(foundingNumber, user.id);
      return {
        ok: true,
        granted: true,
        leftPaid: true,
        foundingNumber,
        plusUntil: (existing && existing.plus_until) || user.plus_until || null,
        subscriptionStatus: (existing && existing.subscription_status) || user.subscription_status || null,
      };
    }
    const referralMonths = await referralMonthsEarned(tx, user.id);
    const grantedUntil = referralMonths ? plusUntilFrom(now, FOUNDING_FREE_MONTHS + referralMonths) : plusUntilFrom(now);
    const current = Date.parse((existing && existing.plus_until) || user.plus_until);
    const plusUntil = Number.isFinite(current) && current > Date.parse(grantedUntil)
      ? ((existing && existing.plus_until) || user.plus_until)
      : grantedUntil;
    await tx.prepare(
      `UPDATE users SET is_founder=1, founding_number=?, plus_until=?, subscription=CASE WHEN subscription='vip' THEN subscription ELSE 'plus' END WHERE id=?`
    ).run(foundingNumber, plusUntil, user.id);
    return { ok: true, foundingNumber, plusUntil, granted: true };
  };

  if (typeof db.transaction === "function") {
    return db.transaction(run);
  }
  return run(db);
}

// claimed = founders who still have an account. Run at boot and after an
// account is deleted so a deleted founder's slot is released.
async function syncClaimed(db, env = process.env) {
  await ensureMeta(db, foundingCap(env));
  const before = await db.prepare(`SELECT claimed FROM founding_meta WHERE id=1`).get();
  const row = await db.prepare(`SELECT COUNT(*) AS c FROM users WHERE is_founder=1 AND founding_number IS NOT NULL`).get();
  const count = Number((row && row.c) || 0);
  await db.prepare(`UPDATE founding_meta SET claimed=? WHERE id=1`).run(count);
  try {
    const top = await db.prepare(`SELECT MAX(founding_number) AS n FROM users`).get();
    const n = Number(top && top.n) || 0;
    await db.prepare(`UPDATE founding_meta SET last_number=? WHERE id=1 AND last_number < ?`).run(n, n);
  } catch (_) { /* column added at boot */ }
  return { before: before ? Number(before.claimed) || 0 : 0, after: count };
}

async function backfillFounders(db, opts = {}) {
  const env = opts.env || process.env;
  const now = opts.now || new Date();
  const cap = foundingCap(env);
  await ensureMeta(db, cap);
  await syncClaimed(db, env);
  const rows = await db.prepare(
    `SELECT * FROM users WHERE (is_demo IS NULL OR is_demo=0) AND lower(username) NOT IN ('appreview', 'applereview') ORDER BY created_at ASC, id ASC`
  ).all();
  const first = (rows || []).slice(0, cap);
  let granted = 0;
  let already = 0;
  const leftPaid = [];
  for (const user of first) {
    if (Number(user.is_founder) && user.founding_number) {
      already += 1;
      if (isPayingStripe(user)) {
        leftPaid.push({
          id: Number(user.id),
          username: user.username || "",
          name: user.name || "",
          subscriptionStatus: user.subscription_status || null,
          already: true,
        });
      }
      continue;
    }
    const result = await claimFounding(db, user, { now, env, requireVerified: false });
    if (result && result.granted) {
      granted += 1;
      if (result.leftPaid) {
        leftPaid.push({
          id: Number(user.id),
          username: user.username || "",
          name: user.name || "",
          subscriptionStatus: result.subscriptionStatus || user.subscription_status || null,
        });
      }
    } else if (result && result.reason === "full") {
      break;
    }
  }
  const after = await spots(db, env);
  return {
    granted,
    already,
    leftPaid,
    left: after.left,
    cap: after.cap,
    claimed: after.claimed,
    considered: first.length,
  };
}

// created_at is a Date (timestamptz), an ISO string, or SQLite's "YYYY-MM-DD HH:MM:SS" (UTC).
function parseCreatedAt(raw) {
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw : null;
  let s = String(raw || "").trim();
  if (!s) return null;
  s = s.replace(" ", "T");
  if (/[+-]\d{2}$/.test(s)) s += ":00";
  else if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s)) s += "Z";
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Beta testers get BETA_FREE_MONTHS of Plus free, counted from the day an admin
 * marks them. Never shortens an existing longer grant. Turning it off drops a
 * founder back to signup + 3 months (or nothing for a non-founder).
 */
async function setBeta(db, user, on, opts = {}) {
  const now = opts.now || new Date();
  if (!user || !user.id) return { ok: false, reason: "no_user" };
  if (Number(user.is_demo)) return { ok: false, reason: "demo" };
  const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  if (!fresh) return { ok: false, reason: "no_user" };
  if (on) {
    const grantedUntil = plusUntilFrom(now, BETA_FREE_MONTHS);
    const current = Date.parse(fresh.plus_until);
    const plusUntil = Number.isFinite(current) && current > Date.parse(grantedUntil) ? fresh.plus_until : grantedUntil;
    await db.prepare(
      `UPDATE users SET is_beta=1, beta_at=?, plus_until=?, subscription=CASE WHEN subscription='vip' THEN subscription ELSE 'plus' END WHERE id=?`
    ).run(now.toISOString(), plusUntil, fresh.id);
    return { ok: true, beta: true, plusUntil };
  }
  let plusUntil = fresh.plus_until || null;
  if (!isPayingStripe(fresh) && !fresh.ambassador_at) {
    if (Number(fresh.is_founder)) {
      const created = parseCreatedAt(fresh.created_at);
      plusUntil = created ? plusUntilFrom(created, FOUNDING_FREE_MONTHS) : null;
    } else {
      plusUntil = null;
    }
  }
  await db.prepare(`UPDATE users SET is_beta=0, beta_at=NULL, plus_until=? WHERE id=?`).run(plusUntil, fresh.id);
  return { ok: true, beta: false, plusUntil };
}

const OFFER_VERSION = 2;

/**
 * One-time (per database) move from "3,000 founders get 12 months" to
 * "500 founders get 3 months": every non-demo founder's free-until becomes
 * signup + 3 months. Beta testers, Ambassadors and paying Stripe members are left alone.
 */
async function migrateOffer(db, opts = {}) {
  const env = opts.env || process.env;
  await ensureMeta(db, foundingCap(env));
  const meta = await db.prepare(`SELECT offer_version FROM founding_meta WHERE id=1`).get();
  if (meta && Number(meta.offer_version) >= OFFER_VERSION) return { skipped: true, updated: [] };
  const rows = await db.prepare(
    `SELECT id, username, created_at, plus_until, is_beta, ambassador_at, subscription_status FROM users WHERE is_founder=1 AND (is_demo IS NULL OR is_demo=0)`
  ).all();
  const updated = [];
  for (const u of rows || []) {
    if (Number(u.is_beta) || u.ambassador_at || isPayingStripe(u)) continue;
    const created = parseCreatedAt(u.created_at);
    if (!created) continue;
    const until = plusUntilFrom(created, FOUNDING_FREE_MONTHS);
    await db.prepare(`UPDATE users SET plus_until=? WHERE id=?`).run(until, u.id);
    updated.push({ id: Number(u.id), username: u.username, plusUntil: until });
  }
  await db.prepare(`UPDATE founding_meta SET offer_version=? WHERE id=1`).run(OFFER_VERSION);
  return { skipped: false, updated };
}

function publicFounding(user) {
  if (!user) return null;
  const founder = Boolean(Number(user.is_founder));
  return {
    isFounder: founder,
    foundingNumber: founder && user.founding_number ? Number(user.founding_number) : null,
    plusUntil: user.plus_until || null,
    complimentaryActive: hasActiveComp(user),
    isBeta: Boolean(Number(user.is_beta)),
  };
}

module.exports = {
  syncClaimed,
  SLC_CITIES,
  SLC_ZIPS,
  isSlcMetro,
  parseDob,
  ageFromDob,
  isAdultDob,
  plusUntilFrom,
  hasActiveComp,
  isEligible,
  isReviewAccount,
  REVIEW_USERNAMES,
  isFoundingExcluded,
  isPayingStripe,
  spots,
  ensureMeta,
  claimFounding,
  backfillFounders,
  publicFounding,
  parseCreatedAt,
  setBeta,
  migrateOffer,
};
