import Foundation
import LocalAuthentication

struct BiometricAuthManager {
    enum BiometricKind {
        case faceID
        case touchID
        case passcodeOnly

        var label: String {
            switch self {
            case .faceID: "Face ID"
            case .touchID: "Touch ID"
            case .passcodeOnly: "Device Passcode"
            }
        }

        var systemImage: String {
            switch self {
            case .faceID: "faceid"
            case .touchID: "touchid"
            case .passcodeOnly: "lock.shield"
            }
        }
    }

    static var availableKind: BiometricKind {
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) else {
            return .passcodeOnly
        }
        switch context.biometryType {
        case .faceID: return .faceID
        case .touchID: return .touchID
        default: return .passcodeOnly
        }
    }

    static func authenticate(reason: String) async -> Bool {
        let context = LAContext()
        context.localizedCancelTitle = "Cancel"
        var error: NSError?

        let policy: LAPolicy = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
            ? .deviceOwnerAuthenticationWithBiometrics
            : .deviceOwnerAuthentication

        do {
            return try await context.evaluatePolicy(policy, localizedReason: reason)
        } catch {
            // Fallback to device passcode if biometrics fail or are locked out
            let fallbackContext = LAContext()
            do {
                return try await fallbackContext.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)
            } catch {
                return false
            }
        }
    }
}
