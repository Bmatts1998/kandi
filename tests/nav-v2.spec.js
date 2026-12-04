"use strict";

// Six-tab navigation (1.3 build 13+). Classic bar stays for older native
// builds and web until NAV_V2 is on, so both are covered here.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

async function login(page, query = "") {
  await page.goto("/" + query);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.locator('[data-field="user"]').fill("vesper");
  await page.locator('[data-field="pass"]').fill("plur-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}

test.describe("Nav v2 (iPhone WebKit)", () => {
  test("six tabs: Home, Discover, Likes, Shows, Map, Profile", async ({ page }) => {
    await login(page, "?nav=v2");
    await expect(page.locator("body")).toHaveClass(/nav-v2/);
    const tabs = page.locator(".tabbar .tab");
    await expect(tabs).toHaveCount(6);
    await expect(tabs).toHaveText([/Home/, /Discover/, /Likes/, /Shows/, /Map/, /Profile/]);
    await expect(page.locator('.tabbar [data-id="matches"]')).toHaveCount(0);
  });

  test("Invite and Chats live in the top bar; Home has an invite card", async ({ page }) => {
    await login(page, "?nav=v2");
    await expect(page.locator(".invite-home")).toBeVisible();
    await page.locator('.tab[data-id="discover"]').click();
    await expect(page.locator(".nav-invite")).toBeVisible();
    await page.locator(".nav-chats").click();
    await expect(page.locator(".nav-back")).toBeVisible();
    await page.locator(".nav-back").click();
    await expect(page.locator('.tab[data-id="discover"]')).toHaveClass(/on/);
    await page.locator(".nav-invite").click();
    await expect(page.getByRole("button", { name: /Share invite/ })).toBeVisible();
  });

  test("Map is a proper tab; Shows still has a map entry", async ({ page }) => {
    await login(page, "?nav=v2");
    await page.locator('.tab[data-id="events"]').click();
    await expect(page.locator(".event-v2").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Start Safety Buddy" })).toBeVisible();
    await expect(page.locator(".crew-cta")).toBeVisible();
    await expect(page.locator('.header [data-act="tab"][data-id="map"]')).toBeVisible();

    await page.locator('.tabbar [data-id="map"]').click();
    await expect(page.locator('.tab[data-id="map"]')).toHaveClass(/on/);
    await expect(page.locator('.tab[data-id="events"]')).not.toHaveClass(/on/);
    await expect(page.locator(".nav-back")).toHaveCount(0);
    await expect(page.locator(".page-title")).toHaveText(/Map/i);

    await page.locator('.tab[data-id="events"]').click();
    await page.locator('.header [data-act="tab"][data-id="map"]').click();
    await expect(page.locator('.tab[data-id="map"]')).toHaveClass(/on/);
    await expect(page.locator(".nav-back")).toHaveCount(0);
    await expect(page.locator(".page-title")).toHaveText(/Map/i);
  });

  test("?nav=v1 restores the classic bar", async ({ page }) => {
    await login(page, "?nav=v1");
    await expect(page.locator("body")).not.toHaveClass(/nav-v2/);
    expect(await page.locator(".tabbar .tab").count()).toBeGreaterThan(5);
  });
});
