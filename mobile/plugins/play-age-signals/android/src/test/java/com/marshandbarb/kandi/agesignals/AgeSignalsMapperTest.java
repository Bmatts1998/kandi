package com.marshandbarb.kandi.agesignals;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;

import com.google.android.play.agesignals.model.AgeRangeSource;
import com.google.android.play.agesignals.model.AgeSignalsErrorCode;
import com.google.android.play.agesignals.model.AgeSignalsStatus;
import com.google.android.play.agesignals.model.SignificantChangeStatus;

import java.util.Map;

import org.junit.Test;

public class AgeSignalsMapperTest {
    private static final int NONE = SignificantChangeStatus.UNSPECIFIED;

    @Test public void sharedContinuesToCheck() {
        assertNull(AgeSignalsMapper.fromAccessStatus(AgeSignalsStatus.SHARED));
    }

    @Test public void notSharedIsDeclined() {
        assertEquals("declined", AgeSignalsMapper.fromAccessStatus(AgeSignalsStatus.NOT_SHARED).get("status"));
    }

    @Test public void verificationRequiredIsUnavailable() {
        Map<String, Object> m = AgeSignalsMapper.fromAccessStatus(AgeSignalsStatus.VERIFICATION_REQUIRED);
        assertEquals("unavailable", m.get("status"));
        assertEquals("verification_required", m.get("reason"));
    }

    @Test public void unknownSharingStatusIsReview() {
        assertEquals("review", AgeSignalsMapper.fromAccessStatus(AgeSignalsStatus.UNSPECIFIED).get("status"));
        assertEquals("review", AgeSignalsMapper.fromAccessStatus(null).get("status"));
        assertEquals("review", AgeSignalsMapper.fromAccessStatus(42).get("status"));
    }

    @Test public void adultSharesRange() {
        Map<String, Object> m = AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_A, null);
        assertEquals("sharing", m.get("status"));
        assertEquals(18, m.get("lowerBound"));
        assertFalse(m.containsKey("upperBound"));
        assertEquals("google_tier_a", m.get("declaration"));
        assertEquals("google_play", m.get("provider"));
    }

    @Test public void verifiedAdultTiersAreAdults() {
        assertEquals("sharing", AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_C, null).get("status"));
        assertEquals("sharing", AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_D, NONE).get("status"));
    }

    @Test public void closedRangeUnder18IsMinor() {
        Map<String, Object> m = AgeSignalsMapper.fromSignals(16, 17, AgeRangeSource.TIER_A, null);
        assertEquals("sharing", m.get("status"));
        assertEquals(17, m.get("upperBound"));
        assertEquals("sharing", AgeSignalsMapper.fromSignals(0, 12, AgeRangeSource.TIER_B, null).get("status"));
    }

    @Test public void supervisedMinorIsMinorEvenWithPendingApproval() {
        Map<String, Object> m = AgeSignalsMapper.fromSignals(13, 15, AgeRangeSource.TIER_B, SignificantChangeStatus.PENDING);
        assertEquals("sharing", m.get("status"));
        assertEquals(15, m.get("upperBound"));
    }

    @Test public void adultWithPendingOrDeclinedSignificantChangeIsReview() {
        assertEquals("review", AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_A, SignificantChangeStatus.PENDING).get("status"));
        assertEquals("review", AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_A, SignificantChangeStatus.DECLINED).get("status"));
        assertEquals("sharing", AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_A, SignificantChangeStatus.APPROVED).get("status"));
    }

    @Test public void supervisedAccountThatIsNotAMinorIsReview() {
        assertEquals("review", AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_B, null).get("status"));
    }

    @Test public void sharedWithoutRangeIsReview() {
        assertEquals("review", AgeSignalsMapper.fromSignals(null, null, null, null).get("status"));
    }

    @Test public void openBandBelow18IsReview() {
        // e.g. Play Console custom ranges whose top band is "15+": not proof of 18+.
        Map<String, Object> m = AgeSignalsMapper.fromSignals(15, null, AgeRangeSource.TIER_A, null);
        assertEquals("review", m.get("status"));
        assertEquals("range_not_18_plus", m.get("reason"));
    }

    @Test public void apiErrorsFallBackToUnavailable() {
        int[] codes = {
            AgeSignalsErrorCode.API_NOT_AVAILABLE, AgeSignalsErrorCode.PLAY_STORE_NOT_FOUND,
            AgeSignalsErrorCode.NETWORK_ERROR, AgeSignalsErrorCode.PLAY_SERVICES_NOT_FOUND,
            AgeSignalsErrorCode.CANNOT_BIND_TO_SERVICE, AgeSignalsErrorCode.PLAY_STORE_VERSION_OUTDATED,
            AgeSignalsErrorCode.PLAY_SERVICES_VERSION_OUTDATED, AgeSignalsErrorCode.CLIENT_TRANSIENT_ERROR,
            AgeSignalsErrorCode.APP_NOT_OWNED, AgeSignalsErrorCode.SDK_VERSION_OUTDATED,
            AgeSignalsErrorCode.DEVICE_NOT_SUPPORTED, AgeSignalsErrorCode.INTERNAL_ERROR, 12345,
        };
        for (int c : codes) {
            assertEquals("unavailable", AgeSignalsMapper.fromErrorCode(c).get("status"));
        }
        assertEquals("app_not_owned", AgeSignalsMapper.fromErrorCode(AgeSignalsErrorCode.APP_NOT_OWNED).get("reason"));
    }

    @Test public void noBirthdateOrExactAgeIsEverProduced() {
        for (Map<String, Object> m : new Map[] {
            AgeSignalsMapper.fromSignals(18, null, AgeRangeSource.TIER_D, null),
            AgeSignalsMapper.fromSignals(13, 15, AgeRangeSource.TIER_B, null),
            AgeSignalsMapper.fromSignals(15, null, AgeRangeSource.TIER_A, null),
        }) {
            assertFalse(m.containsKey("birthdate"));
            assertFalse(m.containsKey("age"));
            assertFalse(m.containsKey("installId"));
        }
    }
}
