"use strict";

require("./load-env");
const socials = require("./socials");

const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const { WebSocketServer } = require("ws");
const { open, ping: pingDb } = require("./db");
const { installFeed } = require("./feed-routes");
const { installChat, startDisappearSweeper, previewText } = require("./chat-routes");
const { installShowInvites } = require("./show-invites");
const { installVerification, isAdminUser, isFraudResponder, maybeStaleVerification, publicStatus, selfieState, selfieGateActive, blockIfSelfieRequired, blockIfSelfieRequiredToMessage } = require("./verification");
const referrals = require("./referrals");
const { normalizeMeetIntent, canConnect, visibleInMode, resolveMode, allowedModes, matchKindFromMode, backfillMatchKinds } = require("./meet-intent");
const { installGroups } = require("./group-routes");
const { installSocialExtras } = require("./social-extras");
const { savePhotoFile, sendUploadedMedia, startPhotoBackfill, removePhotoFile, removePhotoFilesForUser, registerStoredPhotoFile, setMediaScanHook, MAX_UPLOAD_BYTES } = require("./photo");
const mediaScan = require("./media-scan");
const objectStore = require("./object-store");
const { installObjectStoreRoutes } = require("./object-store-routes");
const { eventKey, chipLabel } = require("./event-key");
const { eventIsListed, eventIsOver, eventLiveWindow, eventIsLive, loadLatestSetEnds, overAtIso, parseAdminEndsAt } = require("./event-end");
const {
  isAdult, loadGoingRows, shapeGoers, resolveEvent, setRsvp,
  listUpcomingForProfile, sharedShows, upcomingByUser, seedDemoMeetups, compactShow, truthy,
} = require("./meetup");
const { parseTunes, MAX_TUNES } = require("./tunes");
const { installStories } = require("./stories");
const { contentRejected, rejectedFromAll } = require("./content-filter");
const abuseFilter = require("./abuse-filter");
const { acceptedTerms, stampAcceptance, publicTerms, needsTerms, allowedWhileTermsPending, recordAcceptance, TERMS_REQUIRED_ERROR } = require("./terms");

const { sendBuffer, MAX_VIDEO_BYTES } = require("./media");
const videoTools = require("./video");
const storageGuard = require("./storage-guard");
const { buildIcs, googleCalendarUrl, icsFilename } = require("./event-calendar");
const { venueFor } = require("./venue-presets");
const { createEngagement, compareDiscover, compareGoers } = require("./engagement");
const { createDemoChat } = require("./demo-chat");
const demoHide = require("./demo-hide");
const accessHide = require("./access-hide");
const { catalog: genreCatalog, normalizeGenreIds, publicGenres, sharedGenreIds, sharedGenreChip, eventMatchesGenre, getGenre, MAX_GENRES } = require("./genres");
const billing = require("./stripe-billing");
const nativeClient = require("./native-client");
const { isNativeIosClient, hidePurchasesClient, purchaseBlockedMessage } = nativeClient;
const policyPages = require("./policy-pages");
const ticketLinks = require("./ticket-links");
const ticketRefresh = require("./ticket-refresh");
const complianceJobs = require("./compliance-jobs");
const selfieRetention = require("./selfie-retention");
const takedownLib = require("./takedown");
const evidenceLib = require("./evidence-hold");
const fraudCasesLib = require("./fraud-cases");
const banBlocklist = require("./ban-blocklist");
const { notHeldSql, clearChat, accountDeletionHeld } = require("./deletion-holds");
const { handOverCrewsForUser } = require("./crew-handover");
const banMessage = require("./ban-message");
const emailPrefs = require("./email-prefs");
const subCompliance = require("./subscription-compliance");
const founding = require("./founding");
const launchBanner = require("../public/launch-banner.js");
const iap = require("./iap");
const mailer = require("./email");
const songs = require("./song");
const music = require("./music");
const followRules = require("./follow-rules");
const ageCheck = require("./age-check");
const homeCity = require("./home-city");
const californiaBlock = require("./california-block");
const utahOnly = require("./utah-only");
const afterDateCheckin = require("./after-date-checkin");
const inviteOnly = require("./invite-only");
const loginThrottle = require("./login-throttle");
const telemetry = require("./telemetry");
const sentry = telemetry.createSentry();
telemetry.installProcessHandlers(sentry);
const showCrew = require("./show-crew");
const { installFriendRequests } = require("./friend-requests");
const { installShowFriends } = require("./show-friends");
const { installSafety } = require("./safety");
const blockedContactsLib = require("./blocked-contacts");
const { installTrades, deleteTradesForUser } = require("./trade-routes");
const sets = require("./sets");
const pushLib = require("./push");
const moderationLib = require("./moderation");
const screeningNotice = require("./screening-notice");

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const SECRET = process.env.KANDI_SECRET || "dev-kandi-secret-change-before-launch";
const DAILY_LIKES = 8;
const PLUS_REWINDS = 5;
const root = path.join(__dirname, "..");
const uploadDir = path.join(root, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

let db;
const engagement = {
  recordActivity: async () => {},
  scheduleRefresh() {},
  refreshNow: async () => {},
  startPeriodicRefresh() {},
};
let demoChat = { maybeReply() {} };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const typ = String(file.mimetype || "").toLowerCase();
    if (!typ || typ === "application/octet-stream" || typ.startsWith("image/")) return cb(null, true);
    cb(new Error("Please choose a photo."));
  },
});

const uploadPost = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 8 },
  fileFilter: (_req, file, cb) => {
    const typ = String(file.mimetype || "").toLowerCase();
    const name = String(file.originalname || "").toLowerCase();
    if (!typ || typ === "application/octet-stream" || typ.startsWith("image/") || typ.startsWith("video/")) return cb(null, true);
    if (/\.(mov|mp4|m4v|qt|webm|jpg|jpeg|png|webp|gif|heic|heif|avif)$/.test(name)) return cb(null, true);
    cb(new Error("Please choose a photo or a short video."));
  },
});

const app = express();
// Constrain iframes to official music players used by My Tunes (and this origin).
app.use((_req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    "frame-src 'self' https://open.spotify.com https://w.soundcloud.com https://embed.music.apple.com"
  );
  next();
});
// Express 4 doesn't catch errors thrown by async handlers: a DB hiccup would leave the request hanging
// forever and the app looking frozen. Wrap every handler so failures become a JSON error instead.
for (const method of ["get", "post", "put", "delete", "patch"]) {
  const orig = app[method].bind(app);
  app[method] = (...args) => {
    if (method === "get" && args.length === 1) return orig(...args); // app.get(setting)
    // The screening-notice guard is synchronous and stays unwrapped so the route-coverage test can see it.
    return orig(...args.map((fn) => (typeof fn === "function" && fn.length < 4 && !fn.screeningGuard
      ? function wrapped(req, res, next) {
          try {
            const out = fn(req, res, next);
            if (out && typeof out.catch === "function") out.catch(next);
          } catch (err) { next(err); }
        }
      : fn)));
  };
}
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Render captures stdout as "app" logs. When stdout is not a TTY, Node may
// block-buffer; line-buffer so request and DB logs show up without a restart.
try {
  for (const stream of [process.stdout, process.stderr]) {
    if (stream && !stream.isTTY && stream._handle && typeof stream._handle.setBlocking === "function") {
      stream._handle.setBlocking(true);
    }
  }
} catch (_) { /* leave default buffering */ }

function safeHttpPath(req) {
  let p = String((req && req.path) || "/").split("?")[0];
  p = p.replace(/[A-Za-z0-9_-]{24,}/g, ":token");
  return p.slice(0, 180) || "/";
}

function shouldLogRequest(req, status) {
  const p = String((req && req.path) || "");
  if (p.startsWith("/api/")) return true;
  if (status >= 400) return true;
  if (/\.(js|css|map|png|jpe?g|webp|gif|ico|svg|woff2?|ttf|webmanifest|mp4|m4v|mov|webm)$/i.test(p)) return false;
  if (p.startsWith("/uploads/")) return false;
  return true;
}

app.use((req, res, next) => {
  const start = Date.now();
  const method = String(req.method || "GET").toUpperCase();
  const pathLabel = safeHttpPath(req);
  const hangAfter = Number(process.env.HTTP_HANG_MS || 10000);
  const hangTimer = setTimeout(() => {
    console.error("[http] HANGING " + method + " " + pathLabel + " still open after " + hangAfter + "ms");
  }, hangAfter);
  let logged = false;
  const done = () => {
    if (logged) return;
    logged = true;
    clearTimeout(hangTimer);
    const ms = Date.now() - start;
    const status = res.statusCode || 0;
    if (!shouldLogRequest(req, status)) return;
    const slow = ms >= Number(process.env.HTTP_SLOW_MS || 2000);
    const line = "[http]" + (slow ? " SLOW" : "") + " " + method + " " + pathLabel + " " + status + " " + ms + "ms";
    if (slow || status >= 500) console.error(line);
    else console.log(line);
  };
  res.on("finish", done);
  res.on("close", done);
  next();
});

// Stripe webhooks need the raw body for signature verification. Mount before express.json.
billing.mountStripeWebhook(app, () => db);
app.use(express.json({ limit: "1mb" }));
// Staff access log (Dec 10 2026): records admin and responder views of member data, reports, selfies and evidence.
const staffAccessLog = require("./staff-access-log").create({ getDb: () => db, isAdminUser, isResponder: isFraudResponder });
app.use(staffAccessLog.middleware);
// Invite-only gate (Boston, Dec 8 2026): until launch only approved accounts get any data. INVITE_ONLY=0 turns it off.
app.use(inviteOnly.gate({ getUser: (req) => getUserFromReq(req) }));
app.get("/uploads/:id", async (req, res, next) => {
  try {
    // Videos are too big for the photo cache; keep a few in memory so iPhone range requests stay fast.
    // Object-stored files redirect to a signed or public URL and never load the blob through Render.
    const vid = String(req.params.id || "");
    if (await mediaScan.isFileHeld(db, vid)) {
      const viewer = await getUserFromReq(req);
      const row = await db.prepare(`SELECT user_id, takedown_at FROM photo_files WHERE id=?`).get(vid);
      const owner = row && viewer && Number(row.user_id) === Number(viewer.id);
      const admin = viewer && isAdminUser(viewer);
      // Intimate-image takedown: hidden from everyone but admins, the uploader included.
      if (row && row.takedown_at && !admin) { res.setHeader("Cache-Control", "no-store"); return res.status(404).end(); }
      if (!owner && !admin) return res.status(404).end();
      if (admin && !owner) staffAccessLog.record({ user: viewer, role: "admin", category: "held_media", route: "/uploads/:id", target: vid, ip: req.ip });
      res.setHeader("Cache-Control", "private, no-store");
    }
    if (await sendUploadedMedia(req, res, db)) return;
    const cached = videoTools.cacheGet(vid);
    if (cached) {
      res.setHeader("ETag", videoTools.etagFor(vid));
      return sendBuffer(req, res, cached.buffer, cached.mime);
    }
    if (/\.(mp4|mov|webm|m4v)$/i.test(vid)) {
      const row = await db.prepare(`SELECT mime, data, object_key FROM photo_files WHERE id=?`).get(vid);
      const mime = row ? String(row.mime || "") : "";
      if (row && mime.startsWith("video/") && row.data) {
        const raw = Buffer.isBuffer(row.data) ? row.data : Buffer.from(String(row.data), "base64");
        videoTools.cachePut(vid, { buffer: raw, mime });
        res.setHeader("ETag", videoTools.etagFor(vid));
        return sendBuffer(req, res, raw, mime);
      }
    }
    next();
  } catch (err) { next(err); }
});
app.use("/uploads", express.static(uploadDir, {
  maxAge: "365d",
  immutable: true,
  setHeaders(res) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  },
}));
const BUILD = String(process.env.RENDER_GIT_COMMIT || Date.now().toString(36)).slice(0, 12);
function noStore(res) {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}
let indexHtmlCache = null;
function sendIndex(req, res) {
  if (!indexHtmlCache) {
    indexHtmlCache = fs.readFileSync(path.join(root, "public", "index.html"), "utf8")
      .replace(/(href|src)="\/(styles\.css|design\.css|show-crew\.css|trades\.css|app\.js|video-prep\.js|show-crew\.js|trades\.js|city-picker\.js)"/g, `$1="/$2?v=${BUILD}"`);
  }
  noStore(res);
  try { referrals.stamp(req, res); } catch (_) {}
  res.type("html").send(indexHtmlCache);
}
app.get(["/", "/index.html"], (req, res) => sendIndex(req, res));
app.get("/api/version", (_req, res) => { noStore(res); res.json({ build: BUILD }); });
// Public telemetry config: only the public Sentry DSN / PostHog project key when configured; disabled otherwise.
app.get("/api/telemetry-config", (_req, res) => { noStore(res); res.json(telemetry.clientConfig(process.env)); });
app.get("/api/badges", (_req, res) => { noStore(res); res.json({ genres: genreCatalog() }); });
app.get("/api/genres", (_req, res) => { noStore(res); res.json({ genres: genreCatalog(), max: MAX_GENRES }); });
app.get("/api/genres/:id", auth, async (req, res) => {
  const genre = getGenre(req.params.id);
  if (!genre) return res.status(404).json({ error: "Unknown genre." });
  const blocked = await blockedSet(req.user.id);
  const mine = normalizeGenreIds(parseJsonList(req.user.vibes, []));
  const rows = await db.prepare(`SELECT * FROM users WHERE id != ?`).all(req.user.id);
  const people = [];
  for (const u of rows) {
    if (!isAdult(u) || mailer.isLocked(u) || blocked.has(Number(u.id))) continue;
    const vibes = normalizeGenreIds(parseJsonList(u.vibes, []));
    if (!vibes.includes(genre.id)) continue;
    people.push(publicUser(u, {
      sharedGenres: sharedGenreIds(mine, vibes),
      sharedGenreChip: sharedGenreChip(mine, vibes),
    }));
    if (people.length >= 40) break;
  }
  const now = Date.now();
  const evRows = await db.prepare(`SELECT * FROM events`).all();
  const events = [];
  for (const e of evRows) {
    if (!eventIsListed(e, now)) continue;
    const ev = publicEventFields(e);
    if (!eventMatchesGenre(ev, genre.id)) continue;
    events.push(ev);
    if (events.length >= 20) break;
  }
  res.json({ genre: { id: genre.id, name: genre.name, short: genre.short, color: genre.color, icon: genre.icon }, people, events });
});
// Remember the iOS/Android shell so policy pages (plain navigations, no custom header) can hide web-payment wording.
app.use((req, res, next) => { try { nativeClient.markNative(req, res); } catch (_) {} next(); });
// Policy pages are rendered per audience (website vs store app); registered before express.static so /terms.html is covered too.
policyPages.install(app, nativeClient.isNativeRequest);
emailPrefs.install({ app, getDb: () => db });
app.use(express.static(path.join(root, "public"), {
  index: false,
  setHeaders(res, filePath) {
    const base = path.basename(filePath);
    if (/\.(js|css|html|webmanifest)$/.test(base)) {
      // JS/CSS are requested with ?v=<build>; still revalidate so an old WebView cache can't pin a broken build.
      res.setHeader("Cache-Control", "no-cache");
    } else {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }
    if (base === "sw.js") { noStore(res); res.setHeader("Service-Worker-Allowed", "/"); }
  },
}));
app.use("/api", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || "";
  raw.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function isHttps(req) {
  const proto = String((req && req.headers && req.headers["x-forwarded-proto"]) || "").split(",")[0].trim();
  return process.env.KANDI_SECURE_COOKIE === "1" || proto === "https";
}
function setSessionCookie(res, token, req) {
  const secure = isHttps(req) ? "; Secure" : "";
  referrals.appendSetCookie(res, `kandi_sid=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${secure}`);
}
function clearSessionCookie(res) {
  referrals.appendSetCookie(res, "kandi_sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
}

async function getUserFromReq(req) {
  const token = parseCookies(req).kandi_sid;
  if (!token) return null;
  const row = await db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  return row || null;
}

// While an account is waiting on email confirmation, only these routes work.
function allowedWhileUnverified(req) {
  const p = String(req.originalUrl || req.url || "").split("?")[0];
  const m = req.method;
  if (m === "GET" && p === "/api/me") return true;
  if (m === "POST" && p === "/api/logout") return true;
  if (m === "DELETE" && p === "/api/account") return true;
  if (p.startsWith("/api/email/")) return true;
  if (m === "POST" && p === "/api/me/email") return true;
  if (m === "POST" && p === "/api/age-check") return true;
  return false;
}

// Under-18 accounts (from Apple's Declared Age Range or Google Play Age Signals) can only load their
// profile, submit a new age check, log out, or delete the account.
function allowedWhileAgeBlocked(req) {
  const p = String(req.originalUrl || req.url || "").split("?")[0];
  const m = req.method;
  if (m === "GET" && p === "/api/me") return true;
  if (m === "POST" && p === "/api/age-check") return true;
  if (m === "POST" && p === "/api/logout") return true;
  if (m === "DELETE" && p === "/api/account") return true;
  return false;
}

// Banned accounts can only log out or delete themselves.
function allowedWhileBanned(req) {
  const p = String(req.originalUrl || req.url || "").split("?")[0];
  const m = req.method;
  if (m === "POST" && p === "/api/logout") return true;
  if (m === "DELETE" && p === "/api/account") return true;
  return false;
}
// Takedown suspensions get a neutral message that never says who reported. Known non-rules ban
// reasons (e.g. Utah-only) show that reason; everything else keeps the community-rules wording.
function bannedError(user) {
  return banMessage.bannedError(user, { takedownSuspendedError: takedownLib.SUSPENDED_ERROR + require("./contact").SAFETY_EMAIL + "." });
}

async function auth(req, res, next) {
  try {
    const user = await getUserFromReq(req);
    if (!user) return res.status(401).json({ error: "Sign in required" });
    // CSAM evidence hold: the account looks signed out, never "banned" or "reported".
    if (evidenceLib.isEvidenceSuspended(user)) return res.status(401).json({ error: "Sign in required" });
    if (moderationLib.isBanned(user) && !allowedWhileBanned(req)) {
      if (await evidenceLib.memberNoticeSuppressed(db, user.id)) return res.status(401).json({ error: "Sign in required" });
      return res.status(403).json({ error: bannedError(user), code: "banned" });
    }
    if (ageCheck.isUnder18(user) && !allowedWhileAgeBlocked(req)) {
      return res.status(403).json({ error: "Raveheart is 18+, so this account can't be used.", code: "age_blocked" });
    }
    if (mailer.isLocked(user) && !allowedWhileUnverified(req)) {
      return res.status(403).json({ error: "Confirm your email to start using Raveheart.", code: "email_unverified" });
    }
    if (needsTerms(user) && !allowedWhileTermsPending(req)) {
      return res.status(403).json({ error: TERMS_REQUIRED_ERROR, code: "terms_required", needsTerms: true });
    }
    // Spec A.4: an account on a protective hold can't reach other members (403 account_on_hold).
    if (fraudCasesLib.isHeld(user) && fraudCasesLib.holdBlocks(req)) {
      return res.status(403).json(fraudCasesLib.holdError());
    }
    req.user = await expireComplimentaryIfNeeded(user);
    engagement.recordActivity(user.id).catch(() => {});
    referrals.touchUser(db, req, res, req.user).catch(() => {});
    next();
  } catch (err) { next(err); }
}

const MAX_PROFILE_PHOTOS = 6;
const MAX_PROFILE_VIDEOS = 3;
// Profile media is one ordered list (users.photos): photo entries and { type: "video" } entries.
// Slot 1 must always be a photo so Discover, avatars and share cards keep a face.
function isVideoEntry(ph) { return Boolean(ph && ph.type === "video"); }
function photosOnly(list) { return (list || []).filter((ph) => ph && !isVideoEntry(ph)); }
function videosOnly(list) { return (list || []).filter(isVideoEntry); }
function fileIdFromUrl(url) {
  const m = String(url || "").match(/^\/uploads\/([^/?#]+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

function parsePhotos(raw) {
  try {
    const list = typeof raw === "string" ? JSON.parse(raw || "[]") : (raw || []);
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

function fileIdFromPhoto(ph) {
  if (isVideoEntry(ph)) return fileIdFromUrl(ph.url);
  if (!ph || ph.type !== "file" || !ph.url) return null;
  const m = String(ph.url).match(/^\/uploads\/([^/?#]+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

async function saveUserPhotos(userId, photos) {
  const current = await db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
  await maybeStaleVerification(db, current, photos);
  await db.prepare(`UPDATE users SET photos=? WHERE id=?`).run(JSON.stringify(photos), userId);
  const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
  await referrals.maybeQualifyReferral(db, fresh);
  return publicUser(fresh, { includeHeld: true, ...selfEmailExtra(fresh) });
}

async function deletePhotoFileIfOwned(fileId, userId) {
  if (!fileId) return;
  const used = await db.prepare(
    `SELECT id FROM posts WHERE photo_id=? OR video_id=? OR poster_id=? OR (photo_ids IS NOT NULL AND photo_ids LIKE ?) LIMIT 1`
  ).get(fileId, fileId, fileId, "%" + fileId + "%");
  if (used) return;
  try {
    const usedStory = await db.prepare(`SELECT id FROM stories WHERE media_id=? OR poster_id=? LIMIT 1`).get(fileId, fileId);
    if (usedStory) return;
  } catch (_) { /* stories table may not exist during a partial migrate */ }
  const row = await db.prepare(`SELECT user_id FROM photo_files WHERE id=?`).get(fileId);
  if (!row || Number(row.user_id) !== Number(userId)) return;
  await removePhotoFile(db, fileId);
  videoTools.cacheDelete(fileId);
  try { fs.unlinkSync(path.join(uploadDir, fileId)); } catch (_) { /* ephemeral disk is ok */ }
}

function parseJsonList(val, fallback) {
  if (Array.isArray(val)) return val;
  try { const v = JSON.parse(val || "[]"); return Array.isArray(v) ? v : fallback; } catch (_) { return fallback; }
}

function publicUser(u, extra) {
  if (!u) return null;
  const opts = Object.assign({}, extra || {});
  const includeHeld = Boolean(opts.includeHeld);
  delete opts.includeHeld;
  extra = opts;
  return {
    id: Number(u.id),
    username: u.username,
    name: u.name,
    age: u.age == null || u.age === "" ? null : Number(u.age),
    bio: u.bio || "",
    vibes: parseJsonList(u.vibes, []),
    looking: parseJsonList(u.looking, []),
    prompts: parseJsonList(u.prompts, []),
    photos: mediaScan.visibleMedia(photosOnly(parseJsonList(u.photos, [])), { includeHeld }),
    media: mediaScan.visibleMedia(parseJsonList(u.photos, []).filter(Boolean), { includeHeld }),
    events: parseJsonList(u.events, []),
    gender: u.gender || "",
    pronouns: u.pronouns || "",
    interestedIn: parseJsonList(u.interested_in, []),
    favoriteArtists: u.favorite_artists || "",
    favoriteFestival: u.favorite_festival || "",
    favoriteVenue: u.favorite_venue || "",
    favoriteHangout: u.favorite_hangout || "",
    kandiTrades: u.kandi_trades || "",
    raveTotem: u.rave_totem || "",
    yearsRaving: u.years_raving || "",
    sex: u.sex || "",
    heightIn: u.height_in == null || u.height_in === "" ? null : Number(u.height_in),
    hobbies: parseJsonList(u.hobbies, []),
    favoriteTunes: parseTunes(parseJsonList(u.favorite_tunes, [])).tunes,
    songs: songs.parseStoredSongs(u.songs, u.favorite_song),
    favoriteSong: songs.parseStoredSongs(u.songs, u.favorite_song)[0] || null,
    topArtists: songs.parseStoredArtists(u.top_artists),
    isDemo: Boolean(u.is_demo),
    needsProfile: Boolean(Number(u.needs_profile)),
    showUpcoming: u.show_upcoming == null ? true : Boolean(Number(u.show_upcoming)),
    ...socials.publicSocials(u),
    subscription: u.subscription || null,
    createdAt: u.created_at,
    vibes: normalizeGenreIds(parseJsonList(u.vibes, [])),
    genres: publicGenres(u.vibes),
    isFounder: Boolean(Number(u.is_founder)),
    isBeta: Boolean(Number(u.is_beta)),
    foundingNumber: u.founding_number ? Number(u.founding_number) : null,
    homeLocation: u.home_location || "",
    verified: publicStatus(u) === "approved",
    ambassador: Boolean(u.ambassador_at),
    meetIntent: normalizeMeetIntent(u.meet_intent),
    ...(extra || {}),
  };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}


function paidStripeStatus(user) {
  const status = String((user && user.subscription_status) || "").toLowerCase();
  return status === "active" || status === "trialing" || status === "past_due" || status === "paused";
}

function isPlus(userOrSub) {
  if (userOrSub && typeof userOrSub === "object") {
    if (founding.hasActiveComp(userOrSub)) return true;
    if (userOrSub.subscription === "vip") return true;
    if (userOrSub.subscription === "plus") {
      if ((Number(userOrSub.is_founder) || Number(userOrSub.is_beta)) && userOrSub.plus_until && !founding.hasActiveComp(userOrSub) && !paidStripeStatus(userOrSub)) {
        return false;
      }
      return true;
    }
    return false;
  }
  return userOrSub === "plus" || userOrSub === "vip";
}

async function expireComplimentaryIfNeeded(user) {
  if (!user || !(Number(user.is_founder) || Number(user.is_beta)) || !user.plus_until) return user;
  if (founding.hasActiveComp(user) || paidStripeStatus(user)) return user;
  if (user.subscription === "plus") {
    await db.prepare(`UPDATE users SET subscription=NULL WHERE id=? AND (is_founder=1 OR is_beta=1)`).run(user.id);
    user.subscription = null;
  }
  return user;
}

// Only ever sent to the account owner — never part of publicUser.
function selfEmailExtra(user) {
  return {
    email: user.email || "",
    emailVerified: Boolean(user.email_verified_at),
    emailLocked: mailer.isLocked(user),
    emailVerificationOn: mailer.verificationActive(),
    emailNudge: Boolean(mailer.verificationActive() && user.email && !user.email_verified_at && !mailer.isLocked(user)),
    needsDateOfBirth: !user.date_of_birth,
    includeHeld: true,
    allowLinkFollows: followRules.shareFollowEnabled(user),
    isAdmin: isAdminUser(user),
    hideSets: sets.publicHideSets(user),
    verificationStatus: publicStatus(user),
    verified: publicStatus(user) === "approved",
    selfie: selfieState(user),
    ...referrals.publicSelf(user),
    ...pushLib.publicSelf(user),
    ...publicTerms(user),
  };
}

function selfBillingExtra(user, req) {
  return {
    ...selfEmailExtra(user),
    dateOfBirth: user.date_of_birth || "",
    plusUntil: user.plus_until || null,
    complimentaryActive: founding.hasActiveComp(user),
    founding: founding.publicFounding(user),
    billing: billing.publicBillingForUser(user, billing.getConfig(), { ios: isNativeIosClient(req), hidePurchases: hidePurchasesClient(req) }),
    objectStorage: objectStore.clientConfig(),
    ageCheck: ageCheck.publicAgeCheck(user),
  };
}
function pairIds(a, b) {
  return a < b ? [a, b] : [b, a];
}
async function likesUsedToday(userId) {
  const row = await db.prepare(`SELECT count FROM like_days WHERE user_id=? AND day=?`).get(userId, today());
  return row ? row.count : 0;
}
async function bumpLike(userId) {
  const day = today();
  const row = await db.prepare(`SELECT count FROM like_days WHERE user_id=? AND day=?`).get(userId, day);
  if (row) await db.prepare(`UPDATE like_days SET count=count+1 WHERE user_id=? AND day=?`).run(userId, day);
  else await db.prepare(`INSERT INTO like_days (user_id, day, count) VALUES (?,?,1)`).run(userId, day);
}

async function blockedSet(userId) {
  const rows = await db.prepare(`SELECT blocked_id AS id FROM blocks WHERE user_id=? UNION SELECT user_id AS id FROM blocks WHERE blocked_id=?`).all(userId, userId);
  const set = new Set(rows.map((r) => Number(r.id)));
  // Banned accounts disappear for everyone (Discover, chats, feed, events).
  try {
    // Accounts Apple's age check marked under 18 are hidden from everyone too.
    // Accounts on a fraud-case protective hold are hidden the same way (Spec A.4).
    const banned = await db.prepare(`SELECT id FROM users WHERE banned_at IS NOT NULL OR age_check_minor_at IS NOT NULL OR age_check_status='under18' OR hold_at IS NOT NULL`).all();
    for (const r of banned || []) if (Number(r.id) !== Number(userId)) set.add(Number(r.id));
  } catch (_) { /* column added at boot */ }
  // Sample (demo) profiles are visible only to Apple's App Review account.
  for (const id of await demoHide.hiddenDemoIds(db, userId)) set.add(id);
  // Invite-only: accounts that aren't approved are hidden from everyone while the gate is on.
  for (const id of await accessHide.hiddenBlockedIds(db, userId)) set.add(id);
  return set;
}

const moderation = moderationLib.createModeration({
  getDb: () => db,
  isAdminUser,
  notifyPush: (userId, payload) => { try { return push.notify(userId, payload, {}).catch(() => ({ error: true })); } catch (_) { return Promise.resolve({ skipped: "not-ready" }); } },
  publicBase: () => mailer.publicBase(null),
});
// Spec A: fraud cases, the escalation ladder, protective hold, recordBan, responder role.
const fraudCases = fraudCasesLib.createFraudCases({
  getDb: () => db,
  isAdminUser,
  isFraudResponder,
  notifyPush: (userId, payload) => { try { return push.notify(userId, payload, {}).catch(() => ({ error: true })); } catch (_) { return Promise.resolve({ skipped: "not-ready" }); } },
  publicBase: () => mailer.publicBase(null),
  moderation,
  deleteSessions: (userId) => db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(userId),
});
moderation.setHooks({
  onReport: (row) => fraudCases.maybeOpenFraudCase(row),
  onDelivery: (d) => fraudCases.onDelivery(d),
  rerunForCase: (user, now) => fraudCases.rerunForCase(user, now),
  onNoEmail: (x) => (x && x.caseId ? fraudCases.logEvent(x.caseId, "notice_no_email_alert", { detail: { count: x.count, recipientIds: x.userIds } }) : null),
  onMatchOnlyHeld: (x) => fraudCases.onMatchOnlyHeld(x),
});
const takedown = takedownLib.createTakedown({
  getDb: () => db,
  isAdminUser,
  notifyPush: (userId, payload) => { try { return push.notify(userId, payload, {}).catch(() => ({ error: true })); } catch (_) { return Promise.resolve({ skipped: "not-ready" }); } },
  publicBase: () => mailer.publicBase(null),
  removePhotoFile: (d, id) => removePhotoFile(d, id, { takedown: true }),
  uploadDir,
});
// CSAM evidence hold (NCMEC) and general legal holds: one hold store, held flags, audit log,
// scheduled destruction/expiry, police_hold mirroring and 365-day record retention.
const evidence = evidenceLib.createEvidence({
  getDb: () => db,
  isAdminUser,
  notifyPush: (userId, payload) => { try { return push.notify(userId, payload, {}).catch(() => ({ error: true })); } catch (_) { return Promise.resolve({ skipped: "not-ready" }); } },
  publicBase: () => mailer.publicBase(null),
  uploadDir,
});
evidenceLib.setPoliceHoldSync(() => evidence.syncPoliceHolds());
// Sightengine free-limit alerts (80% and cap, once each per month): admin email + push.
mediaScan.setAlertHook(async (info) => {
  const to = String(process.env.REPORT_ALERT_EMAIL || mediaScan.DEFAULT_ALERT_EMAIL).trim();
  let emailed = false;
  if (mailer.canSend(process.env)) {
    try {
      const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      const r = await mailer.sendMail({ to, subject: info.subject, text: info.text, html: "<pre style=\"font:14px/1.5 -apple-system,sans-serif;white-space:pre-wrap\">" + esc(info.text) + "</pre>", tag: "media-scan-quota" }, process.env);
      emailed = Boolean(r && r.sent);
    } catch (err) { console.error("[media-scan] quota alert email failed:", err && err.message); }
  }
  if (!emailed) console.log("[media-scan] quota alert email not sent to " + to + ": " + info.subject);
  try {
    const rows = await db.prepare(`SELECT id, username, is_admin FROM users`).all();
    const pushText = info.threshold === "nokeys"
      ? "Photo checks are off: Sightengine keys are missing. Uploads are blocked until they are restored."
      : info.threshold === "cap"
      ? "Free Sightengine limit reached. Approve the Starter plan to resume photo checks."
      : "Free Sightengine limit nearly reached (80%). Boston needs to approve the Starter plan.";
    for (const u of rows || []) {
      if (!isAdminUser(u)) continue;
      try { await push.notify(Number(u.id), { type: "admin-alert", key: "sightengine-" + info.threshold + "-" + info.month, text: pushText }, {}); } catch (_) {}
    }
  } catch (err) { console.error("[media-scan] quota alert push failed:", err && err.message); }
  return { emailed };
});
setMediaScanHook(async ({ db: hookDb, fileId, userId, buffer, mime }) => {
  let user = null;
  try { user = await hookDb.prepare(`SELECT * FROM users WHERE id=?`).get(userId); } catch (_) {}
  return mediaScan.reviewUpload({
    db: hookDb,
    user,
    fileId,
    buffer,
    mime,
    photoUrl: "/uploads/" + fileId,
    createReport: (opts) => moderation.createReport(opts),
  });
});

function parseProfileDob(raw, { required = false } = {}) {
  if (raw == null || String(raw).trim() === "") {
    if (required) return { error: "Enter your date of birth." };
    return null;
  }
  const value = founding.parseDob(raw);
  if (!value) return { error: "Enter your birthday as YYYY-MM-DD." };
  if (!founding.isAdultDob(value)) return { error: "Raveheart is 18+. Check the birthday you entered." };
  return { value, age: founding.ageFromDob(value) };
}

// ---- auth ----
app.post("/api/signup", async (req, res) => {
  // Invite-only: a valid invite code is required to create an account (checked before anything else is stored).
  const inviteGateOn = inviteOnly.isOn();
  let inviteRow = null;
  if (inviteGateOn) {
    inviteRow = await inviteOnly.findValidInvite(db, req.body && (req.body.inviteCode || req.body.invite_code));
    if (!inviteRow) return res.status(403).json(inviteOnly.refusal({ message: inviteOnly.SIGNUP_MESSAGE, field: "inviteCode" }));
  }
  const username = String(req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const name = String(req.body.name || "").trim().replace(/\s+/g, " ");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return res.status(400).json({ error: "Username must be 3–20 letters, numbers, or underscores." });
  const emailCheck = mailer.validateEmail(req.body.email);
  if (emailCheck.error) return res.status(400).json({ error: emailCheck.error, field: "email" });
  const email = emailCheck.value;
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  if (name.length < 2) return res.status(400).json({ error: "Please enter your name." });
  if (name.length > 40) return res.status(400).json({ error: "Keep your name to 40 characters or fewer." });
  if (!acceptedTerms(req.body)) return res.status(400).json({ error: "Please agree to the Terms of Service and Privacy Policy to create an account." });
  const nameBad = contentRejected(name);
  if (nameBad) return res.status(400).json({ error: nameBad });
  // Slurs are hard-blocked in usernames and display names (Boston, Dec 9 2026).
  if (abuseFilter.hasSlur(username)) return res.status(400).json({ error: abuseFilter.USERNAME_SLUR_MESSAGE, field: "username", code: "slur_blocked" });
  if (abuseFilter.hasSlur(name)) return res.status(400).json({ error: abuseFilter.NAME_SLUR_MESSAGE, field: "name", code: "slur_blocked" });
  const dob = parseProfileDob(req.body.dateOfBirth || req.body.date_of_birth, { required: true });
  if (dob.error) return res.status(400).json({ error: dob.error, field: "dateOfBirth" });
  const age = dob.age;
  if (req.body.age != null && String(req.body.age).trim() !== "") {
    const stated = Number(req.body.age);
    if (Number.isInteger(stated) && stated !== age) {
      return res.status(400).json({ error: "The age you entered doesn't match your date of birth.", field: "dateOfBirth" });
    }
  }
  // Home city is required on the Create account form (Boston, Dec 7 2026). Same strict "City, ST" check
  // as the old onboarding "Where do you live?" step.
  const caEntered = req.body.homeLocation != null ? req.body.homeLocation : (req.body.home_location || "");
  // Utah-only (Boston, Dec 7 2026): a home location outside Utah can't finish signup. This replaces the old
  // entered-location California check (California is just one of the non-Utah places now). The earlier
  // California IP-region block below is kept as is.
  const utahEntered = utahOnly.checkLocation(clipText(caEntered, 80, ""));
  if (utahEntered.status === "not_utah") {
    return res.status(403).json({ error: utahOnly.UTAH_ONLY_MESSAGE, code: utahOnly.UTAH_ONLY_CODE, field: "homeLocation" });
  }
  if (californiaBlock.checkSignup(req, "").blocked) {
    return res.status(403).json({ error: californiaBlock.CALIFORNIA_BLOCK_MESSAGE, code: californiaBlock.CALIFORNIA_BLOCK_CODE });
  }
  // A recognized Utah place goes in as its canonical "City, UT" ("Provo, Utah, USA" is fine).
  const cityCheck = homeCity.validateHomeCity(utahEntered.status === "utah" ? utahEntered.value : clipText(caEntered, 80, ""));
  if (cityCheck.error) return res.status(400).json({ error: cityCheck.error, field: "homeLocation" });
  const cityBad = cityCheck.known ? "" : contentRejected(cityCheck.value);
  if (cityBad) return res.status(400).json({ error: cityBad, field: "homeLocation" });
  // Belt and braces: the picked "City, ST" must resolve to Utah (bare names the list can't place never get here).
  if (utahOnly.checkLocation(cityCheck.value).status !== "utah") {
    return res.status(403).json({ error: utahOnly.UTAH_ONLY_MESSAGE, code: utahOnly.UTAH_ONLY_CODE, field: "homeLocation" });
  }
  const homeLocation = cityCheck.value;
  // Utah-only zip gate (Boston, Dec 10 2026): a zip is required at signup and must be a Utah zip. It is stored on
  // the account (users.signup_zip). Existing members are not asked for one.
  const zipCheck = utahOnly.checkZip(req.body.zip != null ? req.body.zip : (req.body.zipCode != null ? req.body.zipCode : req.body.zip_code));
  if (zipCheck.status === "invalid") return res.status(400).json({ error: utahOnly.ZIP_FORMAT_MESSAGE, field: "zip" });
  if (zipCheck.status !== "utah") return res.status(403).json({ error: utahOnly.UTAH_ZIP_MESSAGE, code: utahOnly.UTAH_ONLY_CODE, field: "zip" });
  const signupZip = zipCheck.value;
  const meetIntent = normalizeMeetIntent(req.body.meetIntent || req.body.meet_intent, "both");
  const gender = normalizeGender(req.body.gender);
  const interestedIn = JSON.stringify(normalizeInterestedIn(req.body.interestedIn));
  // Banned members' emails and usernames can't be used to sign up again (one-way blocklist, same message for both).
  try {
    if ((await banBlocklist.isBlocked(db, { email, username })).blocked) {
      return res.status(403).json({ error: banBlocklist.BLOCKED_MESSAGE, code: banBlocklist.BLOCKED_CODE });
    }
  } catch (err) { console.error("ban blocklist check failed:", err && err.message); }
  const exists = await db.prepare(`SELECT id FROM users WHERE lower(username)=?`).get(username);
  if (exists) return res.status(409).json({ error: "That username is taken." });
  if (await emailTaken(email)) return res.status(409).json({ error: "That email is already on a Raveheart account. Log in instead, or use a different email.", field: "email" });
  const hash = bcrypt.hashSync(password, 10);
  const mustVerify = mailer.verificationActive() ? 1 : 0;
  // Accounts created while the selfie gate is on must be verified before liking or messaging.
  const selfieGate = selfieGateActive() ? 1 : 0;
  // Take the invite's use now (atomic, so one code can't be spent twice); give it back if the account isn't created.
  if (inviteRow && !(await inviteOnly.consumeInvite(db, inviteRow))) {
    return res.status(403).json(inviteOnly.refusal({ message: inviteOnly.SIGNUP_MESSAGE, field: "inviteCode" }));
  }
  let info;
  const signupTerms = stampAcceptance();
  try {
    const terms = signupTerms;
    info = await db.prepare(`INSERT INTO users (username,password_hash,name,age,date_of_birth,home_location,signup_zip,email,email_verify_required,meet_intent,gender,interested_in,verification_gate,terms_accepted_at,terms_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(username, hash, name, age, dob.value, homeLocation || null, signupZip, email, mustVerify, meetIntent, gender, interestedIn, selfieGate, terms.at, terms.version);
  } catch (err) {
    if (inviteRow) await inviteOnly.releaseInvite(db, inviteRow);
    if (/unique|duplicate/i.test(String(err && err.message))) return res.status(409).json({ error: "That username or email is already taken." });
    throw err;
  }
  // New signups accept the current Terms version at signup (stamped above) and it is logged, append-only.
  try { await recordAcceptance(db, Number(info.lastInsertRowid), signupTerms); } catch (err) { console.error("terms acceptance log on signup failed:", err && err.message); }
  // The invite (or the gate being off) approves the new account; it is not blocked later if the gate is turned back on.
  await inviteOnly.approveUser(db, Number(info.lastInsertRowid), inviteRow ? inviteRow.id : null);
  const token = crypto.randomBytes(24).toString("hex");
  await db.prepare(`INSERT INTO sessions (token, user_id) VALUES (?,?)`).run(token, Number(info.lastInsertRowid));
  setSessionCookie(res, token, req);
  let user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(info.lastInsertRowid));
  try { await founding.claimFounding(db, user); } catch (err) { console.error("Founding claim on signup failed:", err && err.message); }
  try {
    await referrals.touchUser(db, req, res, user);
    await referrals.attributeSignup(db, { user, code: req.body.referralCode || req.body.referral_code, req, res });
  } catch (err) { console.error("Referral attribute on signup failed:", err && err.message); }
  let emailSent = false;
  if (mustVerify) {
    try { emailSent = (await sendVerification(user, req)).sent; } catch (err) { console.error("Verification email on signup failed:", err && err.message); }
  }
  user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  // Sample profiles are hidden from real members, so they no longer send them welcome likes.
  const demos = demoHide.canSeeDemos(user) ? await db.prepare(`SELECT id FROM users WHERE is_demo=1 AND id != ? LIMIT 2`).all(user.id) : [];
  for (const d of demos) {
    try {
      await db.prepare(`INSERT INTO likes (from_id,to_id,target_type,target_id,comment) VALUES (?,?,?,?,?)`)
        .run(d.id, user.id, "photo", "0", "Welcome to the floor.");
    } catch (_) { /* already liked */ }
  }
  res.json({ user: publicUser(user, { ...selfBillingExtra(user, req), notices: await moderationLib.publicNotices(user, moderation) }), emailSent });
});

app.post("/api/login", async (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  // Brute-force protection: per-account and per-IP limits on failed password logins.
  const loginIp = req.ip;
  const throttled = loginThrottle.check(username, loginIp);
  if (throttled.blocked) {
    res.setHeader("Retry-After", String(throttled.retryAfterSec));
    res.setHeader("Cache-Control", "no-store");
    return res.status(429).json({ error: loginThrottle.message(throttled.retryAfterSec), code: "too_many_attempts", retryAfterSec: throttled.retryAfterSec });
  }
  const loginFailed = () => loginThrottle.recordFailure(username, loginIp);
  const user = await db.prepare(`SELECT * FROM users WHERE lower(username)=?`).get(username);
  if (!user) { loginFailed(); return res.status(401).json({ error: "Wrong username or password." }); }
  if (!user.password_hash || String(user.password_hash).startsWith("!")) {
    return res.status(403).json({ error: "This account isn't ready yet. Open the setup link you were given to choose a password and enter your age." });
  }
  if (!bcrypt.compareSync(password, user.password_hash)) {
    loginFailed();
    return res.status(401).json({ error: "Wrong username or password." });
  }
  loginThrottle.recordSuccess(username);
  // CSAM evidence hold: a generic sign-in failure with nothing about a report or a ban.
  // A nondisclosure legal hold suppresses member notice: a banned account under one gets the same neutral failure.
  if (evidenceLib.isEvidenceSuspended(user) || (moderationLib.isBanned(user) && await evidenceLib.memberNoticeSuppressed(db, user.id))) {
    return res.status(401).json({ error: evidenceLib.NEUTRAL_SIGNIN_ERROR });
  }
  if (moderationLib.isBanned(user)) {
    return res.status(403).json({ error: bannedError(user), code: "banned" });
  }
  const token = crypto.randomBytes(24).toString("hex");
  await db.prepare(`INSERT INTO sessions (token, user_id) VALUES (?,?)`).run(token, user.id);
  setSessionCookie(res, token, req);
  // Invite-only: a blocked account can sign in (to log out or delete itself) but gets no data.
  if (inviteOnly.isOn() && !inviteOnly.isApproved(user)) {
    return res.status(403).json(inviteOnly.refusal({ signedIn: true, username: user.username }));
  }
  try { await referrals.touchUser(db, req, res, user); } catch (_) {}
  res.json({ user: publicUser(user, { ...selfBillingExtra(user, req), notices: await moderationLib.publicNotices(user, moderation) }), likesLeft: isPlus(user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(user.id)) });
});

app.post("/api/age-check", auth, async (req, res) => {
  const parsed = ageCheck.resolveSubmission(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  let user = await ageCheck.saveAgeCheck(db, req.user.id, parsed);
  if (!ageCheck.isUnder18(user)) {
    // A referral reward waits on the 18+ check and a finished profile, whichever comes last.
    await referrals.maybeQualifyReferral(db, user);
    user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  }
  const payload = {
    ok: true,
    blocked: ageCheck.isUnder18(user),
    ageCheck: ageCheck.publicAgeCheck(user),
    user: publicUser(user, selfBillingExtra(user, req)),
  };
  if (payload.blocked) {
    const who = parsed.provider === "google_play" ? "Google Play's age check shows this Google account is under 18" : "Apple's age check shows this Apple ID is under 18";
    return res.status(403).json(Object.assign({ error: "Raveheart is 18+. " + who + ", so this account can't be used.", code: "age_blocked" }, payload));
  }
  res.json(payload);
});

app.post("/api/logout", auth, async (req, res) => {
  const token = parseCookies(req).kandi_sid;
  if (token) await db.prepare(`DELETE FROM sessions WHERE token=?`).run(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Removes an account and everything tied to it. Used by self-delete and by the admin queue.
// Billing is cancelled first: if Stripe can't cancel, nothing is deleted and the caller gets a 502.
async function cancelBillingBeforeDelete(user) {
  const r = await billing.cancelStripeForUser(user, billing.getConfig());
  if (!r || !r.ok) {
    const err = new Error(billing.BILLING_CANCEL_ERROR);
    err.status = 502;
    err.code = "billing_cancel_failed";
    throw err;
  }
  return r;
}

async function deleteAccountData(user, opts = {}) {
  const id = Number(user.id);
  // CSAM evidence hold: nothing is deleted while the account or its chats hold evidence (every path).
  if (await accountDeletionHeld(db, id)) {
    const err = new Error("This account is under an evidence hold and can't be deleted until the hold ends or is released.");
    err.status = 409;
    err.code = "evidence_hold";
    throw err;
  }
  if (!opts.billingCanceled) await cancelBillingBeforeDelete(user);
  // Spec A.4 item 6 / G9: an open fraud case on this account freezes evidence and recipients first.
  try { await fraudCases.onAccountDeleting(user); } catch (err) { console.error("fraud case freeze on account delete:", err && err.message); }
  const matchIds = (await db.prepare(`SELECT id FROM matches WHERE a_id=? OR b_id=?`).all(id, id)).map((r) => r.id);
  // Chat files the other person uploaded in these chats go too (rows and bucket objects), except report evidence (held=1).
  for (const mid of matchIds) {
    try {
      const files = await db.prepare(`SELECT id, object_key, thumb_key FROM chat_files WHERE match_id=? AND ${notHeldSql()}`).all(mid);
      await objectStore.deleteKeys((files || []).flatMap((r) => [r.object_key, r.thumb_key]));
      await db.prepare(`DELETE FROM chat_files WHERE match_id=? AND ${notHeldSql()}`).run(mid);
    } catch (err) { console.error("object-store delete chat files on account close:", err && err.message); }
  }
  for (const mid of matchIds) {
    await db.prepare(`DELETE FROM messages WHERE match_id=? AND ${notHeldSql()}`).run(mid);
  }
  await db.prepare(`DELETE FROM messages WHERE from_id=? AND ${notHeldSql()}`).run(id);
  await db.prepare(`DELETE FROM matches WHERE a_id=? OR b_id=?`).run(id, id);
  await db.prepare(`DELETE FROM likes WHERE from_id=? OR to_id=?`).run(id, id);
  await db.prepare(`DELETE FROM passes WHERE from_id=? OR to_id=?`).run(id, id);
  await db.prepare(`DELETE FROM blocks WHERE user_id=? OR blocked_id=?`).run(id, id);
  try { await db.prepare(`DELETE FROM blocked_contacts WHERE user_id=?`).run(id); } catch (_) {}
  // Reports are kept (with their snapshot and evidence) for safety review; only stamp who left.
  try { await moderation.onAccountDeleted(user); } catch (err) { console.error("report snapshot on account delete:", err && err.message); }
  await db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM live WHERE user_id=?`).run(id);
  // After-date check-in answers (table exists only while AFTER_DATE_CHECKIN=1; Postgres also cascades).
  if (afterDateCheckin.enabled()) { try { await db.prepare(`DELETE FROM after_date_checkins WHERE user_id=?`).run(id); } catch (_) {} }
  await db.prepare(`DELETE FROM event_going WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM like_days WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM rewind_days WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM user_activity_days WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM location_shares WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM comments WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM post_likes WHERE user_id=?`).run(id);
  await db.prepare(`DELETE FROM posts WHERE user_id=? AND ${notHeldSql()}`).run(id);
  await db.prepare(`DELETE FROM follows WHERE follower_id=? OR following_id=?`).run(id, id);
  for (const sql of [`DELETE FROM chat_reads WHERE user_id=?`, `DELETE FROM notif_seen WHERE user_id=?`, `DELETE FROM we_met WHERE user_id=? OR other_id=?`]) {
    try { await db.prepare(sql).run(...(sql.includes("other_id") ? [id, id] : [id])); } catch (_) { /* table not created yet */ }
  }
  try {
    const selfies = await db.prepare(`SELECT selfie_key FROM verification_requests WHERE user_id=?`).all(id);
    await objectStore.deleteKeys((selfies || []).map((r) => r.selfie_key));
    await db.prepare(`DELETE FROM verification_requests WHERE user_id=?`).run(id);
  } catch (_) { /* table may not exist yet */ }
  try { await referrals.voidInvitee(db, id); } catch (_) { /* table may not exist yet */ }
  try { await deleteTradesForUser(db, id); } catch (_) { /* tables may not exist yet */ }
  await removePhotoFilesForUser(db, id);
  try {
    const chats = await db.prepare(`SELECT object_key, thumb_key FROM chat_files WHERE user_id=? AND ${notHeldSql()}`).all(id);
    await objectStore.deleteKeys((chats || []).flatMap((r) => [r.object_key, r.thumb_key]));
  } catch (err) { console.error("object-store delete chat on account close:", err && err.message); }
  // held=1 files are evidence attached to a report; keep them for the reviewer.
  await db.prepare(`DELETE FROM chat_files WHERE user_id=? AND ${notHeldSql()}`).run(id);
  await db.prepare(`DELETE FROM setup_tokens WHERE user_id=?`).run(id);
  try { await db.prepare(`DELETE FROM device_tokens WHERE user_id=?`).run(id); } catch (_) { /* table may not exist yet */ }
  try { await db.prepare(`DELETE FROM web_push_subs WHERE user_id=?`).run(id); } catch (_) { /* table may not exist yet */ }
  // Rave groups this member created are handed to another member (or deleted if nobody else is in them) before the user row goes.
  await handOverCrewsForUser(db, id);
  // Leftovers tied to this member. subscription_consents is kept on purpose (legal and tax records).
  for (const sql of [
    `DELETE FROM subscription_notices WHERE user_id=?`,
    `DELETE FROM screening_notice_acks WHERE user_id=?`,
    `DELETE FROM unmatched_pairs WHERE a_id=? OR b_id=?`,
    `DELETE FROM trade_offers WHERE host_id=? OR guest_id=?`,
    `DELETE FROM referrals WHERE (inviter_id=? OR (invitee_id=? AND inviter_rewarded_at IS NULL)) AND ${notHeldSql()}`,
    `UPDATE referrals SET signup_ip=NULL, device_id=NULL WHERE invitee_id=? AND ${notHeldSql()}`,
  ]) {
    try { await db.prepare(sql).run(...Array(sql.split("?").length - 1).fill(id)); } catch (err) { console.error("account delete cleanup:", err && err.message); }
  }
  await showCrew.deleteUserCrewData(db, id);
  try { await friendRequests.deleteUserData(id); } catch (_) { /* table may not exist yet */ }
  try { await showFriends.deleteUserData(id); } catch (_) { /* table may not exist yet */ }
  await db.prepare(`DELETE FROM users WHERE id=?`).run(id);
  try { await fraudCases.onAccountDeleted(user); } catch (err) { console.error("fraud case contacts on account delete:", err && err.message); }
  // A deleted founder frees their founding slot.
  if (Number(user.is_founder)) {
    try { await founding.syncClaimed(db); } catch (err) { console.error("founding slot release:", err && err.message); }
  }
}

const DELETION_BLOCKED_MESSAGE = "This account can't be deleted in the app right now. Email raveheart.app@gmail.com to request deletion.";
function deletionBlocked(u) {
  return Boolean(u && (u.banned_at || Number(u.ban_fraud) === 1 || u.fraud_ban_initiated_at || u.hold_at));
}

app.delete("/api/account", auth, async (req, res) => {
  if (req.user.is_demo) {
    return res.status(403).json({ error: "Demo profiles can't be deleted." });
  }
  // Banned or held accounts can't delete themselves (that would shed the ban); an admin can still delete them.
  if (deletionBlocked(req.user) || await accountDeletionHeld(db, req.user.id)) {
    return res.status(403).json({ error: DELETION_BLOCKED_MESSAGE, code: "deletion_blocked" });
  }
  const username = String(req.body.username || "").trim().toLowerCase();
  const confirm = String(req.body.confirm || "").trim();
  if (username !== String(req.user.username).toLowerCase() || confirm !== "DELETE") {
    return res.status(400).json({ error: "Type your username and DELETE (all caps) to confirm." });
  }
  try {
    await deleteAccountData(req.user);
  } catch (err) {
    if (err && err.code === "billing_cancel_failed") return res.status(502).json({ error: err.message, code: err.code });
    throw err;
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.post("/api/terms/accept", auth, async (req, res) => {
  const terms = stampAcceptance();
  // Log first (append-only): if the log write fails nothing is stamped and the member stays gated.
  await recordAcceptance(db, req.user.id, terms);
  await db.prepare(`UPDATE users SET terms_accepted_at=?, terms_version=? WHERE id=?`).run(terms.at, terms.version, req.user.id);
  const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  res.json({ ok: true, user: publicUser(fresh, selfBillingExtra(fresh, req)) });
});

// After-date check-in (AFTER_DATE_CHECKIN=1 only; off by default).
afterDateCheckin.install({ app, getDb: () => db, auth });

app.get("/api/me", auth, async (req, res) => {
  const going = (await db.prepare(`SELECT event_id FROM event_going WHERE user_id=?`).all(req.user.id)).map((r) => r.event_id);
  const live = await db.prepare(`SELECT * FROM live WHERE user_id=?`).get(req.user.id);
  const share = await db.prepare(`SELECT * FROM location_shares WHERE user_id=? ORDER BY id DESC LIMIT 1`).get(req.user.id);
  const upcoming = await listUpcomingForProfile(db, req.user, req.user);
  res.json({
    user: publicUser(req.user, {
      events: going,
      upcomingShows: upcoming.shows,
      notices: await moderationLib.publicNotices(req.user, moderation),
      ...selfBillingExtra(req.user, req),
    }),
    deletionBlocked: deletionBlocked(req.user),
    likesLeft: isPlus(req.user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(req.user.id)),
    live: live ? { on: true, eventId: live.event_id, meetupSpot: live.meetup_spot } : { on: false },
    locationShare: share ? { with: share.share_with, event: share.event_label, at: share.created_at } : null,
    upcomingShows: upcoming.shows,
    genreCatalog: genreCatalog(),
    // Five-tab nav + visual cleanup for everyone (default off: only iOS build 13+ gets it).
    readReceiptsEnabled: req.user.read_receipts_enabled == null || Number(req.user.read_receipts_enabled) !== 0,
    navV2: process.env.NAV_V2 === "1",
    launchBanner: launchBanner.publicState(),
    // After-date check-in prompt (null unless AFTER_DATE_CHECKIN=1 and a Safety Buddy night or show meetup just ended).
    afterDateCheckin: afterDateCheckin.enabled() ? await afterDateCheckin.pendingFor(db, req.user).catch(() => null) : null,
  });
});

function clipText(val, max, fallback) {
  if (val == null) return fallback;
  return String(val).trim().slice(0, max);
}

// Keep profile lists small and well-formed so one bad client can't store huge blobs.
function cleanLooking(list) {
  return (Array.isArray(list) ? list : []).map((v) => String(v || "").trim().slice(0, 40)).filter(Boolean).slice(0, 10);
}
function cleanPrompts(list) {
  return (Array.isArray(list) ? list : []).filter((p) => p && typeof p === "object").slice(0, 3).map((p) => ({
    id: String(p.id || "").slice(0, 40),
    q: String(p.q || "").trim().slice(0, 120),
    a: String(p.a || "").trim().slice(0, 300),
  })).filter((p) => p.q && p.a);
}
// Unify man/woman with male/female so Discover filters and profile labels stay in sync.
function normalizeGender(val) {
  const g = String(val == null ? "" : val).trim().toLowerCase();
  if (!g) return "";
  if (g === "man" || g === "m") return "male";
  if (g === "woman" || g === "w") return "female";
  return clipText(g, 40, "");
}
// Signup "Show me" answer -> the same JSON-array storage the profile editor uses, e.g. ["men"].
function normalizeInterestedIn(val) {
  const list = Array.isArray(val) ? val : (val == null || val === "" ? [] : [val]);
  const alias = { man: "men", male: "men", woman: "women", female: "women" };
  const allowed = ["men", "women", "nonbinary", "everyone"];
  const out = [];
  for (const raw of list) {
    const k = String(raw == null ? "" : raw).trim().toLowerCase();
    const id = alias[k] || k;
    if (allowed.includes(id) && !out.includes(id)) out.push(id);
  }
  return out.includes("everyone") ? ["everyone"] : out;
}
function genderMatches(value, wanted) {
  const w = String(wanted || "").trim().toLowerCase();
  if (!w || w === "all") return true;
  const v = String(value || "").trim().toLowerCase();
  const aliases = {
    male: ["male", "man", "m"],
    man: ["male", "man", "m"],
    female: ["female", "woman", "w"],
    woman: ["female", "woman", "w"],
  };
  return (aliases[w] || [w]).includes(v);
}

app.put("/api/me", auth, async (req, res) => {
  const body = req.body || {};
  const name = body.name != null ? String(body.name).trim().replace(/\s+/g, " ").slice(0, 40) : req.user.name;
  const bio = body.bio != null ? String(body.bio).slice(0, 500) : req.user.bio;
  const vibes = body.vibes != null ? JSON.stringify(normalizeGenreIds(body.vibes)) : req.user.vibes;
  const looking = body.looking != null ? JSON.stringify(cleanLooking(body.looking)) : req.user.looking;
  const meetIntent = body.meetIntent != null || body.meet_intent != null
    ? normalizeMeetIntent(body.meetIntent || body.meet_intent, "both")
    : normalizeMeetIntent(req.user.meet_intent, "both");
  if (body.prompts != null) body.prompts = cleanPrompts(body.prompts);
  const prompts = body.prompts != null ? JSON.stringify(body.prompts) : req.user.prompts;
  if (!name || name.length < 2) return res.status(400).json({ error: "Name is required." });
  const profileBad = rejectedFromAll([name, bio, body.prompts, body.favoriteArtists, body.favoriteFestival, body.favoriteVenue, body.favoriteHangout, body.raveTotem, body.hobbies]);
  if (profileBad) return res.status(400).json({ error: profileBad });
  if (body.name != null && abuseFilter.hasSlur(name)) return res.status(400).json({ error: abuseFilter.NAME_SLUR_MESSAGE, field: "name", code: "slur_blocked" });
  if (body.bio != null && abuseFilter.hasSlur(bio)) return res.status(400).json({ error: abuseFilter.BIO_SLUR_MESSAGE, field: "bio", code: "slur_blocked" });
  let showUpcoming = req.user.show_upcoming;
  if (body.showUpcoming != null || body.show_upcoming != null) {
    showUpcoming = (body.showUpcoming ?? body.show_upcoming) ? 1 : 0;
  }
  let age = req.user.age;
  if (body.age != null && body.age !== "") {
    age = Number(body.age);
    if (!Number.isInteger(age) || age < 18 || age > 99) {
      return res.status(400).json({ error: "Raveheart is 18+. Enter an age between 18 and 99." });
    }
  }
  const gender = body.gender != null ? normalizeGender(body.gender) : normalizeGender(req.user.gender);
  const pronouns = body.pronouns != null ? clipText(body.pronouns, 40, "") : (req.user.pronouns || "");
  const interestedIn = body.interestedIn != null ? JSON.stringify(body.interestedIn) : (req.user.interested_in || "[]");
  const favoriteArtists = body.favoriteArtists != null ? clipText(body.favoriteArtists, 200, "") : (req.user.favorite_artists || "");
  const favoriteFestival = body.favoriteFestival != null ? clipText(body.favoriteFestival, 120, "") : (req.user.favorite_festival || "");
  const favoriteVenue = body.favoriteVenue != null ? clipText(body.favoriteVenue, 120, "") : (req.user.favorite_venue || "");
  const favoriteHangout = body.favoriteHangout != null ? clipText(body.favoriteHangout, 120, "") : (req.user.favorite_hangout || "");
  const kandiTrades = body.kandiTrades != null ? clipText(body.kandiTrades, 40, "") : (req.user.kandi_trades || "");
  const raveTotem = body.raveTotem != null ? clipText(body.raveTotem, 160, "") : (req.user.rave_totem || "");
  const yearsRaving = body.yearsRaving != null ? clipText(body.yearsRaving, 40, "") : (req.user.years_raving || "");
  const sex = body.sex != null ? clipText(body.sex, 40, "") : (req.user.sex || "");
  let heightIn = req.user.height_in == null || req.user.height_in === "" ? null : Number(req.user.height_in);
  if (body.heightIn !== undefined) {
    if (body.heightIn == null || body.heightIn === "") heightIn = null;
    else {
      heightIn = Number(body.heightIn);
      if (!Number.isInteger(heightIn) || heightIn < 48 || heightIn > 96) {
        return res.status(400).json({ error: "Height should be between 4 ft 0 in and 8 ft 0 in." });
      }
    }
  }
  const hobbies = body.hobbies != null ? JSON.stringify(
    (Array.isArray(body.hobbies) ? body.hobbies : []).map((h) => String(h).trim()).filter(Boolean).slice(0, 20)
  ) : (req.user.hobbies || "[]");
  let favoriteTunes = req.user.favorite_tunes || "[]";
  if (body.favoriteTunes != null || body.tunes != null) {
    const parsed = parseTunes(body.favoriteTunes != null ? body.favoriteTunes : body.tunes);
    if (parsed.error) {
      return res.status(400).json({ error: "Each My Tunes link needs to be a Spotify, SoundCloud, or Apple Music track, playlist, or album." });
    }
    favoriteTunes = JSON.stringify(parsed.tunes.slice(0, MAX_TUNES));
  }
  let dateOfBirth = req.user.date_of_birth || null;
  if (body.dateOfBirth !== undefined || body.date_of_birth !== undefined) {
    const raw = body.dateOfBirth != null ? body.dateOfBirth : body.date_of_birth;
    if (raw != null && String(raw).trim() !== "") {
      const parsed = founding.parseDob(raw);
      if (!parsed) return res.status(400).json({ error: "Enter your birthday as YYYY-MM-DD.", field: "dateOfBirth" });
      const computed = founding.ageFromDob(parsed);
      if (computed == null) return res.status(400).json({ error: "Enter your birthday as YYYY-MM-DD.", field: "dateOfBirth" });
      if (computed < 18 || computed > 120) {
        dateOfBirth = parsed;
        age = computed;
        await db.prepare(`UPDATE users SET date_of_birth=?, age=? WHERE id=?`).run(parsed, computed, req.user.id);
        const blocked = await ageCheck.saveAgeCheck(db, req.user.id, { status: "under18", reason: "date of birth is under 18" });
        return res.status(403).json({ error: "Raveheart is 18+, so this account can't be used.", code: "age_blocked", user: publicUser(blocked, selfBillingExtra(blocked, req)) });
      }
      dateOfBirth = parsed;
      age = computed;
    }
    // Do not clear a birthday once it has been saved.
  }
  if (dateOfBirth && body.age != null && body.age !== "") {
    const stated = Number(body.age);
    if (Number.isInteger(stated) && stated !== founding.ageFromDob(dateOfBirth)) {
      return res.status(400).json({ error: "The age you entered doesn't match your date of birth.", field: "dateOfBirth" });
    }
    age = founding.ageFromDob(dateOfBirth);
  } else if (dateOfBirth) {
    age = founding.ageFromDob(dateOfBirth);
  }
  let homeLocation = req.user.home_location || "";
  if (body.homeLocation !== undefined || body.home_location !== undefined) {
    const rawCity = body.homeLocation != null ? body.homeLocation : body.home_location;
    // Utah-only (Dec 7 2026): a change must land in Utah. Saving the same location again, or clearing it, is fine,
    // so members already outside Utah can still edit the rest of their profile.
    const utahRule = utahOnly.checkChange(clipText(rawCity, 80, ""), req.user.home_location);
    if (!utahRule.ok) return res.status(utahRule.status).json(utahRule.body);
    if (utahRule.value === null) {
      // unchanged: keep the saved value exactly as is
    } else if (body.homeCityStrict) {
      // Sign-up's "Where do you live?" step: must be a real "City, ST".
      const city = homeCity.validateHomeCity(utahRule.value);
      if (city.error) return res.status(400).json({ error: city.error, field: "homeLocation" });
      const bad = city.known ? "" : contentRejected(city.value);
      if (bad) return res.status(400).json({ error: bad, field: "homeLocation" });
      homeLocation = city.value;
    } else {
      homeLocation = utahRule.value ? homeCity.cleanHomeLocation(utahRule.value, 80) : "";
    }
  }
  let instagram = req.user.instagram || "";
  if (body.instagram != null) {
    const r = socials.normalizeInstagram(body.instagram);
    if (r.error) return res.status(400).json({ error: r.error, field: "instagram" });
    instagram = r.value;
  }
  let facebook = req.user.facebook || "";
  if (body.facebook != null) {
    const r = socials.normalizeFacebook(body.facebook);
    if (r.error) return res.status(400).json({ error: r.error, field: "facebook" });
    facebook = r.value;
  }
  let spotify = req.user.spotify || "";
  if (body.spotify != null) {
    const r = socials.normalizeSpotify(body.spotify);
    if (r.error) return res.status(400).json({ error: r.error, field: "spotify" });
    spotify = r.value;
  }
  let artistList = songs.parseStoredArtists(req.user.top_artists);
  if (body.topArtists !== undefined) {
    if (body.topArtists !== null && !Array.isArray(body.topArtists)) return res.status(400).json({ error: "Pick your top artists from the search results.", field: "topArtists" });
    const raw = body.topArtists || [];
    if (raw.length > songs.MAX_ARTISTS) return res.status(400).json({ error: "You can add up to " + songs.MAX_ARTISTS + " top artists.", field: "topArtists" });
    const clean = songs.normalizeArtistList(raw);
    if (raw.some((x) => !songs.normalizeArtist(x))) return res.status(400).json({ error: "Pick your top artists from the search results.", field: "topArtists" });
    artistList = clean;
  }
  // My songs: up to 5 picks from /api/music/search, in order. Omitted = unchanged.
  let songList = songs.parseStoredSongs(req.user.songs, req.user.favorite_song);
  let favoriteSong = req.user.favorite_song || "";
  if (body.songs !== undefined) {
    if (body.songs !== null && !Array.isArray(body.songs)) return res.status(400).json({ error: "Pick your songs from the search results.", field: "songs" });
    const raw = body.songs || [];
    if (raw.length > songs.MAX_SONGS) return res.status(400).json({ error: "You can add up to " + songs.MAX_SONGS + " songs.", field: "songs" });
    const clean = songs.normalizeSongList(raw);
    if (raw.some((x) => !songs.normalizeSong(x))) return res.status(400).json({ error: "Pick your songs from the search results.", field: "songs" });
    songList = clean;
    favoriteSong = songList[0] ? JSON.stringify(songList[0]) : "";
  } else if (body.favoriteSong !== undefined) {
    if (body.favoriteSong === null || body.favoriteSong === "" || body.favoriteSong === false) {
      favoriteSong = "";
    } else {
      const song = songs.normalizeSong(body.favoriteSong);
      if (!song) return res.status(400).json({ error: "Pick your favorite song from the search results.", field: "favoriteSong" });
      favoriteSong = JSON.stringify(song);
    }
    // Older clients edit only the first slot.
    const first = favoriteSong ? JSON.parse(favoriteSong) : null;
    songList = first ? [first, ...songList.slice(1).filter((x) => songs.songKey(x) !== songs.songKey(first))].slice(0, songs.MAX_SONGS) : songList.slice(1);
    if (!first && songList[0]) favoriteSong = JSON.stringify(songList[0]);
  }
  await db.prepare(`UPDATE users SET name=?, bio=?, vibes=?, looking=?, prompts=?, age=?, gender=?, pronouns=?, interested_in=?, favorite_artists=?, favorite_festival=?, favorite_venue=?, favorite_hangout=?, kandi_trades=?, rave_totem=?, years_raving=?, sex=?, height_in=?, hobbies=?, favorite_tunes=?, show_upcoming=?, date_of_birth=?, home_location=?, instagram=?, facebook=?, spotify=?, top_artists=?, favorite_song=?, songs=?, meet_intent=? WHERE id=?`).run(
    name, bio, vibes, looking, prompts, age, gender, pronouns, interestedIn, favoriteArtists, favoriteFestival, favoriteVenue, favoriteHangout, kandiTrades, raveTotem, yearsRaving, sex, heightIn, hobbies, favoriteTunes, showUpcoming, dateOfBirth, homeLocation, instagram, facebook, spotify, JSON.stringify(artistList), favoriteSong, JSON.stringify(songList), meetIntent, req.user.id
  );
  let user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  try { await founding.claimFounding(db, user); } catch (err) { console.error("Founding claim on profile save failed:", err && err.message); }
  user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  await referrals.maybeQualifyReferral(db, user);
  user = await expireComplimentaryIfNeeded(await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id));
  const upcoming = await listUpcomingForProfile(db, user, user);
  res.json({ user: publicUser(user, { upcomingShows: upcoming.shows, ...selfBillingExtra(user, req) }), likesLeft: isPlus(user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(user.id)) });
});

app.post("/api/me/photo", auth, async (req, res) => {
  upload.single("photo")(req, res, async (err) => {
    if (err) {
      const msg = err.code === "LIMIT_FILE_SIZE"
        ? "That file is over 30 MB, which is too big to send. This is rare for a phone photo — try another one from your camera roll."
        : (err.message || "Upload failed");
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: "Choose a photo to upload." });
    const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
    const photos = parsePhotos(fresh && fresh.photos);
    if (photosOnly(photos).length >= MAX_PROFILE_PHOTOS) {
      return res.status(400).json({ error: "You can add up to 6 photos. Remove one to add another." });
    }
    let fileId;
    const scanOut = {};
    try {
      fileId = await savePhotoFile(db, { userId: req.user.id, buffer: req.file.buffer, mime: req.file.mimetype, uploadDir, scanOut });
    } catch (normErr) {
      return res.status(normErr.status || 400).json({ error: normErr.message || "Couldn't process that photo." });
    }
    let entry = { type: "file", url: "/uploads/" + fileId, caption: String((req.body && req.body.caption) || "") };
    entry = mediaScan.stampHeldEntry(entry, scanOut.result) || entry;
    const asMain = req.body && (req.body.main === "1" || req.body.main === "true" || req.body.asMain === "1");
    if (entry.held) photos.push(entry); // held media never becomes the public main photo
    else if (asMain || photos.length === 0) photos.unshift(entry);
    else photos.push(entry);
    const user = await saveUserPhotos(req.user.id, photos);
    console.log("photo-upload ok", { userId: Number(req.user.id), bytesIn: req.file.size, fileId, main: Boolean(asMain), held: Boolean(entry.held) });
    const payload = { user };
    if (entry.held) payload.held = true, payload.warning = "That photo was held for review and is not visible to other members.";
    res.json(payload);
  });
});

app.delete("/api/me/photo/:index", auth, async (req, res) => {
  const index = Number(req.params.index);
  const photos = parsePhotos(req.user.photos);
  if (!Number.isInteger(index) || index < 0 || index >= photos.length) {
    return res.status(404).json({ error: "Photo not found." });
  }
  if (!isVideoEntry(photos[index]) && photosOnly(photos).length === 1 && videosOnly(photos).length) {
    return res.status(400).json({ error: "Keep at least one photo so people can see your face. Add another photo first, or remove your videos." });
  }
  const removed = photos.splice(index, 1)[0];
  // Slot 1 stays a photo.
  if (photos.length && isVideoEntry(photos[0])) {
    const i = photos.findIndex((ph) => !isVideoEntry(ph));
    if (i > 0) photos.unshift(photos.splice(i, 1)[0]);
  }
  await deletePhotoFileIfOwned(fileIdFromPhoto(removed), req.user.id);
  if (isVideoEntry(removed) && removed.poster) await deletePhotoFileIfOwned(fileIdFromUrl(removed.poster), req.user.id);
  const user = await saveUserPhotos(req.user.id, photos);
  res.json({ user });
});

app.post("/api/me/photo/main", auth, async (req, res) => {
  const index = Number(req.body && req.body.index);
  const photos = parsePhotos(req.user.photos);
  if (!Number.isInteger(index) || index < 0 || index >= photos.length) {
    return res.status(400).json({ error: "Pick one of your photos to set as main." });
  }
  if (isVideoEntry(photos[index])) return res.status(400).json({ error: "Your main slot has to be a photo so people can see your face." });
  if (index !== 0) {
    const [picked] = photos.splice(index, 1);
    photos.unshift(picked);
  }
  const user = await saveUserPhotos(req.user.id, photos);
  res.json({ user });
});

async function completeDirectProfileVideo(req, res) {
  if (!objectStore.enabled()) return res.status(400).json({ error: "Direct uploads are not enabled yet." });
  const key = String((req.body && req.body.key) || "");
  const mimeIn = String((req.body && req.body.mime) || "video/mp4");
  const fileIdIn = String((req.body && req.body.fileId) || "");
  const posterKey = String((req.body && req.body.posterKey) || "");
  const posterFileId = String((req.body && req.body.posterFileId) || "");
  if (!key || !objectStore.keyOwnedBy(key, { userId: req.user.id, kind: "videos" })) {
    return res.status(400).json({ error: "That upload doesn't belong to this account." });
  }
  const head = await objectStore.headObject(key);
  if (!head) return res.status(400).json({ error: "We couldn't find that upload. Try again." });
  if (head.contentLength && head.contentLength > MAX_VIDEO_BYTES) return res.status(400).json({ error: "That video didn't get shrunk before sending. Close and reopen Raveheart, then try again." });
  const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  const list = parsePhotos(fresh && fresh.photos);
  if (!photosOnly(list).length) return res.status(400).json({ error: "Add a photo first. Your first slot is always a photo so people can see your face." });
  if (videosOnly(list).length >= MAX_PROFILE_VIDEOS) return res.status(400).json({ error: "You can add up to " + MAX_PROFILE_VIDEOS + " videos. Remove one to add another." });
  const videoId = fileIdIn || key.split("/").pop();
  await registerStoredPhotoFile(db, { id: videoId, userId: req.user.id, mime: mimeIn, key, ready: 1 });
  let posterId = null;
  if (posterKey && objectStore.keyOwnedBy(posterKey, { userId: req.user.id, kind: "photos" })) {
    const phead = await objectStore.headObject(posterKey);
    if (phead) {
      posterId = posterFileId || posterKey.split("/").pop();
      try { await registerStoredPhotoFile(db, { id: posterId, userId: req.user.id, mime: phead.contentType || "image/jpeg", key: posterKey, ready: 1 }); }
      catch (_) { posterId = null; }
    }
  }
  const duration = Math.min(60, Math.max(0, Math.round(Number(req.body && req.body.duration) || 0)));
  let entry = { type: "video", url: "/uploads/" + videoId, poster: posterId ? "/uploads/" + posterId : null, duration, caption: "" };
  // Direct uploads skip the server upload path, so scan the poster frame here (full size, as uploaded).
  if (mediaScan.mustScan()) {
    let scan = null;
    if (posterId) {
      let buf = null;
      let pmime = "image/jpeg";
      try {
        const obj = await objectStore.getObject(posterKey);
        if (obj && obj.body) { buf = Buffer.isBuffer(obj.body) ? obj.body : Buffer.from(obj.body); pmime = obj.contentType || pmime; }
      } catch (err) { console.error("profile-video direct poster fetch failed:", err && err.message); }
      if (buf && buf.length) {
        scan = await mediaScan.reviewUpload({ db, user: fresh, fileId: posterId, buffer: buf, mime: pmime, photoUrl: "/uploads/" + posterId, createReport: (opts) => moderation.createReport(opts) });
      }
    }
    if (!scan) {
      // Fail safe: no poster we could read means the video isn't checked, so hold it for review.
      scan = { action: "hold", failSafe: true, reason: "Automated: couldn't check this video (no poster frame); held for review", labels: ["no_poster"] };
      if (posterId) await mediaScan.markFile(db, posterId, scan);
    }
    if (scan.action === "hold") {
      entry = mediaScan.stampHeldEntry(entry, scan);
      await mediaScan.markFile(db, videoId, Object.assign({}, scan, { labels: ["from_poster"].concat(scan.labels || []) }));
    }
  }
  list.push(entry);
  const user = await saveUserPhotos(req.user.id, list);
  console.log("profile-video direct ok", { userId: Number(req.user.id), bytes: head.contentLength || 0, videoId, held: Boolean(entry.held) });
  const payload = { user };
  if (entry.held) {
    payload.held = true;
    payload.warning = "That video was held for review and is not visible to other members.";
  }
  res.json(payload);
}

// Profile videos: same browser shrink (public/video-prep.js), server finish and storage as posts/stories.
app.post("/api/me/video", auth, (req, res) => {
  if (String(req.headers["content-type"] || "").includes("application/json")) {
    return completeDirectProfileVideo(req, res).catch((e) => {
      console.error("profile video direct upload failed:", e && (e.message || e));
      res.status(500).json({ error: "Couldn't add that video. Try again." });
    });
  }
  uploadPost.fields([{ name: "video", maxCount: 1 }, { name: "poster", maxCount: 1 }])(req, res, async (err) => {
    try {
      if (err) {
        const msg = err.code === "LIMIT_FILE_SIZE"
          ? "That video didn't get shrunk before sending. Close and reopen Raveheart, then try again."
          : (err.message || "Upload failed");
        return res.status(400).json({ error: msg });
      }
      const files = req.files || {};
      const videoFile = (files.video && files.video[0]) || null;
      const posterFile = (files.poster && files.poster[0]) || null;
      if (!videoFile) return res.status(400).json({ error: "Choose a video to add." });
      const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
      const list = parsePhotos(fresh && fresh.photos);
      if (!photosOnly(list).length) return res.status(400).json({ error: "Add a photo first. Your first slot is always a photo so people can see your face." });
      if (videosOnly(list).length >= MAX_PROFILE_VIDEOS) return res.status(400).json({ error: "You can add up to " + MAX_PROFILE_VIDEOS + " videos. Remove one to add another." });
      if (videoFile.size > MAX_VIDEO_BYTES) return res.status(400).json({ error: "That video didn't get shrunk before sending. Close and reopen Raveheart, then try again." });
      const room = await storageGuard.videoUploadAllowed(db);
      if (!room.ok) return res.status(507).json({ error: room.error, code: "storage_full" });
      const { sniffVideoMime } = require("./media");
      const mime = sniffVideoMime(videoFile.buffer, videoFile.originalname, videoFile.mimetype);
      if (!mime || !String(mime).startsWith("video/")) return res.status(400).json({ error: "Please choose a short video (.mov or .mp4)." });
      const done = await videoTools.finishVideo(videoFile.buffer, mime, { maxSeconds: 60, wantPoster: true });
      if (done.tooLong) return res.status(400).json({ error: "Videos can be up to 60 seconds. Trim it in Photos and try again." });
      const videoId = await savePhotoFile(db, { userId: req.user.id, buffer: done.buffer, mime: done.mime, ext: done.ext });
      storageGuard.noteBytes(done.buffer.length);
      let posterId = null;
      try {
        const posterMime = posterFile ? require("./photo").sniffImageMime(posterFile.buffer) : null;
        if (posterFile && posterMime) posterId = await savePhotoFile(db, { userId: req.user.id, buffer: posterFile.buffer, mime: posterMime });
        if (!posterId && done.poster) posterId = await savePhotoFile(db, { userId: req.user.id, buffer: done.poster, mime: "image/jpeg", ext: ".jpg" });
      } catch (_) { posterId = null; /* poster is optional */ }
      const duration = Math.round(Number(done.duration) || Number(req.body && req.body.duration) || 0);
      let entry = { type: "video", url: "/uploads/" + videoId, poster: posterId ? "/uploads/" + posterId : null, duration: Math.min(60, Math.max(0, duration)), caption: "" };
      if (!posterId && mediaScan.mustScan()) {
        // Fail safe: no poster frame means the video can't be checked, so it is held for review.
        const reason = "Automated: couldn't check this video (no poster frame); held for review";
        entry = mediaScan.stampHeldEntry(entry, { action: "hold", reason });
        await mediaScan.markFile(db, videoId, { action: "hold", failSafe: true, reason, labels: ["no_poster"] });
      }
      if (posterId) {
        const pRow = await db.prepare(`SELECT scan_status, scan_labels, held FROM photo_files WHERE id=?`).get(posterId);
        if (pRow && (pRow.scan_status === "flagged" || pRow.scan_status === "pending" || Number(pRow.held) === 1)) {
          let reason = "Automated: possible nudity or sexual content";
          try {
            const labels = pRow.scan_labels ? JSON.parse(pRow.scan_labels) : {};
            if (labels && labels.reason) reason = labels.reason;
          } catch (_) {}
          entry = mediaScan.stampHeldEntry(entry, { action: "hold", reason });
          await mediaScan.markFile(db, videoId, { action: "hold", reason, labels: ["from_poster"] });
        }
      }
      list.push(entry);
      const user = await saveUserPhotos(req.user.id, list);
      console.log("profile-video ok", { userId: Number(req.user.id), bytes: done.buffer.length, videoId, held: Boolean(entry.held) });
      const payload = { user };
      if (entry.held) {
        payload.held = true;
        payload.warning = "That video was held for review and is not visible to other members.";
      }
      res.json(payload);
    } catch (e) {
      console.error("profile video upload failed:", e && (e.message || e));
      res.status(500).json({ error: "Couldn't add that video. Try again." });
    }
  });
});

app.put("/api/me/photos", auth, async (req, res) => {
  const photos = parsePhotos(req.user.photos);
  const order = (req.body && req.body.order) || [];
  if (!Array.isArray(order) || order.length !== photos.length) {
    return res.status(400).json({ error: "Send a new order for all of your photos." });
  }
  const idxs = order.map((n) => Number(n));
  if (idxs.some((n) => !Number.isInteger(n) || n < 0 || n >= photos.length)) {
    return res.status(400).json({ error: "That photo order isn't valid." });
  }
  if (new Set(idxs).size !== photos.length) {
    return res.status(400).json({ error: "That photo order isn't valid." });
  }
  const next = idxs.map((i) => photos[i]);
  if (next.length && isVideoEntry(next[0])) return res.status(400).json({ error: "Your first slot has to be a photo so people can see your face." });
  const user = await saveUserPhotos(req.user.id, next);
  res.json({ user });
});

async function likedIdSet(userId) {
  return new Set((await db.prepare(`SELECT to_id FROM likes WHERE from_id=?`).all(userId)).map((r) => Number(r.to_id)));
}
async function passedIdSet(userId) {
  return new Set((await db.prepare(`SELECT to_id FROM passes WHERE from_id=?`).all(userId)).map((r) => Number(r.to_id)));
}
async function matchedIdSet(userId) {
  const out = new Set();
  const me = Number(userId);
  for (const r of await db.prepare(`SELECT a_id, b_id FROM matches WHERE a_id=? OR b_id=?`).all(userId, userId)) {
    const a = Number(r.a_id);
    const b = Number(r.b_id);
    if (a && a !== me) out.add(a);
    if (b && b !== me) out.add(b);
  }
  return out;
}
async function interactionSets(userId) {
  const [blocked, liked, passed, matched] = await Promise.all([
    blockedSet(userId), likedIdSet(userId), passedIdSet(userId), matchedIdSet(userId),
  ]);
  return { blocked, liked, passed, matched };
}
function excludedFromDiscover(user, sets) {
  const id = Number(user && user.id);
  return !id || sets.blocked.has(id) || sets.liked.has(id) || sets.passed.has(id) || sets.matched.has(id);
}

async function existingMatchBetween(fromId, toId) {
  const [a, b] = pairIds(fromId, toId);
  return await db.prepare(`SELECT * FROM matches WHERE a_id=? AND b_id=?`).get(a, b);
}

async function likeResultPayload(user, toId, mode, already) {
  const match = await maybeMatch(user.id, toId, matchKindFromMode(mode));
  return {
    ok: true,
    already: Boolean(already),
    matched: Boolean(match),
    matchId: match ? match.id : null,
    matchKind: match ? (match.match_kind || "") : "",
    likesLeft: isPlus(user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(user.id)),
    match,
  };
}

// ---- discover ----
app.get("/api/discover", auth, async (req, res) => {
  const rel = await interactionSets(req.user.id);
  const liked = rel.liked;
  const genre = String(req.query.genre || "all");
  let event = String(req.query.event || "all");
  const gender = String(req.query.gender || "all");
  const mode = resolveMode(req.user, req.query.mode || req.query.meet);
  const ageMin = Number(req.query.ageMin);
  const ageMax = Number(req.query.ageMax);
  // Genre badges are a core, free Discover filter. Event-specific filters stay Raveheart+,
  // except "going to the same show," which is free.
  const genreId = genre !== "all" ? (getGenre(genre) && getGenre(genre).id) : null;
  if (genre !== "all" && !genreId) {
    return res.status(400).json({ error: "Unknown genre." });
  }
  const showsByUser = await upcomingByUser(db);
  const myShows = showsByUser.get(Number(req.user.id)) || [];
  const myIds = new Set(myShows.map((e) => e.id));
  const myKeys = new Set(myShows.map((e) => e.event_key || e.id));
  function sharedFor(uid) {
    const theirs = showsByUser.get(Number(uid)) || [];
    return theirs.filter((e) => myIds.has(e.id) || myKeys.has(e.event_key || e.id)).map((e) => compactShow(e));
  }
  const contactHidden = await blockedContactsLib.contactHiddenIds(db, req.user);
  let rows = (await db.prepare(`SELECT * FROM users WHERE id != ?`).all(req.user.id))
    .filter((u) => isAdult(u) && !mailer.isLocked(u) && !excludedFromDiscover(u, rel) && !contactHidden.has(Number(u.id)));
  const myGenres = normalizeGenreIds(parseJsonList(req.user.vibes, []));
  const sharedMap = new Map();
  const genreMap = new Map();
  for (const u of rows) {
    sharedMap.set(Number(u.id), sharedFor(u.id).length);
    genreMap.set(Number(u.id), sharedGenreIds(myGenres, parseJsonList(u.vibes, [])).length);
  }
  rows.sort((a, b) => compareDiscover(a, b, sharedMap, genreMap));
  let people = rows.map((u) => {
    const shared = sharedFor(u.id);
    const theirVibes = normalizeGenreIds(parseJsonList(u.vibes, []));
    const showUpcoming = u.show_upcoming == null || Number(u.show_upcoming) !== 0;
    return publicUser(u, {
      sharedEvents: shared,
      sharedEventChip: shared[0] ? ("Also going to " + (shared[0].chip || shared[0].name)) : "",
      sharedGenres: sharedGenreIds(myGenres, theirVibes),
      sharedGenreChip: sharedGenreChip(myGenres, theirVibes),
      upcomingShows: showUpcoming ? (showsByUser.get(Number(u.id)) || []).map((e) => compactShow(e)) : [],
      events: showUpcoming ? (showsByUser.get(Number(u.id)) || []).map((e) => e.id) : [],
      upcomingHidden: !showUpcoming,
      showUpcoming,
    });
  });
  if (genreId) people = people.filter((p) => p.vibes.includes(genreId));
  // Event-specific filters stay Raveheart+, except "same show," which is free.
  // Set-time matching is also free, including inside the iOS app.
  if (event !== "all" && event !== "same" && !isPlus(req.user)) event = "all";
  if (event === "same") {
    people = people.filter((p) => (p.sharedEvents || []).length);
  } else if (event !== "all") {
    const ids = event.split(",").map((s) => s.trim()).filter(Boolean);
    people = people.filter((p) => {
      const theirs = showsByUser.get(Number(p.id)) || [];
      return theirs.some((e) => ids.includes(String(e.id)) || ids.includes(String(e.event_key)))
        || ids.some((id) => (p.events || []).map(String).includes(id));
    });
  }
  people = people.filter((p) => visibleInMode(req.user, { ...p, meet_intent: p.meetIntent, interested_in: p.interestedIn }, mode));
  if (gender !== "all") people = people.filter((p) => genderMatches(p.gender, gender));
  const lo = Number.isFinite(ageMin) ? ageMin : 18;
  const hi = Number.isFinite(ageMax) ? ageMax : 99;
  if (lo > 18 || hi < 99) {
    people = people.filter((p) => p.age != null && p.age >= lo && p.age <= hi);
  }
  const setsFilter = String(req.query.sets || "all");
  people = await sets.attachDiscoverSets(db, req.user, people, { setsFilter });
  res.json({
    people,
    mode,
    allowedModes: allowedModes(req.user),
    likesLeft: isPlus(req.user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(req.user.id)),
    likedIds: Array.from(liked),
  });
});

async function maybeMatch(fromId, toId, kind) {
  const back = await db.prepare(`SELECT id FROM likes WHERE from_id=? AND to_id=?`).get(toId, fromId);
  if (!back) return null;
  const [a, b] = pairIds(fromId, toId);
  const existing = await db.prepare(`SELECT * FROM matches WHERE a_id=? AND b_id=?`).get(a, b);
  if (existing) return existing;
  const matchKind = kind === "date" ? "date" : "friend";
  const info = await db.prepare(`INSERT INTO matches (a_id, b_id, match_kind) VALUES (?,?,?)`).run(a, b, matchKind);
  try { await followRules.clearUnmatched(db, a, b); } catch (_) {}
  await moderationLib.recordMatchContact(db, a, b);
  return await db.prepare(`SELECT * FROM matches WHERE id=?`).get(Number(info.lastInsertRowid));
}

app.post("/api/like", auth, screeningNotice.memberComms({ selfieGate: blockIfSelfieRequired }), async (req, res) => {
  const toId = Number(req.body.userId);
  const targetType = req.body.type === "prompt" ? "prompt" : "photo";
  const targetId = String(req.body.targetId || "0");
  const comment = String(req.body.comment || "").slice(0, 280);
  if (!toId || toId === req.user.id) return res.status(400).json({ error: "Invalid like." });
  if (blockIfSelfieRequired(req, res)) return;
  if ((await blockedSet(req.user.id)).has(toId)) return res.status(400).json({ error: "You can't like this person." });
  const targetUser = await db.prepare(`SELECT * FROM users WHERE id=?`).get(toId);
  if (!targetUser) return res.status(404).json({ error: "That profile isn't available." });
  if (await blockedContactsLib.contactHiddenBetween(db, req.user, targetUser)) return res.status(404).json({ error: "That profile isn't available." });
  const mode = resolveMode(req.user, req.body.mode || req.body.meetMode);
  const already = await db.prepare(`SELECT id FROM likes WHERE from_id=? AND to_id=?`).get(req.user.id, toId);
  if (already) {
    const prior = await existingMatchBetween(req.user.id, toId);
    const payload = await likeResultPayload(req.user, toId, mode, true);
    if (payload.match && !prior) {
      broadcastToUser(toId, { type: "match", user: publicUser(req.user), matchId: payload.match.id, matchKind: payload.matchKind || matchKindFromMode(mode) });
    }
    const { match, ...body } = payload;
    return res.json(body);
  }
  if (!visibleInMode(req.user, targetUser, mode)) {
    const suggestedMode = allowedModes(req.user).find((m) => m !== mode && visibleInMode(req.user, targetUser, m)) || "";
    return res.status(400).json({
      error: "They're not in this Discover mode, or you're looking for different things.",
      code: "mode_mismatch",
      currentMode: mode,
      suggestedMode,
    });
  }
  if (!isPlus(req.user) && await likesUsedToday(req.user.id) >= DAILY_LIKES) {
    return res.status(402).json({ error: "You're out of free likes today.", code: "plus_required", reason: "likes" });
  }
  try {
    await db.prepare(`INSERT INTO likes (from_id,to_id,target_type,target_id,comment) VALUES (?,?,?,?,?)`).run(req.user.id, toId, targetType, targetId, comment);
  } catch (e) {
    // Race: a parallel like already landed. Treat as idempotent — do not charge another like or toast an error.
    const landed = await db.prepare(`SELECT id FROM likes WHERE from_id=? AND to_id=?`).get(req.user.id, toId);
    if (!landed) throw e;
    const prior = await existingMatchBetween(req.user.id, toId);
    const payload = await likeResultPayload(req.user, toId, mode, true);
    if (payload.match && !prior) {
      broadcastToUser(toId, { type: "match", user: publicUser(req.user), matchId: payload.match.id, matchKind: payload.matchKind || matchKindFromMode(mode) });
    }
    const { match, ...body } = payload;
    return res.json(body);
  }
  await db.prepare(`DELETE FROM passes WHERE from_id=? AND to_id=?`).run(req.user.id, toId);
  if (!isPlus(req.user)) await bumpLike(req.user.id);
  const payload = await likeResultPayload(req.user, toId, mode, false);
  if (payload.match) broadcastToUser(toId, { type: "match", user: publicUser(req.user), matchId: payload.match.id, matchKind: payload.matchKind || matchKindFromMode(mode) });
  else broadcastToUser(toId, { type: "like", from: publicUser(req.user), targetType, targetId, comment });
  engagement.scheduleRefresh();
  const { match, ...body } = payload;
  res.json(body);
});

app.post("/api/pass", auth, async (req, res) => {
  const toId = Number(req.body.userId);
  if (!toId || toId === req.user.id) return res.status(400).json({ error: "Invalid pass." });
  const passTarget = await db.prepare(`SELECT id, is_demo, access_approved FROM users WHERE id=?`).get(toId);
  if (!passTarget || demoHide.demoHiddenFrom(req.user, passTarget) || accessHide.accessHiddenFrom(req.user, passTarget)) return res.status(404).json({ error: "That profile isn't available." });
  await db.prepare(`INSERT OR REPLACE INTO passes (from_id, to_id) VALUES (?,?)`).run(req.user.id, toId);
  res.json({ ok: true });
});

async function rewindsUsedToday(userId) {
  const row = await db.prepare(`SELECT count FROM rewind_days WHERE user_id=? AND day=?`).get(userId, today());
  return row ? row.count : 0;
}
async function bumpRewind(userId) {
  const day = today();
  const row = await db.prepare(`SELECT count FROM rewind_days WHERE user_id=? AND day=?`).get(userId, day);
  if (row) await db.prepare(`UPDATE rewind_days SET count=count+1 WHERE user_id=? AND day=?`).run(userId, day);
  else await db.prepare(`INSERT INTO rewind_days (user_id, day, count) VALUES (?,?,1)`).run(userId, day);
}

app.post("/api/rewind", auth, async (req, res) => {
  if (!isPlus(req.user)) return res.status(402).json({ error: "Rewind is a Raveheart+ feature.", code: "plus_required", reason: "rewind" });
  if (req.user.subscription !== "vip" && await rewindsUsedToday(req.user.id) >= PLUS_REWINDS) {
    return res.status(402).json({ error: "You're out of rewinds today. Raveheart VIP has unlimited rewinds.", code: "plus_required", reason: "rewind" });
  }
  const last = await db.prepare(`SELECT to_id, created_at FROM passes WHERE from_id=? ORDER BY created_at DESC LIMIT 1`).get(req.user.id);
  if (!last) return res.status(400).json({ error: "Nothing to rewind." });
  await db.prepare(`DELETE FROM passes WHERE from_id=? AND to_id=?`).run(req.user.id, last.to_id);
  if (req.user.subscription !== "vip") await bumpRewind(req.user.id);
  res.json({ ok: true, userId: last.to_id });
});

app.get("/api/likes-received", auth, async (req, res) => {
  const rows = await db.prepare(`
    SELECT u.*, l.target_type, l.target_id, l.comment AS like_comment, l.created_at AS liked_at
    FROM likes l
    JOIN users u ON u.id = l.from_id
    WHERE l.to_id = ?
    AND l.from_id NOT IN (SELECT blocked_id FROM blocks WHERE user_id=?)
    AND l.from_id NOT IN (SELECT user_id FROM blocks WHERE blocked_id=?)
    AND NOT EXISTS (SELECT 1 FROM matches m WHERE (m.a_id=l.from_id AND m.b_id=l.to_id) OR (m.a_id=l.to_id AND m.b_id=l.from_id))
    AND NOT EXISTS (SELECT 1 FROM passes ps WHERE ps.from_id=l.to_id AND ps.to_id=l.from_id AND ps.created_at >= l.created_at)
    ORDER BY l.created_at DESC
  `).all(req.user.id, req.user.id, req.user.id);
  const likesContactHidden = await blockedContactsLib.contactHiddenIds(db, req.user);
  const visible = rows.filter((r) => !demoHide.demoHiddenFrom(req.user, r) && !accessHide.accessHiddenFrom(req.user, r) && canConnect(req.user, r) && !likesContactHidden.has(Number(r.id)));
  const count = visible.length;
  if (!isPlus(req.user)) {
    return res.json({ locked: true, count, people: visible.slice(0, 4).map((r) => ({ blurred: true, photos: publicUser(r).photos })) });
  }
  res.json({
    locked: false,
    count,
    people: visible.map((r) => ({
      ...publicUser(r),
      liked: { type: r.target_type, targetId: r.target_id, comment: r.like_comment },
    })),
  });
});

// ---- matches & chat ----
app.get("/api/matches", auth, async (req, res) => {
  const blocked = await blockedSet(req.user.id);
  const rows = await db.prepare(`SELECT * FROM matches WHERE a_id=? OR b_id=? ORDER BY created_at DESC`).all(req.user.id, req.user.id);
  const out = [];
  for (const m of rows) {
    const otherId = m.a_id === req.user.id ? m.b_id : m.a_id;
    const other = await db.prepare(`SELECT * FROM users WHERE id=?`).get(otherId);
    const last = await db.prepare(`SELECT * FROM messages WHERE match_id=? ORDER BY id DESC LIMIT 1`).get(m.id);
    const shared = other ? await sharedShows(db, req.user.id, otherId) : [];
    const setShare = other ? await sets.attachMatchSets(db, req.user.id, otherId, other) : { sharedSet: null, sharedSetChip: "" };
    const item = {
      matchId: m.id,
      matchKind: m.match_kind || "",
      user: publicUser(other),
      lastMessage: last ? { text: previewText(last), preview: previewText(last), attachType: last.attach_type || null, fromId: last.from_id, at: last.created_at } : null,
      createdAt: m.created_at,
      sharedEvents: shared,
      sharedSet: setShare.sharedSet,
      sharedSetChip: setShare.sharedSetChip,
      meetPlan: (m.meet_spot || m.meet_time) ? {
        eventKey: m.meet_event_key || "",
        event: shared.find((s) => s.eventKey === m.meet_event_key || s.id === m.meet_event_key) || shared[0] || null,
        spot: m.meet_spot || "",
        time: m.meet_time || "",
      } : null,
    };
    if (item.user && !blocked.has(item.user.id)) out.push(item);
  }
  res.json({ matches: out });
});


app.post("/api/matches/:id/meet", auth, screeningNotice.memberComms(), async (req, res) => {
  const match = await db.prepare(`SELECT * FROM matches WHERE id=?`).get(Number(req.params.id));
  if (!match || (Number(match.a_id) !== Number(req.user.id) && Number(match.b_id) !== Number(req.user.id))) {
    return res.status(404).json({ error: "Match not found." });
  }
  const otherId = Number(match.a_id) === Number(req.user.id) ? match.b_id : match.a_id;
  if ((await blockedSet(req.user.id)).has(Number(otherId))) {
    return res.status(403).json({ error: "You can't plan a meetup with this person." });
  }
  const shared = await sharedShows(db, req.user.id, otherId);
  if (!shared.length) return res.status(400).json({ error: "You two need to be going to the same show first." });
  const wanted = String(req.body.eventKey || req.body.eventId || "");
  const ev = shared.find((s) => s.eventKey === wanted || s.id === wanted) || shared[0];
  const spot = String(req.body.spot || "").trim().slice(0, 80);
  const time = String(req.body.time || "").trim().slice(0, 40);
  if (!spot && !time) return res.status(400).json({ error: "Add a meet spot or a time." });
  await db.prepare(`UPDATE matches SET meet_event_key=?, meet_spot=?, meet_time=? WHERE id=?`)
    .run(ev.eventKey || ev.id, spot, time, match.id);
  const plan = { eventKey: ev.eventKey || ev.id, event: ev, spot, time };
  broadcastToUser(otherId, { type: "meet-plan", matchId: match.id, meetPlan: plan, from: publicUser(req.user) });
  res.json({ ok: true, meetPlan: plan, sharedEvents: shared });
});



function parseJsonList(value) {
  try { const v = JSON.parse(value || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; }
}

function publicEventFields(e, latestSetEndMs) {
  const timeTba = Boolean(Number(e.time_tba));
  const ev = {
    id: e.id,
    name: e.name,
    city: e.city,
    date: e.date_label,
    venue: e.venue,
    address: e.address || "",
    genres: parseJsonList(e.genres),
    artists: parseJsonList(e.artists),
    emoji: e.emoji,
    color: e.color,
    category: e.category || "concert",
    ...ticketLinks.publicTicket(e),
    sourceUrl: e.source_url || "",
    imageUrl: e.image_url || "",
    startsAt: e.starts_at || "",
    endsAt: e.ends_at || "",
    timeTba,
    ageLimit: e.age_limit || "",
    icsUrl: "/api/events/" + encodeURIComponent(e.id) + ".ics",
    eventKey: e.event_key || eventKey(e),
  };
  ev.overAt = overAtIso(e);
  ev.isPast = eventIsOver(e);
  // Live now: start until ends_at / latest set end / start + 8h (see src/event-end.js).
  const liveWin = eventLiveWindow(e, latestSetEndMs);
  ev.liveFrom = liveWin ? new Date(liveWin.from).toISOString() : "";
  ev.liveUntil = liveWin ? new Date(liveWin.until).toISOString() : "";
  ev.isLive = eventIsLive(e, Date.now(), latestSetEndMs);
  ev.googleCalendarUrl = googleCalendarUrl(ev);
  ev.mapsUrl = ev.address
    ? "https://maps.apple.com/?q=" + encodeURIComponent((ev.venue ? ev.venue + ", " : "") + ev.address)
    : "";
  ev.venueId = (venueFor(e) || {}).id || "";
  return ev;
}

// ---- events / live ----
app.get("/api/events", auth, async (req, res) => {
  const blocked = await blockedSet(req.user.id);
  const raw = await db.prepare(`SELECT * FROM events`).all();
  const meta = await db.prepare(`SELECT value FROM app_meta WHERE key=?`).get("events_updated_at");
  const now = Date.now();
  const includePast = isAdminUser(req.user) && (req.query.includePast === "1" || req.query.includePast === "true");
  const events = [];
  // One query for everyone going to anything (was 2 queries per event: slow on Neon with 100+ shows).
  const goingRows = await loadGoingRows(db);
  const liked = await likedIdSet(req.user.id);
  const setEnds = await loadLatestSetEnds(db);
  for (const e of raw) {
    if (String(e.status || "active") === "removed") continue;
    if (e.is_example) continue;
    if (!includePast && !eventIsListed(e, now)) continue;
    const going = shapeGoers(goingRows, e, req.user, blocked, publicUser, liked);
    const open = going.filter((u) => u.openToMeet);
    const mine = going.find((u) => Number(u.id) === Number(req.user.id));
    const scoreById = new Map(goingRows.map((u) => [Number(u.id), Number(u.engagement_score) || 0]));
    going.sort((x, y) => compareGoers(
      { ...x, engagement_score: scoreById.get(Number(x.id)) || 0 },
      { ...y, engagement_score: scoreById.get(Number(y.id)) || 0 },
      { vipFirst: req.user.subscription === "vip" }
    ));
    events.push({
      ...publicEventFields(e, setEnds.get(String(e.id))),
      isExample: false,
      imGoing: Boolean(mine),
      imOpenToMeet: Boolean(mine && mine.openToMeet),
      meetNote: mine && mine.openToMeet ? (mine.meetNote || "") : "",
      going,
      openToMeet: open,
      goingCount: going.length,
      openCount: open.length,
    });
  }
  events.sort((a, b) => String(a.startsAt || a.date).localeCompare(String(b.startsAt || b.date)));
  await sets.attachSetsToEvents(db, events, req.user, { blocked, publicUser });
  res.json({ events, updatedAt: meta ? meta.value : null });
});


app.get(/^\/api\/events\/(.+)\.ics$/, async (req, res) => {
  const id = decodeURIComponent(req.params[0] || "");
  const e = await db.prepare(`SELECT * FROM events WHERE id=?`).get(id);
  if (!e || e.is_example || String(e.status || "active") === "removed") {
    return res.status(404).type("text/plain").send("Event not found.");
  }
  const ev = publicEventFields(e);
  const body = buildIcs(ev);
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${icsFilename(ev)}"`);
  res.setHeader("Cache-Control", "public, max-age=300");
  res.send(body);
});

app.get("/api/events/:id", auth, async (req, res) => {
  if (String(req.params.id || "").endsWith(".ics")) return res.status(404).json({ error: "Event not found." });
  const ev = await resolveEvent(db, req.params.id);
  if (!ev || ev.is_example || String(ev.status || "active") === "removed") {
    return res.status(404).json({ error: "Event not found." });
  }
  const blocked = await blockedSet(req.user.id);
  const goingRows = await loadGoingRows(db);
  const liked = await likedIdSet(req.user.id);
  const going = shapeGoers(goingRows, ev, req.user, blocked, publicUser, liked);
  const open = going.filter((u) => u.openToMeet);
  const mine = going.find((u) => Number(u.id) === Number(req.user.id));
  const evSetEnd = (await loadLatestSetEnds(db, ev.id)).get(String(ev.id));
  res.json({
    event: {
      ...publicEventFields(ev, evSetEnd),
      isExample: false,
      imGoing: Boolean(mine),
      imOpenToMeet: Boolean(mine && mine.openToMeet),
      meetNote: mine && mine.openToMeet ? (mine.meetNote || "") : "",
      going,
      openToMeet: open,
      goingCount: going.length,
      openCount: open.length,
    },
  });
});

app.patch("/api/admin/events/:id", auth, async (req, res) => {
  if (!isAdminUser(req.user)) return res.status(404).json({ error: "Not found." });
  const ev = await resolveEvent(db, req.params.id);
  if (!ev || ev.is_example) return res.status(404).json({ error: "Event not found." });
  const parsed = parseAdminEndsAt(req.body && (req.body.endsAt != null ? req.body.endsAt : req.body.ends_at));
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  await db.prepare(`UPDATE events SET ends_at=?, updated_at=? WHERE id=?`).run(parsed.value, new Date().toISOString(), ev.id);
  const fresh = await db.prepare(`SELECT * FROM events WHERE id=?`).get(ev.id);
  const freshSetEnd = (await loadLatestSetEnds(db, fresh.id)).get(String(fresh.id));
  res.json({ ok: true, event: { ...publicEventFields(fresh, freshSetEnd), isExample: false } });
});

app.post("/api/events/:id/going", auth, async (req, res) => {
  if (!isAdult(req.user)) return res.status(403).json({ error: "Raveheart is 18+ only." });
  const ev = await resolveEvent(db, req.params.id);
  if (!ev || ev.is_example || String(ev.status || "active") === "removed") {
    return res.status(404).json({ error: "Event not found." });
  }
  const going = Boolean(req.body.going);
  if (going && eventIsOver(ev)) {
    return res.status(410).json({ error: "This show has already ended.", code: "event_ended" });
  }
  const result = await setRsvp(db, req.user, ev, { going, openToMeet: going ? undefined : false });
  if (!going) await showFriends.leaveShow(req.user.id, ev);
  engagement.scheduleRefresh();
  const me = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  const goingIds = (await db.prepare(`SELECT event_id FROM event_going WHERE user_id=?`).all(req.user.id)).map((r) => r.event_id);
  const upcoming = await listUpcomingForProfile(db, me || req.user, me || req.user);
  res.json({ ok: true, ...result, events: goingIds, upcomingShows: upcoming.shows });
});

app.post("/api/events/:id/meet", auth, async (req, res) => {
  if (!isAdult(req.user)) return res.status(403).json({ error: "Raveheart is 18+ only." });
  const ev = await resolveEvent(db, req.params.id);
  if (!ev || ev.is_example || String(ev.status || "active") === "removed") {
    return res.status(404).json({ error: "Event not found." });
  }
  if (eventIsOver(ev)) {
    return res.status(410).json({ error: "This show has already ended.", code: "event_ended" });
  }
  const open = Boolean(req.body.open ?? req.body.openToMeet);
  const note = req.body.note != null ? String(req.body.note).slice(0, 80) : undefined;
  const result = await setRsvp(db, req.user, ev, { going: true, openToMeet: open, meetNote: note });
  engagement.scheduleRefresh();
  const me = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  const goingIds = (await db.prepare(`SELECT event_id FROM event_going WHERE user_id=?`).all(req.user.id)).map((r) => r.event_id);
  const upcoming = await listUpcomingForProfile(db, me || req.user, me || req.user);
  res.json({ ok: true, ...result, events: goingIds, upcomingShows: upcoming.shows });
});

app.post("/api/live", auth, async (req, res) => {
  const on = Boolean(req.body.on);
  const eventId = String(req.body.eventId || "");
  const meetupSpot = req.body.meetupSpot ? String(req.body.meetupSpot).slice(0, 80) : null;
  if (!on) {
    await db.prepare(`DELETE FROM live WHERE user_id=?`).run(req.user.id);
    return res.json({ live: { on: false } });
  }
  const ev = await resolveEvent(db, eventId);
  if (!ev) return res.status(400).json({ error: "Pick an event first." });
  await setRsvp(db, req.user, ev, { going: true });
  engagement.scheduleRefresh();
  await db.prepare(`INSERT INTO live (user_id, event_id, meetup_spot, updated_at) VALUES (?,?,?,datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET event_id=excluded.event_id, meetup_spot=excluded.meetup_spot, updated_at=datetime('now')`).run(req.user.id, eventId, meetupSpot);
  res.json({ live: { on: true, eventId, meetupSpot } });
});

app.get("/api/live", auth, async (req, res) => {
  const eventId = String(req.query.eventId || "");
  const mine = await db.prepare(`SELECT * FROM live WHERE user_id=?`).get(req.user.id);
  const eid = eventId || (mine && mine.event_id);
  if (!eid) return res.json({ live: { on: Boolean(mine) }, nearby: [] });
  const blocked = await blockedSet(req.user.id);
  const liked = await likedIdSet(req.user.id);
  const nearby = (await db.prepare(`
    SELECT u.*, l.meetup_spot, l.user_id AS live_uid FROM event_going g
    JOIN users u ON u.id=g.user_id
    LEFT JOIN live l ON l.user_id=u.id AND l.event_id=g.event_id
    WHERE g.event_id=? AND u.id != ?
  `).all(eid, req.user.id))
    .filter((u) => !blocked.has(Number(u.id)))
    .sort((a, b) => compareGoers(a, b, { vipFirst: req.user.subscription === "vip" }))
    .map((u) => publicUser(u, { meetupSpot: u.meetup_spot || null, live: Boolean(u.live_uid), likedByMe: liked.has(Number(u.id)) }));
  res.json({ live: mine ? { on: true, eventId: mine.event_id, meetupSpot: mine.meetup_spot } : { on: false }, nearby });
});

// ---- safety ----
app.post("/api/block", auth, async (req, res) => {
  const id = Number(req.body.userId);
  const reason = String(req.body.reason || "");
  if (!id || id === req.user.id) return res.status(400).json({ error: "Invalid user." });
  await db.prepare(`INSERT OR REPLACE INTO blocks (user_id, blocked_id, reason) VALUES (?,?,?)`).run(req.user.id, id, reason);
  await followRules.removeFollowsBetween(db, req.user.id, id);
  const [a, b] = pairIds(req.user.id, id);
  const match = await db.prepare(`SELECT id FROM matches WHERE a_id=? AND b_id=?`).get(a, b);
  if (match) await moderationLib.rememberChatContact(db, match.id);
  // Held (evidence) messages stay, and so does their match row (deleting it would cascade).
  if (match) await clearChat(db, match.id);
  await db.prepare(`DELETE FROM likes WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)`).run(req.user.id, id, id, req.user.id);
  res.json({ ok: true });
});

app.post("/api/report", auth, async (req, res) => {
  const body = req.body || {};
  const id = Number(body.userId);
  const reason = String(body.reason || "Something else").slice(0, 200);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid user." });
  if (id === Number(req.user.id)) return res.status(400).json({ error: "You can't report yourself." });
  const target = await db.prepare(`SELECT * FROM users WHERE id=?`).get(id);
  if (!target || demoHide.demoHiddenFrom(req.user, target) || accessHide.accessHiddenFrom(req.user, target)) return res.status(404).json({ error: "That account doesn't exist." });
  let messageId = body.messageId != null ? Number(body.messageId) : null;
  if (messageId) {
    // Only a message from the reported person in a chat with the reporter.
    const [ma, mb] = pairIds(req.user.id, id);
    const msg = await db.prepare(`SELECT m.id FROM messages m JOIN matches x ON x.id=m.match_id WHERE m.id=? AND m.from_id=? AND x.a_id=? AND x.b_id=?`).get(messageId, id, ma, mb);
    if (!msg) messageId = null;
  }
  let photoUrl = body.photoUrl ? String(body.photoUrl).slice(0, 300) : null;
  if (photoUrl && !String(target.photos || "").includes(photoUrl)) photoUrl = null;
  const kind = messageId ? "message" : (photoUrl ? "photo" : "profile");
  // Snapshot evidence (profile, the chat, the flagged message/photo) before the chat is removed below.
  const report = await moderation.createReport({ reporter: req.user, target, reason, kind, messageId, photoUrl, details: body.details });
  await db.prepare(`INSERT OR IGNORE INTO blocks (user_id, blocked_id, reason) VALUES (?,?,?)`).run(req.user.id, id, reason);
  await followRules.removeFollowsBetween(db, req.user.id, id);
  const [ra, rb] = pairIds(req.user.id, id);
  const reportedMatch = await db.prepare(`SELECT id FROM matches WHERE a_id=? AND b_id=?`).get(ra, rb);
  if (reportedMatch) await moderationLib.rememberChatContact(db, reportedMatch.id);
  if (reportedMatch) await clearChat(db, reportedMatch.id);
  await db.prepare(`DELETE FROM likes WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)`).run(req.user.id, id, id, req.user.id);
  res.json({ ok: true, blocked: true, reportId: Number(report.id) });
});

app.get("/api/blocks", auth, async (req, res) => {
  const rows = await db.prepare(`SELECT u.* FROM blocks b JOIN users u ON u.id=b.blocked_id WHERE b.user_id=?`).all(req.user.id);
  res.json({ blocked: rows.filter((u) => !demoHide.demoHiddenFrom(req.user, u) && !accessHide.accessHiddenFrom(req.user, u)).map((u) => publicUser(u)) });
});

app.post("/api/blocks/:id/unblock", auth, async (req, res) => {
  await db.prepare(`DELETE FROM blocks WHERE user_id=? AND blocked_id=?`).run(req.user.id, Number(req.params.id));
  res.json({ ok: true });
});

app.post("/api/safety/share", auth, async (req, res) => {
  // Demo / in-app only: records a share, does not send a real location or SMS.
  const shareWith = String(req.body.with || "Trusted friend").slice(0, 80);
  const eventLabel = String(req.body.event || "").slice(0, 80);
  await db.prepare(`INSERT INTO location_shares (user_id, share_with, event_label) VALUES (?,?,?)`).run(req.user.id, shareWith, eventLabel);
  res.json({ ok: true, demo: true, message: "Location share recorded in-app only. No real location was sent." });
});

// ---- billing (Stripe on the web; never exposed inside the iOS or Android store apps) ----
billing.installStripeBilling({
  app,
  getDb: () => db,
  auth,
  isNativeIosClient,
  hidePurchasesClient,
  publicUser,
});
iap.installIapRoutes({ app, getDb: () => db, auth, isNativeIosClient, publicUser, selfBillingExtra, founding });

app.get("/api/plus/founding", async (_req, res) => {
  const status = await founding.spots(db);
  res.json(status);
});

app.post("/api/plus/claim-founding", auth, async (req, res) => {
  if (hidePurchasesClient(req)) {
    return res.status(403).json({
      error: isNativeIosClient(req)
        ? "Founding membership isn't available in the iOS app."
        : "Founding membership isn't available in the Android app.",
      code: "plus_coming_soon",
    });
  }
  const body = req.body || {};
  const updates = [];
  const vals = [];
  if (body.dateOfBirth != null || body.date_of_birth != null) {
    const dob = parseProfileDob(body.dateOfBirth != null ? body.dateOfBirth : body.date_of_birth, { required: true });
    if (dob.error) return res.status(400).json({ error: dob.error });
    updates.push("date_of_birth=?", "age=?");
    vals.push(dob.value, dob.age);
  }
  if (body.homeLocation != null || body.home_location != null) {
    // Utah-only (Dec 7 2026): same rule as the profile edit.
    const utahRule = utahOnly.checkChange(clipText(body.homeLocation != null ? body.homeLocation : body.home_location, 80, ""), req.user.home_location);
    if (!utahRule.ok) return res.status(utahRule.status).json(utahRule.body);
    if (utahRule.value !== null) {
      updates.push("home_location=?");
      vals.push(utahRule.value ? homeCity.cleanHomeLocation(utahRule.value, 80) : "");
    }
  }
  if (updates.length) {
    vals.push(req.user.id);
    await db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE id=?`).run(...vals);
  }
  let user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  const result = await founding.claimFounding(db, user);
  user = await expireComplimentaryIfNeeded(await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id));
  const status = await founding.spots(db);
  res.status(result.ok || result.already ? 200 : (result.reason === "full" ? 409 : 400)).json({
    ok: Boolean(result.ok),
    reason: result.reason || null,
    granted: Boolean(result.granted),
    already: Boolean(result.already),
    founding: status,
    user: publicUser(user, selfBillingExtra(user, req)),
    likesLeft: isPlus(user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(user.id)),
    message: result.granted
      ? (result.leftPaid
        ? "You're a founding member. Your existing paid plan was left as-is."
        : "You're a founding member. Raveheart+ is on free for 3 months.")
      : result.already
        ? "You're already a founding member."
        : result.reason === "full"
          ? "Founding spots are all claimed."
          : result.reason === "demo" || result.reason === "review"
            ? "This account isn't eligible for founding membership."
            : result.reason === "unverified"
              ? "Confirm your email and founding membership will be applied automatically."
              : "We couldn't apply founding membership just now.",
  });
});

// Admin: mark (or unmark) a beta tester. :who is a numeric id or a username.
// Beta testers get 1 year of Raveheart+ free, counted from the day they are marked.
app.post("/api/admin/users/:who/beta", auth, async (req, res) => {
  if (!isAdminUser(req.user)) return res.status(404).json({ error: "Not found." });
  const who = String(req.params.who || "").trim();
  const on = !(req.body && (req.body.beta === false || String(req.body.beta).toLowerCase() === "false"));
  const target = /^\d+$/.test(who)
    ? await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(who))
    : await db.prepare(`SELECT * FROM users WHERE lower(username)=?`).get(who.toLowerCase());
  if (!target) return res.status(404).json({ error: "Account not found." });
  const result = await founding.setBeta(db, target, on);
  if (!result.ok) return res.status(400).json({ error: "Sample profiles can't be beta testers.", reason: result.reason });
  console.log("admin " + req.user.id + (on ? " marked" : " unmarked") + " beta tester " + target.id);
  res.json({ ok: true, userId: Number(target.id), username: target.username, beta: result.beta, plusUntil: result.plusUntil });
});

app.post("/api/subscribe", auth, async (req, res) => {
  if (hidePurchasesClient(req)) {
    return res.status(403).json({ error: purchaseBlockedMessage(req), code: "plus_coming_soon" });
  }
  const config = billing.getConfig();
  if (config.enabled) {
    return res.status(400).json({ error: "Start a membership from checkout.", code: "use_checkout" });
  }
  return res.status(503).json({ error: "Raveheart+ payments are not available yet.", code: "billing_disabled" });
});

// Price-change notice (Cal. B&P 17602(g)): 7-30 days before a new price applies, email
// every current subscriber on that plan with how to cancel. Dry run unless confirm=true.
// This never changes a price in Stripe or in the app.
app.post("/api/admin/billing/fee-change", auth, async (req, res) => {
  if (!isAdminUser(req.user)) return res.status(404).json({ error: "Not found." });
  const b = req.body || {};
  const out = await subCompliance.announceFeeChange(db, {
    planKey: String(b.planKey || ""), newAmount: b.newAmount, effectiveAt: String(b.effectiveAt || ""),
    adminId: req.user.id, base: mailer.publicBase(req), dryRun: b.confirm !== true,
  });
  res.status(out.ok ? 200 : 400).json(out);
});

app.post("/api/subscribe/cancel", auth, async (req, res) => {
  if (hidePurchasesClient(req)) {
    return res.status(403).json({ error: purchaseBlockedMessage(req), code: "plus_coming_soon" });
  }
  const config = billing.getConfig();
  if (config.enabled && req.user.stripe_customer_id) {
    return res.status(400).json({ error: "Manage or cancel your membership in the billing portal.", code: "use_portal" });
  }
  if (founding.hasActiveComp(req.user)) {
    return res.status(400).json({ error: "Your complimentary Raveheart+ time is still active.", code: "founding_comp_active" });
  }
  await db.prepare(`UPDATE users SET subscription=NULL, subscription_status=NULL WHERE id=?`).run(req.user.id);
  const user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
  res.json({
    user: publicUser(user, { billing: billing.publicBillingForUser(user, config, { ios: false }) }),
  });
});

function sha256(s) {
  return crypto.createHash("sha256").update(String(s)).digest("hex");
}

app.get("/api/claim/:token", async (req, res) => {
  const token = String(req.params.token || "");
  if (!token) return res.status(400).json({ error: "Missing setup token." });
  const row = await db.prepare(
    `SELECT t.expires_at, u.username, u.name FROM setup_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash=?`
  ).get(sha256(token));
  if (!row) return res.status(404).json({ error: "That setup link is invalid or has expired." });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(404).json({ error: "That setup link has expired. Ask for a new one." });
  }
  res.json({ ok: true, name: row.name, username: row.username });
});

app.post("/api/claim", async (req, res) => {
  const token = String(req.body.token || "");
  const password = String(req.body.password || "");
  const age = Number(req.body.age);
  if (!token) return res.status(400).json({ error: "Missing setup token." });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  if (!Number.isInteger(age) || age < 18 || age > 99) {
    return res.status(400).json({ error: "Raveheart is 18+. Enter your real age, between 18 and 99." });
  }
  if (!acceptedTerms(req.body)) return res.status(400).json({ error: "Please agree to the Terms of Service and Privacy Policy to continue." });
  const row = await db.prepare(`SELECT * FROM setup_tokens WHERE token_hash=?`).get(sha256(token));
  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(404).json({ error: "That setup link is invalid or has expired." });
  }
  const hash = bcrypt.hashSync(password, 10);
  const terms = stampAcceptance();
  await recordAcceptance(db, row.user_id, terms);
  await db.prepare(`UPDATE users SET password_hash=?, age=?, needs_profile=0, terms_accepted_at=?, terms_version=? WHERE id=?`).run(hash, age, terms.at, terms.version, row.user_id);
  await db.prepare(`DELETE FROM setup_tokens WHERE user_id=?`).run(row.user_id);
  const session = crypto.randomBytes(24).toString("hex");
  await db.prepare(`INSERT INTO sessions (token, user_id) VALUES (?,?)`).run(session, row.user_id);
  setSessionCookie(res, session, req);
  const user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(row.user_id);
  res.json({
    user: publicUser(user),
    likesLeft: isPlus(user) ? null : Math.max(0, DAILY_LIKES - await likesUsedToday(user.id)),
  });
});

// ---- email verification + password reset ----
async function emailTaken(email, exceptUserId) {
  const row = await db.prepare(`SELECT id FROM users WHERE lower(email)=?`).get(mailer.normalizeEmail(email));
  return Boolean(row && Number(row.id) !== Number(exceptUserId || 0));
}

async function sendVerification(user, req) {
  if (!user || !user.email) return { sent: false };
  const { token, hash } = mailer.newToken();
  const expires = new Date(Date.now() + mailer.VERIFY_TTL_MS).toISOString();
  await db.prepare(`UPDATE users SET email_verify_token_hash=?, email_verify_expires_at=?, email_verify_sent_at=? WHERE id=?`)
    .run(hash, expires, new Date().toISOString(), user.id);
  const url = mailer.publicBase(req) + "/verify-email?token=" + token;
  const msg = mailer.verifyMessage({ name: user.name, url });
  return mailer.sendMail({ to: user.email, ...msg, tag: "verify-email" });
}

function sendLimit(user) {
  const last = user.email_verify_sent_at ? Date.parse(user.email_verify_sent_at) : 0;
  if (last && Date.now() - last < mailer.RESEND_COOLDOWN_MS) {
    return { ok: false, retryInMs: mailer.RESEND_COOLDOWN_MS - (Date.now() - last) };
  }
  return mailer.rateLimit("verify:" + user.id, mailer.MAX_SENDS_PER_HOUR, 3600000);
}

function waitMsg(ms) {
  const s = Math.max(1, Math.ceil(ms / 1000));
  return s >= 90 ? `Too many emails. Try again in about ${Math.ceil(s / 60)} minutes.` : `Hang on ${s} seconds before sending another email.`;
}

// ---- share-my-profile links (the only way to follow someone you haven't matched) ----
app.get("/api/me/share-link", auth, async (req, res) => {
  const token = await followRules.ensureShareToken(db, req.user);
  res.json({ url: followRules.shareUrl(req.user, token, req), allowLinkFollows: followRules.shareFollowEnabled(req.user) });
});
app.post("/api/me/share-link/reset", auth, async (req, res) => {
  const token = await followRules.resetShareToken(db, req.user.id);
  res.json({ ok: true, url: followRules.shareUrl(req.user, token, req), allowLinkFollows: followRules.shareFollowEnabled(req.user) });
});
app.put("/api/me/share-settings", auth, async (req, res) => {
  const on = !(req.body && (req.body.allowLinkFollows === false || req.body.allowLinkFollows === 0 || req.body.allowLinkFollows === "0"));
  await db.prepare(`UPDATE users SET share_follow=? WHERE id=?`).run(on ? 1 : 0, req.user.id);
  res.json({ ok: true, allowLinkFollows: on });
});
// Limited card for someone who opened a share link. Works logged out; needs the right token.
const shareHits = new Map();
app.get("/api/share/:username", async (req, res) => {
  const ip = String(req.ip || "");
  const now = Date.now();
  const list = (shareHits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= 30) return res.status(429).json({ error: "Too many tries. Try again in a minute." });
  list.push(now); shareHits.set(ip, list);
  if (shareHits.size > 5000) shareHits.clear();
  const username = String(req.params.username || "").trim().toLowerCase();
  const token = String(req.query.k || "");
  const target = /^[a-z0-9_]{3,20}$/.test(username) ? await db.prepare(`SELECT * FROM users WHERE lower(username)=?`).get(username) : null;
  const invalid = { error: "This profile link isn't working anymore. Ask them for a new one." };
  if (!target || !followRules.linkTokenValid(target, token) || mailer.isLocked(target)) return res.status(404).json(invalid);
  const me = await getUserFromReq(req);
  if (demoHide.demoHiddenFrom(me, target) || accessHide.accessHiddenFrom(me, target)) return res.status(404).json(invalid);
  if (me && Number(me.id) !== Number(target.id) && await followRules.isBlockedEitherWay(db, me.id, target.id)) return res.status(404).json(invalid);
  if (me && Number(me.id) !== Number(target.id) && await followRules.isUnmatchedPair(db, me.id, target.id) && !(await followRules.isMutualMatch(db, me.id, target.id))) return res.status(404).json(invalid);
  const full = publicUser(target);
  const following = me ? Boolean(await db.prepare(`SELECT 1 AS x FROM follows WHERE follower_id=? AND following_id=?`).get(me.id, target.id)) : false;
  res.json({
    profile: {
      id: full.id, username: full.username, name: full.name, age: full.age,
      photos: (full.photos || []).slice(0, 1), genres: full.genres, vibes: full.vibes,
      favoriteSong: full.favoriteSong, songs: full.songs, homeLocation: full.homeLocation, isDemo: full.isDemo,
    },
    signedIn: Boolean(me), isMe: Boolean(me && Number(me.id) === Number(target.id)), following,
  });
});

// Song and artist search for the My songs / Top artists pickers.
// Spotify catalog search when SPOTIFY_CLIENT_ID/SECRET are set (10 per page, "Show more" sends
// offset); otherwise, or if Spotify errors, the Apple iTunes Search API. Both are cached + rate-limited.
app.get("/api/music/search", auth, async (req, res) => {
  try {
    const kind = String(req.query.type || req.query.entity || "song").toLowerCase();
    const q = req.query.q || req.query.term || "";
    const out = await music.searchMusic((kind === "artist" || kind === "musicartist") ? "artist" : "song", q, { userId: req.user.id, offset: req.query.offset });
    res.setHeader("Cache-Control", "private, max-age=300");
    res.json({ results: out.results, source: out.source, hasMore: out.hasMore, nextOffset: out.nextOffset });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message || "Search failed." });
  }
});

app.get("/api/auth/config", (_req, res) => {
  const st = mailer.status();
  res.json({
    emailRequired: true,
    emailVerification: st.verificationActive,
    passwordReset: st.canSend,
    inviteOnly: inviteOnly.isOn(),
    launchBanner: launchBanner.publicState(),
  });
});

// Resend the confirmation email, optionally fixing a typo in the address first.
app.post("/api/email/resend", auth, async (req, res) => {
  let user = req.user;
  if (!mailer.canSend()) return res.status(503).json({ error: "Email isn't set up yet. Try again later." });
  if (user.email_verified_at) return res.json({ ok: true, alreadyVerified: true, user: publicUser(user, selfEmailExtra(user)) });
  if (req.body && req.body.email != null && mailer.normalizeEmail(req.body.email) !== mailer.normalizeEmail(user.email)) {
    const check = mailer.validateEmail(req.body.email);
    if (check.error) return res.status(400).json({ error: check.error, field: "email" });
    if (await emailTaken(check.value, user.id)) return res.status(409).json({ error: "That email is already on another Raveheart account.", field: "email" });
    await db.prepare(`UPDATE users SET email=?, email_verified_at=NULL WHERE id=?`).run(check.value, user.id);
    user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  }
  if (!user.email) return res.status(400).json({ error: "Add your email address first.", field: "email" });
  const lim = sendLimit(user);
  if (!lim.ok) return res.status(429).json({ error: waitMsg(lim.retryInMs), retryInMs: lim.retryInMs });
  try {
    await sendVerification(user, req);
  } catch (err) {
    console.error("Verification resend failed:", err && err.message);
    return res.status(502).json({ error: "We couldn't send the email right now. Try again in a minute." });
  }
  user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  res.json({ ok: true, sentTo: user.email, user: publicUser(user, selfEmailExtra(user)) });
});

// Existing accounts can add or change their email from Settings.
app.post("/api/me/email", auth, async (req, res) => {
  const check = mailer.validateEmail(req.body && req.body.email);
  if (check.error) return res.status(400).json({ error: check.error, field: "email" });
  let user = req.user;
  const same = mailer.normalizeEmail(user.email) === check.value;
  if (same && user.email_verified_at) return res.json({ ok: true, user: publicUser(user, selfEmailExtra(user)) });
  if (!same) {
    try {
      if ((await banBlocklist.isBlocked(db, { email: check.value })).blocked) {
        return res.status(403).json({ error: banBlocklist.BLOCKED_MESSAGE, code: banBlocklist.BLOCKED_CODE, field: "email" });
      }
    } catch (err) { console.error("ban blocklist check failed:", err && err.message); }
    if (await emailTaken(check.value, user.id)) return res.status(409).json({ error: "That email is already on another Raveheart account.", field: "email" });
    await db.prepare(`UPDATE users SET email=?, email_verified_at=NULL, email_verify_token_hash=NULL, email_verify_expires_at=NULL WHERE id=?`).run(check.value, user.id);
    user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  }
  let sent = false;
  if (mailer.canSend()) {
    const lim = sendLimit(user);
    if (lim.ok) {
      try { sent = (await sendVerification(user, req)).sent; } catch (err) { console.error("Verification email failed:", err && err.message); }
    } else if (same) {
      return res.status(429).json({ error: waitMsg(lim.retryInMs), retryInMs: lim.retryInMs });
    }
  }
  user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  res.json({ ok: true, sent, user: publicUser(user, selfEmailExtra(user)) });
});

// The link in the email lands on /verify-email, which POSTs the token here.
// No session needed: Mail usually opens Safari, which has its own cookies.
app.post("/api/email/verify", async (req, res) => {
  const token = String((req.body && req.body.token) || "").trim();
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: "That confirmation link isn't valid." });
  const ip = String(req.ip || "");
  if (!mailer.rateLimit("verify-ip:" + ip, 30, 3600000).ok) return res.status(429).json({ error: "Too many tries. Try again later." });
  const user = await db.prepare(`SELECT * FROM users WHERE email_verify_token_hash=?`).get(mailer.hashToken(token));
  if (!user) return res.status(404).json({ error: "That confirmation link was already used or has been replaced by a newer one. If you're not confirmed yet, open Raveheart and tap Resend." });
  if (!user.email_verify_expires_at || Date.parse(user.email_verify_expires_at) < Date.now()) {
    return res.status(410).json({ error: "That confirmation link expired. Open Raveheart and tap Resend to get a new one." });
  }
  await db.prepare(`UPDATE users SET email_verified_at=?, email_verify_token_hash=NULL, email_verify_expires_at=NULL WHERE id=?`)
    .run(new Date().toISOString(), user.id);
  let fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(user.id);
  try { await founding.claimFounding(db, fresh); } catch (err) { console.error("Founding claim on verify failed:", err && err.message); }
  res.json({ ok: true, username: fresh.username, name: fresh.name });
});

app.post("/api/password/forgot", async (req, res) => {
  const generic = { ok: true, message: "If that matches a Raveheart account with an email, a reset link is on its way." };
  if (!mailer.canSend()) return res.status(503).json({ error: "Password reset by email isn't available yet. Contact support from the Support page." });
  const raw = String((req.body && (req.body.email || req.body.username || req.body.login)) || "").trim().toLowerCase();
  if (!raw) return res.status(400).json({ error: "Enter your email or username." });
  const ip = String(req.ip || "");
  if (!mailer.rateLimit("forgot-ip:" + ip, 10, 3600000).ok) return res.status(429).json({ error: "Too many requests. Try again later." });
  if (!mailer.rateLimit("forgot:" + raw, 3, 3600000).ok) return res.json(generic);
  const user = raw.includes("@")
    ? await db.prepare(`SELECT * FROM users WHERE lower(email)=?`).get(raw)
    : await db.prepare(`SELECT * FROM users WHERE lower(username)=?`).get(raw);
  if (!user || !user.email || Number(user.is_demo)) return res.json(generic);
  const { token, hash } = mailer.newToken();
  const expires = new Date(Date.now() + mailer.RESET_TTL_MS).toISOString();
  await db.prepare(`UPDATE users SET password_reset_token_hash=?, password_reset_expires_at=? WHERE id=?`).run(hash, expires, user.id);
  const url = mailer.publicBase(req) + "/reset-password?token=" + token;
  try {
    await mailer.sendMail({ to: user.email, ...mailer.resetMessage({ name: user.name, username: user.username, url }), tag: "password-reset" });
  } catch (err) {
    console.error("Password reset email failed:", err && err.message);
  }
  res.json(generic);
});

app.post("/api/password/reset", async (req, res) => {
  const token = String((req.body && req.body.token) || "").trim();
  const password = String((req.body && req.body.password) || "");
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: "That reset link isn't valid." });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  const ip = String(req.ip || "");
  if (!mailer.rateLimit("reset-ip:" + ip, 20, 3600000).ok) return res.status(429).json({ error: "Too many tries. Try again later." });
  const user = await db.prepare(`SELECT * FROM users WHERE password_reset_token_hash=?`).get(mailer.hashToken(token));
  if (!user || !user.password_reset_expires_at || Date.parse(user.password_reset_expires_at) < Date.now()) {
    return res.status(410).json({ error: "That reset link expired or was already used. Ask for a new one from the login screen." });
  }
  const hash = bcrypt.hashSync(password, 10);
  // Clicking the emailed link proves they own the address, so it also counts as confirming it.
  await db.prepare(`UPDATE users SET password_hash=?, password_reset_token_hash=NULL, password_reset_expires_at=NULL, email_verified_at=COALESCE(email_verified_at, ?), email_verify_token_hash=NULL WHERE id=?`)
    .run(hash, new Date().toISOString(), user.id);
  await db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(user.id);
  res.json({ ok: true, username: user.username });
});

installFeed({
  app,
  createReport: (args) => moderation.createReport(args),
  getDb: () => db,
  auth,
  upload,
  uploadPost,
  publicUser,
  blockedSet,
  maxVideoBytes: MAX_VIDEO_BYTES,
  engagement,
});

const sockets = new Map(); // userId -> Set of ws
// Push notifications (iOS/Android). Off unless PUSH_ENABLED=1 and keys are set.
const push = pushLib.createPush({
  getDb: () => db,
  // Invite-only: no pushes to accounts that aren't approved while the gate is on.
  accessAllowed: async (userId) => {
    if (!inviteOnly.isOn()) return true;
    const u = await db.prepare(`SELECT id, access_approved FROM users WHERE id=?`).get(Number(userId));
    return inviteOnly.isApproved(u);
  },
  isPlusUser: async (userId) => {
    const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(userId));
    return Boolean(u) && isPlus(u);
  },
  canSeeLike: async (recipientId, senderId) => {
    const [me, from] = await Promise.all([
      db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(recipientId)),
      db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(senderId)),
    ]);
    if (!me || !from) return false;
    if ((await blockedSet(me.id)).has(Number(from.id))) return false;
    return Boolean(canConnect(me, from));
  },
});
push.install({ app, auth });

function broadcastToUser(userId, payload) {
  const set = sockets.get(Number(userId));
  let online = false;
  if (set) {
    const raw = JSON.stringify(payload);
    for (const ws of set) {
      if (ws.readyState === 1) {
        ws.send(raw);
        // The app reports when it is on screen; only then skip the push.
        if (ws.appVisible === true) online = true;
      }
    }
  }
  // Find My Crew "I'm lost" only carries push:true when FIND_MY_CREW_V2 is on.
  const crewLost = payload && payload.type === "show-crew" && payload.kind === "lost" && payload.push === true;
  if (payload && (payload.type === "message" || payload.type === "crew-message" || payload.type === "match" || payload.type === "like" || payload.type === "friend-request" || payload.type === "safety" || crewLost)) {
    push.notify(userId, payload, { online }).catch(() => {});
  }
}

installObjectStoreRoutes({ app, auth });
installStories({
  app,
  messageSelfieGate: blockIfSelfieRequiredToMessage,
  createReport: (args) => moderation.createReport(args),
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser,
  uploadDir,
});
installSocialExtras({
  app,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser: (...args) => broadcastToUser(...args),
  extraNotifications: async (meId) => [
    ...(await showCrew.crewNotifications(db, meId, { blockedSet })),
    ...(await friendRequests.notifications(meId, { blockedSet })),
  ],
});
// Friend requests ("Add friend" on the Invite screen and profiles). See src/friend-requests.js.
const friendRequests = installFriendRequests({
  app,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser: (...args) => broadcastToUser(...args),
  blockIfSelfieRequired,
});
// Add a friend at a show: Scan to add (personal QR) and Here now. See src/show-friends.js.
const showFriends = installShowFriends({
  app,
  getDb: () => db,
  auth,
  blockedSet,
  friendRequests,
  blockIfSelfieRequired,
});
// Find My Crew (per-show crews). See src/show-crew.js for the reusable API.
showCrew.installShowCrew({
  app,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser: (...args) => broadcastToUser(...args),
});

installChat({
  app,
  createReport: (args) => moderation.createReport(args),
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  pairIds,
  broadcastToUser,
  sharedShows,
  getDemoChat: () => demoChat,
  // Existing new-account gate, plus SELFIE_BEFORE_MESSAGING (off by default) for everyone else.
  selfieGate: blockIfSelfieRequiredToMessage,
});

installShowInvites({
  app,
  messageSelfieGate: blockIfSelfieRequiredToMessage,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser,
  getUserFromReq,
});

installVerification({
  app,
  getDb: () => db,
  auth,
  upload,
  deleteAccount: deleteAccountData,
  cancelBilling: cancelBillingBeforeDelete,
  recordBan: (args) => fraudCases.recordBan(args),
});

moderationLib.installModeration({
  app,
  auth,
  getDb: () => db,
  isAdminUser,
  moderation,
  ageCheck,
  deleteSessions: (userId) => db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(userId),
  fraudCases,
});

fraudCasesLib.installFraudCases({
  app,
  auth,
  getDb: () => db,
  isAdminUser,
  isFraudResponder,
  fraudCases,
  moderation,
});

evidenceLib.installEvidence({ app, auth, isAdminUser, evidence });

takedownLib.installTakedown({
  app,
  auth,
  getDb: () => db,
  getUserFromReq,
  isAdminUser,
  takedown,
  upload,
});

referrals.installReferrals({
  app,
  getDb: () => db,
  auth,
});

sets.installSets({
  app,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  visibleInMode,
  resolveMode,
});


installGroups({
  app,
  messageSelfieGate: blockIfSelfieRequiredToMessage,
  createReport: (args) => moderation.createReport(args),
  getDb: () => db,
  auth,
  upload,
  publicUser,
  blockedSet,
  broadcastToUser: (userId, payload) => broadcastToUser(userId, payload),
});

require("./blocked-contacts").installBlockedContacts({ app, getDb: () => db, auth });

installSafety({
  app,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser: (userId, payload) => broadcastToUser(userId, payload),
});

installTrades({
  app,
  getDb: () => db,
  auth,
  publicUser,
  blockedSet,
  broadcastToUser: (userId, payload) => broadcastToUser(userId, payload),
});

inviteOnly.install({
  app, getDb: () => db, auth, isAdminUser,
  publicBase: (req) => mailer.publicBase(req),
  closeSockets: (userId) => { const set = sockets.get(Number(userId)); if (set) for (const w of set) { try { w.close(4005, "invite_only"); } catch (_) {} } },
});

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "kandi" }));
// Cheap DB ping for diagnosis. Liveness stays on /api/health so Render (or a
// keep-awake ping) is not blocked if Postgres is slow.
app.get("/api/health/deep", async (_req, res) => {
  const dbStatus = await pingDb(db, Number(process.env.HEALTH_DB_TIMEOUT_MS || 3000));
  const body = { ok: Boolean(dbStatus && dbStatus.ok), name: "kandi", db: dbStatus };
  res.status(body.ok ? 200 : 503).json(body);
});
// RFC 9116 security contact (Dec 10 2026). Expires must be under a year out; renew it before then.
const SECURITY_TXT = [
  "Contact: mailto:legal@raveheart.app",
  "Expires: 2027-12-01T00:00:00.000Z",
  "Preferred-Languages: en",
  "Canonical: https://raveheart.app/.well-known/security.txt",
  "Policy: https://raveheart.app/security",
  "",
].join("\n");
// Apple App Site Association for Universal Links (Priority 1 launch gap, Dec 2026).
// Public, no redirect, application/json. Team ID Z3LM44D8Z7, bundle com.marshandbarb.kandi.
const APPLE_TEAM_ID = String(process.env.APPLE_TEAM_ID || "Z3LM44D8Z7").trim();
const IOS_BUNDLE_ID = "com.marshandbarb.kandi";
const AASA = {
  applinks: {
    details: [
      {
        appIDs: [APPLE_TEAM_ID + "." + IOS_BUNDLE_ID],
        components: [
          { "/": "/", "?": { u: "*" }, comment: "Shared profile link /?u=" },
          { "/": "/", "?": { post: "*" }, comment: "Shared post link /?post=" },
          { "/": "/?u=*", comment: "Shared profile link (path form)" },
          { "/": "/?post=*", comment: "Shared post link (path form)" },
          { "/": "/join" },
          { "/": "/join/*" },
          { "/": "/invite" },
          { "/": "/invite/*" },
        ],
      },
    ],
  },
};
app.get(["/.well-known/apple-app-site-association", "/apple-app-site-association"], (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(200).type("application/json").send(JSON.stringify(AASA));
});
// Bare /join and /invite shared links open the app shell (codes live at /join/CODE and /invite/CODE).
app.get(["/join", "/join/", "/invite", "/invite/"], (req, res) => sendIndex(req, res));

app.get(["/.well-known/security.txt", "/security.txt"], (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.type("text/plain").send(SECURITY_TXT);
});
app.get("/healthz", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.type("text").send("ok");
});

app.get(["/verify-email", "/verify-email.html"], (_req, res) => {
  noStore(res);
  res.sendFile(path.join(root, "public", "verify-email.html"));
});
app.get(["/reset-password", "/reset-password.html"], (_req, res) => {
  noStore(res);
  res.sendFile(path.join(root, "public", "reset-password.html"));
});

app.get(["/offline", "/offline.html"], (_req, res) => {
  noStore(res);
  res.sendFile(path.join(root, "public", "offline.html"));
});

// SPA deep links the client router reads from location.pathname (public/app.js, trades.js). Everything
// else that no route or static file matched gets a real 404 page (Dec 10 2026), not the app shell.
const SPA_DEEP_LINK = /^\/(?:(?:join|s|u|invite|claim|t)\/[^/]+|admin\/(?:verify|invites|lineups|reports|access))\/?$/;
let notFoundHtmlCache = null;
function isSpaPath(p) { return SPA_DEEP_LINK.test(String(p || "")); }
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/uploads") || req.path.startsWith("/ws")) return next();
  if (isSpaPath(req.path)) return sendIndex(req, res);
  if (!notFoundHtmlCache) notFoundHtmlCache = fs.readFileSync(path.join(root, "public", "not-found.html"), "utf8");
  noStore(res);
  res.status(404).type("html").send(notFoundHtmlCache);
});

app.use((err, req, res, _next) => {
  console.error(req.method, req.path, err);
  telemetry.reportExpressError(sentry, err, req);
  if (res.headersSent) return;
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status >= 500 ? "Something went wrong on our side. Try again." : (err.message || "Request failed") });
});
process.on("unhandledRejection", (err) => console.error("unhandledRejection", err));

const server = http.createServer(app);
// Typing indicator: only between two people who are matched right now and not blocked.
const typingLastSent = new Map();
async function relayTyping(user, m, stop) {
  const toId = Number(m.toUserId != null ? m.toUserId : m.to);
  if (!Number.isInteger(toId) || toId < 1 || toId === Number(user.id)) return;
  const key = user.id + ":" + toId + (stop ? ":stop" : "");
  const now = Date.now();
  if (!stop && now - (typingLastSent.get(key) || 0) < 800) return;
  typingLastSent.set(key, now);
  if (typingLastSent.size > 5000) typingLastSent.clear();
  const [a, b] = pairIds(user.id, toId);
  const match = await db.prepare(`SELECT id FROM matches WHERE a_id=? AND b_id=?`).get(a, b);
  if (!match) return;
  if ((await blockedSet(user.id)).has(toId)) return;
  broadcastToUser(toId, { type: stop ? "typing-stop" : "typing", userId: Number(user.id), matchId: Number(match.id) });
}

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws, req) => {
  Promise.resolve().then(async () => {
    const user = await getUserFromReq(req);
    if (!user) {
      ws.close(4001, "auth");
      return;
    }
    if (inviteOnly.isOn() && !inviteOnly.isApproved(user)) {
      ws.close(4005, "invite_only");
      return;
    }
    if (mailer.isLocked(user)) {
      ws.close(4003, "email_unverified");
      return;
    }
    if (!sockets.has(user.id)) sockets.set(user.id, new Set());
    sockets.get(user.id).add(ws);
    ws.send(JSON.stringify({ type: "hello", userId: user.id }));
    ws.on("message", (data) => {
      try {
        const m = JSON.parse(String(data).slice(0, 200));
        if (m && m.type === "visibility") ws.appVisible = m.visible === true;
        // Priority 2: typing indicator, relayed only to a current 1:1 match.
        if (m && m.type === "typing") relayTyping(user, m).catch(() => {});
        if (m && m.type === "typing-stop") relayTyping(user, m, true).catch(() => {});
      } catch (_) { /* ignore */ }
    });
    const ping = setInterval(() => {
      if (ws.readyState === 1) ws.ping();
      else clearInterval(ping);
    }, 30000);
    ws.on("close", () => {
      clearInterval(ping);
      const set = sockets.get(user.id);
      if (set) {
        set.delete(ws);
        if (!set.size) sockets.delete(user.id);
      }
    });
  }).catch((err) => {
    console.error(err);
    try { ws.close(1011, "error"); } catch (_) {}
  });
});

async function boot() {
  db = await open();
  if (process.env.SEED_ON_BOOT !== "0") {
    const row = await db.prepare(`SELECT COUNT(*) AS c FROM users`).get();
    const { seed, seedSocial, seedStories } = require("./seed");
    if (!row || Number(row.c) === 0) {
      await seed(db);
      console.log("Seeded demo data on boot (empty database).");
    } else {
      try {
        await seedSocial(db);
        console.log("Ensured social seed (follows/posts) on boot.");
      } catch (err) {
        console.error("Social seed on boot failed:", err.message || err);
      }
      try {
        await seedDemoMeetups(db);
      } catch (err) {
        console.error("Demo meetup seed on boot failed:", err.message || err);
      }
      try {
        await seedStories(db);
        console.log("Ensured demo stories on boot.");
      } catch (err) {
        console.error("Story seed on boot failed:", err.message || err);
      }
      try {
        const { ensureDemoGenres } = require("./seed");
        const n = await ensureDemoGenres(db);
        if (n) console.log("Updated genre badges on " + n + " demo profiles.");
      } catch (err) {
        console.error("Demo genre seed on boot failed:", err.message || err);
      }
    }
  }
  try {
    const n = await require("./seed").ensureDemoMeetIntent(db);
    if (n) console.log("Set looking-for (friends/dating/both) on " + n + " demo profiles.");
  } catch (err) {
    console.error("Demo meet intent seed failed:", err.message || err);
  }
  try {
    const n = await require("./seed").ensureDemoDetails(db);
    if (n) console.log("Updated gender preferences on " + n + " demo profiles.");
  } catch (err) {
    console.error("Demo details seed failed:", err.message || err);
  }
  try {
    const n = await backfillMatchKinds(db);
    if (n) console.log("Labeled " + n + " existing match(es) as friend or date.");
  } catch (err) {
    console.error("match kind backfill failed:", err.message || err);
  }
  try {
    const n = await require("./seed").ensureDemoSongs(db);
    if (n) console.log("Updated demo songs (" + n + " changes).");
  } catch (err) {
    console.error("Demo song seed failed:", err.message || err);
  }
  try {
    const seededSets = await sets.seedDemoSets(db);
    if (seededSets && seededSets.skipped) {
      console.log("Skipped demo show seed (" + seededSets.skipped + ").");
    }
  } catch (err) {
    console.error("Demo set-time seed failed:", err.message || err);
  }
  Object.assign(engagement, createEngagement(() => db));
  demoChat = createDemoChat({ getDb: () => db, publicUser, broadcastToUser });
  startDisappearSweeper(() => db, broadcastToUser);
  try {
    await engagement.refreshNow();
    console.log("Engagement scores refreshed.");
  } catch (err) {
    console.error("Engagement refresh on boot failed:", err.message || err);
  }
  engagement.startPeriodicRefresh();
  try {
    const moved = await founding.migrateOffer(db);
    if (moved && !moved.skipped) {
      console.log("Founding offer v2: reset free-until to signup + 3 months for " + moved.updated.length + " founders.");
    }
    const filled = await founding.backfillFounders(db);
    if (filled) {
      const paid = (filled.leftPaid || []).map((u) => u.username || ("id:" + u.id)).join(", ");
      console.log(
        "Founding backfill granted " + filled.granted + " members (" + filled.claimed + "/" + filled.cap +
        ", already " + (filled.already || 0) + ")." +
        (paid ? " Left paid Stripe subscribers alone (no refund): " + paid + "." : "")
      );
    }
  } catch (err) {
    console.error("Founding backfill failed:", err && err.message);
  }
  try { ticketRefresh.start({ getDb: () => db }); } catch (err) { console.error("ticket refresh failed to start:", err && err.message); }
  try { takedown.start(); } catch (err) { console.error("takedown jobs failed to start:", err && err.message); }
  try { evidence.start(); } catch (err) { console.error("evidence hold jobs failed to start:", err && err.message); }
  try { complianceJobs.start({ getDb: () => db, moderation, fraudCases }); } catch (err) { console.error("compliance jobs failed to start:", err && err.message); }
  try { selfieRetention.start({ getDb: () => db }); } catch (err) { console.error("selfie retention failed to start:", err && err.message); }
  try { await mediaScan.migrateMediaScan(db); } catch (err) { console.error("media-scan migrate failed:", err && err.message); }
  try {
    const bf = await banBlocklist.backfill(db);
    if (bf && bf.users) console.log("ban blocklist: " + bf.users + " banned account(s) checked.");
  } catch (err) { console.error("ban blocklist backfill failed:", err && err.message); }
  try { await abuseFilter.migrateAbuse(db); } catch (err) { console.error("abuse-filter migrate failed:", err && err.message); }
  try { await require("./safety-nudge").migrateNudge(db); } catch (err) { console.error("migrateNudge failed:", err && err.message); }
  try { screeningNotice.logBoot(); } catch (_) {}
  server.listen(PORT, HOST, () => {
    console.log(`Raveheart v1 listening on http://${HOST}:${PORT}`);
    try { const ps = push.status(); console.log(`[push] status enabled=${ps.enabled} ios=${ps.ios} android=${ps.android} web=${ps.web} active=${ps.active}`); } catch (_) {}
    if (objectStore.enabled()) {
      console.log("object-store: enabled (uploads go to the configured bucket)");
      objectStore.applyBucketCorsOnce();
      objectStore.ensureDefaultEncryptionOnce();
    }
    startPhotoBackfill(db);
  });
}

boot().catch((err) => {
  console.error("Failed to start Raveheart:", err);
  process.exit(1);
});
