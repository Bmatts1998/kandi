"use strict";

const { registerPlugin } = require("@capacitor/core");

const PlayAgeSignals = registerPlugin("PlayAgeSignals", {
  web: () => ({
    requestAgeRange: async () => ({ status: "unavailable", reason: "web", provider: "google_play" }),
  }),
});

module.exports = { PlayAgeSignals };
