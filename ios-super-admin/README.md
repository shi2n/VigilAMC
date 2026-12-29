# VigilAMC Admin — Native iOS Super Admin App

Standalone native iOS Super Admin application (`com.vigilamc.superadmin`) built in **Swift 6 + SwiftUI** for managing VigilAMC directly from an iPhone.

## Architecture Map

```
VigilAMC Admin (Native iOS, SwiftUI + Swift Charts + Keychain + Face ID)
   │  Authorization: Bearer <HMAC-SHA256 Super Admin Session Token>
   │  X-VigilAMC-Client: ios-super-admin
   ▼
Next.js App Router Backend (/api/admin/*)
   ├── /api/admin/auth/login          (Username + Password -> Email OTP challenge)
   ├── /api/admin/auth/verify-otp     (6-digit OTP -> Keychain Bearer token + HttpOnly cookie)
   ├── /api/admin/auth/me             (Live PostgreSQL SuperAdminCredential verification)
   ├── /api/admin/auth/refresh        (24h token renewal)
   ├── /api/admin/dashboard           (IST date-filtered MRR/ARR, chart points, KPIs, Needs Attention)
   ├── /api/admin/agencies            (Server-side search, 12 filters, pagination)
   ├── /api/admin/agencies/[id]       (Profile, usage quotas, founder notes, trial extend, suspend/reset/revoke)
   ├── /api/admin/revenue             (Normalized MRR/ARR/ARPU, plan split, live Razorpay payments)
   ├── /api/admin/coupons             (Promo code creation, activation/pause, redemptions)
   ├── /api/admin/inbox               (Demos, CRM pipeline stages, feedback, deletion requests, sync alerts)
   ├── /api/admin/campaigns           (Audience count estimation, test-to-self, async queued delivery)
   ├── /api/admin/system-health       (API, PostgreSQL latency, Razorpay, Resend, APNs, SyncQueue health)
   ├── /api/admin/audit-logs          (Immutable Super Admin audit history)
   ├── /api/admin/search              (Global search across agencies, users, leads, coupons)
   └── /api/admin/device-token        (APNs push registration & category preferences)
   ▼
PostgreSQL (Prisma) · Supabase Auth · Razorpay API · Resend · Apple APNs HTTP/2
```

## Database Migrations

No destructive or breaking database migrations are required. All new Super Admin endpoints operate directly on the existing Prisma schema (`Organization`, `Subscription`, `RazorpaySubscription`, `UserProfile`, `Enquiry`, `Feedback`, `AccountDeletionRequest`, `InvestorInterest`, `Coupon`, `Notification`, `SyncQueue`, `AdminAuditLog`, `SuperAdminCredential`, `SuperAdminOtpChallenge`).

## Environment Configuration

The iOS app contains **zero** embedded secrets, service keys, or Razorpay credentials.

| Environment | Base URL | Purpose |
|---|---|---|
| Production | `https://www.vigilamc.com` | Live founder control plane |
| Staging | `https://vigilamc.vercel.app` | Pre-production verification |
| Local Dev | `http://127.0.0.1:3000` | Local Next.js server testing |

Optional backend env vars for live integrations:
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — live transaction & webhook telemetry
- `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`, `APNS_BUNDLE_ID=com.vigilamc.superadmin` — native push delivery
- `SUPER_ADMIN_SESSION_SECRET` — dedicated HMAC-SHA256 signing key

## Building & Installing on Physical iPhone 14 Pro

1. Open `ios-super-admin/VigilAMCAdmin.xcodeproj` in Xcode 27+.
2. Connect and unlock your iPhone 14 Pro via USB (bundle ID `com.vigilamc.superadmin` is completely separate from any technician app and will not overwrite it).
3. Signing is pre-configured with Automatic Signing (`DEVELOPMENT_TEAM = U7PD3N87R4`).
4. Select your iPhone 14 Pro as the run destination and press **⌘R**.

## Security Review Summary

- **Server-Verified Super Admin Only:** Every endpoint calls `requireSuperAdmin(request)` which validates the HMAC-SHA256 signature and live `SuperAdminCredential.isActive` row in PostgreSQL. Regular Supabase agency/technician/client tokens are rejected with HTTP 401.
- **Keychain & Biometrics:** Session tokens are stored with `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`. Face ID / Passcode auto-lock and app-switcher privacy shield protect on-device access without replacing server-side authorization.
- **No Secrets in Client Binary:** Zero Firebase Admin keys, Razorpay secrets, database credentials, or plaintext passwords exist anywhere in the iOS source.
- **Audit Logging & Confirmations:** Destructive actions (suspend, revoke sessions, password reset, campaign broadcast) require explicit confirmation with consequence previews and write immutable rows to `admin_audit_logs`.
