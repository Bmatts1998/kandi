"use strict";

// One place for Raveheart's public contact details used in emails and notices.
// CONTACT_EMAIL: safety reports, cancellations, refunds, and legal notices.
// MAILING_ADDRESS: the CAN-SPAM postal address for any commercial (marketing) email.
//   Boston confirmed on Dec 7, 2026 (10:11 PM MT) the LLC address below.
//   Marketing email still stays off until MARKETING_EMAIL=on is set.

const CONTACT_EMAIL = "raveheart.app@gmail.com";
// SAFETY_EMAIL: safety reports and "If you think this is a mistake" appeal lines (Boston approved
// Dec 10 2026). A Porkbun forward into the same inbox as CONTACT_EMAIL. Not affected by KANDI_CONTACT_EMAIL.
const SAFETY_EMAIL = "safety@raveheart.app";
const MAILING_ADDRESS = "Raveheart LLC, 227 N 250 E, Salem, UT 84653";
const MAILING_ADDRESS_PLACEHOLDER = "[PLACEHOLDER: Raveheart LLC mailing address, not yet confirmed]";

function contactEmail(env = process.env) {
  const v = String(env.KANDI_CONTACT_EMAIL || "").trim();
  return v || CONTACT_EMAIL;
}

function mailingAddress(env = process.env) {
  const v = String(env.KANDI_MAILING_ADDRESS || "").trim();
  return v || MAILING_ADDRESS;
}

function mailingAddressConfirmed(env = process.env) {
  return mailingAddress(env) !== MAILING_ADDRESS_PLACEHOLDER;
}

module.exports = { CONTACT_EMAIL, SAFETY_EMAIL, MAILING_ADDRESS, MAILING_ADDRESS_PLACEHOLDER, contactEmail, mailingAddress, mailingAddressConfirmed };
