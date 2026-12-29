import SwiftUI
import Charts

struct RevenueView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var revenue: RevenueResponse?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var searchQuery = ""
    @State private var txStatusFilter = "ALL"
    @State private var selectedTransaction: RazorpayTransaction?

    var body: some View {
        NavigationStack {
            ZStack {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        if isLoading && revenue == nil {
                            SkeletonRow().frame(height: 160)
                            SkeletonRow().frame(height: 180)
                            SkeletonRow()
                        } else if let errorMessage, revenue == nil {
                            ContentUnavailableView {
                                Label("Revenue Unavailable", systemImage: "indianrupeesign.circle")
                            } description: {
                                Text(errorMessage)
                            } actions: {
                                Button("Retry") { Task { await load() } }
                                    .buttonStyle(.borderedProminent)
                                    .tint(VigilTheme.flame)
                            }
                            .padding(.top, 40)
                        } else if let data = revenue {
                            recurringHeroCard(data.summary)
                            collectedVsProjectedGrid(data.summary, razorpay: data.razorpay)
                            planDistributionCard(data.revenueByPlan, summary: data.summary)
                            catalogPricingCard(data.catalogPlans)
                            transactionsSection(data.transactions, razorpay: data.razorpay)
                        }
                    }
                    .padding(16)
                    .padding(.bottom, 32)
                }
                .refreshable { await load() }
            }
            .navigationTitle("Revenue")
            .searchable(text: $searchQuery, prompt: "Search payment ID, email, description")
            .sheet(item: $selectedTransaction) { tx in
                TransactionDetailSheet(transaction: tx)
            }
            .task { await load() }
        }
    }

    private func recurringHeroCard(_ s: RevenueSummary) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Normalized MRR")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Text(VigilFormatters.inr(s.mrr))
                        .font(.system(.largeTitle, design: .rounded))
                        .bold()
                        .monospacedDigit()
                }
                Spacer()
                StatusPill(text: "\(s.activePaidCount) Paid", tint: VigilTheme.success)
            }

            Divider()

            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("ARR").font(.caption).foregroundStyle(.secondary)
                    Text(VigilFormatters.compactINR(s.arr)).font(.headline).monospacedDigit()
                }
                Spacer()
                VStack(alignment: .leading, spacing: 2) {
                    Text("ARPU").font(.caption).foregroundStyle(.secondary)
                    Text(VigilFormatters.inr(s.arpu)).font(.headline).monospacedDigit()
                }
                Spacer()
                VStack(alignment: .leading, spacing: 2) {
                    Text("Next 30d Renewals").font(.caption).foregroundStyle(.secondary)
                    Text(VigilFormatters.inr(s.upcomingExpected30d)).font(.headline).monospacedDigit()
                }
            }
        }
        .padding(18)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func collectedVsProjectedGrid(_ s: RevenueSummary, razorpay: RazorpayStatusInfo) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                SectionHeaderRow("Razorpay Collections")
                StatusPill(
                    text: razorpay.connected ? "Connected" : "Not Connected",
                    tint: razorpay.connected ? VigilTheme.success : VigilTheme.warning
                )
            }

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                MetricTile(title: "Collected Today", value: s.todayCollected.map { VigilFormatters.inr($0) } ?? "N/A", systemImage: "sun.max.fill", tint: VigilTheme.flame)
                MetricTile(title: "This Month", value: s.monthCollected.map { VigilFormatters.inr($0) } ?? "N/A", systemImage: "calendar", tint: VigilTheme.success)
                MetricTile(title: "Total Collected", value: s.totalCollected.map { VigilFormatters.compactINR($0) } ?? "N/A", subtitle: s.successfulPaymentsCount.map { "\($0) successful" }, systemImage: "banknote.fill", tint: VigilTheme.flame)
                MetricTile(title: "Refunded / Failed", value: s.refundedAmount.map { VigilFormatters.inr($0) } ?? "N/A", subtitle: s.failedPaymentsCount.map { "\($0) failed" }, systemImage: "exclamationmark.triangle.fill", tint: VigilTheme.danger)
            }
        }
    }

    private func planDistributionCard(_ slices: [PlanRevenueSlice], summary: RevenueSummary) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionHeaderRow("MRR by Plan & Billing Cycle")

            VStack(alignment: .leading, spacing: 14) {
                Chart(slices) { slice in
                    BarMark(
                        x: .value("MRR", slice.mrr),
                        y: .value("Plan", slice.name)
                    )
                    .foregroundStyle(VigilTheme.flame.gradient)
                    .cornerRadius(6)
                    .annotation(position: .trailing) {
                        Text("\(VigilFormatters.inr(slice.mrr)) (\(slice.count))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                .chartXAxis(.hidden)
                .frame(height: CGFloat(max(110, slices.count * 44)))

                Divider()

                HStack {
                    Label("\(summary.monthlySubscribers) Monthly", systemImage: "calendar.circle")
                    Spacer()
                    Label("\(summary.annualSubscribers) Annual", systemImage: "sparkles")
                        .foregroundStyle(VigilTheme.flame)
                }
                .font(.subheadline)
                .bold()
            }
            .padding(16)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
        }
    }

    private func catalogPricingCard(_ plans: [CatalogPlanSpec]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Server Plan Catalog")
            VStack(spacing: 0) {
                ForEach(Array(plans.enumerated()), id: \.element.id) { idx, plan in
                    HStack {
                        Text(plan.name).font(.subheadline).bold()
                        Spacer()
                        Text("\(VigilFormatters.inr(plan.monthlyPrice))/mo · \(VigilFormatters.inr(plan.yearlyTotalPrice))/yr")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .monospacedDigit()
                    }
                    .padding(14)
                    if idx < plans.count - 1 { Divider().padding(.leading, 14) }
                }
            }
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
    }

    private func transactionsSection(_ transactions: [RazorpayTransaction], razorpay: RazorpayStatusInfo) -> some View {
        let filtered = transactions.filter { tx in
            let matchesStatus = txStatusFilter == "ALL" || tx.status == txStatusFilter
            let matchesSearch = searchQuery.isEmpty ||
                tx.id.localizedCaseInsensitiveContains(searchQuery) ||
                (tx.email?.localizedCaseInsensitiveContains(searchQuery) ?? false) ||
                (tx.description?.localizedCaseInsensitiveContains(searchQuery) ?? false)
            return matchesStatus && matchesSearch
        }

        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                SectionHeaderRow("Transactions")
                Picker("Status", selection: $txStatusFilter) {
                    Text("All").tag("ALL")
                    Text("Captured").tag("CAPTURED")
                    Text("Failed").tag("FAILED")
                }
                .pickerStyle(.menu)
                .tint(VigilTheme.flame)
            }

            if !razorpay.connected {
                ContentUnavailableView(
                    "Razorpay Live Feed Unavailable",
                    systemImage: "creditcard.trianglebadge.exclamationmark",
                    description: Text(razorpay.error ?? "Configure Razorpay keys on the backend to inspect live transactions.")
                )
            } else if filtered.isEmpty {
                ContentUnavailableView("No Transactions", systemImage: "tray")
            } else {
                VStack(spacing: 10) {
                    ForEach(filtered) { tx in
                        Button {
                            selectedTransaction = tx
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: tx.status == "CAPTURED" ? "checkmark.circle.fill" : "xmark.circle.fill")
                                    .font(.title3)
                                    .foregroundStyle(tx.status == "CAPTURED" ? VigilTheme.success : VigilTheme.danger)

                                VStack(alignment: .leading, spacing: 3) {
                                    Text(tx.description ?? tx.email ?? tx.id)
                                        .font(.subheadline)
                                        .bold()
                                        .foregroundStyle(.primary)
                                        .lineLimit(1)
                                    Text("\(tx.id) · \(tx.method?.uppercased() ?? "Razorpay") · \(VigilFormatters.relative(tx.createdAt))")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }

                                Spacer()

                                Text(VigilFormatters.inr(tx.amount))
                                    .font(.subheadline)
                                    .bold()
                                    .monospacedDigit()
                                    .foregroundStyle(.primary)
                            }
                            .padding(14)
                            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                        }
                        .buttonStyle(PressableButtonStyle())
                    }
                }
            }
        }
    }

    private func load() async {
        if authStore.isPreviewSession {
            revenue = SyntheticPreviewFixtures.revenue
            return
        }
        isLoading = revenue == nil
        errorMessage = nil
        do {
            revenue = try await APIClient.shared.request("/api/admin/revenue")
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}

private struct TransactionDetailSheet: View {
    let transaction: RazorpayTransaction
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section("Payment Summary") {
                    LabeledContent("Amount", value: VigilFormatters.inr(transaction.amount))
                    LabeledContent("Status", value: transaction.status)
                    LabeledContent("Method", value: transaction.method?.uppercased() ?? "—")
                    LabeledContent("Date", value: VigilFormatters.dateTime(transaction.createdAt))
                }
                Section("Razorpay References") {
                    LabeledContent("Payment ID", value: transaction.id)
                    if let orderId = transaction.orderId { LabeledContent("Order ID", value: orderId) }
                    if let invoiceId = transaction.invoiceId { LabeledContent("Invoice ID", value: invoiceId) }
                    if let email = transaction.email { LabeledContent("Customer Email", value: email) }
                    if let contact = transaction.contact { LabeledContent("Phone", value: contact) }
                }
                if let failure = transaction.errorDescription {
                    Section("Failure Reason") {
                        Text(failure).foregroundStyle(VigilTheme.danger)
                    }
                }
                if transaction.amountRefunded > 0 {
                    Section("Refunds") {
                        LabeledContent("Refunded", value: VigilFormatters.inr(transaction.amountRefunded))
                    }
                }
            }
            .navigationTitle("Transaction Details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
