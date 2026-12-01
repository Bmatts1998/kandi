"use strict";

const { test, describe } = require("node:test");
const assert = require("node:assert");
const copy = require("../public/meet-copy.js");

function assertNoDatingLanguage(text) {
  const s = String(text || "");
  assert.doesNotMatch(s, /\bmatch(?:ed|es|ing)?\b/i, "friends copy should not say match: " + s);
  assert.doesNotMatch(s, /\bdate\b|\bdating\b|\bheart\b/i, "friends copy should not use dating language: " + s);
  assert.doesNotMatch(s, /it's a match/i, s);
}

describe("friends vs dating connection copy", () => {
  test("kind labels: Friends has no match wording; dating stays Date match", () => {
    assert.strictEqual(copy.kindLabel("friend"), "Friends");
    assert.strictEqual(copy.kindLabel("date"), "Date match");
    assert.strictEqual(copy.kindLabel(""), "");
    assertNoDatingLanguage(copy.kindLabel("friend"));
  });

  test("celebration welcome for a friends connection", () => {
    assert.strictEqual(copy.celebrationTitle("friend"), "You're friends now!");
    assert.strictEqual(copy.celebrationSub("friend", "Andrew"), "Welcome Andrew to your crew");
    assert.strictEqual(copy.welcomeLine("Andrew"), "You're friends now! Welcome Andrew to your crew");
    assertNoDatingLanguage(copy.celebrationTitle("friend"));
    assertNoDatingLanguage(copy.celebrationSub("friend", "Andrew"));
    assertNoDatingLanguage(copy.welcomeLine("Sally"));
  });

  test("dating celebration is unchanged", () => {
    assert.strictEqual(copy.celebrationTitle("date"), "It's a match");
    assert.strictEqual(copy.celebrationSub("date", "Riley", "Boston"), "Boston and Riley liked each other.");
    assert.match(copy.toastText("date", "Riley"), /It's a match|Date match/);
    assert.match(copy.notifPlain("date", "Riley"), /Date match with Riley/);
    assert.strictEqual(copy.chatEmpty("date"), "You matched for dating. Say hi.");
  });

  test("toasts, notifications, list and chat empty states drop match language in friends mode", () => {
    assert.strictEqual(copy.toastText("friend", "Andrew"), "You're friends now! Welcome Andrew to your crew. Check Chats.");
    assert.strictEqual(copy.notifPlain("friend", "Andrew"), "You're friends now! Welcome Andrew to your crew.");
    assert.strictEqual(copy.chatEmpty("friend"), "You're friends now. Say hi.");
    assert.strictEqual(copy.listPreview("friend"), "You're friends now. Say hi.");
    for (const s of [copy.toastText("friend", "A"), copy.notifPlain("friend", "A"), copy.chatEmpty("friend"), copy.listPreview("friend"), copy.chatsEmptyTitle(), copy.chatsEmptyBody(), copy.newChatsLabel()]) {
      assertNoDatingLanguage(s);
    }
  });

  test("like / add button labels follow Discover mode", () => {
    assert.strictEqual(copy.likeButtonLabel("friends", "Jade"), "Add friend");
    assert.strictEqual(copy.likeButtonLabel("dating", "Jade"), "Like Jade");
    assert.strictEqual(copy.likeButtonText("friends"), "Add");
    assert.strictEqual(copy.likeButtonText("dating"), "Like");
    assert.strictEqual(copy.likeBackLabel("friends"), "Add back");
    assert.strictEqual(copy.likeBackLabel("dating"), "Like back");
    assert.match(copy.likeBackSwitchLabel("friends"), /add back/i);
    assert.match(copy.likeBackSwitchLabel("dating"), /like back/i);
    assertNoDatingLanguage(copy.likeButtonLabel("friends", "Jade"));
    assertNoDatingLanguage(copy.likedSheetSub("friends"));
    assertNoDatingLanguage(copy.sendLikeLabel("friends", 3, false));
  });

  test("unmatch language is remove-friend in friends connections", () => {
    const conf = copy.unmatchConfirm("friend", "Jade");
    assert.match(conf.title, /Remove Jade as a friend/);
    assert.strictEqual(conf.okLabel, "Remove friend");
    assert.strictEqual(copy.unmatchButton("friend"), "Remove friend");
    assert.strictEqual(copy.unmatchToast("friend"), "You're no longer friends.");
    assert.strictEqual(copy.unmatchDoneToast("friend"), "Removed");
    assertNoDatingLanguage(conf.title);
    assertNoDatingLanguage(conf.okLabel);
    assert.strictEqual(copy.unmatchButton("date"), "Unmatch");
    assert.strictEqual(copy.unmatchToast("date"), "This match ended.");
  });
});
