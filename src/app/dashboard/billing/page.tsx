import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { FileText, CreditCard, Activity, AlertCircle } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Billing Dashboard' }

export default async function BillingDashboardPage() {
  const user = await requirePageAuth('/dashboard/billing')
  const supabase = await createClient()

  const [
    { count: draftInvoices },
    { count: pendingPayments },
    { count: paidToday },
  ] = await Promise.all([
    supabase.from('invoices').select('*', { count: 'exact', head: true }).eq('status', 'DRAFT'),
    supabase.from('invoices').select('*', { count: 'exact', head: true }).in('status', ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']),
    supabase.from('invoices').select('*', { count: 'exact', head: true }).eq('status', 'PAID')
      .gte('updated_at', new Date().toISOString().split('T')[0]),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Billing Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Here&apos;s the billing summary.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Draft Invoices" value={draftInvoices ?? 0} icon={FileText} />
        <StatCard
          label="Pending Payments"
          value={pendingPayments ?? 0}
          icon={AlertCircle}
          bg="bg-orange-100"
          color="text-orange-700"
          note="Issued / overdue"
        />
        <StatCard label="Paid Today" value={paidToday ?? 0} icon={CreditCard} bg="bg-green-100" color="text-green-700" />
        <StatCard label="Revenue" value="—" icon={Activity} bg="bg-sky-100" color="text-sky-700" note="Phase 3" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Billing Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ComingSoonCard title="Invoice Management" description="Create, edit and issue invoices for patient encounters." />
          <ComingSoonCard title="Pending Payments" description="Chase overdue invoices and process payments." />
          <ComingSoonCard title="Payment History" description="Browse all received payments with method and reference details." />
          <ComingSoonCard title="Billing Reports" description="Revenue summaries, insurance breakdowns and analytics." />
        </div>
      </div>
    </div>
  )
}
