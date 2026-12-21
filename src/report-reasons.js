"use strict";
// Priority 2 (Dec 20 2026): one canonical report-reason list shared by the profile, photo,
// message, post and misconduct report surfaces. public/app.js mirrors this list
// (REPORT_REASONS); tests/launch-p2.test.js checks the two stay identical.
const REPORT_REASONS = [
  "Human trafficking / exploitation",
  "Sexual or dating violence",
  "Nudity or sexual content",
  "Someone may be in danger or hurting themselves",
  "Under 18",
  "Harassment or threats",
  "Hate speech or discrimination",
  "Scam or asking for money",
  "Spam or selling",
  "Fake or impersonation",
  "Inappropriate content",
  "Behavior at or after a meetup",
  "Feels unsafe",
  "Something else",
];
// Older labels kept so reports from cached/older app builds are stored under the canonical label.
const LEGACY_ALIASES = {
  "spam": "Spam or selling",
  "harassment": "Harassment or threats",
  "inappropriate": "Inappropriate content",
  "inappropriate messages": "Inappropriate content",
  "impersonation": "Fake or impersonation",
  "fake or misleading": "Fake or impersonation",
  "not them / fake": "Fake or impersonation",
  "violence or hate": "Hate speech or discrimination",
};
function canonicalReason(reason) {
  const raw = String(reason == null ? "" : reason).trim();
  if (!raw) return "Something else";
  const hit = REPORT_REASONS.find((r) => r.toLowerCase() === raw.toLowerCase());
  if (hit) return hit;
  return LEGACY_ALIASES[raw.toLowerCase()] || raw.slice(0, 200);
}
module.exports = { REPORT_REASONS, LEGACY_ALIASES, canonicalReason };
