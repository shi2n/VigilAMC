import SwiftUI

struct PromoCodesView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var coupons: [PromoCoupon] = []
    @State private var isLoading = false
    @State private var showCreateSheet = false
    @State private var errorMessage: String?

    @State private var newCode = ""
    @State private var discountType = "percentage"
    @State private var discountValue = "20"
    @State private var applicableCycle = "both"
    @State private var maxUses = ""

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(spacing: 12) {
                    if let errorMessage {
                        ToastBanner(message: errorMessage, isError: true)
                    }

                    if isLoading && coupons.isEmpty {
                        ForEach(0..<3, id: \.self) { _ in SkeletonRow() }
                    } else if coupons.isEmpty {
                        ContentUnavailableView("No Promo Codes", systemImage: "ticket", description: Text("Tap + to create a server-validated promo code."))
                            .padding(.top, 40)
                    } else {
                        ForEach(coupons) { coupon in
                            couponCard(coupon)
                        }
                    }
                }
                .padding(16)
            }
            .refreshable { await load() }
        }
        .navigationTitle("Promo Codes")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Create Promo Code", systemImage: "plus") {
                    showCreateSheet = true
                }
            }
        }
        .sheet(isPresented: $showCreateSheet) {
            createCouponSheet
        }
        .task { await load() }
    }

    private func couponCard(_ coupon: PromoCoupon) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(coupon.code)
                    .font(.headline.monospaced())
                    .bold()
                Spacer()
                StatusPill(
                    text: coupon.effectiveStatus,
                    tint: coupon.effectiveStatus == "ACTIVE" ? VigilTheme.success : VigilTheme.neutral
                )
            }

            HStack {
                let valueLabel = coupon.discountType == "PERCENTAGE"
                    ? "\(Int(coupon.discountValue))% off"
                    : "\(VigilFormatters.inr(coupon.discountValue)) off"
                Text("\(valueLabel) · \(coupon.applicableCycle.capitalized)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(coupon.maxUses.map { "\(coupon.usedCount)/\($0) used" } ?? "\(coupon.usedCount) used")
                    .font(.footnote)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }

            HStack {
                Button(coupon.isActive ? "Pause Code" : "Activate Code") {
                    Task { await toggleActive(coupon) }
                }
                .font(.footnote)
                .bold()
                .foregroundStyle(VigilTheme.flame)

                Spacer()

                if let exp = coupon.expiresAt {
                    Text("Expires \(VigilFormatters.mediumDate(exp))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private var createCouponSheet: some View {
        NavigationStack {
            Form {
                Section("Code") {
                    TextField("LAUNCH20", text: $newCode)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                }
                Section("Discount") {
                    Picker("Type", selection: $discountType) {
                        Text("Percentage (%)").tag("percentage")
                        Text("Fixed (₹)").tag("fixed")
                    }
                    TextField("Value", text: $discountValue)
                        .keyboardType(.decimalPad)
                    Picker("Billing Cycle", selection: $applicableCycle) {
                        Text("Both").tag("both")
                        Text("Monthly").tag("monthly")
                        Text("Yearly").tag("yearly")
                    }
                    TextField("Max Redemptions (optional)", text: $maxUses)
                        .keyboardType(.numberPad)
                }
            }
            .navigationTitle("New Promo Code")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showCreateSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        Task { await createCoupon() }
                    }
                    .bold()
                    .disabled(newCode.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }

    private func load() async {
        if authStore.isPreviewSession {
            coupons = [
                PromoCoupon(id: "c1", code: "FOUNDER20", discountType: "PERCENTAGE", discountValue: 20, applicableCycle: "BOTH", yearlyDiscountValue: nil, maxUses: 50, usedCount: 14, expiresAt: nil, isActive: true, effectiveStatus: "ACTIVE", createdAt: ISO8601DateFormatter().string(from: .now)),
                PromoCoupon(id: "c2", code: "DEMO100", discountType: "PERCENTAGE", discountValue: 100, applicableCycle: "MONTHLY", yearlyDiscountValue: nil, maxUses: 10, usedCount: 4, expiresAt: nil, isActive: true, effectiveStatus: "ACTIVE", createdAt: ISO8601DateFormatter().string(from: .now))
            ]
            return
        }
        isLoading = true
        do {
            let res: CouponsListResponse = try await APIClient.shared.request("/api/admin/coupons")
            coupons = res.coupons
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func createCoupon() async {
        guard let val = Double(discountValue), val > 0 else { return }
        if authStore.isPreviewSession {
            showCreateSheet = false
            return
        }
        do {
            let payload = CreateCouponRequest(
                code: newCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(),
                discountType: discountType,
                discountValue: val,
                applicableCycle: applicableCycle,
                yearlyDiscountValue: nil,
                maxUses: Int(maxUses),
                expiresAt: nil,
                isActive: true
            )
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/coupons",
                method: "POST",
                body: payload
            )
            newCode = ""
            showCreateSheet = false
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleActive(_ coupon: PromoCoupon) async {
        if authStore.isPreviewSession { return }
        do {
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/coupons/\(coupon.id)",
                method: "PATCH",
                body: UpdateCouponStatusRequest(isActive: !coupon.isActive)
            )
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
