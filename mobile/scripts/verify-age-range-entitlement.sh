#!/usr/bin/env bash
# Warn-only check: does the built App.app carry com.apple.developer.declared-age-range?
# Usage: verify-age-range-entitlement.sh <path-to-App.app>
# Always exits 0. It never fails a build (Boston turns the capability on after the Apple account
# moves to Raveheart LLC). CODESIGN can be set to a different codesign binary (the tests use a stub).
set -uo pipefail
KEY="com.apple.developer.declared-age-range"
APP="${1:-}"
CODESIGN_BIN="${CODESIGN:-codesign}"

if [ -z "${APP}" ] || [ ! -d "${APP}" ]; then
  echo "::warning title=Declared Age Range::Could not check the Declared Age Range entitlement: app bundle not found (${APP:-no path given}). Build continues."
  exit 0
fi

ENTS="$("${CODESIGN_BIN}" -d --entitlements :- "${APP}" 2>/dev/null || true)"
if printf '%s' "${ENTS}" | grep -q "${KEY}"; then
  echo "Declared Age Range entitlement (${KEY}) is present in the built app."
else
  echo "::warning title=Declared Age Range::This build does NOT include the ${KEY} entitlement. On iPhone the age request will return unavailable, so Apple's age range is never received. Enable the Declared Age Range capability on the App ID, refresh APPSTORE_PROFILE_BASE64, then rebuild. Warn only: this build was not failed."
fi
exit 0
