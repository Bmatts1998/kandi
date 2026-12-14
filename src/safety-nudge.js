"use strict";

// In-chat safety nudges (CHAT_SAFETY_NUDGES, off by default). When a one-on-one message, story reply or crew
// chat message mentions a money request or moving the chat off Raveheart, the people who RECEIVE it see a short
// safety tip with Report. Nothing is blocked, the sender isn't told, no outside vendor: these rules run here.
// Only a short label ("money" or "off_app") is stored on the message (messages.nudge_kind, crew_messages.nudge_kind).

function enabled(env) {
  const e = env || process.env;
  return ["1", "true", "on", "yes"].includes(String(e.CHAT_SAFETY_NUDGES == null ? "" : e.CHAT_SAFETY_NUDGES).trim().toLowerCase());
}

// Unicode NFKC, lowercase, zero-width characters removed. (Not content-filter.normalize: it turns "$" into "o".)
function fold(text) {
  return String(text == null ? "" : text).normalize("NFKC").toLowerCase().replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, "");
}

const MONEY = [
  /\b(venmo|cash ?app|cashapp|zelle|paypal|apple cash|western union|moneygram)\b/,
  /(^|[^a-z0-9$])\$[a-z][a-z0-9_]{2,19}\b/, // cashtag
  /\b(bitcoin|btc|usdt|crypto|coinbase|binance|wallet address)\b/,
  /\bgift ?cards?\b/,
  /\b(itunes|apple|steam|google play|vanilla) cards?\b/,
  /\bwire (me|transfer|money|funds|it)\b/,
  /\b(bank transfer|routing number|account number)\b/,
  /\b(send|give|lend|loan|spot|front|cash|pay) me (\$?\d|some\b|a few\b|money\b|cash\b|funds\b|rent\b|bucks\b)/,
  /\b(can|could|would|will) you (send|lend|loan|spot|front|give) (me )?(\$?\d|some\b|money\b|cash\b)/,
  /\bi (need|want) (\$\d|some money\b|money\b|cash\b)/,
  /\bsend me \$/,
];

const OFF_APP = [
  /(^|[^\d$])(\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/, // US phone number
  /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/, // email address
  /\b(my|ur|your) (number|digits|cell|phone)\s*(is\b|:)/,
  /\b(what'?s|whats|gimme|give me|send me|drop) (me )?(your|ur) (number|digits|cell|phone)\b/,
  /\b(text|call|facetime) me\b/,
  /\b(on|my|add me on|hmu on|find me on|follow me on|text me on|message me on|dm me on) (whats ?app|telegram|snap(chat)?|kik|wechat|discord|insta(gram)?|ig|signal|messenger)\b/,
  /\b(whats ?app|telegram|snapchat|kik|wechat|discord)\b/,
  /(^|\s)@[a-z0-9._]{3,30}/, // bare @handle
  /((^|[^a-z0-9])(wa\.me|t\.me|ig\.me)\/|snapchat\.com\/add|instagram\.com\/)/,
];

// "money" | "off_app" | null. Pure, no I/O. Money wins when both match.
function classify(text) {
  const t = fold(text);
  if (!t.trim()) return null;
  if (MONEY.some((re) => re.test(t))) return "money";
  if (OFF_APP.some((re) => re.test(t))) return "off_app";
  return null;
}

// Classify only when the flag is on; one log line per hit (no ids, no text).
function label(text, env) {
  if (!enabled(env)) return null;
  const kind = classify(text);
  if (kind) console.log("[chat-nudge] " + kind);
  return kind;
}

function isPg(db) { return db && db.driver === "postgres"; }

// Additive only: a nullable TEXT column on messages and crew_messages. Safe to run on every start.
async function migrateNudge(db) {
  if (!db) return;
  for (const table of ["messages", "crew_messages"]) {
    try {
      if (isPg(db)) await db.exec("ALTER TABLE " + table + " ADD COLUMN IF NOT EXISTS nudge_kind TEXT");
      else await db.exec("ALTER TABLE " + table + " ADD COLUMN nudge_kind TEXT");
    } catch (_) { /* exists */ }
  }
}

module.exports = { enabled, classify, label, fold, migrateNudge };
