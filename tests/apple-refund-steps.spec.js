"use strict";

// Apple purchases (Boston, Dec 7 10:11 PM MT): members who bought through Apple see
// Apple's refund steps (reportaproblem.apple.com) instead of the automatic refund.
// Apple IAP isn't connected, so the membership screen is exercised with a stubbed
// billing.store = "apple"; the refund policy shows the steps on the page itself.

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const SHOTS = process.env.COMPLIANCE_SHOTS || "";
test.use({ serviceWorkers: "block" });

function shot(page, name) {
  if (!SHOTS) return Promise.resolve();
  fs.mkdirSync(SHOTS, { recursive: true });
  return page.screenshot({ path: path.join(SHOTS, name) });
}

test("refund policy lists Apple's refund steps", async ({ page }) => {
  await page.goto("/refund-policy");
  const steps = page.locator("#apple-refunds");
  await expect(steps).toContainText("Apple handles the refund instead of Raveheart");
  await expect(page.locator('a[href="https://reportaproblem.apple.com"]').first()).toBeVisible();
  await expect(page.getByText(/When you cancel a website \(Stripe\) subscription in the app inside this period/)).toBeVisible();
  await steps.scrollIntoViewIfNeeded();
  await shot(page, "09-refund-policy-apple-steps.png");
});

test("membership screen for an Apple purchase shows Apple's refund steps, not the automatic refund", async ({ page }) => {
  const tag = String(Date.now() % 100000);
  const res = await page.request.post("/api/signup", { data: {
    username: "apple" + tag, email: "apple" + tag + "@example.com", password: "qa-pass-1234", name: "QA Apple", age: 26, dateOfBirth: "2000-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
  } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  await page.request.post("/api/me/notices", { data: { safety: true } });
  await page.route(/\/api\/me(\?|$)/, async (route) => {
    const r = await route.fetch(); const j = await r.json();
    if (j.user) { j.user.subscription = "plus"; j.user.billing = Object.assign({}, j.user.billing, { store: "apple", status: "active", cancelable: true, managed: false }); }
    await route.fulfill({ response: r, json: j });
  });
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await page.locator(".tabbar button", { hasText: "You" }).first().click();
  await page.locator('[data-act="open-settings"]').first().click();
  await page.getByTestId("membership-row").click();
  await expect(page.getByRole("heading", { name: "Your membership" })).toBeVisible({ timeout: 30_000 });
  const box = page.locator(".card", { hasText: "Cancel or ask for a refund" });
  await expect(box).toBeVisible();
  await expect(box).toContainText("Apple handles refunds for App Store purchases");
  await expect(box.locator('a[href="https://reportaproblem.apple.com"]')).toBeVisible();
  await expect(page.getByTestId("cancel-membership")).toHaveCount(0);
  await shot(page, "10-membership-apple-steps.png");
});
