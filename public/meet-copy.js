/* Friends vs Dating connection copy. Keeps Friends mode free of "match"/dating language.
   Works in the browser (window.RaveMeetCopy) and in Node (require) so tests share it. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RaveMeetCopy = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function isFriendKind(kind) {
    const v = String(kind || "").trim().toLowerCase();
    return v === "friend" || v === "friends";
  }

  function isFriendsMode(mode) {
    return String(mode || "").trim().toLowerCase() === "friends";
  }

  function kindLabel(kind) {
    if (isFriendKind(kind)) return "Friends";
    if (String(kind || "").trim().toLowerCase() === "date") return "Date match";
    return "";
  }

  function celebrationTitle(kind) {
    return isFriendKind(kind) ? "You're friends now!" : "It's a match";
  }

  function celebrationSub(kind, theirName, myName) {
    if (isFriendKind(kind)) {
      return theirName ? ("Welcome " + theirName + " to your crew") : "Welcome them to your crew";
    }
    const a = myName || "You";
    const b = theirName || "they";
    return a + " and " + b + " liked each other.";
  }

  function welcomeLine(theirName) {
    return theirName ? ("You're friends now! Welcome " + theirName + " to your crew") : "You're friends now! Welcome them to your crew";
  }

  function toastText(kind, theirName) {
    if (isFriendKind(kind)) return welcomeLine(theirName) + ". Check Chats.";
    const label = kindLabel(kind) || "It's a match";
    return label + (theirName ? " with " + theirName : "") + "! Check Chats.";
  }

  function notifPlain(kind, theirName) {
    const who = theirName || "someone";
    if (isFriendKind(kind)) return "You're friends now! Welcome " + who + " to your crew.";
    const label = kindLabel(kind) || "You matched";
    return label + " with " + who + ". Say hi!";
  }

  function chatEmpty(kind) {
    if (isFriendKind(kind)) return "You're friends now. Say hi.";
    if (String(kind || "").trim().toLowerCase() === "date") return "You matched for dating. Say hi.";
    return "You matched on Raveheart. Say hi.";
  }

  function listPreview(kind) {
    if (isFriendKind(kind)) return "You're friends now. Say hi.";
    if (String(kind || "").trim().toLowerCase() === "date") return "Date match. Say hi.";
    return "You matched. Say hi.";
  }

  function unmatchToast(kind) {
    return isFriendKind(kind) ? "You're no longer friends." : "This match ended.";
  }

  function unmatchDoneToast(kind) {
    return isFriendKind(kind) ? "Removed" : "Unmatched";
  }

  function unmatchConfirm(kind, name) {
    const who = name || "this person";
    if (isFriendKind(kind)) {
      return {
        title: "Remove " + who + " as a friend?",
        body: "Your chat will be deleted and you won't see each other again. They won't be told why.",
        okLabel: "Remove friend",
      };
    }
    return {
      title: "Unmatch " + who + "?",
      body: "Your chat will be deleted and you won't see each other again. They won't be told why.",
      okLabel: "Unmatch",
    };
  }

  function unmatchButton(kind) {
    return isFriendKind(kind) ? "Remove friend" : "Unmatch";
  }

  function likeButtonLabel(mode, name) {
    if (isFriendsMode(mode)) return "Add friend";
    return name ? ("Like " + name) : "Like";
  }

  function likeButtonText(mode) {
    return isFriendsMode(mode) ? "Add" : "Like";
  }

  function likeBackLabel(mode) {
    return isFriendsMode(mode) ? "Add back" : "Like back";
  }

  function likeBackSwitchLabel(otherMode) {
    const dest = otherMode === "dating" ? "Dating" : "Friends";
    const verb = otherMode === "friends" ? "add back" : "like back";
    return "Switch to " + dest + " and " + verb;
  }

  function likedSheetSub(mode) {
    if (isFriendsMode(mode)) return "If they add you back, you'll be friends and can start chatting.";
    return "If they like you back, you'll match and can start chatting.";
  }

  function likeSheetTitle(mode, typeTarget) {
    if (isFriendsMode(mode)) return "Add this " + (typeTarget || "person");
    return "Like this " + (typeTarget || "photo");
  }

  function likeSheetSub(mode, name) {
    if (isFriendsMode(mode)) return "Send a friend add to " + (name || "them") + ", or add a short comment.";
    return "Send a like to " + (name || "them") + ", or add a short comment.";
  }

  function sendLikeLabel(mode, likesLeft, isPlus) {
    const verb = isFriendsMode(mode) ? "Add friend" : "Send like";
    if (isPlus) return verb;
    const n = likesLeft == null ? "" : likesLeft;
    return verb + (n === "" ? "" : " · " + n + " left");
  }

  function chatsEmptyTitle() {
    return "No chats yet";
  }

  function chatsEmptyBody() {
    return "When you and another raver connect, you can chat here. Friends and dates show up in this list.";
  }

  function newChatsLabel() {
    return "New chats";
  }

  function newChatAria() {
    return "New chat";
  }

  function activitySub() {
    return "Likes, friends, dates, comments and follows";
  }

  function notifsEmptyBody() {
    return "Likes, friends, dates, comments, follows, and safety alerts show up here.";
  }

  function inviteListLabel() {
    return "Your people";
  }

  function inviteEmpty() {
    return "When you connect with someone, you can invite them here. Until then, share the link.";
  }

  function inviteLead() {
    return "Send a chat invite to a friend or date, or share a link for people who aren't on Raveheart yet.";
  }

  function hiddenLikeHint(plusHint) {
    if (plusHint) return "See who with Raveheart+";
    return "Keep exploring Discover. If you connect back, you can start chatting.";
  }

  function likesYouLockedHint() {
    return "Keep adding and liking people in Discover. If one of them connected with you too, you can start chatting.";
  }

  return {
    isFriendKind,
    isFriendsMode,
    kindLabel,
    celebrationTitle,
    celebrationSub,
    welcomeLine,
    toastText,
    notifPlain,
    chatEmpty,
    listPreview,
    unmatchToast,
    unmatchDoneToast,
    unmatchConfirm,
    unmatchButton,
    likeButtonLabel,
    likeButtonText,
    likeBackLabel,
    likeBackSwitchLabel,
    likedSheetSub,
    likeSheetTitle,
    likeSheetSub,
    sendLikeLabel,
    chatsEmptyTitle,
    chatsEmptyBody,
    newChatsLabel,
    newChatAria,
    activitySub,
    notifsEmptyBody,
    inviteListLabel,
    inviteEmpty,
    inviteLead,
    hiddenLikeHint,
    likesYouLockedHint,
  };
});
