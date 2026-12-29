import Foundation
import Observation

@Observable
final class OverviewViewModel {
    var selectedRange: DashboardDateRange = .thirtyDays
    var customFromDate: Date = Calendar.current.date(byAdding: .day, value: -14, to: .now) ?? .now
    var customToDate: Date = .now
    var dashboard: DashboardResponse?
    var isLoading = false
    var errorMessage: String?

    func load(authStore: AuthSessionStore) async {
        if authStore.isPreviewSession {
            dashboard = SyntheticPreviewFixtures.dashboard
            errorMessage = nil
            return
        }

        isLoading = dashboard == nil
        errorMessage = nil

        var query = [URLQueryItem(name: "range", value: selectedRange.rawValue)]
        if selectedRange == .custom {
            let iso = ISO8601DateFormatter()
            query.append(URLQueryItem(name: "from", value: iso.string(from: customFromDate)))
            query.append(URLQueryItem(name: "to", value: iso.string(from: customToDate)))
        }

        do {
            let response: DashboardResponse = try await APIClient.shared.request(
                "/api/admin/dashboard",
                query: query
            )
            dashboard = response
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch is CancellationError {
            return
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
