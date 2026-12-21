import Foundation
import Capacitor
import StoreKit
import UIKit

/// Native iOS StoreKit 2 Capacitor plugin for Raveheart Plus subscriptions.
/// Requires iOS 15.0+ (matches project IPHONEOS_DEPLOYMENT_TARGET = 15.0).
///
/// Transactions are intentionally NOT finished on purchase; JS verifies the signed
/// JWS (`signedTransactionInfo`) with the Raveheart server (`POST /api/iap/verify`)
/// and then calls `finishTransaction({ transactionId })` only after server confirmation.
@objc(RaveheartIAPPlugin)
public class RaveheartIAPPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RaveheartIAPPlugin"
    public let jsName = "RaveheartIAP"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finishTransaction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manageSubscriptions", returnType: CAPPluginReturnPromise)
    ]

    private var updatesTask: Task<Void, Never>?
    private var pendingTransactions: [String: Transaction] = [:]
    private let lock = NSLock()

    override public func load() {
        super.load()
        startTransactionUpdatesListener()
    }

    deinit {
        updatesTask?.cancel()
    }

    private func storePending(_ tx: Transaction) {
        lock.lock()
        pendingTransactions[String(tx.id)] = tx
        lock.unlock()
    }

    private func popPending(_ id: String) -> Transaction? {
        lock.lock()
        let tx = pendingTransactions.removeValue(forKey: id)
        lock.unlock()
        return tx
    }

    private func startTransactionUpdatesListener() {
        updatesTask?.cancel()
        updatesTask = Task.detached(priority: .background) { [weak self] in
            for await result in Transaction.updates {
                guard let self = self else { return }
                switch result {
                case .verified(let tx):
                    self.storePending(tx)
                    var payload: [String: Any] = [
                        "transactionId": String(tx.id),
                        "originalTransactionId": String(tx.originalID),
                        "productId": tx.productID,
                        "signedTransactionInfo": result.jwsRepresentation
                    ]
                    if let exp = tx.expirationDate {
                        payload["expirationDate"] = Int64(exp.timeIntervalSince1970 * 1000)
                    }
                    if let rev = tx.revocationDate {
                        payload["revocationDate"] = Int64(rev.timeIntervalSince1970 * 1000)
                    }
                    self.notifyListeners("transactionUpdated", data: payload)
                case .unverified(_, let error):
                    self.notifyListeners("transactionUpdated", data: [
                        "verified": false,
                        "error": error.localizedDescription
                    ])
                }
            }
        }
    }

    private func periodDict(_ period: Product.SubscriptionPeriod?) -> [String: Any]? {
        guard let period = period else { return nil }
        let unitStr: String
        switch period.unit {
        case .day: unitStr = "day"
        case .week: unitStr = "week"
        case .month: unitStr = "month"
        case .year: unitStr = "year"
        @unknown default: unitStr = "unknown"
        }
        return ["unit": unitStr, "value": period.value]
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        guard let productIds = call.getArray("productIds", String.self), !productIds.isEmpty else {
            call.reject("productIds array is required")
            return
        }
        Task {
            do {
                let products = try await Product.products(for: Set(productIds))
                let items: [[String: Any]] = products.map { p in
                    var dict: [String: Any] = [
                        "id": p.id,
                        "displayName": p.displayName,
                        "description": p.description,
                        "displayPrice": p.displayPrice,
                        "price": NSDecimalNumber(decimal: p.price).doubleValue
                    ]
                    if let period = self.periodDict(p.subscription?.subscriptionPeriod) {
                        dict["subscriptionPeriod"] = period
                    }
                    return dict
                }
                call.resolve(["products": items])
            } catch {
                call.reject("Failed to load App Store products: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId"), !productId.isEmpty else {
            call.reject("productId is required")
            return
        }
        let tokenStr = call.getString("appAccountToken")
        Task {
            do {
                let products = try await Product.products(for: [productId])
                guard let product = products.first else {
                    call.reject("Product not found in App Store: \(productId)")
                    return
                }
                var options: Set<Product.PurchaseOption> = []
                if let tokenStr = tokenStr, let uuid = UUID(uuidString: tokenStr) {
                    options.insert(.appAccountToken(uuid))
                }
                let result = try await product.purchase(options: options)
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let tx):
                        // Do NOT finish here: wait for server verification, then JS calls finishTransaction.
                        self.storePending(tx)
                        var out: [String: Any] = [
                            "status": "purchased",
                            "transactionId": String(tx.id),
                            "originalTransactionId": String(tx.originalID),
                            "productId": tx.productID,
                            "signedTransactionInfo": verification.jwsRepresentation
                        ]
                        if let exp = tx.expirationDate {
                            out["expirationDate"] = Int64(exp.timeIntervalSince1970 * 1000)
                        }
                        call.resolve(out)
                    case .unverified(_, let error):
                        call.reject("StoreKit transaction verification failed: \(error.localizedDescription)")
                    }
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                case .pending:
                    call.resolve(["status": "pending"])
                @unknown default:
                    call.resolve(["status": "unknown"])
                }
            } catch {
                call.reject("Purchase failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func finishTransaction(_ call: CAPPluginCall) {
        guard let txId = call.getString("transactionId"), !txId.isEmpty else {
            call.reject("transactionId is required")
            return
        }
        Task {
            if let tx = self.popPending(txId) {
                await tx.finish()
                call.resolve(["finished": true, "transactionId": txId])
                return
            }
            for await result in Transaction.unfinished {
                if case .verified(let tx) = result, String(tx.id) == txId {
                    await tx.finish()
                    call.resolve(["finished": true, "transactionId": txId])
                    return
                }
            }
            call.resolve(["finished": false, "transactionId": txId])
        }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                var items: [[String: Any]] = []
                for await result in Transaction.currentEntitlements {
                    if case .verified(let tx) = result {
                        var dict: [String: Any] = [
                            "transactionId": String(tx.id),
                            "originalTransactionId": String(tx.originalID),
                            "productId": tx.productID,
                            "signedTransactionInfo": result.jwsRepresentation
                        ]
                        if let exp = tx.expirationDate {
                            dict["expirationDate"] = Int64(exp.timeIntervalSince1970 * 1000)
                        }
                        items.append(dict)
                    }
                }
                call.resolve(["transactions": items])
            } catch {
                call.reject("Restore failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func manageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene
                ?? UIApplication.shared.connectedScenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene else {
                call.reject("No active window scene available")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve(["ok": true])
            } catch {
                call.reject("Could not open App Store subscriptions: \(error.localizedDescription)")
            }
        }
    }
}
