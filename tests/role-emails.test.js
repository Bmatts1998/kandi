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
    assert.ok(mod.includes("const SAFETY_NOTICE_EMAIL = contact.SAFETY_EMAIL;"));
    assert.equal(count(mod, "contactEmail: SAFETY_NOTICE_EMAIL"), 3);
    const text = require("../src/moderation").fraudNoticeText({ id: 5, username: "someone" }, "https://raveheart.app", { contactEmail: "safety@raveheart.app" }).text;
    assert.ok(text.includes("contact us at safety@raveheart.app and consider reporting it to the FTC"));
  });
});

describe("role addresses: site pages", () => {
  const page = (f) => read("public/" + f);
  test("/safety, /report-image and /acceptable-use reporting go to safety@ (subjects kept)", () => {
    const safety = page("safety.html");
    assert.ok(safety.includes('<a href="mailto:safety@raveheart.app?subject=Report%20misconduct">safety@raveheart.app</a>'));
    assert.ok(!safety.includes(GMAIL));
    const ri = page("report-image.html");
    assert.ok(ri.includes('<a href="mailto:safety@raveheart.app?subject=Intimate%20image%20removal%20request">safety@raveheart.app</a>'));
    assert.ok(!ri.includes(GMAIL));
    const aup = page("acceptable-use.html");
    assert.ok(aup.includes('Report misconduct, or email <a href="mailto:safety@raveheart.app">safety@raveheart.app</a>.'));
    assert.ok(!aup.includes(GMAIL));
  });
  test("/copyright agent is copyright@ with the Copyright Office record note", () => {
    const c = page("copyright.html");
    assert.ok(c.includes('Email: <a href="mailto:copyright@raveheart.app">copyright@raveheart.app</a></p>'));
    assert.ok(!c.includes("lists raveheart.app@gmail.com, which also reaches us"));
    assert.ok(c.includes("DMCA-1089118"));
    assert.ok(c.includes("<p>Last updated December 17, 2026.</p>"));
  });
  test("/law-enforcement request address and member report line go to legal@", () => {
    const le = page("law-enforcement.html");
    assert.ok(le.includes('report the person in the app or email <a href="mailto:legal@raveheart.app">legal@raveheart.app</a>'));
    assert.ok(le.includes('<a href="mailto:legal@raveheart.app">legal@raveheart.app</a> with the subject line "Law Enforcement Request"'));
    assert.ok(!le.includes(GMAIL));
  });
  test("/privacy: privacy questions and correction/copy requests go to legal@; deletion stays on the Gmail", () => {
    const p = page("privacy.html");
    assert.ok(p.includes("or for a copy of the information we have, email legal@raveheart.app."));
    assert.ok(p.includes('<p>For privacy questions, email <a href="mailto:legal@raveheart.app">legal@raveheart.app</a>. For a deletion request if you cannot use the in-app control, email <a href="mailto:raveheart.app@gmail.com">raveheart.app@gmail.com</a> or visit'));
    assert.ok(p.includes("or email raveheart.app@gmail.com (see <a href=\"/delete-account\">"));
    assert.equal(count(p, GMAIL), 3);
  });
  test("/terms: reporting, appeals and questions go to safety@; disputes and opt-out to legal@; cancellations stay on the Gmail", () => {
    const t = page("terms.html");
    const lines = t.split("\n");
    const line = (needle) => { const l = lines.find((x) => x.includes(needle)); assert.ok(l, needle); return l; };
    assert.ok(line("Report misconduct) or email").includes('mailto:safety@raveheart.app">safety@raveheart.app</a>'));
    assert.ok(line("you can appeal within 30 days").includes('mailto:safety@raveheart.app">safety@raveheart.app</a>'));
    assert.ok(line("Questions or safety reports:").includes('mailto:safety@raveheart.app">safety@raveheart.app</a>'));
    assert.ok(line("If you have a dispute with Raveheart, email").includes('mailto:legal@raveheart.app">legal@raveheart.app</a>'));
    assert.ok(line("You can opt out of arbitration by emailing").includes('mailto:legal@raveheart.app">legal@raveheart.app</a>'));
    assert.ok(line('id="cancellation-right"').includes(GMAIL) && !/safety@|legal@/.test(line('id="cancellation-right"')));
    assert.ok(line("<strong>How to cancel.</strong>").includes(GMAIL) && !/safety@|legal@/.test(line("<strong>How to cancel.</strong>")));
  });
  test("/contact keeps the Gmail line and adds the three role lines", () => {
    const c = page("contact.html");
    assert.ok(c.includes('<p><a href="mailto:raveheart.app@gmail.com">raveheart.app@gmail.com</a></p>'));
    assert.ok(c.includes('<p>Safety reports: <a href="mailto:safety@raveheart.app">safety@raveheart.app</a></p>'));
    assert.ok(c.includes('<p>Legal, law enforcement and privacy requests: <a href="mailto:legal@raveheart.app">legal@raveheart.app</a></p>'));
    assert.ok(c.includes('<p>Copyright (DMCA) notices: <a href="mailto:copyright@raveheart.app">copyright@raveheart.app</a></p>'));
  });
  test("support, refunds, deletion, consumer health data, security, accessibility keep the Gmail", () => {
    for (const f of ["support.html", "refund-policy.html", "delete-account.html", "accessibility.html"]) {
      const s = page(f);
      assert.ok(s.includes(GMAIL), f);
      assert.ok(!/(safety|legal|copyright)@raveheart\.app/.test(s), f);
    }
  });
});

describe("leftover Gmail lines switched (Boston approved Dec 10 2026, 9:34 PM MT)", () => {
  const page = (f) => read("public/" + f);
  test("/contact Gmail sentence only covers support, billing and refund questions, and deletion requests", () => {
    const c = page("contact.html");
    assert.ok(c.includes("for support, billing and refund questions, and deletion requests. We read every message"));
    assert.ok(c.includes('<a href="mailto:raveheart.app@gmail.com">raveheart.app@gmail.com</a> for support, billing'));
    assert.ok(!c.includes("privacy or deletion requests"));
    assert.ok(c.includes('<p><a href="mailto:raveheart.app@gmail.com">raveheart.app@gmail.com</a></p>'));
  });
  test("/consumer-health-data requests and questions go to legal@", () => {
    const c = page("consumer-health-data.html");
    assert.ok(c.includes('<a href="mailto:legal@raveheart.app?subject=Consumer%20health%20data%20request">legal@raveheart.app</a>'));
    assert.ok(c.includes('Questions about this policy: <a href="mailto:legal@raveheart.app">legal@raveheart.app</a>'));
    assert.ok(!c.includes(GMAIL));
  });
  test("banned-account and paused-account messages point to safety@; notice version and text unchanged", () => {
    const ban = require("../src/ban-message");
    assert.equal(ban.BANNED_CONTACT, " If you think this is a mistake, email safety@raveheart.app.");
    assert.ok(read("src/screening-notice.js").includes('If you think this is a mistake, email " + require("./contact").SAFETY_EMAIL + "."'));
    const SN = require("../src/screening-notice");
    assert.equal(SN.BASE_VERSION, "v2");
    assert.ok(!SN.TEXTS.v2.includes("@"), "the acknowledged notice text has no email address");
  });
  test("takedown form error lines use safety@; reporter emails keep the Gmail", () => {
    const t = read("src/takedown.js");
    assert.ok(t.includes("const SAFETY_EMAIL = contact.SAFETY_EMAIL;"));
    assert.equal(count(t, '" + SAFETY_EMAIL + "'), 3);
    assert.ok(t.includes('"Questions or more details: reply to raveheart.app@gmail.com and include request #"'));
  });
  test("/security and security.txt contact is legal@; /accessibility stays on the Gmail", () => {
    assert.ok(page("security.html").includes('<a href="mailto:legal@raveheart.app?subject=Security%20issue">legal@raveheart.app</a>'));
    assert.ok(!page("security.html").includes(GMAIL));
    assert.ok(read("src/server.js").includes('"Contact: mailto:legal@raveheart.app",'));
    assert.ok(page("accessibility.html").includes(GMAIL));
    assert.ok(!/(safety|legal|copyright)@raveheart\.app/.test(page("accessibility.html")));
  });
});

describe("every 'If you think this is a mistake' appeal line goes to safety@ (Boston approved Dec 10 2026, 9:37 PM MT)", () => {
  test("shared SAFETY_EMAIL constant; CONTACT_EMAIL stays the Gmail", () => {
    const c = require("../src/contact");
    assert.equal(c.SAFETY_EMAIL, "safety@raveheart.app");
    assert.equal(c.CONTACT_EMAIL, GMAIL);
  });
  test("paused message (fraud-cases copy and screening-notice copy), banned message and takedown suspension use safety@", () => {
    const paused = "Your account is paused while our safety team reviews a report. You can still see your account. If you think this is a mistake, email safety@raveheart.app.";
    assert.equal(require("../src/fraud-cases").holdMessage(), paused);
    assert.equal(require("../src/fraud-cases").holdError().error, paused);
    assert.ok(read("src/screening-notice.js").includes('email " + require("./contact").SAFETY_EMAIL + ".";'));
    assert.equal(require("../src/ban-message").BANNED_CONTACT, " If you think this is a mistake, email safety@raveheart.app.");
    assert.ok(read("src/server.js").includes('takedownLib.SUSPENDED_ERROR + require("./contact").SAFETY_EMAIL + "."'));
    assert.ok(!read("src/server.js").includes('SUSPENDED_ERROR + "raveheart.app@gmail.com."'));
  });
  test("no server-side appeal line still names the Gmail", () => {
    for (const f of ["src/fraud-cases.js", "src/screening-notice.js", "src/ban-message.js", "src/takedown.js"]) {
      for (const line of read(f).split("\n")) {
        if (/If you think this is a mistake/.test(line)) assert.ok(!line.includes(GMAIL), f + ": " + line.trim());
      }
    }
  });
  test("FRAUD_NOTICE_WORDING variants and outgoing reporter emails are unchanged", () => {
    const mod = read("src/moderation.js");
    assert.ok(mod.includes("contact Raveheart customer support at \" + contactEmail"));
    assert.ok(read("src/takedown.js").includes('"Questions or more details: reply to raveheart.app@gmail.com and include request #"'));
  });
});
