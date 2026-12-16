"use strict";

// Inline profile editing on your own profile (Dec 15 2026): tap a field, edit it in place, Save or Cancel.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

// Local-only test accounts. Fresh sign-ups land in profile setup, so finish the profile through the API first.
async function signupLocal(request, username) {
  const res = await request.post("/api/signup", {
    data: {
      username, password: "test-pass-123", name: "Inline " + username, age: 25, dateOfBirth: "2001-01-15",
      zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both",
    },
  });
  expect(res.ok()).toBeTruthy();
  const user = (await res.json()).user;
  const done = await request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "goto", q: "My go-to set is...", a: "House all night" }] } });
  expect(done.ok()).toBeTruthy();
  return user;
}

async function login(page, username, password) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.locator('[data-field="user"]').fill(username);
  await page.locator('[data-field="pass"]').fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}

async function dismissGenderPrompt(page) {
  const later = page.getByRole("dialog", { name: "Two quick questions" }).getByRole("button", { name: "Not now" });
  try { await later.waitFor({ state: "visible", timeout: 3000 }); await later.click(); } catch {}
}

async function openYou(page) {
  await dismissGenderPrompt(page);
  await page.locator('[data-act="tab"][data-id="you"]').click();
  await expect(page.locator(".pf-page .ie-hit").first()).toBeVisible({ timeout: 20_000 });
}

async function meViaApi(page) {
  return page.evaluate(async () => (await (await fetch("/api/me")).json()).user);
}

// Opens someone's profile through the app's own open-profile action.
async function openProfile(page, id) {
  await page.evaluate((id) => {
    const b = document.createElement("button");
    b.setAttribute("data-act", "open-profile");
    b.setAttribute("data-id", String(id));
    b.id = "spec-open-profile";
    b.textContent = "open";
    b.style.cssText = "position:fixed;top:0;left:0;z-index:99999";
    document.getElementById("app").appendChild(b);
  }, id);
  await page.locator("#spec-open-profile").click();
  await expect(page.locator(".overlay .pf-page")).toBeVisible({ timeout: 20_000 });
}

test.describe("Inline profile editing (iPhone WebKit)", () => {
  test("tap a field, edit it in place, Save keeps it; Cancel throws it away", async ({ page, request }) => {
    const stamp = Date.now().toString(36);
    await signupLocal(request, "iesave" + stamp);
    await login(page, "iesave" + stamp, "test-pass-123");
    await openYou(page);

    // No Edit Profile screen is needed: the field opens right on the profile.
    await page.locator('.ie-hit[data-id="bio"]').click();
    await expect(page.locator('[data-ie-editor="bio"]')).toBeVisible();
    await expect(page.locator(".overlay .header", { hasText: "Edit Profile" })).toHaveCount(0);
    const bio = "Inline bio " + stamp;
    await page.locator('[data-ie-editor="bio"] textarea').fill(bio);
    await page.locator('[data-act="ie-save"][data-id="bio"]').click();
    await expect(page.locator("#pf-about .prof-bio")).toHaveText(bio);
    await expect(page.locator("#pf-about .ie-saved")).toBeVisible();
    expect((await meViaApi(page)).bio).toBe(bio);

    // Cancel leaves the saved value alone.
    await page.locator('.ie-hit[data-id="bio"]').click();
    await page.locator('[data-ie-editor="bio"] textarea').fill("Throw this away");
    await page.locator('[data-act="ie-cancel"][data-id="bio"]').click();
    await expect(page.locator('[data-ie-editor="bio"]')).toHaveCount(0);
    await expect(page.locator("#pf-about .prof-bio")).toHaveText(bio);
    expect((await meViaApi(page)).bio).toBe(bio);

    // Name in the header, and a chip field (pronouns).
    await page.locator('.ie-hit[data-id="name"]').click();
    await page.locator('[data-ie-editor="name"] input').fill("Renamed " + stamp.slice(-4));
    await page.locator('[data-act="ie-save"][data-id="name"]').click();
    await expect(page.locator('.ie-hit[data-id="name"]')).toContainText("Renamed " + stamp.slice(-4));
    await page.locator('.ie-hit[data-id="pronouns"]').click();
    await page.locator('[data-ie-editor="pronouns"] .chip', { hasText: "they/them" }).click();
    await page.locator('[data-act="ie-save"][data-id="pronouns"]').click();
    await expect(page.locator('.ie-hit[data-id="pronouns"]')).toContainText("they/them");
    const me = await meViaApi(page);
    expect(me.name).toBe("Renamed " + stamp.slice(-4));
    expect(me.pronouns).toBe("they/them");

    // The old Edit Profile screen is still reachable as a fallback.
    await page.locator('[data-act="edit-profile"]').first().click();
    await expect(page.locator(".overlay .header", { hasText: "Edit Profile" })).toBeVisible();
  });

  // The service worker is blocked here so the mocked server rejection reaches the page route.
  test.describe("server rejection", () => {
    test.use({ serviceWorkers: "block" });
    test("validation errors show inline and nothing is saved", async ({ page, request }) => {
    const stamp = Date.now().toString(36);
    await signupLocal(request, "ieval" + stamp);
    await login(page, "ieval" + stamp, "test-pass-123");
    await openYou(page);
    const before = await meViaApi(page);

    // 18+ rule (client check, same message as Edit Profile).
    await page.locator('.ie-hit[data-id="age"]').click();
    await page.locator('[data-ie-editor="age"] input').fill("16");
    await page.locator('[data-act="ie-save"][data-id="age"]').click();
    await expect(page.locator('[data-ie-editor="age"] .ie-err')).toHaveText("Raveheart is 18+. Enter an age between 18 and 99.");
    expect((await meViaApi(page)).age).toBe(before.age);
    await page.locator('[data-act="ie-cancel"][data-id="age"]').click();

    // Name too short.
    await page.locator('.ie-hit[data-id="name"]').click();
    await page.locator('[data-ie-editor="name"] input').fill("A");
    await page.locator('[data-act="ie-save"][data-id="name"]').click();
    await expect(page.locator('[data-ie-editor="name"] .ie-err')).toHaveText("Name is required.");
    expect((await meViaApi(page)).name).toBe(before.name);
    await page.locator('[data-act="ie-cancel"][data-id="name"]').click();

    // A server-side rejection is shown inline in the same editor and the editor stays open.
    await page.route("**/api/me", async (route) => {
      if (route.request().method() === "PUT") {
        await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Server said no.", field: "bio" }) });
      } else await route.continue();
    });
    await page.locator('.ie-hit[data-id="bio"]').click();
    await page.locator('[data-ie-editor="bio"] textarea').fill("Anything");
    await page.locator('[data-act="ie-save"][data-id="bio"]').click();
    await expect(page.locator('[data-ie-editor="bio"] .ie-err')).toHaveText("Server said no.");
    await expect(page.locator('[data-ie-editor="bio"] textarea')).toHaveValue("Anything");
    await page.unroute("**/api/me");

    // Bad social link.
    const social = page.locator('[data-act="ie-open"][data-id="socials"]').first();
    await social.click();
    await page.locator('[data-field="editInstagram"]').fill("not a handle!!");
    await page.locator('[data-act="ie-save"][data-id="socials"]').click();
    await expect(page.locator('[data-ie-editor="socials"] .ie-err')).toContainText("Instagram must be");
    });
  });

  test("photos can be edited in place on your own profile", async ({ page, request }) => {
    const stamp = Date.now().toString(36);
    await signupLocal(request, "iephoto" + stamp);
    await login(page, "iephoto" + stamp, "test-pass-123");
    await openYou(page);
    await expect(page.locator(".scroll .photo-editor")).toHaveCount(0);
    await page.locator('.ie-sec-btn[data-id="photos"]').click();
    await expect(page.locator('[data-ie-editor="photos"] .photo-editor')).toBeVisible();
    await expect(page.locator('[data-ie-editor="photos"] .photo-slot.add').first()).toBeVisible();
    await page.locator('[data-ie-editor="photos"] [data-act="ie-cancel"]').click();
    await expect(page.locator(".scroll .photo-editor")).toHaveCount(0);
  });

  test("someone else's profile has no inline editing", async ({ page, request }) => {
    const stamp = Date.now().toString(36);
    const other = await signupLocal(request, "ieother" + stamp);
    await signupLocal(request, "ieview" + stamp);
    await login(page, "ieview" + stamp, "test-pass-123");
    await dismissGenderPrompt(page);
    await openProfile(page, other.id);
    await expect(page.locator(".overlay .header")).toContainText(other.name);
    await expect(page.locator(".overlay [data-act^=\"ie-\"]")).toHaveCount(0);
    await expect(page.locator(".overlay .ie-hit, .overlay .ie-add, .overlay .ie-editor")).toHaveCount(0);
    await expect(page.locator('.overlay [data-act="edit-profile"]')).toHaveCount(0);
  });
});
