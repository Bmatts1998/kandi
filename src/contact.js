"use strict";

// One place for Raveheart's public contact details used in emails and notices.
// CONTACT_EMAIL: safety reports, cancellations, refunds, and legal notices.
// MAILING_ADDRESS: the CAN-SPAM postal address for any commercial (marketing) email.
//   It is a placeholder until Boston confirms which address to use (LLC street
//   address, USPS PO box, or registered CMRA). While it is a placeholder,
//   marketingEmailAllowed() is false and only transactional email may be sent.

const CONTACT_EMAIL = "raveheart.app@gmail.com";
const MAILING_ADDRESS_PLACEHOLDER = "[PLACEHOLDER: Raveheart LLC mailing address, not yet confirmed]";

function contactEmail(env = process.env) {
  const v = String(env.KANDI_CONTACT_EMAIL || "").trim();
  return v || CONTACT_EMAIL;
}

function mailingAddress(env = process.env) {
  const v = String(env.KANDI_MAILING_ADDRESS || "").trim();
  return v || MAILING_ADDRESS_PLACEHOLDER;
}

function mailingAddressConfirmed(env = process.env) {
  return mailingAddress(env) !== MAILING_ADDRESS_PLACEHOLDER;
}

module.exports = { CONTACT_EMAIL, MAILING_ADDRESS_PLACEHOLDER, contactEmail, mailingAddress, mailingAddressConfirmed };
