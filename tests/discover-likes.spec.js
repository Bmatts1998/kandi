"use strict";

// Discover must not reshowe someone you already liked, and a second like
// must not toast an error or spend another daily like. Covers both navs.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

async function signup(page, prefix) {
  const username = (prefix + Date.now().toString(36)).slice(0, 20).toLowerCase();
  const res = await page.request.post("/api/signup", {
    data: {
      username,
      email: username + "@example.com",
      password: "qa-pass-1234",
      name: "Like Tester",
      age: 25,
      dateOfBirth: "2001-01-15",
      zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"],
      meetIntent: "both",
    },
  });
  expect(res.ok()).toBeTruthy();
  const me = await page.request.put("/api/me", {
    data: { vibes: ["dubstep"], looking: ["dates", "friends"], homeLocation: "Provo, UT", prompts: [{ id: "p1", q: "My go-to set is...", a: "bass" }] },
  });
  expect(me.ok()).toBeTruthy();
  return username;
}

async function openDiscover(page, query) {
  await page.goto("/" + (query || ""));
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await page.locator('.tabbar [data-id="discover"], .tab[data-id="discover"]').first().click();
  await expect(page.locator(".disco-actions .round.like, .float-actions .round.like, .empty")).toBeVisible({ timeout: 20_000 });
}

async function toastText(page) {
  const el = page.locator("#kandi-toast.show");
  if (await el.count()) return (await el.textContent()) || "";
  return "";
}

for (const nav of [
  { name: "classic nav", query: "?nav=v1" },
  { name: "nav v2", query: "?nav=v2" },
]) {
  test(`Discover drops a liked profile and a repeat like is silent (${nav.name})`, async ({ page }) => {
    await signup(page, "dls_");
    const before = await (await page.request.get("/api/discover")).json();
    const first = (before.people || [])[0];
    expect(first, "Discover should have at least one profile (seeded demos)").toBeTruthy();
    const likesBefore = before.likesLeft;
    const targetId = Number(first.id);
    const targetName = first.name;

    await openDiscover(page, nav.query);
    const likeBtn = page.locator('.disco-actions [data-act="want-like"], .float-actions [data-act="want-like"]').first();
    await expect(likeBtn).toBeVisible();
    await likeBtn.click();

    // Card should move on; the liked name should not stay as the current Discover profile.
    await expect(page.locator("#kandi-toast.show.err")).toHaveCount(0);
    expect(await toastText(page)).not.toMatch(/already liked/i);

    const mid = await (await page.request.get("/api/discover")).json();
    expect((mid.people || []).some((p) => Number(p.id) === targetId)).toBeFalsy();
    const leftAfterFirst = mid.likesLeft;

    // Repeat like through the API (same path the button uses) must be idempotent.
    const again = await page.request.post("/api/like", {
      data: { userId: targetId, type: "photo", targetId: "0", comment: "", mode: "friends" },
    });
    expect(again.ok()).toBeTruthy();
    const body = await again.json();
    expect(body.ok).toBeTruthy();
    expect(body.already).toBeTruthy();
    expect(body.likesLeft).toBe(leftAfterFirst);

    await page.reload();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(page);
    await page.locator('.tabbar [data-id="discover"], .tab[data-id="discover"]').first().click();
    await expect(page.locator("#kandi-toast.show.err")).toHaveCount(0);
    expect(await toastText(page)).not.toMatch(/already liked/i);
    if (targetName) {
      const headline = page.locator(".disco-actions, .stack .nm, .who .nm, .photo .nm");
      // The current card, if any, should not be the person we already liked.
      const currentLike = page.locator(`.disco-actions [data-act="want-like"][data-id="${targetId}"], .float-actions [data-act="want-like"][data-id="${targetId}"]`);
      await expect(currentLike).toHaveCount(0);
    }

    // Cleanup throwaway account when possible.
    const me = await (await page.request.get("/api/me")).json();
    const username = me.user && me.user.username;
    if (username) {
      await page.request.delete("/api/account", { data: { username, confirm: "DELETE" } });
    }

    // Silence unused in some browsers
    void likesBefore;
  });
}
