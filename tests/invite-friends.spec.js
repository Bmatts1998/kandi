"use strict";

// Invite screen: add a friend by exact @username (they must accept), then invite a friend/match to a show.
// Also: the Invite entry is in the top bar of every main page, in the classic nav and in nav v2.
// Runs against whichever nav the server is configured with (NAV_V2=1 for the five-tab nav).
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

const stamp = Date.now() % 1000000;

async function signupContext(browser, baseURL, username, name) {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1" });
  const page = await ctx.newPage();
  const res = await page.request.post("/api/signup", { data: { username, email: username + "@example.com", password: "qa-pass-1234", name, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "friends" } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], homeLocation: "Provo, UT", prompts: [{ id: "p1", q: "My go-to set is...", a: "bass" }] } });
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  return { ctx, page };
}

async function openInviteFromTopBar(page) {
  await page.locator(".header .nav-invite").first().click();
  await expect(page.getByRole("heading", { name: "Friends on Raveheart" })).toBeVisible();
}

test.describe("Invite friends (iPhone WebKit)", () => {
  test("Invite is in the top bar of every main page", async ({ browser, baseURL }) => {
    const { ctx, page } = await signupContext(browser, baseURL, "inv_bar_" + stamp, "Bar Tester");
    for (const tab of ["home", "discover", "likes", "events", "you"]) {
      await page.locator('.tabbar [data-act="tab"][data-id="' + tab + '"]').first().click();
      await expect(page.locator(".header .nav-invite").first(), "tab " + tab).toBeVisible();
    }
    if (await page.locator('.tabbar [data-id="matches"]').count()) {
      await page.locator('.tabbar [data-id="matches"]').first().click();
      await expect(page.locator(".header .nav-invite").first(), "Chats").toBeVisible();
    }
    await openInviteFromTopBar(page);
    await expect(page.getByRole("button", { name: /Share invite/ })).toBeVisible();
    await ctx.close();
  });

  test("add a friend by @username (they accept), then invite them to a show", async ({ browser, baseURL }) => {
    const a = await signupContext(browser, baseURL, "inv_amy_" + stamp, "Amy Inviter");
    const bName = "inv_bo_" + stamp;
    const b = await signupContext(browser, baseURL, bName, "Bo Friend");
    const cName = "inv_cy_" + stamp;
    const c = await signupContext(browser, baseURL, cName, "Cy Stranger");

    // A: Invite screen, partial username finds nobody, exact username finds Bo.
    await a.page.locator('.tabbar [data-act="tab"][data-id="discover"]').first().click();
    await openInviteFromTopBar(a.page);
    const search = a.page.locator('[data-field="friendSearch"]');
    await search.fill(bName.slice(0, -2));
    await a.page.locator('[data-act="friend-search"]').click();
    await expect(a.page.locator(".friend-none")).toBeVisible();
    await search.fill("@" + bName);
    await search.press("Enter");
    const row = a.page.locator('.friend-results .friend-row', { hasText: "Bo Friend" });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Add friend" }).click();
    await expect(a.page.locator('.friend-results .friend-row', { hasText: "Bo Friend" }).getByText("Requested")).toBeVisible();

    // Not friends yet: no match until Bo accepts.
    let matches = await (await a.page.request.get("/api/matches")).json();
    expect(matches.matches.length).toBe(0);

    // B: sees the request on the Invite screen (badge on the top-bar icon), accepts it.
    await b.page.reload();
    await expect(b.page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(b.page);
    await expect(b.page.locator(".header .nav-invite .badge").first()).toHaveText("1");
    await openInviteFromTopBar(b.page);
    const req = b.page.locator(".friends-sec .friend-row", { hasText: "Amy Inviter" });
    await expect(req.getByRole("button", { name: "Accept" })).toBeVisible();
    await req.getByRole("button", { name: "Accept" }).click();
    await expect(b.page.locator(".friend-list .friend-row", { hasText: "Amy Inviter" })).toBeVisible();

    // A: now friends. Invite Bo to a show from "Your people" in one tap.
    matches = await (await a.page.request.get("/api/matches")).json();
    expect(matches.matches.length).toBe(1);
    expect(matches.matches[0].matchKind).toBe("friend");
    await a.page.reload();
    await expect(a.page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(a.page);
    await openInviteFromTopBar(a.page);
    const person = a.page.locator(".friend-list .friend-row", { hasText: "Bo Friend" });
    await expect(person).toBeVisible();
    await person.getByRole("button", { name: "Invite to a show" }).click();
    const firstShow = a.page.locator('.show-pick [data-act="invite-person-send"]').first();
    await expect(firstShow).toBeVisible({ timeout: 20_000 });
    await firstShow.click();
    await expect(a.page.locator('.show-pick [data-act="invite-person-send"]').first()).toContainText("Invited");

    // B got a show invite in the chat.
    const bMatches = await (await b.page.request.get("/api/matches")).json();
    const last = bMatches.matches[0].lastMessage;
    expect(last && last.attachType).toBe("show_invite");

    // C is a stranger to A: C can't find A by a partial name, and A never sees C unless typed exactly.
    const cSearch = await (await c.page.request.get("/api/friends/search?q=" + encodeURIComponent("inv_am"))).json();
    expect(cSearch.people).toEqual([]);

    await a.ctx.close(); await b.ctx.close(); await c.ctx.close();
  });

  test("chat screen and profile offer Invite to a show / Add friend", async ({ browser, baseURL }) => {
    const a = await signupContext(browser, baseURL, "inv_dee_" + stamp, "Dee Host");
    const eName = "inv_eli_" + stamp;
    const e = await signupContext(browser, baseURL, eName, "Eli Guest");
    const aId = (await (await a.page.request.get("/api/me")).json()).user.id;
    // Profile of a non-friend: Add friend is offered (sends a request; nothing mass-sent).
    await a.page.goto("/");
    await expect(a.page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(a.page);
    await openInviteFromTopBar(a.page);
    await a.page.locator('[data-field="friendSearch"]').fill(eName);
    await a.page.locator('[data-act="friend-search"]').click();
    await a.page.locator('.friend-results .friend-main', { hasText: "Eli Guest" }).click();
    await expect(a.page.getByRole("button", { name: "Add friend" })).toBeVisible();
    await a.page.getByRole("button", { name: "Add friend" }).click();
    await expect(a.page.locator(".friend-sent")).toHaveText("Friend request sent");
    // Eli accepts through the API; Dee's chat now has Invite to a show.
    const acc = await e.page.request.post("/api/friends/requests/" + aId + "/respond", { data: { accept: true } });
    expect(acc.ok()).toBeTruthy();
    await a.page.reload();
    await expect(a.page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(a.page);
    await a.page.locator(".header .nav-invite").first().click();
    await a.page.locator('.friend-list .friend-row', { hasText: "Eli Guest" }).locator(".friend-main").click();
    await expect(a.page.getByRole("button", { name: "Invite to a show" }).first()).toBeVisible();
    await a.page.getByRole("button", { name: "Message" }).first().click();
    await expect(a.page.locator(".chat-quick").getByRole("button", { name: "Invite to a show" })).toBeVisible();
    await a.ctx.close(); await e.ctx.close();
  });
});
