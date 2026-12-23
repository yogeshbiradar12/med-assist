
import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  AlertCircle,
  Bed,
  ClipboardList,
  FlaskConical,
  Heart,
  Shield,
  Stethoscope,
  Users,
  Zap,
} from 'lucide-react'

// Feature card data

const features = [
  {
    icon: Users,
    title: 'Patient Management',
    description:
      'Unified patient records with medical history, allergies, emergency contacts and visit timelines.',
    color: 'text-[#0F766E]',
    bg: 'bg-[#0F766E]/10',
  },
  {
    icon: ClipboardList,
    title: 'Appointment Scheduling',
    description:
      'Smart scheduling with doctor availability, automated reminders and no-show tracking.',
    color: 'text-[#0EA5E9]',
    bg: 'bg-[#0EA5E9]/10',
  },
  {
    icon: Stethoscope,
    title: 'Clinical Encounters',
    description:
      'Structured encounter notes, vitals recording, diagnosis and treatment plan documentation.',
    color: 'text-[#0F766E]',
    bg: 'bg-[#0F766E]/10',
  },
  {
    icon: Activity,
    title: 'Pharmacy & Inventory',
    description:
      'Real-time stock tracking, batch management, expiry alerts and prescription dispensing.',
    color: 'text-[#0EA5E9]',
    bg: 'bg-[#0EA5E9]/10',
  },
  {
    icon: FlaskConical,
    title: 'Laboratory',
    description:
      'Lab order management, result entry with normal/critical flagging and report delivery.',
    color: 'text-[#0F766E]',
    bg: 'bg-[#0F766E]/10',
  },
  {
    icon: AlertCircle,
    title: 'Emergency Medicine Finder',
    description:
      'Request critical medicines from verified suppliers with priority tracking and event logging.',
    color: 'text-[#DC2626]',
    bg: 'bg-[#DC2626]/10',
  },
  {
    icon: Bed,
    title: 'Ward & Bed Management',
    description:
      'Live bed availability across wards with automatic status sync on admission and discharge.',
    color: 'text-[#0EA5E9]',
    bg: 'bg-[#0EA5E9]/10',
  },
  {
    icon: ClipboardList,
    title: 'Billing & Payments',
    description:
      'Auto-calculated invoices, multi-method payment recording and status reconciliation.',
    color: 'text-[#0F766E]',
    bg: 'bg-[#0F766E]/10',
  },
  {
    icon: Shield,
    title: 'Role-Based Security',
    description:
      'Eight user roles with row-level security designed to restrict access to authorised data.',
    color: 'text-[#0EA5E9]',
    bg: 'bg-[#0EA5E9]/10',
  },
]

export default function HomePage() {
  return (
    <div className="flex flex-col min-h-screen">

      {/* Navigation */}

      <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md shadow-sm">
        <div className="mx-auto max-w-7xl px-6 flex h-16 items-center justify-between">

          <div className="flex items-center gap-2">
            <Heart
              className="h-6 w-6 text-[#0F766E]"
              strokeWidth={2.5}
            />

            <span className="text-xl font-bold tracking-tight text-foreground">
              MED<span className="text-[#0F766E]">ASSIST</span>
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">

            <a
              href="#features"
              className="hover:text-foreground transition-colors"
            >
              Features
            </a>

            <a
              href="#roles"
              className="hover:text-foreground transition-colors"
            >
              Access
            </a>

            <a
              href="#stack"
              className="hover:text-foreground transition-colors"
            >
              Tech Stack
            </a>

          </nav>

          <div className="flex items-center gap-3">

            <Link
              href="/auth/login"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Sign In
            </Link>

            <Link
              href="/auth/register"
              className="premium-button px-4 py-2 text-sm"
            >
              Patient Sign Up
            </Link>

          </div>

        </div>
      </header>

      <main className="flex-1">

        {/* Hero section */}

        <section className="relative overflow-hidden bg-background border-b border-border">

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(15,118,110,0.12),transparent_55%)]"
          />

          <div className="relative mx-auto max-w-7xl px-6 py-20 md:py-28">

            <div className="max-w-3xl">

              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0F766E]/30 bg-[#0F766E]/10 px-3 py-1 text-xs font-semibold text-[#0F766E] mb-6">
                <Zap className="h-3 w-3" />
                Academic MVP — Phase 2
              </span>

              <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-foreground leading-tight mb-6">
                Hospital Process Automation &amp;{' '}
                <span className="text-[#0F766E]">
                  Emergency Medicine Finder
                </span>
              </h1>

              <p className="text-lg text-muted-foreground leading-relaxed mb-8 max-w-2xl">
                MED ASSIST unifies patient management, clinical workflows,
                pharmacy, laboratory, billing and emergency drug sourcing
                into a single, role-aware platform built on modern web
                technologies.
              </p>

              <div className="flex flex-col sm:flex-row gap-3">

                <Link
                  href="/auth/login"
                  className="inline-flex items-center justify-center gap-2 premium-button px-6 py-3 text-sm"
                >
                  <Heart className="h-4 w-4" />
                  Sign In
                </Link>

                <a
                  href="#features"
                  className="inline-flex items-center justify-center premium-button-outline px-6 py-3 text-sm"
                >
                  Explore Features
                </a>

              </div>

            </div>

          </div>

          {/* Decorative stat strip */}

          <div className="relative border-t border-border bg-card">

            <div className="mx-auto max-w-7xl px-6 py-6 grid grid-cols-2 md:grid-cols-4 gap-6">

              {[
                { label: 'Database Tables', value: '29' },
                { label: 'User Roles', value: '8' },
                { label: 'RLS Policies', value: '50+' },
                { label: 'DB Migrations', value: '14' },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-xl bg-muted/40 p-3 text-center"
                >
                  <div className="text-3xl font-bold tracking-tight tabular-nums text-primary">
                    {s.value}
                  </div>

                  <div className="text-xs text-muted-foreground mt-0.5">
                    {s.label}
                  </div>
                </div>
              ))}

            </div>

          </div>

        </section>

        {/* Common account access */}

        <section
          id="roles"
          className="scroll-mt-20 py-16 md:py-20 bg-card border-y border-border"
        >

          <div className="mx-auto max-w-7xl px-6">

            <div className="premium-card mx-auto max-w-2xl p-8 md:p-12 text-center">

              <div className="premium-icon mx-auto mb-5 bg-[#0F766E]/10 shadow-sm">
                <Heart
                  className="h-7 w-7 text-[#0F766E]"
                  strokeWidth={2.5}
                />
              </div>

              <h2 className="mb-3 text-2xl font-bold text-foreground md:text-3xl">
                Welcome to MED ASSIST
              </h2>

              <p className="mx-auto mb-8 max-w-md text-muted-foreground leading-relaxed">
                One secure platform for hospital staff and patients.
                Sign in to access your dedicated workspace.
              </p>

              <div className="flex flex-col items-center gap-4">

                <Link
                  href="/auth/login"
                  className="premium-button inline-flex w-full max-w-xs items-center justify-center gap-2 px-6 py-3 text-sm"
                >
                  Sign In
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  href="/auth/register"
                  className="text-sm font-medium text-[#0F766E] hover:underline"
                >
                  Create patient account
                </Link>

              </div>

              <div className="mt-8 border-t border-border pt-6">

                <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">

                  <Shield className="h-4 w-4 text-[#0F766E]" />

                  Secure role-based access

                </div>

                <p className="mt-3 text-xs text-muted-foreground">
                  Hospital staff accounts require administrator
                  authorization.
                </p>

              </div>

            </div>

          </div>

        </section>

        {/* Features */}

        <section
          id="features"
          className="scroll-mt-20 py-16 md:py-20 bg-background"
        >

          <div className="mx-auto max-w-7xl px-6">

            <div className="mb-12">

              <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-3">
                Core Modules
              </h2>

              <p className="text-muted-foreground max-w-2xl">
                Planned hospital modules backed by a PostgreSQL schema,
                row-level security and TypeScript interfaces.
              </p>

            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">

              {features.map((f) => {
                const Icon = f.icon

                return (
                  <div
                    key={f.title}
                    className="premium-card relative overflow-hidden p-6"
                  >

                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 ${f.bg}`}
                    />

                    <div
                      className={`premium-icon relative mb-4 shadow-sm ${f.bg}`}
                    >
                      <Icon className={`h-6 w-6 ${f.color}`} />
                    </div>

                    <h3 className="text-base font-semibold text-card-foreground mb-2">
                      {f.title}
                    </h3>

                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {f.description}
                    </p>

                  </div>
                )
              })}

            </div>

          </div>

        </section>

        {/* Technology stack */}

        <section
          id="stack"
          className="scroll-mt-20 py-16 md:py-20 bg-background"
        >

          <div className="mx-auto max-w-7xl px-6">

            <div className="mb-12">

              <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-3">
                Technology Stack
              </h2>

              <p className="text-muted-foreground max-w-2xl">
                Modern, production-grade tooling with no unnecessary
                dependencies.
              </p>

            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

              {[
                {
                  name: 'Next.js 16',
                  role: 'App Router + RSC',
                  color: 'border-[#0F172A]/20',
                },
                {
                  name: 'TypeScript 5',
                  role: 'Strict type safety',
                  color: 'border-[#0EA5E9]/30',
                },
                {
                  name: 'Supabase',
                  role: 'PostgreSQL + Auth + RLS',
                  color: 'border-[#0F766E]/30',
                },
                {
                  name: 'Tailwind CSS v4',
                  role: 'Utility-first styling',
                  color: 'border-[#0EA5E9]/30',
                },
                {
                  name: 'shadcn/ui',
                  role: 'Radix UI + Nova preset',
                  color: 'border-[#0F766E]/30',
                },
                {
                  name: 'Zod',
                  role: 'Schema validation',
                  color: 'border-[#0F172A]/20',
                },
                {
                  name: 'React Hook Form',
                  role: 'Form management',
                  color: 'border-[#0EA5E9]/30',
                },
                {
                  name: 'Recharts',
                  role: 'Data visualisation',
                  color: 'border-[#0F766E]/30',
                },
              ].map((t) => (
                <div
                  key={t.name}
                  className={`premium-card border-2 ${t.color} p-4`}
                >

                  <div className="font-semibold text-foreground text-sm">
                    {t.name}
                  </div>

                  <div className="text-xs text-muted-foreground mt-0.5">
                    {t.role}
                  </div>

                </div>
              ))}

            </div>

          </div>

        </section>

        {/* Emergency CTA banner */}

        <section className="bg-gradient-to-r from-[#B91C1C] to-[#DC2626] py-10">

          <div className="mx-auto max-w-7xl px-6 flex flex-col md:flex-row items-center justify-between gap-6">

            <div className="text-white">

              <div className="flex items-center gap-2 mb-1">

                <AlertCircle className="h-5 w-5" />

                <span className="font-bold text-lg">
                  Emergency Medicine Finder
                </span>

              </div>

              <p className="text-white/80 text-sm">
                Planned critical medicine sourcing with supplier
                confirmation and priority tracking.
              </p>

            </div>

            <Link
              href="/emergency"
              className="shrink-0 inline-flex items-center gap-2 rounded-xl border-2 border-white bg-transparent px-6 py-2.5 text-sm font-semibold text-white hover:bg-white hover:text-[#DC2626] transition-colors"
            >
              <Zap className="h-4 w-4" />
              View Emergency Module
            </Link>

          </div>

        </section>

      </main>

      {/* Footer */}

      <footer className="relative border-t border-border bg-card py-8">

        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4">

          <div className="flex items-center gap-2">

            <Heart className="h-4 w-4 text-[#0F766E]" />

            <span className="text-sm font-semibold text-foreground">
              MEDASSIST
            </span>

          </div>

          <p className="text-xs text-muted-foreground text-center">
            Academic MVP — Hospital Process Automation &amp;
            Emergency Medicine Finder. All patient data is fictional.
          </p>

          <div className="flex gap-4 text-xs text-muted-foreground">

            <a
              href="#"
              className="hover:text-foreground transition-colors"
            >
              Privacy
            </a>

            <a
              href="#"
              className="hover:text-foreground transition-colors"
            >
              Terms
            </a>

            <a
              href="#"
              className="hover:text-foreground transition-colors"
            >
              Contact
            </a>

          </div>

        </div>

      </footer>

    </div>
  )
}
