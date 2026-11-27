import Link from 'next/link'
import {
  Activity,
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

// ─── Feature card data ────────────────────────────────────────────────────────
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
      'Eight staff roles with row-level security ensuring users only access authorised data.',
    color: 'text-[#0EA5E9]',
    bg: 'bg-[#0EA5E9]/10',
  },
]

const roles = [
  { label: 'Admin', emoji: '🛡️' },
  { label: 'Doctor', emoji: '🩺' },
  { label: 'Nurse', emoji: '💉' },
  { label: 'Receptionist', emoji: '📋' },
  { label: 'Pharmacist', emoji: '💊' },
  { label: 'Lab Staff', emoji: '🔬' },
  { label: 'Billing Staff', emoji: '🧾' },
  { label: 'Patient', emoji: '🏥' },
]

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function HomePage() {
  return (
    <div className="flex flex-col min-h-screen">
      {/* ── Nav ── */}
      <header className="sticky top-0 z-50 border-b border-border bg-white/90 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-6 flex h-16 items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="h-6 w-6 text-[#0F766E]" strokeWidth={2.5} />
            <span className="text-xl font-bold tracking-tight text-[#0F172A]">
              MED<span className="text-[#0F766E]">ASSIST</span>
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">Features</a>
            <a href="#roles" className="hover:text-foreground transition-colors">Roles</a>
            <a href="#stack" className="hover:text-foreground transition-colors">Tech Stack</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/auth/login"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/auth/register"
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E]/90 transition-colors"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* ── Hero ── */}
        <section className="relative overflow-hidden bg-[#F8FAFC] border-b border-border">
          <div className="mx-auto max-w-7xl px-6 py-20 md:py-28">
            <div className="max-w-3xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0F766E]/30 bg-[#0F766E]/10 px-3 py-1 text-xs font-semibold text-[#0F766E] mb-6">
                <Zap className="h-3 w-3" />
                Academic MVP — Phase 1
              </span>
              <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-[#0F172A] leading-tight mb-6">
                Hospital Process Automation &amp;{' '}
                <span className="text-[#0F766E]">Emergency Medicine Finder</span>
              </h1>
              <p className="text-lg text-muted-foreground leading-relaxed mb-8 max-w-2xl">
                MED ASSIST unifies patient management, clinical workflows, pharmacy,
                laboratory, billing and emergency drug sourcing into a single,
                role-aware platform built on modern web technologies.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Link
                  href="/auth/register"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0F766E] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0F766E]/90 transition-colors"
                >
                  <Heart className="h-4 w-4" />
                  Request Access
                </Link>
                <a
                  href="#features"
                  className="inline-flex items-center justify-center rounded-md border border-border bg-white px-6 py-3 text-sm font-semibold text-[#0F172A] hover:bg-muted transition-colors"
                >
                  Explore Features
                </a>
              </div>
            </div>
          </div>

          {/* Decorative stat strip */}
          <div className="border-t border-border bg-white">
            <div className="mx-auto max-w-7xl px-6 py-6 grid grid-cols-2 md:grid-cols-4 gap-6">
              {[
                { label: 'Database Tables', value: '29' },
                { label: 'Staff Roles', value: '8' },
                { label: 'RLS Policies', value: '50+' },
                { label: 'DB Migrations', value: '11' },
              ].map((s) => (
                <div key={s.label} className="text-center">
                  <div className="text-2xl font-bold text-[#0F766E]">{s.value}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Features ── */}
        <section id="features" className="py-16 md:py-20 bg-[#F8FAFC]">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-12">
              <h2 className="text-2xl md:text-3xl font-bold text-[#0F172A] mb-3">
                Core Modules
              </h2>
              <p className="text-muted-foreground max-w-2xl">
                Every module is backed by versioned PostgreSQL migrations, row-level
                security and strongly-typed TypeScript interfaces.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((f) => {
                const Icon = f.icon
                return (
                  <div
                    key={f.title}
                    className="rounded-xl border border-border bg-white p-6 hover:shadow-sm transition-shadow"
                  >
                    <div className={`inline-flex items-center justify-center rounded-lg p-2.5 mb-4 ${f.bg}`}>
                      <Icon className={`h-5 w-5 ${f.color}`} />
                    </div>
                    <h3 className="font-semibold text-[#0F172A] mb-2">{f.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {f.description}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* ── Roles ── */}
        <section id="roles" className="py-16 md:py-20 bg-white border-y border-border">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-12">
              <h2 className="text-2xl md:text-3xl font-bold text-[#0F172A] mb-3">
                Role-Based Access Control
              </h2>
              <p className="text-muted-foreground max-w-2xl">
                Eight distinct roles with least-privilege row-level security.
                Users cannot escalate their own permissions.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {roles.map((r) => (
                <span
                  key={r.label}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-[#F8FAFC] px-4 py-2 text-sm font-medium text-[#0F172A]"
                >
                  <span>{r.emoji}</span>
                  {r.label}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ── Tech Stack ── */}
        <section id="stack" className="py-16 md:py-20 bg-[#F8FAFC]">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-12">
              <h2 className="text-2xl md:text-3xl font-bold text-[#0F172A] mb-3">
                Technology Stack
              </h2>
              <p className="text-muted-foreground max-w-2xl">
                Modern, production-grade tooling with no unnecessary dependencies.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { name: 'Next.js 16', role: 'App Router + RSC', color: 'border-[#0F172A]/20' },
                { name: 'TypeScript 5', role: 'Strict type safety', color: 'border-[#0EA5E9]/30' },
                { name: 'Supabase', role: 'PostgreSQL + Auth + RLS', color: 'border-[#0F766E]/30' },
                { name: 'Tailwind CSS v4', role: 'Utility-first styling', color: 'border-[#0EA5E9]/30' },
                { name: 'shadcn/ui', role: 'Radix UI + Nova preset', color: 'border-[#0F766E]/30' },
                { name: 'Zod', role: 'Schema validation', color: 'border-[#0F172A]/20' },
                { name: 'React Hook Form', role: 'Form management', color: 'border-[#0EA5E9]/30' },
                { name: 'Recharts', role: 'Data visualisation', color: 'border-[#0F766E]/30' },
              ].map((t) => (
                <div
                  key={t.name}
                  className={`rounded-lg border-2 ${t.color} bg-white p-4`}
                >
                  <div className="font-semibold text-[#0F172A] text-sm">{t.name}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{t.role}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Emergency CTA banner ── */}
        <section className="bg-[#DC2626] py-10">
          <div className="mx-auto max-w-7xl px-6 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="text-white">
              <div className="flex items-center gap-2 mb-1">
                <AlertCircle className="h-5 w-5" />
                <span className="font-bold text-lg">Emergency Medicine Finder</span>
              </div>
              <p className="text-white/80 text-sm">
                Source critical drugs from verified suppliers with real-time priority tracking.
              </p>
            </div>
            <Link
              href="/emergency"
              className="shrink-0 inline-flex items-center gap-2 rounded-md border-2 border-white bg-transparent px-6 py-2.5 text-sm font-semibold text-white hover:bg-white hover:text-[#DC2626] transition-colors"
            >
              <Zap className="h-4 w-4" />
              View Emergency Module
            </Link>
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-border bg-white py-8">
        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Heart className="h-4 w-4 text-[#0F766E]" />
            <span className="text-sm font-semibold text-[#0F172A]">MEDASSIST</span>
          </div>
          <p className="text-xs text-muted-foreground text-center">
            Academic MVP — Hospital Process Automation &amp; Emergency Medicine Finder.
            All patient data is fictional.
          </p>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <a href="#" className="hover:text-foreground transition-colors">Privacy</a>
            <a href="#" className="hover:text-foreground transition-colors">Terms</a>
            <a href="#" className="hover:text-foreground transition-colors">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
