# KaamDastak Pakistan: Android app

**Right Worker. Fair Price. Verified Identity.**

KaamDastak is a marketplace that connects customers in Pakistan with CNIC-verified electricians, plumbers, AC technicians and other skilled workers. This repository contains:

- the Android app (React + TypeScript + Tailwind, wrapped as a native app with Capacitor 9)
- its live backend (Supabase: Postgres with Row Level Security, Realtime, and one Edge Function)

The app uses the same interface, design, colours and features as the original prototype. Accounts, profiles, bookings, messages, reviews and payments now live in a shared database, so people on different phones interact with each other in real time.

---

## 1. Install the app on an Android phone

1. On the phone, open the **Releases** page of this repository and download the latest `KaamDastak-1.0.x.apk`. You can also download it on a computer and send it to the phone (USB, Google Drive or WhatsApp "Document").
2. Tap the downloaded file. Android asks to allow installs from this source (Chrome, Files or Drive). Tap **Settings → Allow from this source**, then go back.
3. Tap **Install**. If Play Protect warns about an unknown developer, tap **More details → Install anyway**. This happens for any app not yet on Play.
4. Open **KaamDastak** from the home screen or app drawer.

Requirements: Android 8.0 (API 26) or newer, with an internet connection.

### First run
- **Splash → welcome.** Choose **I Want to Hire a Worker** or **I Want to Provide Services**, or **Log in**.
- **Phone + one-time code.** Codes are generated and checked on the server. No SMS gateway is connected yet, so the code is shown on screen in a box labelled **Demo SMS**.
- **Returning users** are signed in automatically. The session is stored securely on the device.
- **Demo accounts** (shared, fictional): Ayesha (customer, Lahore), Bilal (electrician, Lahore), Kashif (plumber, verification pending). When you deal with a demo account, the **Sandbox → Simulate** button plays its next step. Real accounts always act for themselves.
- **Staff sign-in** (developer mode) needs the admin number, the administrator passcode and a one-time code. The passcode is checked on the server and is not stored in the app.

## 2. What's real and what's simulated

| Area | Status |
|---|---|
| Accounts, profiles, bookings, quotations, timers, messages, reviews, notifications, disputes, reports, admin settings, audit log | **Live**: saved in Supabase, shared across devices, updated in real time |
| Security | **Live**: Row Level Security on every table; server triggers enforce booking status changes, the locked 5% worker commission, payment amounts, withdrawals and commission settlements, review eligibility, verification status and admin-only settings |
| Phone OTP | **Server-generated and server-checked.** SMS delivery is simulated (code shown in-app) until an SMS provider is connected |
| CNIC verification | **Simulated** OCR and provider match (fictional specimen cards). Approval is done server-side by the simulated provider or by an admin |
| Payments (JazzCash, Easypaisa, Raast, bank, card, cash) | **Simulated**: no money moves. Customers pay only the agreed price; the database checks every amount, deducts the fixed 5% commission from the worker's share, blocks duplicate payments and reverses commission on refunds |
| Kaam AI | Rule-based estimator on **fictional** reference ranges. Admins can edit ranges |
| Maps | Schematic map of approximate areas |
| Notifications | Native Android notifications while the app is open or in the background. Push when the app is fully closed needs Firebase (see §6) |


## Revenue model: 5% worker commission

- Customers pay only the agreed job price. There is no customer platform fee.
- On every completed, paid job (hourly or quotation) KaamDastak keeps **5%**; the worker receives **95%**. Example: Rs. 2,000 job → Rs. 100 commission → Rs. 1,900 to the worker.
- **Online payments**: commission deducted automatically; the worker's 95% goes to their in-app balance, which they can withdraw (min. Rs. 500).
- **Cash payments**: the worker keeps the cash; the 5% is recorded as *outstanding* and settled from the balance or by JazzCash/Easypaisa/bank. Withdrawals are paused until it is settled.
- **Refunds** (admin, full refund) reverse the commission. Cancelled jobs carry no commission. One successful payment per booking, so commission can't be taken twice.
- The worker sees the deduction before accepting a job, and a full earnings dashboard (gross, commission, net, balance, pending, withdrawals, daily/weekly/monthly, transaction history).
- The developer dashboard has a **Revenue & commissions** tab: total, daily, weekly, monthly and annual revenue, collected vs outstanding commission, transaction volume, worker payouts, growth charts and a record for every transaction (CSV copy).
- Database rules: `supabase/migrations/0003_worker_commission.sql`. Real collection and payouts stay disabled until a marketplace-capable payment provider (split payments + payouts) is connected.

## 3. Project layout

```
src/                 React app (screens, business rules in services/api.ts)
  lib/backend.ts     Supabase client (publishable key only; no secrets in the app)
  lib/sync.ts        loads data, saves changes, applies realtime updates
  lib/session.ts     login / auto-login / logout
  lib/native.ts      Android: back button, camera, location, notifications, connectivity
android/             native Android project (Capacitor 9, package com.kaamconnect.pakistan)
supabase/migrations/0002_live_backend.sql   live schema, RLS policies, guard triggers
supabase/functions/kc-auth/                 OTP, sessions, admin passcode, registration, account deletion, sandbox tools
supabase/reference/  earlier normalised schema + edge-function designs for production integrations
legal/               privacy-policy.html, terms.html (host these for the Play listing)
store-listing/       512px icon and 1024×500 feature graphic
e2e/live-smoke.mjs   two-device end-to-end test against the live backend (runs in CI)
.github/workflows/android.yml   cloud build: signed APK + AAB, published as a GitHub Release
```

## 4. Build

### In the cloud (recommended, no Android Studio needed)
Every push to `main` runs **Build Android app** in GitHub Actions. It:
1. builds the web app and syncs it into `android/`
2. signs with your release key from repository secrets
3. produces `KaamDastak-1.0.<run>.apk` and `.aab`
4. publishes them as a GitHub Release

It also runs the live two-device test and uploads screenshots.

Required repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `KC_KEYSTORE_BASE64` | `base64 -w0 kaamconnect-release.jks` |
| `KC_KEYSTORE_PASSWORD` | keystore password |
| `KC_KEY_ALIAS` | `kaamconnect` |
| `KC_KEY_PASSWORD` | key password |
| `KC_ADMIN_PASSCODE` | optional; lets the e2e test check the admin dashboard |

Without the keystore secrets the workflow builds a debug-signed APK.

### On your computer
Requirements: Node 24, JDK 21, Android Studio (SDK 37).

```bash
npm ci
npm run build && npx cap sync android
cp /path/to/keystore.properties android/        # storeFile=release.jks, passwords, alias
cp /path/to/kaamconnect-release.jks android/app/release.jks
cd android && ./gradlew assembleRelease bundleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
# AAB: android/app/build/outputs/bundle/release/app-release.aab
```
Run on a connected phone: `npx cap run android`. Open in Android Studio: `npx cap open android`.

**Keep `kaamconnect-release.jks` and its passwords safe and backed up.** Every Play Store update must be signed with the same upload key.

## 5. Publish on Google Play

1. Create a Google Play Console developer account (one-time fee) and **Create app** → name *KaamDastak*, default language English, App, Free.
2. **Before you publish:**
   - Replace `support@kaamdastak.pk` in `src/lib/legal-content.ts` with your real support email and regenerate the legal pages (`npx tsx scripts/legal-html.tsx`).
   - Host `legal/privacy-policy.html` at a public URL.
   - Have a lawyer review the policy and terms.
3. **App content:**
   - Privacy policy URL.
   - Data safety form. Data collected: name, phone, approximate and precise location (optional), photos, messages, in-app actions. All encrypted in transit. Account deletion: in-app (**Settings → Delete account**) and by email.
   - Ads: none. Target audience: 18+. Content rating questionnaire.
   - Government ID: identity verification uses CNIC, so declare it in Data safety.
4. **Store listing:** use `store-listing/play-icon-512.png`, `store-listing/feature-graphic-1024x500.png` and 2–8 phone screenshots.
5. **Release:** go to **Testing → Internal testing → Create release** and upload `KaamDastak-1.0.x.aab`. Accept **Play App Signing**: Google keeps the app signing key, and your `kaamconnect-release.jks` becomes the upload key. Add testers, roll out, then promote to Production when ready.
6. New personal developer accounts must run a closed test with at least 12 testers for 14 days before they can apply for production access.
7. For each update, push to `main`. CI increments `versionCode` automatically. Upload the new AAB.

**Before a public launch:**
- Connect real SMS, identity-verification and payment providers. Then set the `OTP_SANDBOX=false` and `SANDBOX_VERIFICATION=false` secrets on the `kc-auth` function so demo codes and simulated approval switch off.
- Remove the demo-account buttons.

## 6. Backend operations

- **Supabase project:** `kaamconnect-pakistan` (region ap-south-1), URL `https://fjgcshxxajsvftkodaru.supabase.co`. The app uses only the publishable key. Point it elsewhere with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- **Schema:** `supabase/migrations/0002_live_backend.sql`. **Edge function:** `supabase functions deploy kc-auth --no-verify-jwt`.
- **Change the admin passcode** in the SQL editor:
  `update kc_admin_secrets set passcode_hash = extensions.crypt('<new passcode>', extensions.gen_salt('bf', 10)) where user_id = 'u_admin';`
- **Push notifications while the app is closed** need Firebase Cloud Messaging:
  1. Add `android/app/google-services.json`.
  2. Install `@capacitor/push-notifications`.
  3. Send pushes from a database webhook on `kc_notifications`.
- **Free plan:** Supabase pauses free projects after a week without activity. Open the dashboard to resume, or upgrade before launch.
- **Images:** photos are currently stored inside rows as compressed data. For scale, move them to Supabase Storage.
