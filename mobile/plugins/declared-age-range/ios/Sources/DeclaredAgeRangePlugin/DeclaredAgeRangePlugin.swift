import Foundation
import Capacitor
import UIKit

#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

#if canImport(PermissionKit)
import PermissionKit
#endif

// Significant Change API (Apple's June 2026 Texas guidance, developer.apple.com/news/?id=sg176nne):
//   - AgeRangeService.requiredRegulatoryFeatures (iOS 26.4) says whether this
//     person must acknowledge (adult) or get parental consent for (minor) a
//     significant app change.
//   - Adults: AgeRangeService.showSignificantUpdateAcknowledgment(in:updateDescription:) (iOS 26.4).
//   - Minors: PermissionKit AskCenter.ask(PermissionQuestion<SignificantAppUpdateTopic>, in:) (iOS 26.2).
// Raveheart is 18+ and blocks minors, so the parental path is only a fallback.
// Everything is behind compiler(>=6.3) (Xcode 26.4+ SDK) and #available, so older
// SDKs still build and older iOS resolves { status: "unavailable" }.

@objc(DeclaredAgeRangePlugin)
public class DeclaredAgeRangePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DeclaredAgeRangePlugin"
    public let jsName = "DeclaredAgeRange"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestAgeRange", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isEligible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getRegulatoryFeatures", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestSignificantChange", returnType: CAPPluginReturnPromise)
    ]

    // iOS 26.2+: AgeRangeService.shared.isEligibleForAgeFeatures. Informational only: the app never
    // skips the age request because of it (Apple says an 18+ app must still check where required).
    @objc func isEligible(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            Task { @MainActor in
                call.resolve(["eligible": await self.eligibleValue() as Any])
            }
        }
    }

    // true / false, or nil (NSNull) when it can't be read: older iOS, older SDK, or an error.
    @MainActor
    private func eligibleValue() async -> Bool? {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.2, *) {
            return try? await AgeRangeService.shared.isEligibleForAgeFeatures
        }
        #endif
        return nil
    }

    // Only these four words ever leave the plugin. Apple's deprecated names (paymentChecked,
    // governmentIDChecked, checkedByOtherMethod and the guardian variants) map to confirmed / other.
    private func normalizedDeclaration(_ raw: String) -> String {
        let s = raw.lowercased()
        if s.contains("guardian") { return "guardianDeclared" }
        if s.contains("selfdeclared") { return "selfDeclared" }
        if s.contains("confirmed") || s.contains("paymentchecked") || s.contains("governmentidchecked") { return "confirmed" }
        return "other"
    }

    @objc func getRegulatoryFeatures(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            Task { @MainActor in
                call.resolve(await self.regulatoryPayload())
            }
        }
    }

    @objc func requestSignificantChange(_ call: CAPPluginCall) {
        let description = (call.getString("description") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let isMinor = call.getBool("isMinor") ?? false
        DispatchQueue.main.async {
            Task { @MainActor in
                call.resolve(await self.performSignificantChange(description: description, isMinor: isMinor))
            }
        }
    }

    @MainActor
    private func regulatoryPayload() async -> [String: Any] {
        #if canImport(DeclaredAgeRange) && compiler(>=6.3)
        if #available(iOS 26.4, *) {
            do {
                let features = try await AgeRangeService.shared.requiredRegulatoryFeatures
                return [
                    "status": "ok",
                    "compiled": true,
                    "features": features.map { String(describing: $0) }.sorted(),
                    "adultNotification": features.contains(.significantAppChangeRequiresAdultNotification),
                    "parentalConsent": features.contains(.significantAppChangeRequiresParentalConsent),
                    "ageRangeRequired": features.contains(.declaredAgeRangeRequired)
                ]
            } catch {
                return ["status": "unavailable", "reason": "not_available", "compiled": true, "features": [String]()]
            }
        }
        return ["status": "unavailable", "reason": "ios_version", "compiled": true, "features": [String]()]
        #else
        return ["status": "unavailable", "reason": "sdk", "compiled": false, "features": [String]()]
        #endif
    }

    @MainActor
    private func performSignificantChange(description: String, isMinor: Bool) async -> [String: Any] {
        if description.isEmpty {
            return ["status": "error", "reason": "no_description"]
        }
        #if canImport(DeclaredAgeRange) && compiler(>=6.3)
        if #available(iOS 26.4, *) {
            let features: Set<AgeRangeService.RegulatoryFeature>
            do {
                features = try await AgeRangeService.shared.requiredRegulatoryFeatures
            } catch {
                return ["status": "unavailable", "reason": "not_available"]
            }
            if isMinor {
                guard features.contains(.significantAppChangeRequiresParentalConsent) else {
                    return ["status": "not_required"]
                }
                #if canImport(PermissionKit)
                guard let viewController = self.bridge?.viewController else {
                    return ["status": "unavailable", "reason": "no_view_controller"]
                }
                do {
                    let topic = SignificantAppUpdateTopic(description: description)
                    let question = PermissionQuestion<SignificantAppUpdateTopic>(significantAppUpdateTopic: topic)
                    try await AskCenter.shared.ask(question, in: viewController)
                    return ["status": "asked_parent"]
                } catch {
                    return ["status": "unavailable", "reason": "ask_failed"]
                }
                #else
                return ["status": "unavailable", "reason": "sdk"]
                #endif
            }
            guard features.contains(.significantAppChangeRequiresAdultNotification) else {
                return ["status": "not_required"]
            }
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                return ["status": "unavailable", "reason": "no_window_scene"]
            }
            do {
                try await AgeRangeService.shared.showSignificantUpdateAcknowledgment(in: scene, updateDescription: description)
                return ["status": "acknowledged"]
            } catch {
                return ["status": "unavailable", "reason": "acknowledgment_failed"]
            }
        }
        return ["status": "unavailable", "reason": "ios_version"]
        #else
        return ["status": "unavailable", "reason": "sdk"]
        #endif
    }

    @objc func requestAgeRange(_ call: CAPPluginCall) {
        let gate = call.getInt("ageGate") ?? 18
        DispatchQueue.main.async {
            Task { await self.performRequest(call, ageGate: gate) }
        }
    }

    @MainActor
    private func performRequest(_ call: CAPPluginCall, ageGate: Int) async {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.0, *) {
            guard let viewController = self.bridge?.viewController else {
                call.resolve([
                    "status": "unavailable",
                    "reason": "no_view_controller"
                ])
                return
            }
            do {
                let response = try await AgeRangeService.shared.requestAgeRange(
                    ageGates: ageGate,
                    in: viewController
                )
                switch response {
                case .sharing(let range):
                    var payload: [String: Any] = ["status": "sharing"]
                    if let lower = range.lowerBound {
                        payload["lowerBound"] = lower
                    }
                    if let upper = range.upperBound {
                        payload["upperBound"] = upper
                    }
                    // String(describing:) works whether Apple types this as optional or not; "nil" maps to "other".
                    payload["declaration"] = self.normalizedDeclaration(String(describing: range.ageRangeDeclaration))
                    if let eligible = await self.eligibleValue() { payload["eligible"] = eligible }
                    call.resolve(payload)
                case .declinedSharing:
                    var payload: [String: Any] = ["status": "declined"]
                    if let eligible = await self.eligibleValue() { payload["eligible"] = eligible }
                    call.resolve(payload)
                @unknown default:
                    call.resolve([
                        "status": "unavailable",
                        "reason": "unknown_response"
                    ])
                }
            } catch {
                call.resolve(self.unavailablePayload(from: error))
            }
            return
        }
        #endif
        call.resolve([
            "status": "unavailable",
            "reason": "ios_version"
        ])
    }

    private func unavailablePayload(from error: Error) -> [String: Any] {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.0, *) {
            if let serviceError = error as? AgeRangeService.Error {
                switch serviceError {
                case .notAvailable:
                    return ["status": "unavailable", "reason": "not_available"]
                case .invalidRequest:
                    return ["status": "unavailable", "reason": "invalid_request"]
                case .declinedOnboarding:
                    return ["status": "unavailable", "reason": "declined_onboarding"]
                case .invalidAccount:
                    return ["status": "unavailable", "reason": "invalid_account"]
                case .network:
                    return ["status": "unavailable", "reason": "network"]
                @unknown default:
                    return ["status": "unavailable", "reason": "error"]
                }
            }
        }
        #endif
        return ["status": "unavailable", "reason": "error"]
    }
}
