"use strict";

const { registerPlugin } = require("@capacitor/core");

const DeclaredAgeRange = registerPlugin("DeclaredAgeRange", {
  web: () => ({
    requestAgeRange: async () => ({ status: "unavailable", reason: "web" }),
    getRegulatoryFeatures: async () => ({ status: "unavailable", reason: "web", compiled: false, features: [] }),
    requestSignificantChange: async () => ({ status: "unavailable", reason: "web" }),
  }),
});

module.exports = { DeclaredAgeRange };
