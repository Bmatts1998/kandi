"use strict";

// Message a banned member sees on the "Account removed" screen (login and any API call).
// Boston approved, Dec 8 2026: show the ban's real stored reason when it isn't a rules or fraud
// violation, e.g. user 85 was banned with "Outside Utah: Raveheart is Utah-only for now." but saw
// the community-rules line.
//
// users.ban_reason is also where the admin's note from the moderation queue is stored
// (src/moderation.js: note || report.reason), so it can hold internal admin notes. To avoid
// exposing those, only known member-facing reasons are shown, mapped to approved text.
// Anything else (rules bans, fraud bans, unknown or empty reasons) keeps the existing wording.

const BANNED_CONTACT = " If you think this is a mistake, email " + require("./contact").SAFETY_EMAIL + ".";
const BANNED_ERROR = "This account was removed for breaking the Raveheart community rules." + BANNED_CONTACT;

// Out-of-region / non-member removal (Boston approved, Dec 17 2026): not a misconduct ban, so it
// never shows the community-rules wording (BANNED_ERROR).
const OUT_OF_REGION_REMOVED = "Your Raveheart profile was removed because the app is currently limited to invited Utah members for private testing. This isn't because of anything you did. Questions? Email raveheart.app@gmail.com.";

// Known non-rules ban reasons. `match` tests the stored ban_reason; `text` is what the member sees.
const KNOWN_REASONS = [
  // Optional internal label "Outside Utah:" followed by the Utah-only sentence.
  { match: /^(outside utah\s*:\s*)?raveheart is utah-only for now\.?$/i, text: OUT_OF_REGION_REMOVED },
];

function knownMemberReason(user) {
  if (!user) return "";
  if (Number(user.ban_fraud) === 1) return "";
  const raw = String(user.ban_reason || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const hit = KNOWN_REASONS.find((k) => k.match.test(raw));
  return hit ? hit.text : "";
}

// takedownSuspendedError: the neutral takedown-suspension message (never says who reported).
function bannedError(user, { takedownSuspendedError } = {}) {
  if (user && user.takedown_suspended_id && takedownSuspendedError) return takedownSuspendedError;
  const known = knownMemberReason(user);
  // Known non-rules reasons carry their own contact line (or none), so BANNED_CONTACT is not appended.
  return known || BANNED_ERROR;
}

module.exports = { OUT_OF_REGION_REMOVED, BANNED_ERROR, BANNED_CONTACT, bannedError, knownMemberReason };
