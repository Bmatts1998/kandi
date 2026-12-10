"use strict";

// Test-only preload for tests/account-deletion.test.js. Loaded with `node --require` in front of
// src/server.js. Replaces the Stripe client with a fake that records every call to the file named
// by MOCK_STRIPE_LOG. MOCK_STRIPE_MODE=ok cancels everything; MOCK_STRIPE_MODE=fail makes every cancel throw.
// The key in the test env is a placeholder, never a real key. Production never loads this file.

const fs = require("fs");
const billing = require("../src/stripe-billing");

const mode = process.env.MOCK_STRIPE_MODE || "ok";
const log = (entry) => { try { fs.appendFileSync(process.env.MOCK_STRIPE_LOG, JSON.stringify(entry) + "\n"); } catch (_) { /* ignore */ } };

billing.setStripeFactory(() => ({
  subscriptions: {
    async list(params) {
      log({ call: "list", params });
      return {
        has_more: false,
        data: [
          { id: "sub_active", status: "active" },
          { id: "sub_trial", status: "trialing" },
          { id: "sub_pastdue", status: "past_due" },
          { id: "sub_done", status: "canceled" },
        ],
      };
    },
    async cancel(id, params) {
      log({ call: "cancel", id, params });
      if (mode === "fail") { const e = new Error("mock stripe failure"); e.type = "StripeAPIError"; e.statusCode = 500; throw e; }
      return { id, status: "canceled" };
    },
    async retrieve(id) {
      log({ call: "retrieve", id });
      return { id, status: "active" };
    },
  },
}));
