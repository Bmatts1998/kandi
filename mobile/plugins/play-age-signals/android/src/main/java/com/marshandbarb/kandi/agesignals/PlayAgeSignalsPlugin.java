package com.marshandbarb.kandi.agesignals;

import android.app.Activity;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.agesignals.AgeSignalsAccessRequest;
import com.google.android.play.agesignals.AgeSignalsException;
import com.google.android.play.agesignals.AgeSignalsManager;
import com.google.android.play.agesignals.AgeSignalsManagerFactory;
import com.google.android.play.agesignals.AgeSignalsRequest;

import java.util.Map;

/**
 * Google Play Age Signals API (com.google.android.play:age-signals) for Raveheart on Android.
 * Same JS shape as the iOS DeclaredAgeRange plugin's requestAgeRange():
 *   { status: "sharing" | "declined" | "unavailable" | "review", lowerBound?, upperBound?,
 *     declaration?, reason?, provider: "google_play" }
 * The result always resolves (never rejects); the web client posts it to POST /api/age-check.
 */
@CapacitorPlugin(name = "PlayAgeSignals")
public class PlayAgeSignalsPlugin extends Plugin {

    @PluginMethod
    public void requestAgeRange(final PluginCall call) {
        if (Build.VERSION.SDK_INT < 24) {
            // The Play Age Signals library is built for API 24+.
            done(call, AgeSignalsMapper.unavailable("android_version"));
            return;
        }
        final Activity activity = getActivity();
        if (activity == null) {
            done(call, AgeSignalsMapper.unavailable("no_activity"));
            return;
        }
        final AgeSignalsManager manager;
        try {
            manager = AgeSignalsManagerFactory.create(getContext().getApplicationContext());
            manager.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build())
                    .addOnSuccessListener(access -> {
                        Map<String, Object> early = AgeSignalsMapper.fromAccessStatus(access.ageSignalsStatus());
                        if (early != null) {
                            done(call, early);
                            return;
                        }
                        checkSignals(call, manager);
                    })
                    .addOnFailureListener(err -> done(call, fromError(err)));
        } catch (Throwable t) {
            done(call, AgeSignalsMapper.unavailable("error"));
        }
    }

    private void checkSignals(final PluginCall call, AgeSignalsManager manager) {
        try {
            manager.checkAgeSignals(AgeSignalsRequest.builder().build())
                    .addOnSuccessListener(r -> done(call, AgeSignalsMapper.fromSignals(
                            r.ageLower(), r.ageUpper(), r.ageRangeSource(), r.significantChangeStatus())))
                    .addOnFailureListener(err -> done(call, fromError(err)));
        } catch (Throwable t) {
            done(call, AgeSignalsMapper.unavailable("error"));
        }
    }

    private static Map<String, Object> fromError(Exception err) {
        if (err instanceof AgeSignalsException) {
            return AgeSignalsMapper.fromErrorCode(((AgeSignalsException) err).getErrorCode());
        }
        return AgeSignalsMapper.unavailable("error");
    }

    private static void done(PluginCall call, Map<String, Object> payload) {
        JSObject out = new JSObject();
        for (Map.Entry<String, Object> e : payload.entrySet()) {
            out.put(e.getKey(), e.getValue());
        }
        call.resolve(out);
    }
}
