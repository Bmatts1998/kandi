"use strict";

// The one-time safety-awareness notice opens over the app after login and
// blocks taps. Dismiss it (it can stack once per account) before navigating.
async function clearNotices(page) {
  const ack = page.locator('[data-act="ack-safety-notice"]');
  try { await ack.first().waitFor({ state: "visible", timeout: 3000 }); } catch { return; }
  for (let i = 0; i < 4; i++) {
    if (await ack.first().isVisible().catch(() => false)) {
      await ack.first().click();
      await page.waitForTimeout(250);
    } else break;
  }
}

module.exports = { clearNotices };
