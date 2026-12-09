package com.marshandbarb.kandi.agesignals;

import com.google.android.play.agesignals.model.AgeRangeSource;
import com.google.android.play.agesignals.model.AgeSignalsErrorCode;
import com.google.android.play.agesignals.model.AgeSignalsStatus;
import com.google.android.play.agesignals.model.SignificantChangeStatus;

import java.util.HashMap;
import java.util.Map;

/**
 * Turns Play Age Signals results into the same JSON shape the iOS DeclaredAgeRange
 * plugin returns, so the web client and POST /api/age-check treat both stores alike.
 *
 * Result statuses sent to the server:
 *   sharing     an age range Google Play shared (lowerBound / upperBound). 18+ is an adult
 *               result; an upper bound under 18 is a minor (the server blocks the account).
 *   declined    the user or parent did not share (NOT_SHARED). Falls back to the 18+
 *               birthdate and selfie review, same as an iOS decline.
 *   unavailable no signal: Play verification still needed, an API/Play Store error, an app not
 *               installed from Play, no activity. Falls back like an iOS "unavailable".
 *   review      the signal can't be trusted or understood (unknown sharing status, shared but
 *               no age range, supervised account that doesn't read as a minor, pending or
 *               declined parental approval, an open band that isn't 18+). The server restricts
 *               the account with the selfie gate until a person reviews it.
 *
 * Nothing here ever reads, keeps or sends a birth date or an exact age.
 */
final class AgeSignalsMapper {
    static final String PROVIDER = "google_play";
    private static final int ADULT_AGE = 18;

    private AgeSignalsMapper() {}

    private static Map<String, Object> base(String status, String reason) {
        Map<String, Object> m = new HashMap<>();
        m.put("status", status);
        m.put("provider", PROVIDER);
        if (reason != null && !reason.isEmpty()) m.put("reason", reason);
        return m;
    }

    static Map<String, Object> unavailable(String reason) {
        return base("unavailable", reason);
    }

    static Map<String, Object> review(String reason) {
        return base("review", reason);
    }

    /**
     * Step 1 (requestAgeSignalsAccess). Returns null when age signals are shared and
     * checkAgeSignals() should be called; otherwise the final result.
     */
    static Map<String, Object> fromAccessStatus(Integer status) {
        if (status == null) return review("unknown_status");
        switch (status) {
            case AgeSignalsStatus.SHARED:
                return null;
            case AgeSignalsStatus.NOT_SHARED:
                return base("declined", "not_shared");
            case AgeSignalsStatus.VERIFICATION_REQUIRED:
                // Regulated region (e.g. Utah) and this Google account hasn't verified yet:
                // Play has no age to share. Same as no signal; we ask again next launch.
                return unavailable("verification_required");
            default:
                return review("unknown_status");
        }
    }

    /** Step 2 (checkAgeSignals). */
    static Map<String, Object> fromSignals(Integer lower, Integer upper, Integer source, Integer significantChange) {
        // A closed range that tops out under 18 is a minor, whoever manages the account.
        if (upper != null && upper < ADULT_AGE) {
            return sharing(lower, upper, source);
        }
        if (lower == null) {
            // Shared, but Play gave no range.
            return review("no_age_range");
        }
        if (significantChange != null
                && (significantChange == SignificantChangeStatus.PENDING
                || significantChange == SignificantChangeStatus.DECLINED)) {
            return review(significantChange == SignificantChangeStatus.PENDING
                    ? "significant_change_pending" : "significant_change_declined");
        }
        if (source != null && source == AgeRangeSource.TIER_B) {
            // A guardian-managed account whose range isn't under 18: not something we can read as an adult.
            return review("supervised_not_minor");
        }
        if (lower >= ADULT_AGE) {
            return sharing(lower, upper, source);
        }
        // Open band that starts under 18, for example a custom range whose top band is "15+".
        return review("range_not_18_plus");
    }

    private static Map<String, Object> sharing(Integer lower, Integer upper, Integer source) {
        Map<String, Object> m = base("sharing", null);
        if (lower != null) m.put("lowerBound", lower);
        if (upper != null) m.put("upperBound", upper);
        m.put("declaration", sourceName(source));
        return m;
    }

    static String sourceName(Integer source) {
        if (source == null) return "";
        switch (source) {
            case AgeRangeSource.TIER_A: return "google_tier_a";
            case AgeRangeSource.TIER_B: return "google_tier_b";
            case AgeRangeSource.TIER_C: return "google_tier_c";
            case AgeRangeSource.TIER_D: return "google_tier_d";
            default: return "";
        }
    }

    /** API errors: never a hard failure for the user; the server falls back like iOS "unavailable". */
    static Map<String, Object> fromErrorCode(int code) {
        String reason;
        switch (code) {
            case AgeSignalsErrorCode.API_NOT_AVAILABLE: reason = "api_not_available"; break;
            case AgeSignalsErrorCode.PLAY_STORE_NOT_FOUND: reason = "play_store_not_found"; break;
            case AgeSignalsErrorCode.NETWORK_ERROR: reason = "network_error"; break;
            case AgeSignalsErrorCode.PLAY_SERVICES_NOT_FOUND: reason = "play_services_not_found"; break;
            case AgeSignalsErrorCode.CANNOT_BIND_TO_SERVICE: reason = "cannot_bind"; break;
            case AgeSignalsErrorCode.PLAY_STORE_VERSION_OUTDATED: reason = "play_store_outdated"; break;
            case AgeSignalsErrorCode.PLAY_SERVICES_VERSION_OUTDATED: reason = "play_services_outdated"; break;
            case AgeSignalsErrorCode.CLIENT_TRANSIENT_ERROR: reason = "transient_error"; break;
            case AgeSignalsErrorCode.APP_NOT_OWNED: reason = "app_not_owned"; break;
            case AgeSignalsErrorCode.SDK_VERSION_OUTDATED: reason = "sdk_outdated"; break;
            case AgeSignalsErrorCode.DEVICE_NOT_SUPPORTED: reason = "device_not_supported"; break;
            default: reason = "error"; break;
        }
        return unavailable(reason);
    }
}
