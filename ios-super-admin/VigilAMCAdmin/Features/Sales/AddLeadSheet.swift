import SwiftUI

private struct CreateLeadPayload: Encodable {
    let companyName: String
    let contactName: String?
    let phone: String?
    let whatsapp: String?
    let email: String?
    let city: String?
    let state: String?
    let website: String?
    let address: String?
    let businessType: String?
    let technicianCount: Int?
    let estimatedClients: Int?
    let currentSoftware: String?
    let interestedPlan: String?
    let estimatedValue: Int
    let source: String
    let priority: String
    let assignedToId: String?
    let nextFollowUpAt: String?
    let notes: String?
    let forceCreateDuplicate: Bool
}

struct AddLeadSheet: View {
    let teamMembers: [TeamMemberSummary]
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var companyName = ""
    @State private var contactName = ""
    @State private var phone = ""
    @State private var whatsapp = ""
    @State private var email = ""
    @State private var city = ""
    @State private var state = ""
    @State private var website = ""
    @State private var address = ""
    @State private var businessType = ""
    @State private var technicianCount = ""
    @State private var estimatedClients = ""
    @State private var currentSoftware = ""
    @State private var interestedPlan = "PRO"
    @State private var estimatedValue = "2500"
    @State private var source: SalesLeadSource = .googleMaps
    @State private var priority = "MEDIUM"
    @State private var assignedToId = ""
    @State private var scheduleFollowUp = false
    @State private var followUpDate = Calendar.current.date(byAdding: .day, value: 1, to: .now) ?? .now
    @State private var notes = ""
    @State private var showMoreFields = false

    @State private var isSubmitting = false
    @State private var duplicateWarning: String?
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                if let duplicateWarning {
                    Section {
                        VStack(alignment: .leading, spacing: 8) {
                            Label("Duplicate Lead Detected", systemImage: "exclamationmark.triangle.fill")
                                .font(.subheadline)
                                .bold()
                                .foregroundStyle(VigilTheme.warning)
                            Text(duplicateWarning)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                            Button("Save Anyway (Confirmed Distinct)") {
                                Task { await submit(forceDuplicate: true) }
                            }
                            .font(.footnote)
                            .bold()
                            .foregroundStyle(VigilTheme.flame)
                        }
                    }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage).foregroundStyle(VigilTheme.danger).font(.footnote)
                    }
                }

                Section("Quick Lead Details") {
                    TextField("Company Name *", text: $companyName)
                    TextField("Contact Person Name", text: $contactName)
                    TextField("Mobile Number", text: $phone).keyboardType(.phonePad)
                    TextField("WhatsApp Number (optional)", text: $whatsapp).keyboardType(.phonePad)
                    TextField("Email Address", text: $email)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                    TextField("City", text: $city)
                }

                Section("Qualification & Assignment") {
                    Picker("Lead Source", selection: $source) {
                        ForEach(SalesLeadSource.allCases) { src in
                            Text(src.label).tag(src)
                        }
                    }

                    Picker("Interested Plan", selection: $interestedPlan) {
                        Text("Basic (₹1,400/mo)").tag("BASIC")
                        Text("Pro (₹2,500/mo)").tag("PRO")
                        Text("Max (₹4,000/mo)").tag("MAX")
                        Text("Enterprise").tag("ENTERPRISE")
                    }

                    TextField("Estimated Deal Value (₹)", text: $estimatedValue)
                        .keyboardType(.numberPad)

                    Picker("Priority", selection: $priority) {
                        Text("Low").tag("LOW")
                        Text("Medium").tag("MEDIUM")
                        Text("High").tag("HIGH")
                        Text("Urgent").tag("URGENT")
                    }

                    if !teamMembers.isEmpty {
                        Picker("Assign To", selection: $assignedToId) {
                            Text("Me (Default)").tag("")
                            ForEach(teamMembers) { member in
                                Text(member.name).tag(member.id)
                            }
                        }
                    }
                }

                Section("Follow-up & Notes") {
                    Toggle("Schedule Follow-up", isOn: $scheduleFollowUp).tint(VigilTheme.flame)
                    if scheduleFollowUp {
                        DatePicker("Follow-up Time", selection: $followUpDate, in: Date.now...)
                    }
                    TextField("Internal Notes", text: $notes, axis: .vertical).lineLimit(3...6)
                }

                Section {
                    DisclosureGroup("Additional Company Info", isExpanded: $showMoreFields) {
                        TextField("State", text: $state)
                        TextField("Website", text: $website).keyboardType(.URL).textInputAutocapitalization(.never)
                        TextField("Company Address", text: $address)
                        TextField("Business Type (e.g. Fire AMC, MEP)", text: $businessType)
                        TextField("Number of Technicians", text: $technicianCount).keyboardType(.numberPad)
                        TextField("Estimated Clients / Buildings", text: $estimatedClients).keyboardType(.numberPad)
                        TextField("Current Software or Excel Usage", text: $currentSoftware)
                    }
                }
            }
            .navigationTitle("Add Lead")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task { await submit(forceDuplicate: false) }
                    }
                    .bold()
                    .disabled(isSubmitting || companyName.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }

    private func submit(forceDuplicate: Bool) async {
        guard !isSubmitting else { return }
        isSubmitting = true
        errorMessage = nil
        duplicateWarning = nil

        let clean: (String) -> String? = { s in
            let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }

        let payload = CreateLeadPayload(
            companyName: companyName.trimmingCharacters(in: .whitespacesAndNewlines),
            contactName: clean(contactName),
            phone: clean(phone),
            whatsapp: clean(whatsapp),
            email: clean(email),
            city: clean(city),
            state: clean(state),
            website: clean(website),
            address: clean(address),
            businessType: clean(businessType),
            technicianCount: Int(technicianCount),
            estimatedClients: Int(estimatedClients),
            currentSoftware: clean(currentSoftware),
            interestedPlan: interestedPlan,
            estimatedValue: Int(estimatedValue) ?? 0,
            source: source.rawValue,
            priority: priority,
            assignedToId: assignedToId.isEmpty ? nil : assignedToId,
            nextFollowUpAt: scheduleFollowUp ? ISO8601DateFormatter().string(from: followUpDate) : nil,
            notes: clean(notes),
            forceCreateDuplicate: forceDuplicate
        )

        do {
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/sales/leads",
                method: "POST",
                body: payload
            )
            onCreated()
            dismiss()
        } catch let apiErr as APIError {
            if case .serverError(409, let msg, _) = apiErr {
                duplicateWarning = msg
            } else {
                errorMessage = apiErr.localizedDescription
            }
        } catch {
            errorMessage = error.localizedDescription
        }
        isSubmitting = false
    }
}
