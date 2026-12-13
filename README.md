# Medical Reminder — Smart Medical Store Management System

A full-stack pharmacy operations MVP built for small medical store owners to manage customers, calculate medicine refill dates, send consent-verified WhatsApp reminders, track prescription orders, monitor batch expiry dates, and control low stock.

---

## Implemented Features

- **Authentication & Store Isolation**: Sign-in with Google (plus Email/Password & Forgot Password support via Firebase Auth), store profile creation (`name`, `phone`, `address`), and strict per-store data isolation on every backend endpoint.
- **Customer Management**: Add, edit, delete (with confirmation), search customers, store WhatsApp numbers, toggle reminder consent, and view per-customer purchase and order history.
- **Refill Reminder System**: Automatic `Refill Date = Purchase Date + Days of Supply` calculation, configurable reminder lead time (default 5 days), overdue and upcoming refill tracking, status transitions (`Due`, `Reminded`, `Purchased`), and consent-gated WhatsApp click-to-chat reminders (`https://wa.me/...`).
- **Order & Private Prescription Management**: Create multi-item orders with optional prescription image uploads (`JPEG`, `PNG`, `WEBP` up to 5MB) stored privately and served only to the authenticated store owner, plus order status updates (`New`, `Confirmed`, `Ready`, `Delivered`, `Cancelled`) and WhatsApp pickup readiness alerts.
- **Batch-Level Stock & Expiry Tracking**: Manage medicines, barcodes, minimum stock thresholds, and individual batches with automatic expiry classification (`Expired`, `Expiring Soon <=30d`, `Expiring <=60d`, `Safe >60d`).
- **Low Stock Alerts**: Automatic alerts excluding expired, returned, and discarded batches.
- **Distributor Return Management**: Mark batches as `Return to Distributor`, `Returned`, or `Discarded` with reason notes and full return history.
- **Camera Barcode Scanning**: Browser camera barcode scanning (`@zxing/browser`) with manual entry fallback.
- **CSV Import (PapaParse)**: Import customers or medicine stock batches with column validation, preview table, duplicate skipping, and downloadable sample templates.
- **Live Dashboard & Recharts Analytics**: 5 live KPI cards, weekly order trends, refill conversion funnel, and stock value by expiry window.
- **Bilingual UI (English + हिन्दी)** & **Sample Data Seeder**: Instant language switching persisted in database settings, plus an optional sample pharmacy dataset loader.

---

## Project Folder Structure

```text
├── server.ts                      # Express server mounting API routes and Vite SPA
├── migrations/
│   └── 001_supabase_schema.sql    # Reference PostgreSQL + RLS migration for Supabase
├── src/
│   ├── App.tsx                    # Auth-gated application router
│   ├── index.css                  # Tailwind CSS v4 styles
│   ├── db/
│   │   ├── schema.ts              # Drizzle PostgreSQL schema
│   │   ├── drizzle.config.ts      # Drizzle Kit configuration
│   │   ├── index.ts               # pg.Pool + Drizzle connection
│   │   └── users.ts               # User upsert helper
│   ├── lib/
│   │   ├── firebase.ts            # Firebase client SDK setup
│   │   ├── firebase-admin.ts      # Firebase Admin token verification
│   │   └── api.ts                 # Authenticated API fetch & private prescription loader
│   ├── middleware/
│   │   └── auth.ts                # Bearer token verification & store isolation middleware
│   ├── server/
│   │   ├── routes.ts              # REST API endpoints (/api/*)
│   │   └── seedDemo.ts            # Optional per-store sample data seeder
│   ├── i18n/
│   │   └── translations.ts        # English & Hindi translation dictionaries
│   ├── utils/
│   │   └── date.ts                # Refill date math, expiry classification, WhatsApp links
│   ├── types/
│   │   └── index.ts               # Shared TypeScript types
│   └── components/
│       ├── AppShell.tsx           # Desktop sidebar + mobile bottom tab navigation
│       ├── AuthView.tsx           # Sign-in, sign-up, password reset, and store onboarding
│       ├── DashboardView.tsx      # KPI summary cards, quick actions, and live feeds
│       ├── CustomersView.tsx      # Customer directory, details modal, and CSV import
│       ├── RefillsView.tsx        # Refill tracking, purchase form, and WhatsApp reminders
│       ├── OrdersView.tsx         # Order tracking and private prescription viewer
│       ├── StockView.tsx          # Medicine/batch inventory, expiry status, barcode scan
│       ├── ReturnsView.tsx        # Distributor return queue and history
│       ├── AnalyticsView.tsx      # Recharts analytics visualizations
│       ├── SettingsView.tsx       # Store settings, templates, and language selector
│       ├── BarcodeScannerModal.tsx
│       ├── CsvImportModal.tsx
│       └── ConfirmDialog.tsx
```

---

## Step-by-Step Beginner Setup Guide

### 1. Running in AI Studio (Already Provisioned)
Cloud SQL (PostgreSQL) and Firebase Authentication are already configured for this project.
1. Click **Continue with Google** on the sign-in screen.
2. Complete the **Store Setup** form (Store Name, Phone, Address).
3. Click **Load Sample Pharmacy Data** on the empty dashboard (or in Settings) to populate realistic sample records, or add your own customers, medicines, and orders directly.

### 2. Local Development Setup
1. **Install Node.js** (v20 or later) and clone your GitHub repository:
   ```bash
   git clone <your-repo-url>
   cd medical-reminder
   npm install
   ```
2. **Configure Environment Variables**:
   Copy `.env.example` to `.env` and fill in your PostgreSQL connection variables (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) and ensure `firebase-applet-config.json` is present in the root directory.
3. **Push Database Schema**:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. **Start the Development Server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

### 3. Optional Standalone Supabase Configuration
If you wish to run the schema on an independent Supabase project:
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase dashboard, paste the contents of `migrations/001_supabase_schema.sql`, and click **Run**. This creates all 7 core tables, indexes, automatic `refill_date` calculation, Row Level Security (RLS) policies, and the private `prescriptions` storage bucket.
3. Copy your Project URL and `anon` key from **Project Settings -> API** into `.env`. Never expose `SUPABASE_SERVICE_ROLE_KEY` in client code.

### 4. Deploying to Render / Vercel / Cloud Hosting
1. Push your code to a GitHub repository.
2. Import the repository in [render.com](https://render.com), [vercel.com](https://vercel.com), or Google Cloud Run.
3. Add all environment variables from `.env.example` (such as `APP_URL=https://your-app.onrender.com`) in the hosting dashboard's **Environment Variables** settings.
4. Set the build command to `npm run build` and start command to `npm start`.
5. **Authorize your domain in Firebase Authentication**: Open [Firebase Console](https://console.firebase.google.com/), select your project (`gen-lang-client-0600259189`), go to **Authentication -> Settings -> Authorized domains**, click **Add domain**, and add your live hostname (for example `medical-reminder-j6eO.onrender.com`) so Google Sign-In works on your hosted URL.

---

## Known Limitations
- **Authorized Domains**: Custom deployments (such as `*.onrender.com` or custom domains) must be added once under **Firebase Console -> Authentication -> Settings -> Authorized domains** for Google Sign-In popups to be permitted by Firebase.
- **Email/Password Sign-In**: Google Sign-In works immediately out of the box. To enable Email/Password registration and Forgot Password flows, enable the **Email/Password** sign-in provider inside your Firebase Console under **Authentication -> Sign-in method**.
- **WhatsApp Delivery**: Uses official `wa.me` click-to-chat links so the pharmacy owner reviews and clicks **Send** in WhatsApp (no paid WhatsApp Business API webhook is required).
- **Barcode Lookup**: Camera scanning reads the barcode string directly into the medicine search or barcode field; it does not connect to an external paid drug database.

<!-- Medical Reminder — Firebase Edition (v2.0.0) -->
