import SwiftUI

struct SalesPipelineView: View {
    let initialStage: SalesPipelineStageV2?

    @Environment(\.colorScheme) private var colorScheme
    @State private var viewMode: PipelineMode = .list
    @State private var selectedStage: SalesPipelineStageV2?
    @State private var searchQuery = ""
    @State private var leads: [SalesLead] = []
    @State private var isLoading = false
    @State private var showAddLead = false
    @State private var errorMessage: String?

    enum PipelineMode: String, CaseIterable, Identifiable {
        case list = "List"
        case kanban = "Kanban"
        var id: String { rawValue }
    }

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            VStack(spacing: 10) {
                Picker("View", selection: $viewMode) {
                    ForEach(PipelineMode.allCases) { mode in
                        Text(mode.rawValue).tag(mode)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)

                if viewMode == .list {
                    listPipelineView
                } else {
                    kanbanPipelineView
                }
            }
        }
        .navigationTitle("Sales Pipeline")
        .searchable(text: $searchQuery, prompt: "Company, contact, phone, city")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Add Lead", systemImage: "plus") {
                    showAddLead = true
                }
            }
        }
        .sheet(isPresented: $showAddLead) {
            AddLeadSheet(teamMembers: []) {
                Task { await load() }
            }
        }
        .onAppear {
            if selectedStage == nil, let initialStage {
                selectedStage = initialStage
            }
        }
        .task(id: "\(selectedStage?.rawValue ?? "ALL")-\(searchQuery)") {
            if !searchQuery.isEmpty { try? await Task.sleep(for: .milliseconds(250)) }
            await load()
        }
    }

    private var listPipelineView: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        stageChip(nil, label: "All (\(leads.count))")
                        ForEach(SalesPipelineStageV2.allCases) { st in
                            stageChip(st, label: st.label)
                        }
                    }
                    .padding(.horizontal, 16)
                }
                .scrollIndicators(.hidden)

                if isLoading && leads.isEmpty {
                    ForEach(0..<4, id: \.self) { _ in SkeletonRow().padding(.horizontal, 16) }
                } else if leads.isEmpty {
                    ContentUnavailableView("No Leads in This Stage", systemImage: "person.2.slash", description: Text("Tap + to add your first sales lead."))
                        .padding(.top, 40)
                } else {
                    ForEach(leads) { lead in
                        NavigationLink {
                            LeadDetailView(leadId: lead.id, companyName: lead.companyName)
                        } label: {
                            leadRowCard(lead)
                        }
                        .buttonStyle(PressableButtonStyle())
                        .padding(.horizontal, 16)
                    }
                }
            }
            .padding(.bottom, 28)
        }
        .refreshable { await load() }
    }

    private var kanbanPipelineView: some View {
        ScrollView(.horizontal) {
            HStack(alignment: .top, spacing: 14) {
                ForEach(SalesPipelineStageV2.allCases) { stage in
                    let stageLeads = leads.filter { $0.stage == stage.rawValue }
                    let totalVal = stageLeads.reduce(0) { $0 + $1.estimatedValue }

                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Circle().fill(stage.tint).frame(width: 9, height: 9)
                            Text(stage.label)
                                .font(.subheadline)
                                .bold()
                                .lineLimit(1)
                            Spacer()
                            Text("\(stageLeads.count)")
                                .font(.caption)
                                .bold()
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(stage.tint.opacity(0.16), in: Capsule())
                        }

                        Text(VigilFormatters.inr(totalVal))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .monospacedDigit()

                        ScrollView {
                            LazyVStack(spacing: 10) {
                                ForEach(stageLeads) { lead in
                                    NavigationLink {
                                        LeadDetailView(leadId: lead.id, companyName: lead.companyName)
                                    } label: {
                                        VStack(alignment: .leading, spacing: 6) {
                                            Text(lead.companyName)
                                                .font(.subheadline)
                                                .bold()
                                                .foregroundStyle(.primary)
                                                .lineLimit(1)
                                            if let contact = lead.contactName {
                                                Text(contact).font(.caption).foregroundStyle(.secondary)
                                            }
                                            HStack {
                                                Text(VigilFormatters.inr(lead.estimatedValue))
                                                    .font(.caption)
                                                    .bold()
                                                    .foregroundStyle(VigilTheme.flame)
                                                Spacer()
                                                Text(lead.assignedToName ?? "")
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                                    .lineLimit(1)
                                            }
                                        }
                                        .padding(12)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.small)
                                    }
                                    .buttonStyle(PressableButtonStyle())
                                }
                            }
                        }
                    }
                    .padding(12)
                    .frame(width: 260)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
        .scrollIndicators(.hidden)
    }

    private func stageChip(_ stage: SalesPipelineStageV2?, label: String) -> some View {
        let active = selectedStage == stage
        return Button {
            withAnimation(VigilTheme.Motion.crispSpring) {
                selectedStage = stage
            }
        } label: {
            Text(label)
                .font(.footnote)
                .bold(active)
                .foregroundStyle(active ? .white : .primary)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(
                    active ? AnyShapeStyle(VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)),
                    in: Capsule()
                )
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func leadRowCard(_ lead: SalesLead) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(lead.companyName).font(.headline).foregroundStyle(.primary).lineLimit(1)
                    Text([lead.contactName, lead.city].compactMap { $0 }.joined(separator: " · "))
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                StatusPill(text: lead.stageEnum.label, tint: lead.stageEnum.tint)
            }

            HStack {
                Label(VigilFormatters.inr(lead.estimatedValue), systemImage: "indianrupeesign.circle")
                    .font(.caption)
                    .bold()
                    .foregroundStyle(VigilTheme.flame)
                Spacer()
                Text(lead.assignedToName ?? "Unassigned")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text("· \(VigilFormatters.relative(lead.updatedAt))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func load() async {
        isLoading = leads.isEmpty
        var query = [URLQueryItem(name: "pageSize", value: "100")]
        if viewMode == .list, let selectedStage {
            query.append(URLQueryItem(name: "stage", value: selectedStage.rawValue))
        }
        if !searchQuery.isEmpty {
            query.append(URLQueryItem(name: "search", value: searchQuery))
        }
        do {
            let res: SalesLeadsListResponse = try await APIClient.shared.request("/api/admin/sales/leads", query: query)
            leads = res.leads
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
