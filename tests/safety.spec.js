"use strict";

const path = require("path");
const fs = require("fs");
const { test, expect } = require("@playwright/test");

const shotDir = process.env.KANDI_SAFETY_SHOTS || "/workspace/kandi-safety-shots";
fs.mkdirSync(shotDir, { recursive: true });

async function signup(page, username, name) {
  const res = await page.request.post("/api/signup", {
    data: { username, email: username + "@example.com", password: "qa-pass-1234", name, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both" },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const put = await page.request.put("/api/me", { data: { vibes: ["dubstep"], looking: ["friends"], meetIntent: "both", prompts: [{ id: "p1", q: "My go-to set is...", a: "Midnight at the rail." }] } });
  expect(put.ok(), await put.text()).toBeTruthy();
  return (await put.json()).user;
}

// First-run notices (safety guide, terms) can sit on top of the app; dismiss any that appear.
async function clearNotices(page) {
  for (let i = 0; i < 3; i++) {
    const ack = page.locator('[data-act="ack-safety-notice"]');
    if (await ack.isVisible().catch(() => false)) await ack.click();
    else break;
  }
}

async function shot(page, name, opts) {
  // Toasts fade after a few seconds; hide them so the shots show the screen, not a timing accident.
  await page.evaluate((hide) => {
    let s = document.getElementById("shot-hide-toast");
    if (hide && !s) { s = document.createElement("style"); s.id = "shot-hide-toast"; s.textContent = "#kandi-toast { display: none !important; }"; document.head.appendChild(s); }
    if (!hide && s) s.remove();
  }, !(opts && opts.toast)).catch(() => {});
  const file = path.join(shotDir, name + ".png");
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

test.describe("Safety Buddy (iPhone WebKit)", () => {
  test("start a night, share a link, ask for help, get home", async ({ browser }) => {
    const a = await browser.newContext();
    const b = await browser.newContext();
    const c = await browser.newContext(); // someone with only the link, not signed in
    const pa = await a.newPage();
    const pb = await b.newPage();
    const pc = await c.newPage();
    // Optional: shift the browser clock so the 8 AM auto-end rule lets a 2-hour night start (pair with the server shim).
    const shift = Number(process.env.KANDI_FAKE_NOW_SHIFT_MS || 0);
    if (shift) for (const pg of [pa, pb, pc]) await pg.addInitScript((ms) => { const R = Date; const now = () => R.now() + ms; class D extends R { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } } window.Date = D; }, shift);
    // The system share sheet is not available in desktop WebKit; exercise the copy fallback.
    await pa.addInitScript(() => { try { Object.defineProperty(navigator, "share", { value: undefined }); } catch (_) {} });
    const suffix = String(Date.now() % 100000);
    const ua = await signup(pa, "sf_a_" + suffix, "Nova");
    const ub = await signup(pb, "sf_b_" + suffix, "Hex");
    await pa.request.post("/api/like", { data: { userId: ub.id, type: "photo", targetId: "0" } });
    const match = await pb.request.post("/api/like", { data: { userId: ua.id, type: "photo", targetId: "0" } });
    expect((await match.json()).matched).toBeTruthy();

    // Go to a show so the night carries the venue card.
    const evRes = await pa.request.get("/api/events");
    const events = ((await evRes.json()).events || []).filter((e) => !e.isExample && !e.is_example);
    const wanted = process.env.KANDI_SAFETY_EVENT_ID;
    const ev = (wanted && events.find((e) => e.id === wanted)) || events[0];
    expect(ev, "a real event to attend").toBeTruthy();
    const going = await pa.request.post("/api/events/" + ev.id + "/going", { data: { going: true } });
    expect(going.ok(), await going.text()).toBeTruthy();

    await pa.goto("/");
    await expect(pa.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(pa);
    await pa.locator('[data-act="tab"][data-id="events"]').click();
    const startBtn = pa.getByRole("button", { name: "Start Safety Buddy" }).first();
    await expect(startBtn).toBeVisible();
    await shot(pa, "01-events-safety-buddy-card");
    await startBtn.click();
    const setup = pa.locator(".overlay");
    await expect(setup).toContainText("Safety Buddy is not an emergency service");
    await expect(pa.locator('a[href="tel:911"]').first()).toBeVisible();
    await expect(setup.locator('[data-act="safety-toggle-buddy"]').filter({ hasText: "Hex" })).toBeVisible();
    // One default buddy is already picked; the "not on Raveheart" option sits below.
    await expect(setup.locator('[data-act="safety-toggle-buddy"].on')).toHaveCount(1);
    await expect(setup.locator('[data-act="safety-link-only"]')).toBeVisible();
    await expect(setup.locator(".chip.on", { hasText: ev.name })).toBeVisible({ timeout: 30_000 });
    await pa.locator('[data-field="safetyNote"]').fill("rail, left side");
    await shot(pa, "02-setup-one-buddy");
    await pa.locator('[data-act="safety-start"]').click();

    const active = pa.locator(".overlay").filter({ hasText: "Made it home" });
    await expect(active.locator('[data-act="safety-checkin"]')).toBeVisible({ timeout: 20_000 });
    await expect(active.getByRole("button", { name: "I need help" })).toBeVisible();
    await expect(active.locator('[data-act="safety-home"]')).toBeVisible();
    if (ev.address || ev.venue) await expect(active.locator(".safety-venue")).toBeVisible();
    await shot(pa, "03-active-night");

    // Link for someone who is not on Raveheart.
    await active.locator('[data-act="safety-share-link"]').click();
    const urlBox = pa.locator(".share-url");
    await expect(urlBox).toContainText("/sb/");
    const url = (await urlBox.innerText()).trim();
    await shot(pa, "04-share-link-sheet");
    await pc.goto(url);
    await expect(pc.locator("body")).toContainText("Safety Buddy");
    await expect(pc.locator("body")).toContainText("Nova");
    await shot(pc, "05-link-page-ok");
    await pa.locator('.sheet [data-act="close"]').click();

    await pa.locator('.overlay [data-act="close"]').first().click();
    await expect(pa.locator(".safety-dock")).toBeVisible();
    await shot(pa, "06-dock");

    await pb.goto("/");
    await expect(pb.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(pb);
    await pb.locator('[data-act="open-notifs"]').click();
    await expect(pb.locator(".overlay")).toContainText("Safety Buddy");
    await shot(pb, "07-buddy-notification");

    // Help: 911 is the first button, then the confirm.
    await pa.locator('.safety-dock [data-act="open-safety"]').first().click();
    await pa.locator('[data-act="safety-help-confirm"]').click();
    const sheet = pa.locator(".sheet");
    await expect(sheet.locator("a.call911")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Send I need help" })).toBeVisible();
    await shot(pa, "08-help-confirm");
    await sheet.locator('[data-act="safety-help"]').click();
    await expect(pa.locator(".overlay")).toContainText("Safety Buddy");
    await shot(pa, "09-after-help");

    await expect(async () => {
      await pc.reload();
      await expect(pc.locator("body")).toContainText(/needs help/i, { timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await shot(pc, "10-link-page-help");

    await expect(pb.locator("body")).toContainText(/needs help|need help/i, { timeout: 20_000 });
    await shot(pb, "11-buddy-help-alert");

    // Made it home: buddy hears it, link goes dead, location is gone.
    await pa.locator('.overlay [data-act="safety-home"]').click();
    await expect(pa.locator("#kandi-toast")).toContainText(/Glad you're home/);
    await expect(pa.locator(".safety-dock")).toHaveCount(0);
    await shot(pa, "12-made-it-home", { toast: true });
    await pc.reload();
    await expect(pc.locator("body")).toContainText(/made it home/i);
    await shot(pc, "13-link-page-home");
    const mine = await pa.request.get("/api/safety");
    expect((await mine.json()).check).toBeFalsy();

    await a.close();
    await b.close();
    await c.close();
  });
});
