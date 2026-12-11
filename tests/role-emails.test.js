"use strict";
// Role addresses (Boston approved Dec 10 2026, 9:26 PM MT): safety@, legal@ and copyright@ forward into
// raveheart.app@gmail.com. This test pins which address each in-app line and site page shows.
//   safety@  : in-app age-check review, safety center "or email", Report misconduct "Or email", report error,
//              fraud-ban (safety) notice help line; /safety, /report-image, /acceptable-use reporting; Terms
//              reporting, appeals and "Questions or safety reports".
//   legal@   : /law-enforcement requests and member report line; Privacy questions and correction/copy requests;
//              Terms dispute resolution and arbitration opt-out.
//   copyright@: /copyright designated agent (with the note that the Copyright Office record lists the Gmail).
//   Gmail    : support, billing, refunds, cancellations, deletion, blocked-delete, CONTACT_EMAIL, outgoing mail.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const GMAIL = "raveheart.app@gmail.com";
const count = (s, needle) => s.split(needle).length - 1;

describe("role addresses: in-app (released from held 9115e06, limited to the approved lines)", () => {
  const app = read("public/app.js");
  test("safety@ on the five approved in-app lines", () => {
    assert.ok(app.includes('const SAFETY_EMAIL = "safety@raveheart.app";'));
    assert.ok(app.includes('mailto:safety@raveheart.app?subject=Age%20check%20review%20%40${encodeURIComponent(me.username || "")}" style="color:var(--muted)">safety@raveheart.app</a>'));
    assert.ok(app.includes('"Can\'t find them anymore? You → Settings → Report misconduct, or email safety@raveheart.app. We review every report within 24 hours."'));
    assert.ok(app.includes('Or email <a href="mailto:safety@raveheart.app?subject=Report%20misconduct">safety@raveheart.app</a>.'));
    assert.ok(app.includes(`"Couldn't send that. Try again or email safety@raveheart.app."`));
    assert.ok(app.includes('"If you sent this member money or information, or have questions, contact us at " + SAFETY_EMAIL + " and consider'));
  });
  test("CONTACT_EMAIL, blocked-delete and deletion lines stay on the Gmail", () => {
    assert.ok(app.includes(`const CONTACT_EMAIL = "${GMAIL}";`));
    assert.equal(require("../src/contact").CONTACT_EMAIL, GMAIL);
    assert.ok(app.includes(`data-testid="delete-blocked-note"`));
    assert.ok(app.includes(`mailto:${GMAIL}?subject=Delete%20my%20account" style="color:var(--muted)">${GMAIL}</a> to request deletion.`));
    assert.ok(read("src/server.js").includes(`Email ${GMAIL} to request deletion.`));
  });
  test("fraud-ban notice help line (in-app payload and email) uses safety@", () => {
    const mod = read("src/moderation.js");
    assert.ok(mod.includes('const SAFETY_NOTICE_EMAIL = "safety@raveheart.app";'));
    assert.equal(count(mod, "contactEmail: SAFETY_NOTICE_EMAIL"), 3);
    const text = require("../src/moderation").fraudNoticeText({ id: 5, username: "someone" }, "https://raveheart.app", { contactEmail: "safety@raveheart.app" }).text;
    assert.ok(text.includes("contact us at safety@raveheart.app and consider reporting it to the FTC"));
  });
});
