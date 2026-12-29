import Foundation
import Observation

@Observable
final class AgenciesViewModel {
    var agencies: [AgencySummary] = []
    var totalCount = 0
    var page = 1
    var hasMore = false

    var searchQuery = ""
    var selectedFilter: AgencyFilter = .all
    var selectedPlan = "ALL"
    var selectedCycle = "ALL"

    var isLoading = false
    var isLoadingMore = false
    var errorMessage: String?

    func loadFirstPage(authStore: AuthSessionStore) async {
        page = 1
        if authStore.isPreviewSession {
            agencies = filterPreview(SyntheticPreviewFixtures.agencies)
            totalCount = agencies.count
            hasMore = false
            errorMessage = nil
            return
        }

        isLoading = agencies.isEmpty
        errorMessage = nil

        do {
            let response: AgenciesListResponse = try await fetchPage(1)
            agencies = response.agencies
            totalCount = response.pagination.total
            hasMore = response.pagination.hasMore
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch is CancellationError {
            return
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    func loadNextPageIfNeeded(currentItem: AgencySummary, authStore: AuthSessionStore) async {
        guard !authStore.isPreviewSession, hasMore, !isLoadingMore else { return }
        guard agencies.last?.id == currentItem.id else { return }

        isLoadingMore = true
        let nextPage = page + 1
        do {
            let response = try await fetchPage(nextPage)
            page = nextPage
            agencies.append(contentsOf: response.agencies)
            hasMore = response.pagination.hasMore
            totalCount = response.pagination.total
        } catch is CancellationError {
            return
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoadingMore = false
    }

    private func fetchPage(_ targetPage: Int) async throws -> AgenciesListResponse {
        var query = [
            URLQueryItem(name: "page", value: "\(targetPage)"),
            URLQueryItem(name: "pageSize", value: "30"),
            URLQueryItem(name: "filter", value: selectedFilter.rawValue),
            URLQueryItem(name: "plan", value: selectedPlan),
            URLQueryItem(name: "cycle", value: selectedCycle)
        ]
        let clean = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        if !clean.isEmpty {
            query.append(URLQueryItem(name: "search", value: clean))
        }
        return try await APIClient.shared.request("/api/admin/agencies", query: query)
    }

    private func filterPreview(_ items: [AgencySummary]) -> [AgencySummary] {
        items.filter { item in
            let matchesSearch = searchQuery.isEmpty ||
                item.name.localizedCaseInsensitiveContains(searchQuery) ||
                item.ownerName.localizedCaseInsensitiveContains(searchQuery) ||
                item.email.localizedCaseInsensitiveContains(searchQuery) ||
                (item.city?.localizedCaseInsensitiveContains(searchQuery) ?? false)
            let matchesPlan = selectedPlan == "ALL" || item.plan == selectedPlan
            let matchesCycle = selectedCycle == "ALL" || item.billingCycle == selectedCycle
            let matchesFilter: Bool = switch selectedFilter {
            case .all: true
            case .active: item.subscriptionStatus == "ACTIVE" || item.subscriptionStatus == "TRIAL"
            case .trial: item.subscriptionStatus == "TRIAL"
            case .paid: item.subscriptionStatus == "ACTIVE" && item.amount > 0
            case .expired: item.subscriptionStatus == "EXPIRED"
            case .suspended: item.subscriptionStatus == "SUSPENDED"
            case .cancelled: item.subscriptionStatus == "CANCELLED"
            case .inactive: item.isInactive
            case .recent: true
            case .trialExpiring: item.subscriptionStatus == "TRIAL"
            case .failedPayments: item.subscriptionStatus == "PAST_DUE"
            case .nearLimit: item.nearLimit
            }
            return matchesSearch && matchesPlan && matchesCycle && matchesFilter
        }
    }
}
