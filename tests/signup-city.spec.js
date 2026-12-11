"use strict";

const { test, expect } = require("@playwright/test");

async function openSignup(page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).first().click();
  await expect(page.locator("#f-name")).toBeVisible({ timeout: 30_000 });
}

async function fillSignupExceptCity(page, u) {
  await page.locator("#f-name").fill("City Tester");
  await page.locator("#f-dob").fill("2000-01-15");
  await page.locator('[data-act="pick-iam"]').first().click();
  await page.locator('[data-act="pick-showme"]').first().click();
  await page.locator("#f-zip").fill("84601");
  await page.locator("#f-email").fill(u + "@example.com");
  await page.locator("#f-user").fill(u);
  await page.locator("#f-pass").fill("test-pass-123");
  await page.locator('[data-act="set-signup-intent"]').first().click();
  await page.locator('[data-act="toggle-agree-terms"]').check();
}

async function pickSignupCity(page, query, label) {
  const inp = page.locator('[data-city-input="signup"]');
  await inp.fill(query);
  const opt = page.locator(`[data-city-results="signup"] [data-act="city-pick"][data-label="${label}"]`).first();
  await expect(opt).toBeVisible({ timeout: 15_000 });
  await opt.click();
  await expect(page.locator('[data-testid="signup-city"]')).toContainText(label);
}

test("signup form has the required Where do you live? city picker", async ({ page }) => {
  await openSignup(page);
  await expect(page.getByText("Where do you live?")).toBeVisible();
  await expect(page.locator('[data-city-input="signup"]')).toBeVisible();
  const u = "scui" + (Date.now() % 100000);
  await fillSignupExceptCity(page, u);
  let sent = 0;
  page.on("request", (r) => { if (r.url().includes("/api/signup")) sent++; });
  await page.locator('[data-act="signup"]').click();
  await expect(page.locator(".err", { hasText: "Pick the city you live in." })).toBeVisible();
  expect(sent).toBe(0);
});

test("picking a Utah city on signup saves it and onboarding skips Where do you live?", async ({ page }) => {
  await openSignup(page);
  const u = "scok" + (Date.now() % 100000);
  await fillSignupExceptCity(page, u);
  await pickSignupCity(page, "provo", "Provo, UT");
  const resp = page.waitForResponse((r) => r.url().includes("/api/signup"));
  await page.locator('[data-act="signup"]').click();
  const r = await resp;
  expect(r.status()).toBe(200);
  const body = JSON.parse(r.request().postData());
  expect(body.homeLocation).toBe("Provo, UT");
  await expect(page.locator('[data-act="onboard-next"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "What's your sound?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where do you live?" })).toHaveCount(0);
  const me = await (await page.request.get("/api/me")).json();
  expect(me.user.homeLocation).toBe("Provo, UT");
});

test("picking a California city on signup is refused with the Utah-only message and no account is created", async ({ page }) => {
  await openSignup(page);
  const u = "scca" + (Date.now() % 100000);
  await fillSignupExceptCity(page, u);
  const inp = page.locator('[data-city-input="signup"]');
  await inp.fill("los angeles");
  await page.locator('[data-city-results="signup"] [data-act="city-pick"][data-label="Los Angeles, CA"]').first().click();
  await expect(page.locator('[data-city-err="signup"]')).toContainText("Raveheart is only open in Utah right now. We'll let you know when we expand.");
  await expect(page.locator('[data-testid="signup-city"]')).toHaveCount(0);
  let sent = 0;
  page.on("request", (r) => { if (r.url().includes("/api/signup")) sent++; });
  await page.locator('[data-act="signup"]').click();
  await expect(page.locator(".err", { hasText: "Pick the city you live in." })).toBeVisible();
  expect(sent).toBe(0);
  const login = await page.request.post("/api/login", { data: { username: u, password: "test-pass-123" } });
  expect(login.status()).toBe(401);
});
