# MED ASSIST

**Hospital Process Automation & Emergency Medicine Finder**

Academic MVP — Next.js 16 · Supabase · TypeScript · Tailwind CSS v4

---

## Overview

MED ASSIST is a modular-monolith web application that automates core hospital workflows:
patient management, appointment scheduling, clinical encounters, pharmacy & inventory,
laboratory orders, billing, and emergency drug sourcing.

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, RSC, Server Actions) |
| Language | TypeScript 5 (strict mode) |
| Database | Supabase PostgreSQL |
| Auth | Supabase Auth (cookie-based sessions) |
| Storage | Supabase Storage |
| Realtime | Supabase Realtime |
| Styling | Tailwind CSS v4 |
| Components | shadcn/ui (Nova preset), Radix UI |
| Icons | Lucide React |
| Typography | Geist (Sans + Mono) |
| Forms | React Hook Form + Hookform Resolvers |
| Validation | Zod v4 |
| Charts | Recharts |

## Project Structure

```
src/
├── app/                      # Next.js App Router
│   ├── api/health/           # Connectivity health check
│   ├── auth/                 # Auth pages (Phase 2)
│   ├── layout.tsx            # Root layout
│   └── page.tsx              # Landing page
├── components/
│   └── ui/                   # shadcn/ui components
├── lib/
│   ├── auth/authorization.ts # Server-side role utilities
│   ├── supabase/
│   │   ├── browser.ts        # Browser client
│   │   ├── server.ts         # Server Component client
│   │   └── middleware.ts     # Session refresh middleware
│   └── validations/          # Zod schemas
├── middleware.ts              # Next.js middleware (auth guard)
└── types/
    ├── database.ts            # Full Database<> type + 29 table Row/Insert/Update
    └── index.ts               # Re-exports

supabase/migrations/           # Ordered SQL migrations
├── 001_enums.sql
├── 002_core_tables.sql
├── 003_hospital_operations.sql
├── 004_clinical_tables.sql
├── 005_pharmacy_tables.sql
├── 006_laboratory_tables.sql
├── 007_emergency_tables.sql
├── 008_billing_tables.sql
├── 009_system_tables.sql
├── 010_rls_policies.sql
└── 011_seed_data.sql
```

## Environment Configuration

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable (anon) key |

> **Never** add `SUPABASE_SERVICE_ROLE_KEY` to `.env.local` without restricting it to server-only usage.

## Database Setup

Migrations must be applied manually through the Supabase SQL Editor.

### Order of execution

Apply each migration file **in numeric order**. Each file depends on the previous one.

1. Open your Supabase project → **SQL Editor**
2. Create a new query and paste the content of each file in order:
   - `supabase/migrations/001_enums.sql`
   - `supabase/migrations/002_core_tables.sql`
   - `supabase/migrations/003_hospital_operations.sql`
   - `supabase/migrations/004_clinical_tables.sql`
   - `supabase/migrations/005_pharmacy_tables.sql`
   - `supabase/migrations/006_laboratory_tables.sql`
   - `supabase/migrations/007_emergency_tables.sql`
   - `supabase/migrations/008_billing_tables.sql`
   - `supabase/migrations/009_system_tables.sql`
   - `supabase/migrations/010_rls_policies.sql`
   - `supabase/migrations/011_seed_data.sql` _(optional demo data)_
3. Run each query. If a migration fails, check the error and fix the dependency.

### What the migrations create

- **29 tables** across 6 domains
- **50+ RLS policies** with least-privilege access per role
- **Transactional functions**: `apply_stock_transaction`, `generate_mrn`, `sync_bed_status_on_admission`, `recalculate_invoice_totals`, `sync_invoice_payment_status`, `sync_lab_order_status`
- **Audit triggers** on sensitive tables
- **Helper functions**: `get_current_user_role`, `has_role`, `is_staff`, `handle_new_user`

## Development Commands

```bash
# Start development server
pnpm dev

# TypeScript type check
pnpm tsc --noEmit

# Lint
pnpm lint

# Production build
pnpm build
```

## Health Check

After starting the dev server, visit:

```
GET /api/health
```

Returns connectivity status for Supabase and environment variables.

---

## Phase 1 Completion Status

### ✅ Completed

- [x] Project structure and modular organisation
- [x] Supabase browser client (`@supabase/ssr`)
- [x] Supabase server client (cookie-based sessions)
- [x] Middleware session refresh and route protection
- [x] TypeScript `Database<>` type for all 29 tables
- [x] Zod validation schemas (auth, patient, appointment, prescription, emergency)
- [x] Server-side authorization utilities (`requireRole`, `hasRole`, `ROLE_GROUPS`)
- [x] SQL migrations 001–010 (enums → tables → RLS)
- [x] Seed data migration 011 (fictional data)
- [x] MED ASSIST design system (brand colours, Geist typography, CSS tokens)
- [x] Professional landing page
- [x] Auth page scaffolds (Phase 2 implementation pending)
- [x] `/api/health` connectivity check endpoint
- [x] `.env.example`
- [x] README.md

### ⏳ Deferred to Phase 2

- Full authentication screens (login, register, password reset)
- Role-specific dashboards
- Complete hospital workflow UIs
