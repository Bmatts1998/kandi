"use strict";
// Legal re-check fixes (Boston approved Dec 10 2026, 8:12 PM MT): one describe block per item.
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function readPublic(name) { return fs.readFileSync(path.join(__dirname, "..", "public", name), "utf8"); }

describe("A. Terms: federal sexual assault and harassment carve-out", () => {
  const html = readPublic("terms.html");
  test("one carve-out sentence in Dispute resolution names the Act and 9 U.S.C. 401–402", () => {
    assert.ok(html.includes("If your dispute is a sexual assault dispute or a sexual harassment dispute under the Ending Forced Arbitration of Sexual Assault and Sexual Harassment Act (9 U.S.C. 401–402), you may elect to bring it in court instead, and at your election the arbitration agreement, the class and joint-action waiver, and the informal-dispute and 30-day notice steps in this section will not apply to that dispute."));
    const dr = html.indexOf("<h2>Dispute resolution</h2>");
    const gl = html.indexOf("<h2>Governing law</h2>");
    const at = html.indexOf('id="sexual-assault-harassment-carve-out"');
    assert.ok(dr > 0 && at > dr && at < gl);
  });
});

describe("B. Eligibility in Terms and the exclusion line on /safety", () => {
  test("Terms list the Tinder-pattern eligibility promises", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes("you have never been convicted of, or pleaded no contest to, a crime involving violence or a threat of violence, or a crime of a sexual nature, including sexual misconduct;"));
    assert.ok(html.includes("you are not required to register as a sex offender with any government entity;"));
    assert.ok(html.includes("you have only one Raveheart account; and"));
    assert.ok(html.includes("you have not been removed from Raveheart before."));
    assert.ok(html.includes("the age you enter is truthful"));
  });
  test("/safety states who is excluded (Colorado)", () => {
    const html = readPublic("safety.html");
    assert.ok(html.includes("Raveheart excludes anyone under 18, anyone who has been convicted of, or pleaded no contest to, a crime involving violence or a threat of violence or a crime of a sexual nature (including sexual misconduct), anyone required to register as a sex offender, anyone with more than one account, and anyone we have removed before."));
  });
});

describe("C. Record review: no routine screening, reserved right to check records", () => {
  test("/safety keeps the no-screening disclosure and reserves public record and registry checks", () => {
    const html = readPublic("safety.html");
    assert.ok(html.includes("RAVEHEART DOES NOT CONDUCT CRIMINAL BACKGROUND SCREENING OF ITS MEMBERS."));
    assert.ok(html.includes("We don’t routinely run criminal record or sex offender registry checks on members, so a selfie badge or a verified email is not a background check. Raveheart may check public records and sex offender registries at any time, including after a report."));
    assert.ok(!html.includes("checks on anyone"));
  });
  test("Terms replace the flat no-screening line", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes("We do not routinely run criminal background checks, sex-offender registry checks, or other screening of our members, but we may check public records and sex-offender registries at any time, including after a report.".toUpperCase())); // bold capitals since P
    assert.ok(!/We do not run criminal background checks/i.test(html));
  });
});

describe("D. False-report warning", () => {
  const S = "False, malicious or biased reports are not allowed and can lead to removal of your account.";
  test("on /safety and /acceptable-use", () => {
    assert.ok(readPublic("safety.html").includes(S));
    const aup = readPublic("acceptable-use.html");
    assert.ok(aup.includes(S));
    assert.ok(aup.includes("<p>Last updated December 10, 2026. This Acceptable Use Policy"));
  });
});

describe("E. Bold-capitals disclosure on /safety and at signup; picked-up-at-home tip", () => {
  test("/safety shows the disclosure in bold capitals at 16px (12pt) and the new tip", () => {
    const html = readPublic("safety.html");
    assert.match(html, /<strong class="no-screening-disclosure" style="[^"]*font-size:16px;font-weight:800[^"]*">RAVEHEART DOES NOT CONDUCT CRIMINAL BACKGROUND SCREENING OF ITS MEMBERS\.<\/strong>/);
    assert.ok(html.includes("<li>Never agree to be picked up at your home.</li>"));
  });
  test("signup and account setup show the disclosure next to the Terms checkbox, linking /safety", () => {
    const js = readPublic("app.js");
    assert.match(js, /function signupScreeningDisclosureHtml\(\) \{\s*return `<p class="signup-screening-disclosure"[^`]*font-size:16px[^`]*<strong style="font-weight:800">RAVEHEART DOES NOT CONDUCT CRIMINAL BACKGROUND SCREENING OF ITS MEMBERS\.<\/strong> <a href="\/safety"/);
    const uses = js.match(/<\/label>\s*\$\{signupScreeningDisclosureHtml\(\)\}/g) || [];
    assert.equal(uses.length, 2);
  });
});

describe("F. Utah-only zip gate at signup", () => {
  const core = require("../public/city-picker.js");
  test("Utah zips (840xx to 847xx) pass; other zips and bad formats don't", () => {
    for (const z of ["84601", "84001", "84791", "84101-1234", " 84770 ", "847911234"]) assert.equal(core.utahZipCheck(z).status, "utah", z);
    assert.equal(core.utahZipCheck("84101-1234").value, "84101");
    for (const z of ["83702", "89101", "90210", "84800", "83999", "10001"]) assert.equal(core.utahZipCheck(z).status, "not_utah", z);
    for (const z of ["", null, undefined, "8460", "846011", "abcde", "84-601"]) assert.equal(core.utahZipCheck(z).status, "invalid", String(z));
    assert.equal(core.UTAH_ZIP_MESSAGE, "Raveheart is Utah-only for now. Enter a Utah zip code to sign up.");
  });
  test("signup form has a zip field and the client checks it before sending", () => {
    const js = readPublic("app.js");
    assert.match(js, /<input id="f-zip" data-field="signupZip"/);
    assert.match(js, /homeLocation: state\.drafts\.signupHome, zip: String\(state\.drafts\.signupZip \|\| ""\)\.trim\(\)/);
    assert.match(js, /window\.RaveCities\.UTAH_ZIP_MESSAGE/);
  });
});

describe("G. /consumer-health-data for Washington and Nevada", () => {
  const html = readPublic("consumer-health-data.html");
  test("states truthfully what we collect, never that we collect none", () => {
    assert.ok(html.includes("We don’t turn your selfie into a face template, faceprint or other biometric identifier, and we don’t run it through face recognition."));
    assert.ok(html.includes("We delete it 30 days after our decision on your request (approved or not), and right away if you delete your account."));
    assert.ok(html.includes("<strong>Your location, only if you turn it on.</strong>"));
    assert.ok(html.includes("This policy is for residents of Washington and Nevada."));
    assert.doesNotMatch(html, /do not (believe we )?collect (any )?(consumer )?health data|don’t collect (any )?consumer health data/i);
  });
  test("the selfie route really doesn't send selfies to a face or photo-scan service", () => {
    const v = fs.readFileSync(path.join(__dirname, "..", "src", "verification.js"), "utf8");
    assert.doesNotMatch(v, /media-scan|sightengine|rekognition|faceTemplate/i);
    assert.equal(require("../src/selfie-retention").RETENTION_DAYS, 30);
  });
  test("served as a public page and linked from /privacy and the policy footers", () => {
    const pp = require("../src/policy-pages");
    assert.equal(pp.PAGES["/consumer-health-data"], "consumer-health-data.html");
    assert.match(readPublic("privacy.html"), /our <a href="\/consumer-health-data">Consumer Health Data Privacy Policy<\/a>/);
    for (const f of ["terms.html", "privacy.html", "safety.html", "refund-policy.html", "acceptable-use.html", "support.html", "contact.html", "report-image.html"]) {
      assert.match(readPublic(f), /<a href="\/consumer-health-data">Consumer health data<\/a>/, f);
    }
  });
});

describe("I. Refund policy and founding free-period wording", () => {
  test("/refund-policy: Option A trial line, death and disability, complaint notices, date", () => {
    const html = readPublic("refund-policy.html");
    assert.ok(html.includes("If you are a founding member or beta tester who added a card during your free Raveheart+ period, we email you before that free period ends. We also email you before a 3-month, 6-month, or yearly plan renews, at least once a year, and 7 to 30 days before any price change, each time with how to cancel."));
    assert.ok(!html.includes("before a free trial ends"));
    assert.ok(html.includes("If you die before the end of a paid Raveheart+ period, your estate can get a refund"));
    assert.ok(html.includes("1625 North Market Blvd., Suite N 112, Sacramento, CA 95834, or by phone at (800) 952-5210."));
    assert.ok(!html.includes("If we deny a request you make about your personal information, you can contact the attorney general of your state."));
    assert.ok(html.includes("Last updated December 14, 2026."));
    assert.ok(!html.includes("Last updated December 10, 2026."));
  });
  test("/terms and the checkout box say founding members' free Raveheart+ period, not free trial", () => {
    const html = readPublic("terms.html");
    assert.ok(!/free trial/i.test(html));
    assert.equal((html.match(/founding members’ free Raveheart\+ period/g) || []).length, 3);
    const sub = require("../src/subscription-compliance");
    const t = sub.termsFor("founding_monthly", { trialEnd: Date.now() + 30 * 864e5 });
    assert.ok(!/free trial|the trial ends/i.test(t.text));
    assert.match(t.text, /unless you cancel before the founding members' free Raveheart\+ period ends\./);
    assert.match(t.text, /We'll remind you before a founding members' free Raveheart\+ period ends/);
  });
});

describe("U. Privacy lists the technical data the server stores", () => {
  test("IP, cookie device ID with last seen, last active, push token, invite signup IP, Terms/notice/subscription consent records", () => {
    const html = readPublic("privacy.html");
    assert.ok(html.includes("<strong>Technical data.</strong> When you use Raveheart we also collect your IP address; a random device identifier that we store in a cookie on your browser or device (not your phone’s advertising identifier), with the IP address and time it was last used;"));
    for (const s of ["when you were last active", "a notification token if you turn notifications on", "the IP address and device identifier at signup if you joined with an invite link", "when you agreed to subscription terms (with the IP address and browser details at that moment)"]) assert.ok(html.includes(s), s);
  });
  test("the code really stores these", () => {
    const ref = fs.readFileSync(path.join(__dirname, "..", "src", "referrals.js"), "utf8");
    assert.match(ref, /INSERT INTO user_devices \(user_id, device_id, ip, last_seen\)/);
    assert.match(ref, /signup_ip/);
    assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "subscription-compliance.js"), "utf8"), /ip TEXT,/);
    assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "push.js"), "utf8"), /CREATE TABLE IF NOT EXISTS device_tokens/);
    assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "engagement.js"), "utf8"), /last_active_at/);
  });
});

describe("K. Content license (narrow, no AI training)", () => {
  test("Terms grant a narrow license in Your content", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes("<strong>License to Raveheart.</strong> You own what you post. By posting it you give Raveheart LLC a worldwide, non-exclusive, royalty-free license to host, store, copy, resize, reformat, display and send it so we can run, secure and improve Raveheart and show it to the members you chose to share it with."));
    const lic = html.slice(html.indexOf('id="content-license"'), html.indexOf("</p>", html.indexOf('id="content-license"')));
    assert.doesNotMatch(lic, /perpetual|sublicens|train|machine learning|advertis/i);
  });
});

describe("L. Raveheart's content, limited license and use rules", () => {
  test("new Terms section", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes('<h2 id="app-license">Raveheart’s content and your license to use the app</h2>'));
    assert.ok(html.includes("We give you a personal, non-exclusive, non-transferable, revocable license to use Raveheart as these Terms allow."));
    assert.ok(html.includes("use member content to train AI or machine learning systems;"));
    assert.ok(html.includes("You may use it only to meet and talk with other members, not for commercial purposes, spam, harassment or threats."));
  });
});

describe("M. Termination, effect and survival", () => {
  test("Ending your account section", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes("<strong>Ending your account.</strong> You can delete your account any time (You → Settings → Delete account). We can suspend or end your account without notice"));
    assert.ok(html.includes("Ending your account does not entitle you to a refund except the 3-business-day refund, the death and disability refund in our <a href=\"/refund-policy\">Refund Policy</a>, and any refund the law requires."));
    assert.ok(html.includes("Your account cannot be transferred and ends if you die, unless the law says otherwise."));
  });
});

describe("N. Changes to the Terms, tied to TERMS_VERSION", () => {
  test("Changes section and the version shown at the top match TERMS_VERSION", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes("<strong>Changes to these Terms.</strong> We may update these Terms. If a change is material, we will email you or show a notice in the app before it takes effect"));
    const v = /<span id="terms-version">Version ([0-9-]+)\.<\/span>/.exec(html);
    assert.ok(v);
    assert.equal(v[1], require("../src/terms").TERMS_VERSION);
    assert.ok(html.indexOf('id="terms-version"') < html.indexOf("<h2"));
  });
});

describe("O. Eligibility add-ons", () => {
  test("capacity, individual, sanctions, automatic revocation, member duties", () => {
    const html = readPublic("terms.html");
    assert.ok(html.includes('<p id="eligibility-more">You are an individual, not a business. You can legally enter a binding contract.'));
    assert.ok(html.includes("you are not on a U.S. government list of people we may not do business with."));
    assert.ok(html.includes("You may not share your account or use anyone else’s.</p>"));
    assert.ok(html.indexOf('id="eligibility-more"') > html.indexOf('class="eligibility-list"'));
  });
});

describe("P. Conspicuous disclaimers; duplicate No warranty removed", () => {
  const html = readPublic("terms.html");
  test("No warranty section is gone; Disclaimer of warranties stays", () => {
    assert.ok(!html.includes("<h2>No warranty</h2>"));
    assert.ok(html.includes("<h2>Disclaimer of warranties</h2>"));
  });
  test("disclaimer, liability and no-screening paragraphs are bold capitals with the text unchanged", () => {
    for (const t of ["RAVEHEART IS PROVIDED “AS IS” AND “AS AVAILABLE.”", "TO THE FULLEST EXTENT THE LAW ALLOWS, WE DISCLAIM ALL WARRANTIES", "OUR TOTAL LIABILITY TO YOU FOR ANY CLAIM RELATED TO THE APP OR THESE TERMS IS LIMITED TO THE GREATER OF (A) THE AMOUNT YOU PAID RAVEHEART LLC IN THE 12 MONTHS BEFORE THE CLAIM OR (B) $100.", "RAVEHEART IS A PLACE TO MEET OTHER PEOPLE."]) assert.ok(html.includes(t), t);
    assert.ok(html.includes("WE ARE NOT RESPONSIBLE FOR THE CONDUCT, IDENTITY, HEALTH, INTENTIONS OR TRUTHFULNESS OF ANY MEMBER, ONLINE OR IN PERSON.</strong></p>"));
    assert.equal((html.match(/<p class="conspicuous"><strong>/g) || []).length, 6);
  });
});

describe("Q. AUP prohibited content additions", () => {
  test("new bullets; optional social links stay allowed; only phone, payment handles and money asks banned in profiles", () => {
    const html = readPublic("acceptable-use.html");
    for (const t of [
      "<li>Ask other members for money, gifts, loans or favors of value, whatever the reason.</li>",
      "<li>Put your or anyone else’s phone number, payment-app name or bank details in your profile, bio or photos, or ask for money there. (Share them in chat only if you choose to. The optional Instagram, Facebook and Spotify links the app asks for are allowed.)</li>",
      "<li>Advertise or sell goods, services, tickets, sex work or “sugar” arrangements, or promote investments or crypto.</li>",
      "<li>Promote or encourage self-harm, eating disorders, dangerous challenges, terrorism or violent extremism.</li>",
      "<li>Post a photo or video of another person without their permission, or any photo of a minor.</li>",
      "<li>Post altered, AI-generated or fake images or videos that deceive or sexualize someone (see TAKE IT DOWN Act).</li>",
      "<li>Use another member’s content for any purpose except meeting them.</li>",
    ]) assert.ok(html.includes(t), t);
    assert.ok(!/email, home address, payment-app/.test(html));
  });
});

describe("S. /safety tips: Before you meet, At the show or the date", () => {
  test("new sections with the approved tips", () => {
    const html = readPublic("safety.html");
    assert.ok(html.includes('<h2 id="before-you-meet">Before you meet</h2>'));
    assert.ok(html.includes('<h2 id="at-the-show-or-the-date">At the show or the date</h2>'));
    for (const t of ["<strong>Take your time.</strong> A phone or video call first can help you spot red flags.", "<strong>Meet in public and stay in public.</strong>", "<strong>Plan your night.</strong> Charge your phone.", "<strong>Know your limits.</strong> Alcohol and drugs change your judgment and your ability to say no.", "Many drugs used to facilitate assault have no taste, color or smell.", "<strong>If you feel uncomfortable, leave.</strong>", "<strong>Consent.</strong> Every sexual act needs clear, ongoing consent.", "<strong>Watch for scams.</strong>", "<strong>Under 18.</strong> If you think someone is under 18, report them in the app right away (reason: Under 18)."]) assert.ok(html.includes(t), t);
  });
});

describe("T. Sextortion guidance on /safety", () => {
  test("subsection with the approved copy", () => {
    const html = readPublic("safety.html");
    assert.ok(html.includes('<h2 id="sextortion">Sextortion</h2>'));
    assert.ok(html.includes("<strong>Someone is threatening to share your private photos?</strong> Don’t pay and don’t send more. Stop replying, screenshot the messages and profile, and report them in the app."));
    assert.ok(html.includes('report to NCMEC at <a href="https://report.cybertip.org">CyberTipline.org</a>'));
  });
});

describe("V. Privacy rights, sensitive info, safety/legal sharing, business transfers", () => {
  const html = readPublic("privacy.html");
  test("new paragraphs; no 45-day figure; Security paragraph held", () => {
    assert.ok(html.includes("<strong>Your choices and rights.</strong> You can see and change most of your information in the app."));
    assert.ok(html.includes("If we deny a request, you can appeal by emailing us with “Privacy Request Appeal” in the subject, and if you still disagree you can contact your state attorney general."));
    assert.ok(html.includes("<strong>Sensitive information.</strong> Fields such as gender, pronouns, who you want to meet, precise location and verification selfies"));
    assert.ok(html.includes("<strong>Safety and legal sharing.</strong> We may share information when we believe in good faith"));
    assert.ok(html.includes("<strong>If our business changes.</strong> If Raveheart LLC is involved in a merger, acquisition, financing or sale of assets"));
    assert.ok(!/45 days/.test(html));
    assert.ok(!html.includes("encryption in transit and at rest"), "the audit's unverified wording is not used");
    // (f) published after SSE-B2 default encryption and the staff access log were confirmed live (Dec 10 2026).
    assert.ok(html.includes("<strong>Security.</strong> We protect your information in transit with HTTPS. The photos, videos and other files you upload are kept in our database or in cloud storage, and both are encrypted at rest (AES-256) by our providers. We record each time our team opens member data, reports or selfies, and only team staff accounts can open them."));
  });
});

describe("W. /law-enforcement verification, custodian declaration, service", () => {
  test("new section; existing outside-US and costs sections are not duplicated", () => {
    const html = readPublic("law-enforcement.html");
    assert.ok(html.includes("<strong>Verification.</strong> We verify requests by checking that they come from an official government email domain and by contacting the agency when we need to."));
    assert.ok(html.includes("<strong>Authentication.</strong> On request we can provide a records-custodian declaration with a production."));
    assert.ok(html.includes("<strong>Service.</strong> Legal process may be served at Raveheart LLC, 227 N 250 E, Salem, UT 84653, or by email as listed above; please include your agency case number."));
    assert.equal((html.match(/<h2>Costs<\/h2>/g) || []).length, 1);
    assert.equal((html.match(/<h2>Requests from outside the United States<\/h2>/g) || []).length, 1);
  });
});

describe("X. /security page", () => {
  test("vulnerability reporting copy without the legal-action promise", () => {
    const html = readPublic("security.html");
    assert.ok(html.includes("<h1>Security</h1>"));
    assert.ok(html.includes("If you believe you’ve found a security issue, email"));
    assert.ok(html.includes("Please don’t access other members’ data, run denial-of-service tests or use automated scanners, and give us a reasonable time to fix before you share details."));
    assert.doesNotMatch(html, /legal action/i);
    assert.equal(require("../src/policy-pages").PAGES["/security"], "security.html");
  });
});

describe("Y. Accessibility statement", () => {
  test("honest statement, no conformance claim, linked from every policy footer", () => {
    const html = readPublic("accessibility.html");
    assert.ok(html.includes("We aim to meet WCAG 2.2 Level AA and are working to improve screen reader support, keyboard use, color contrast and text sizing. We have not yet had an independent accessibility audit"));
    assert.ok(html.includes("Date published: December 10, 2026. Last reviewed: December 10, 2026."));
    assert.doesNotMatch(html, /\b(conforms|is compliant|fully accessible|meets WCAG)\b/i);
    for (const f of ["terms.html", "privacy.html", "safety.html", "refund-policy.html", "acceptable-use.html", "support.html", "contact.html", "report-image.html", "law-enforcement.html", "copyright.html", "delete-account.html", "pricing.html", "consumer-health-data.html", "security.html", "accessibility.html"]) {
      assert.match(readPublic(f), /<a href="\/accessibility">Accessibility<\/a>/, f);
    }
  });
});

describe("Z. Signup checkbox links the AUP and safety notice; Terms DMCA cross-reference", () => {
  test("both signup checkboxes use the new four-link wording", () => {
    const js = readPublic("app.js");
    const line = `<span>I'm 18 or older and I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a>, <a href="/acceptable-use" target="_blank" rel="noopener">Acceptable Use Policy</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>, and I've read the <a href="/safety" target="_blank" rel="noopener">Online Dating Safety Awareness notice</a>.</span>`;
    assert.equal(js.split(line).length - 1, 2);
    assert.ok(!js.includes("I'm 18+ and agree to the"));
  });
  test("Terms points copyright complaints to /copyright", () => {
    assert.ok(readPublic("terms.html").includes('Copyright complaints are handled under our <a href="/copyright">Copyright &amp; DMCA Policy</a> at raveheart.app/copyright.'));
  });
});

describe("(a) In-app screening notice v2 matches /safety item C", () => {
  test("v2 is the Utah disclosure sentence plus the /safety item C text, and is the live client text", () => {
    const SN = require("../src/screening-notice");
    const safety = readPublic("safety.html");
    const c = "We don’t routinely run criminal record or sex offender registry checks on members, so a selfie badge or a verified email is not a background check. Raveheart may check public records and sex offender registries at any time, including after a report.";
    assert.ok(safety.includes(c));
    assert.equal(SN.BASE_VERSION, "v2");
    assert.equal(SN.TEXTS.v2, "Raveheart does not conduct criminal background screening of its members. " + c);
    assert.match(readPublic("app.js"), new RegExp('const NO_SCREENING_NOTICE = "' + SN.TEXTS.v2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '";'));
    assert.ok(SN.TEXTS.v1.includes("We don't run criminal record or sex offender registry checks on anyone"), "v1 kept for old audit hashes");
  });
});

describe("(b) In-app SAFETY_SECTIONS carry the /safety pickup tip, Before you meet, At the show or the date and sextortion text", () => {
  const strip = (x) => x.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
  const safety = readPublic("safety.html");
  const app = readPublic("app.js");
  const items = (id) => {
    const i = safety.indexOf(`id="${id}"`);
    const j = safety.indexOf("<h2", i + 10);
    return [...safety.slice(i, j).matchAll(/<(?:li|p)>([\s\S]*?)<\/(?:li|p)>/g)].map((m) => strip(m[1]));
  };
  test("every /safety line of those sections appears verbatim in app.js", () => {
    for (const id of ["before-you-meet", "at-the-show-or-the-date", "sextortion"]) {
      const list = items(id);
      assert.ok(list.length >= 1, id);
      for (const t of list) assert.ok(app.includes(JSON.stringify(t).slice(1, -1)) || app.includes(t), id + ": " + t.slice(0, 50));
    }
    assert.ok(app.includes('{ h: "Before you meet", items: ['));
    assert.ok(app.includes('{ h: "At the show or the date", items: ['));
    assert.ok(app.includes('{ h: "Sextortion", items: ['));
    assert.ok(app.includes('"Never agree to be picked up at your home.",'));
  });
});

describe("(c) Terms termination refund line", () => {
  test("names the 3-business-day refund, the Refund Policy death/disability refund, and legal refunds", () => {
    assert.ok(readPublic("terms.html").includes('Ending your account does not entitle you to a refund except the 3-business-day refund, the death and disability refund in our <a href="/refund-policy">Refund Policy</a>, and any refund the law requires.'));
  });
});

describe("(d) Subscription terms version", () => {
  test("SUBSCRIPTION_TERMS_VERSION is 2026-12-10 and only stamps new consents", () => {
    assert.equal(require("../src/subscription-compliance").SUBSCRIPTION_TERMS_VERSION, "2026-12-10");
  });
});

describe("(e) Privacy describes the signup zip", () => {
  test("what, why, how long", () => {
    const html = readPublic("privacy.html");
    assert.ok(html.includes("<strong>Zip code.</strong> When you sign up we ask for your zip code. We use it only to check that you are in Utah, because Raveheart is Utah-only for now, and we don’t use it for ads or share it. We keep it with your account for as long as the account exists and delete it when your account is deleted."));
  });
});

describe("/security: file encryption and staff access log (Dec 10 2026)", () => {
  test("mirrors the /privacy Security paragraph", () => {
    const sec = readPublic("security.html");
    assert.ok(sec.includes("<li>The photos, videos and other files you upload are kept in our database or in cloud storage, and both are encrypted at rest (AES-256) by our providers.</li>"));
    assert.ok(sec.includes("<li>Each time our team opens member data, reports or selfies in our admin tools, we record who, what and when in an append-only log that can’t be edited or deleted.</li>"));
    assert.ok(sec.includes("<li>Only team staff accounts can open member data, reports and selfies.</li>"));
    assert.match(sec, /<p>Last updated December 10, 2026\./);
    assert.ok(readPublic("privacy.html").includes("both are encrypted at rest (AES-256) by our providers"));
  });
});

describe("Dec 14 2026 wording fixes (Boston approved Dec 14 2026 4:13 AM MT)", () => {
  const fs2 = require("fs");
  const path2 = require("path");
  const readSrc = (p) => fs2.readFileSync(path2.join(__dirname, "..", p), "utf8");
  const sub = require("../src/subscription-compliance");
  const pages = require("../src/policy-pages");

  test("Membership screen and cancel confirmation say free Raveheart+, never free trial", () => {
    const js = readSrc("public/app.js");
    assert.ok(js.includes('"Free Raveheart+ until " + esc(fmt(b.trialEnd)) + ", then it renews automatically."'));
    assert.ok(js.includes('"Your free Raveheart+ ends now and you won\'t be charged."'));
    assert.ok(!/free trial/i.test(js));
  });

  test("trialEndingMessage subject, heading and body say free Raveheart+, never trial", () => {
    const m = sub.trialEndingMessage({ plan: { key: "founding_monthly", amount: 999, interval: "month" }, trialEnd: Date.now() + 7 * 864e5, base: "https://raveheart.app" });
    assert.match(m.subject, /^Your free Raveheart\+ ends /);
    const all = JSON.stringify(m);
    assert.ok(!/trial/i.test(all), all);
    assert.ok(all.includes("Your free Raveheart+ ends on "));
    assert.ok(all.includes("Your free Raveheart+ is ending"));
  });

  test("/refund-policy Complaints no longer has the stray privacy sentence", () => {
    for (const native of [false, true]) {
      const html = pages.render("refund-policy.html", native);
      assert.ok(!html.includes("attorney general of your state"));
      assert.ok(html.includes("1625 North Market Blvd., Suite N 112, Sacramento, CA 95834, or by phone at (800) 952-5210."));
      assert.match(html, /Last updated December 14, 2026\./);
    }
    assert.ok(readSrc("public/privacy.html").includes("you can contact your state attorney general"), "/privacy still says it");
  });

  test("/privacy billing sentence: Stripe on the website, payment processor in the store apps", () => {
    const web = pages.render("privacy.html", false);
    const native = pages.render("privacy.html", true);
    assert.ok(web.includes("Billing records held by Stripe stay with Stripe under its own policy."));
    assert.ok(!web.includes("payment processor stay with that processor"));
    assert.ok(native.includes("Billing records held by our payment processor stay with that processor under its own policy."));
    assert.ok(!native.includes("Billing records held by Stripe"));
    assert.ok(!/<!--/.test(web) && !/<!--/.test(native));
  });

  test("checkout refundRight matches the statute wording on /terms and /refund-policy", () => {
    const t = sub.termsFor("founding_monthly", { trialEnd: Date.now() + 30 * 864e5 });
    assert.ok(t.refund.includes("prior to midnight of the original contract seller\u2019s third business day following the date of this contract"));
    assert.ok(!t.refund.includes("midnight of the third business day"));
  });
});
