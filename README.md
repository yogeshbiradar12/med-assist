# MED ASSIST

**Hospital Process Automation & Emergency Medicine Finder**

Academic MVP built as a modular monolith with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **shadcn/ui**, and **Supabase** (PostgreSQL, Auth, Storage, Realtime).

---

## Table of Contents

1. [Overview](#overview)
2. [Technology Stack](#technology-stack)
3. [Project Structure](#project-structure)
4. [Implemented Features](#implemented-features)
5. [Roles, Dashboards & Access Control](#roles-dashboards--access-control)
6. [Environment Configuration](#environment-configuration)
7. [Database Architecture & Migrations](#database-architecture--migrations)
8. [Supabase Manual Setup](#supabase-manual-setup)
9. [Demo Account Setup](#demo-account-setup)
10. [Security Model](#security-model)
11. [Development & Verification Commands](#development--verification-commands)
12. [Health Check Endpoint](#health-check-endpoint)
13. [Upcoming Modules & Known Notes](#upcoming-modules--known-notes)

---

## Overview

MED ASSIST streamlines core hospital operations within a single secure Next.js application:

- Role-based authentication with patient self-registration, 8-digit email OTP verification, and invitation-based staff onboarding
- Patient registry management with automatic MRN generation, duplicate identity prevention, optimistic concurrency control, and audit logging
- Appointment scheduling backend with doctor schedule validation, overlap protection, capacity enforcement, and controlled status transitions
- Database schema and Row Level Security (RLS) foundations for clinical encounters, pharmacy inventory, laboratory workflows, billing, emergency medicine sourcing, notifications, and audit logs

---

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Next.js `16.4.6` (App Router, Server Components, Server Actions) |
| Language | TypeScript `5` (strict mode) |
| UI Library | React `19.3.0` |
| Styling | Tailwind CSS `4.3.3` + `tw-animate-css` |
| Components | shadcn/ui (`radix-ui` `1.8.1`, Nova preset) |
| Icons | Lucide React |
| Typography | Geist (Sans + Mono) |
| Forms & Validation | React Hook Form, `@hookform/resolvers`, Zod `4` |
| Charts | Recharts `3` |
| Database / Auth / Realtime | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) |
| Linting | ESLint `9` + `eslint-config-next` |

### Design System Palette

| Token | Hex |
|---|---|
| Primary | `#0F766E` |
| Secondary | `#0EA5E9` |
| Background | `#F8FAFC` |
| Primary Text | `#0F172A` |
| Emergency | `#DC2626` |

---

## Project Structure

```text
medassisst/
├── src/
│   ├── proxy.ts                                       # Next.js 16 proxy (session refresh & route guard)
│   ├── app/
│   │   ├── layout.tsx                                 # Root layout (Geist fonts, metadata)
│   │   ├── globals.css                                # Tailwind v4 theme & tokens
│   │   ├── page.tsx                                   # Public landing page
│   │   ├── api/health/route.ts                        # GET /api/health connectivity check
│   │   ├── auth/
│   │   │   ├── layout.tsx                             # Auth layout
│   │   │   ├── login/page.tsx                         # Common role-based sign-in
│   │   │   ├── register/page.tsx                      # Public patient registration
│   │   │   ├── staff-register/page.tsx                # Staff sign-up + 8-digit email OTP verification
│   │   │   ├── forgot-password/page.tsx               # Password reset request page
│   │   │   └── callback/route.ts                      # Auth callback (code exchange & role redirect)
│   │   └── dashboard/
│   │       ├── layout.tsx                             # Protected shared dashboard shell (force-dynamic)
│   │       ├── page.tsx                               # Redirects to the user's role dashboard
│   │       ├── admin/
│   │       │   ├── page.tsx                           # Admin dashboard overview
│   │       │   ├── invitations/                       # Staff invitation creation, list & revocation
│   │       │   └── workspaces/page.tsx                # Admin switcher across role workspaces
│   │       ├── doctor/page.tsx                        # Doctor dashboard
│   │       ├── nurse/page.tsx                         # Nurse dashboard
│   │       ├── receptionist/
│   │       │   ├── page.tsx                           # Receptionist dashboard
│   │       │   └── patients/                          # Patient directory, search, pagination
│   │       │       ├── new/page.tsx                   # Register new patient
│   │       │       ├── [id]/page.tsx                  # Patient detail view
│   │       │       └── [id]/edit/page.tsx             # Edit patient (audit + stale-record guard)
│   │       ├── pharmacist/page.tsx                    # Pharmacist dashboard
│   │       ├── lab/page.tsx                           # Laboratory staff dashboard
│   │       ├── billing/page.tsx                       # Billing staff dashboard
│   │       └── patient/
│   │           ├── page.tsx                           # Patient health portal
│   │           └── activate-staff/                    # Redeem admin-issued staff invitation code
│   ├── components/
│   │   ├── ui/                                        # shadcn/ui components
│   │   └── dashboard/
│   │       ├── shell.tsx                              # Dashboard shell components (StatCard, ComingSoonCard)
│   │       └── shell-client.tsx                       # Collapsible sidebar, mobile drawer, header
│   ├── lib/
│   │   ├── auth/
│   │   │   ├── actions.ts                             # login, register, logout, OTP verify/resend actions
│   │   │   └── authorization.ts                       # getCurrentUser, requireRole, requirePageAuth
│   │   ├── invitations/actions.ts                     # create, list, revoke, redeem staff invitation RPCs
│   │   ├── patients/
│   │   │   ├── actions.ts                             # registerPatientAction, updatePatientAction
│   │   │   └── queries.ts                             # getPatients (search/pagination), getPatientById
│   │   ├── rbac/config.ts                             # ROLE_META, ROLE_NAV, ROUTE_ROLE_MAP, PERMISSIONS
│   │   ├── supabase/
│   │   │   ├── browser.ts                             # Browser Supabase client
│   │   │   ├── server.ts                              # Server Component / Action Supabase client
│   │   │   └── middleware.ts                          # Session refresh & unauthenticated redirect
│   │   ├── utils.ts                                   # Utility helpers
│   │   └── validations/index.ts                       # Zod schemas (auth, patient, appointment, etc.)
│   └── types/
│       ├── database.ts                                # Typed Database schema & row interfaces
│       └── index.ts                                   # Re-exports
├── supabase/migrations/                               # Ordered SQL migrations (001–021)
├── .env.example                                       # Placeholder environment configuration
├── package.json
└── README.md
```

---

## Implemented Features

### Foundation (Phase 1)
- Next.js 16 App Router modular-monolith architecture with TypeScript strict mode
- Reusable browser, server, and proxy Supabase clients using `@supabase/ssr`
- Core **29-table** hospital database schema across 6 domains with constraints, indexes, triggers, and RLS enabled
- Fictional seed data (`011_seed_data.sql`) for departments and initial master records
- `GET /api/health` endpoint backed by the `health_check()` RPC
- Responsive healthcare landing page and design tokens

### Authentication, RBAC & Staff Onboarding (Phase 2)
- Email/password sign-in with database-verified role redirection and inactive-account rejection
- Public patient registration (always forces `PATIENT` role via database trigger; ignores client-supplied role metadata)
- Staff account registration flow with **8-digit email OTP verification** and resend cooldown
- Password reset request page (`/auth/forgot-password`) and auth callback route (`/auth/callback`)
- Secure logout and session refresh via Next.js 16 `src/proxy.ts`
- Centralized RBAC config (`src/lib/rbac/config.ts`) and server-side guards (`requirePageAuth`, `requireRole`)
- Responsive shared dashboard shell (collapsible desktop sidebar, mobile navigation drawer, breadcrumbs, user role indicator, logout)
- All 8 role-specific dashboard landing pages
- **Invitation-based staff onboarding** (`staff_invitations` table + RPCs):
  - Admins generate, view, and revoke hashed 64-hex invitation tokens tied to a specific email and staff role
  - Newly registered `PATIENT` accounts redeem their matching invitation at `/dashboard/patient/activate-staff` to elevate into their assigned staff role
- Admin workspace switcher (`/dashboard/admin/workspaces`)

### Patient Management (Receptionist & Admin)
- Secure patient registration via `register_patient` RPC with automatic MRN generation (`generate_mrn`) and audit logging
- Least-privilege patient read policies (`patients: administrative read` and `patients: patient own read`)
- Searchable (name, MRN, phone) and server-paginated patient directory (`/dashboard/receptionist/patients`)
- Patient detail view (`/dashboard/receptionist/patients/[id]`)
- Secure editing (`/dashboard/receptionist/patients/[id]/edit`) via `update_patient` RPC with:
  - Audit trail recording
  - Optimistic concurrency / stale-record overwrite protection (`expected_updated_at`, PostgreSQL error `40001`)
- Duplicate patient identity prevention via unique index `patients_unique_identity_idx` (name, date of birth, and phone; PostgreSQL error `23505`)

### Appointment Management (Database Layer — Local / Pending Commit)
Migrations `020` and `021` exist locally as untracked files and implement secure appointment RPCs:
- `book_appointment`: validates role (`ADMIN`/`RECEPTIONIST`), future timestamp, doctor department, active 30-minute IST (`Asia/Kolkata`) schedule slot, advisory locks against overlapping bookings, and schedule capacity
- `get_booking_doctors`: lists eligible active doctors with valid departments and 30-minute schedules
- `get_appointments`: role-scoped appointment list (`ADMIN`/`RECEPTIONIST`, assigned `DOCTOR`, or owning `PATIENT`)
- `update_appointment_status`: enforces role-specific transitions (`RECEPTIONIST`: confirm/cancel/no-show; `DOCTOR`: in-progress/completed) and time checks
- Direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` on `public.appointments` are revoked from `PUBLIC`, `anon`, and `authenticated`

---

## Roles, Dashboards & Access Control

| Role | Dashboard Route | Allowed Roles | Implemented Sub-Routes |
|---|---|---|---|
| `ADMIN` | `/dashboard/admin` | `ADMIN` | `/dashboard/admin/invitations`, `/dashboard/admin/workspaces` |
| `DOCTOR` | `/dashboard/doctor` | `ADMIN`, `DOCTOR` | — |
| `NURSE` | `/dashboard/nurse` | `ADMIN`, `NURSE` | — |
| `RECEPTIONIST` | `/dashboard/receptionist` | `ADMIN`, `RECEPTIONIST` | `/dashboard/receptionist/patients`, `/new`, `/[id]`, `/[id]/edit` |
| `PHARMACIST` | `/dashboard/pharmacist` | `ADMIN`, `PHARMACIST` | — |
| `LAB_STAFF` | `/dashboard/lab` | `ADMIN`, `LAB_STAFF` | — |
| `BILLING_STAFF` | `/dashboard/billing` | `ADMIN`, `BILLING_STAFF` | — |
| `PATIENT` | `/dashboard/patient` | `ADMIN`, `PATIENT` | `/dashboard/patient/activate-staff` |

Unauthenticated requests are redirected to `/auth/login`. Authenticated users visiting a dashboard outside their permitted roles are redirected to their own role dashboard.

---

## Environment Configuration

Copy `.env.example` to `.env.local` and configure your Supabase project values:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable (`anon`) key |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Server-only privileged key — **never** expose to the browser |

Do not commit `.env.local` or any real credentials.

---

## Database Architecture & Migrations

The project uses **30 database tables** (29 core hospital tables + `staff_invitations`) defined across **21 ordered SQL migration files** in `supabase/migrations/`:

| File | Purpose | Git Status |
|---|---|---|
| `001_enums.sql` | PostgreSQL enums (`user_role`, statuses, etc.) | Tracked |
| `002_core_tables.sql` | `profiles`, `departments`, `staff_profiles`, `patients`, `doctor_schedules`, `set_updated_at()`, `generate_mrn()` | Tracked |
| `003_hospital_operations.sql` | `appointments`, `wards`, `beds`, `admissions`, active-bed unique index, bed sync trigger | Tracked |
| `004_clinical_tables.sql` | `encounters`, `vitals`, `nursing_notes`, `prescriptions`, `prescription_items` | Tracked |
| `005_pharmacy_tables.sql` | `medicines`, `inventory_batches`, `stock_transactions`, `apply_stock_transaction()` | Tracked |
| `006_laboratory_tables.sql` | `lab_tests`, `lab_orders`, `lab_results`, `sync_lab_order_status()` | Tracked |
| `007_emergency_tables.sql` | `suppliers`, `supplier_medicines`, `emergency_requests`, `emergency_request_events` | Tracked |
| `008_billing_tables.sql` | `invoices`, `invoice_items`, `payments`, total & payment status sync triggers | Tracked |
| `009_system_tables.sql` | `notifications`, `audit_logs`, `audit_trigger()` | Tracked |
| `010_rls_policies.sql` | Initial RLS policies & auth helper functions across the 29 core tables | Tracked |
| `011_seed_data.sql` | Fictional seed data (departments and master records) | Tracked |
| `012_authenticated_profile_grants.sql` | `GRANT SELECT ON public.profiles TO authenticated` | Tracked |
| `013_health_check.sql` | `health_check()` RPC (`SECURITY INVOKER`, safe `search_path`) | Tracked |
| `014_security_hardening.sql` | Hardened `handle_new_user()` (always `PATIENT`), safe `search_path`, restricted profile policies | Tracked |
| `015_staff_invitations.sql` | `staff_invitations` table (SHA-256 `token_hash`) and invitation RPCs | Tracked |
| `016_secure_patient_management.sql` | Hardened `audit_trigger()` & `generate_mrn()`, `register_patient()` RPC | Tracked |
| `017_secure_patient_read_access.sql` | Least-privilege patient `SELECT` RLS policies (`ADMIN`/`RECEPTIONIST` and own patient) | Tracked |
| `018_secure_patient_update.sql` | `update_patient()` RPC with optimistic concurrency check and audit logging | Tracked |
| `019_prevent_duplicate_patients.sql` | Duplicate identity check & `patients_unique_identity_idx` unique index | Tracked |
| `020_secure_appointment_management.sql` | `book_appointment()` RPC, advisory locks, schedule validation, revoke direct writes | Untracked (local) |
| `021_appointment_access_and_status.sql` | `get_booking_doctors()`, `get_appointments()`, `update_appointment_status()` RPCs | Untracked (local) |

### Applying Migrations Manually

If executing migrations via the Supabase Dashboard:

1. Open your Supabase project → **SQL Editor**.
2. Execute each SQL file strictly in numeric order (`001` → `021`), running only files not yet applied to your project.
3. Verify no errors are returned before running the next file.
4. Migrations `020` and `021` include `NOTIFY pgrst, 'reload schema';` to refresh PostgREST schema cache automatically.

> Note: Verify in your Supabase project which migrations have actually been executed; local files (`020` and `021`) are not automatically applied by the app.

---

## Supabase Manual Setup

1. **URL Configuration** — In **Authentication → URL Configuration**, add your callback URLs to **Redirect URLs**:
   - Local development: `http://localhost:3000/auth/callback`
   - Production: `https://<your-domain>/auth/callback`
2. **Email OTP Verification** — The `/auth/staff-register` flow expects an **8-digit** email verification OTP (`verifyOtp` with `type: 'email'`). Configure your Supabase Auth email template accordingly if using email confirmation.
3. **Realtime** — Realtime publication is intended for `beds`, `notifications`, and `emergency_requests`. Confirm these tables are enabled under **Database → Publications → `supabase_realtime`** if needed.

---

## Demo Account Setup

Do **not** insert fake users directly into `auth.users` or commit plaintext passwords.

### Creating Fictional Demo Accounts

1. In Supabase Dashboard → **Authentication → Users → Add User**, create accounts with fictional credentials (e.g., `demo.admin@medassist.test`, `demo.doctor@medassist.test`, etc.).
2. Assign each account's trusted database role in **SQL Editor**:

```sql
UPDATE public.profiles
SET role = 'ADMIN', full_name = 'Arjun Sharma (Demo)'
WHERE id = '<auth-user-uuid>';
```

Recommended fictional test accounts:

| Role | Suggested Email | Fictional Name |
|---|---|---|
| `ADMIN` | `demo.admin@medassist.test` | Arjun Sharma |
| `DOCTOR` | `demo.doctor@medassist.test` | Dr. Priya Nair |
| `NURSE` | `demo.nurse@medassist.test` | Sunita Patel |
| `RECEPTIONIST` | `demo.receptionist@medassist.test` | Rahul Verma |
| `PHARMACIST` | `demo.pharmacist@medassist.test` | Kavita Reddy |
| `LAB_STAFF` | `demo.lab@medassist.test` | Amit Joshi |
| `BILLING_STAFF` | `demo.billing@medassist.test` | Deepa Krishnan |
| `PATIENT` | `demo.patient@medassist.test` | Meera Iyer |

Patients can also self-register at `/auth/register`. Non-admin staff accounts can be onboarded securely through **Admin → Staff Invitations** (`/dashboard/admin/invitations`) and redeemed at `/dashboard/patient/activate-staff`.

---

## Security Model

- **Database-verified authorization** — `getCurrentUser()` and `loginAction()` always read `role` and `is_active` from `public.profiles` on the server, never from client state or editable user metadata.
- **Forced `PATIENT` self-registration** — `handle_new_user()` (hardened in `014`) always assigns `PATIENT` regardless of signup metadata.
- **Hashed staff invitations** — Invitation tokens are stored as 32-byte SHA-256 hashes (`token_hash`), scoped to a specific lowercase email and staff role, expiring and single-use.
- **Least-privilege RLS & RPCs** — Sensitive writes (`register_patient`, `update_patient`, `book_appointment`, `update_appointment_status`) execute through `SECURITY DEFINER` RPCs with `SET search_path = ''`, explicit role checks, and revoked direct table writes.
- **No cross-user caching** — Protected dashboard layouts use `export const dynamic = 'force-dynamic'`, and `/api/health` sends `Cache-Control: no-store`.
- **Anti-enumeration & auditability** — Registration avoids exposing already-registered emails; sensitive patient mutations write to `audit_logs`.
- **Fictional data only** — This is an academic MVP; never store real patient data (PHI).

---

## Development & Verification Commands

Run with `pnpm` (or `npm run` equivalents):

```bash
# Install dependencies (if cloning fresh)
pnpm install

# Start development server
pnpm dev

# TypeScript type check
pnpm tsc --noEmit

# Lint
pnpm lint

# Production build
pnpm build

# Start production server
pnpm start
```

> Note: Next.js production builds fetch Google Fonts (`Geist`) and require outbound network access.

---

## Health Check Endpoint

```http
GET /api/health
```

Returns HTTP `200` (`status: "ok"`) when Supabase environment variables are configured and the `health_check` RPC returns `true`, or HTTP `503` (`status: "degraded"`) otherwise. No sensitive hospital records are queried.

---

## Upcoming Modules & Known Notes

- **Sidebar link note**: In `src/lib/rbac/config.ts`, the Receptionist sidebar item `Patient Registration` (`/dashboard/receptionist/patients`) is still marked `comingSoon: true` even though the patient directory, registration, detail, and edit pages are implemented and accessible directly by URL.
- **Appointment UI**: Database RPCs are drafted in local untracked migrations `020` and `021`; corresponding Next.js Server Actions and dashboard pages are not yet built.
- **Remaining hospital workflow UIs**:
  - Admin: staff management, departments, emergency command, audit log viewer, settings
  - Clinical (Doctor & Nurse): encounters, vitals, nursing notes, prescriptions, ward & bed management
  - Pharmacy: medicine inventory, dispensing queue, low-stock/expiry alerts, suppliers, emergency medicine requests
  - Laboratory: pending orders, sample collection, result entry, completed tests
  - Billing: invoices, pending payments, payment history
  - Patient portal: appointments, prescriptions, lab results, invoices, notifications viewer
