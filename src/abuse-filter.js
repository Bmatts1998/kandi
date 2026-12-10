"use strict";

// Harassment word list (Boston, Dec 9 2026). Runs only on our own servers: no
// outside text API. Uses the content-filter normalizer (leetspeak, punctuation).
//
//   - Chat, crew chat, comments and story replies: a likely abusive message gets a
//     soft "Are you sure?" prompt (409 {code:"are_you_sure"}) unless the sender
//     confirms (confirm=1). Nothing is blocked. A confirmed message is stored with
//     abuse_flag=1 so the recipient sees "Does this bother you?".
//   - Usernames, display names and bios: slurs are hard-blocked.
//
// Three groups: slurs, threats (including "kys") and sexual harassment phrases.
// Ordinary profanity and rave banter ("killed it", "I'm dead", "fuck yeah",
// "this set slaps") are deliberately NOT on the list.

const { normalize } = require("./content-filter");

const SLURS = [
  /\bn+i+g{2,}(?:e+r+|a+h?|u+h+|let)[sz]?\b/,
  /\bf+a+g+(?:o+t+|g+o+t+|g+i+t+|s)?s?\b/,
  /\btr+a+n+(?:y|ie)s?\b/,
  /\bshemales?\b/,
  /\bretards?\b/,
  /\bretarded\b/,
  /\bkikes?\b/,
  /\bspics?\b/,
  /\bwetbacks?\b/,
  /\bchinks?\b/,
  /\bgooks?\b/,
  /\bbeaners?\b/,
  /\bragheads?\b/,
  /\btowelheads?\b/,
  /\bsand\s*n+i+g{2,}(?:e+r+|a+)s?\b/,
  /\bjungle\s*bunn(?:y|ies)\b/,
  /\bporch\s*monkeys?\b/,
];

const THREATS = [
  /\bkys\b/,
  /\bk\s+y\s+s\b/,
  /\bkill\s+(?:your\s*self|urself|yo\s*self|yourselves)\b/,
  /\bgo\s+(?:kill|hang|shoot)\s+(?:your\s*self|urself)\b/,
  /\b(?:i\s*(?:will|ll|m\s+going\s+to|m\s+gonna|am\s+going\s+to|am\s+gonna)|ima|imma|gonna)\s+(?:kill|murder|stab|shoot|strangle|choke|rape|hurt|beat)\s+(?:you|u|ya|yall)\b/,
  /\bi\s*(?:will|ll)\s+find\s+(?:you|u)\b/,
  /\bi\s+know\s+where\s+(?:you|u)\s+live\b/,
  /\b(?:hope|wish)\s+(?:you|u)\s+(?:die|get\s+raped|get\s+killed|od|overdose)\b/,
  /\b(?:you|u)\s+(?:should|deserve\s+to)\s+(?:die|be\s+raped|get\s+raped)\b/,
  /\bgo\s+die\b/,
  /\b(?:rape|raping)\s+(?:you|u|ya)\b/,
  /\byou\s*(?:re|r|are)\s+(?:getting|gonna\s+get)\s+raped\b/,
];

const SEXUAL_HARASSMENT = [
  /\bsend\s+(?:me\s+)?(?:nudes|noods|nude\s+pics?|tit\s+pics?|pussy\s+pics?|nudez)\b/,
  /\bshow\s+(?:me\s+)?(?:your|ur|them)\s+(?:tits|titties|boobs|pussy|dick|cock|ass)\b/,
  /\bsuck\s+my\s+(?:dick|cock|d)\b/,
  /\bsit\s+on\s+my\s+(?:face|dick|cock)\b/,
  /\bi\s*(?:want|wanna|need)\s+to\s+(?:fuck|bang|smash)\s+(?:you|u)\b/,
  /\bi\s*(?:wanna|want\s+to|ll|will|m\s+gonna|m\s+going\s+to)\s+(?:fuck|bang|smash)\s+(?:you|u)\b/,
  /\bspread\s+(?:your|ur|em|them)\s+legs\b/,
  /\bwhat\s+(?:are|r)\s+(?:your|ur)\s+(?:tits|boobs|bra\s+size)\b/,
  /\bdick\s+pics?\b/,
  /\b(?:you|u|ur|youre|your|ure)\s+(?:a\s+|such\s+a\s+|fucking\s+|dirty\s+|little\s+|stupid\s+)*(?:slut|whore)s?\b/,
];

function variants(text) {
  const n = normalize(text);
  if (!n) return [];
  // A second pass with apostrophes removed so "you're"/"i'll" read as "youre"/"ill".
  const noApos = normalize(String(text || "").replace(/['’`]/g, ""));
  return noApos && noApos !== n ? [n, noApos] : [n];
}

function matchAny(list, forms) {
  for (const f of forms) for (const re of list) if (re.test(f)) return true;
  return false;
}

// Returns { flag, categories } for a message.
function checkAbuse(text) {
  const forms = variants(text);
  const categories = [];
  if (!forms.length) return { flag: false, categories };
  if (matchAny(SLURS, forms)) categories.push("slur");
  if (matchAny(THREATS, forms)) categories.push("threat");
  if (matchAny(SEXUAL_HARASSMENT, forms)) categories.push("sexual_harassment");
  return { flag: categories.length > 0, categories };
}

// Stronger slurs that are also caught inside a run-together word ("xniggerx", "cool_faggot").
const SLUR_SUBSTRINGS = /(nigg|faggot|fagget|faggit|tranny|trannie|retard|wetback|shemale|towelhead|raghead)/;

function hasSlur(text) {
  const raw = String(text || "");
  // Usernames use underscores; read them as spaces too.
  if (matchAny(SLURS, variants(raw)) || matchAny(SLURS, variants(raw.replace(/_/g, " ")))) return true;
  const squashed = normalize(raw.replace(/_/g, " ")).replace(/\s+/g, "");
  return SLUR_SUBSTRINGS.test(squashed);
}

const ARE_YOU_SURE_CODE = "are_you_sure";
const ARE_YOU_SURE_MESSAGE = "Are you sure? This message may come across as hurtful or threatening. You can edit it, or send it anyway.";
const USERNAME_SLUR_MESSAGE = "That username isn't allowed on Raveheart. Please pick another one.";
const NAME_SLUR_MESSAGE = "That name isn't allowed on Raveheart. Slurs can't be used in names.";
const BIO_SLUR_MESSAGE = "Your profile can't include slurs. Please edit it and try again.";

function isConfirmed(body) {
  const v = body && body.confirm;
  return v === true || v === 1 || v === "1" || v === "true";
}

// Express helper: returns true (and answers 409) when the sender must confirm first.
function needsConfirm(req, res, text) {
  const check = checkAbuse(text);
  if (!check.flag) return { stop: false, flag: false };
  if (isConfirmed(req.body)) return { stop: false, flag: true };
  res.status(409).json({ error: ARE_YOU_SURE_MESSAGE, code: ARE_YOU_SURE_CODE, categories: check.categories });
  return { stop: true, flag: true };
}

function isPg(db) { return db && db.driver === "postgres"; }

async function migrateAbuse(db) {
  if (!db) return;
  for (const table of ["messages", "crew_messages"]) {
    try {
      if (isPg(db)) await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS abuse_flag INTEGER DEFAULT 0`);
      else await db.exec(`ALTER TABLE ${table} ADD COLUMN abuse_flag INTEGER DEFAULT 0`);
    } catch (_) { /* exists */ }
  }
}

module.exports = {
  SLURS, THREATS, SEXUAL_HARASSMENT,
  checkAbuse, hasSlur, isConfirmed, needsConfirm, migrateAbuse,
  ARE_YOU_SURE_CODE, ARE_YOU_SURE_MESSAGE, USERNAME_SLUR_MESSAGE, NAME_SLUR_MESSAGE, BIO_SLUR_MESSAGE,
};
