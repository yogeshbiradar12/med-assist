'use client'

import { useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Clock,
  Lock,
  RotateCcw,
  Search,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { StockTransactionType } from '@/types/database'
import type {
  MedicineWithStockSummary,
  StockTransactionWithDetails,
} from '@/lib/pharmacy/types'
import {
  formatPharmacyISTDateTime,
  getTodayISTDate,
  STOCK_TRANSACTION_META,
  STOCK_TRANSACTION_TYPES,
} from '@/lib/pharmacy/utils'
import { StockTransactionTypeBadge } from './pharmacy-badges'

type StockTransactionsPanelProps = {
  transactions: StockTransactionWithDetails[]
  medicines: MedicineWithStockSummary[]
}

export function StockTransactionsPanel({
  transactions,
  medicines,
}: StockTransactionsPanelProps) {
  const [search, setSearch] = useState('')
  const [medicineId, setMedicineId] = useState('')
  const [transactionType, setTransactionType] = useState<
    'all' | StockTransactionType
  >('all')
  const [dateFilter, setDateFilter] = useState('')

  const hasFilters = Boolean(
    search.trim() || medicineId || transactionType !== 'all' || dateFilter
  )

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return transactions.filter((txn) => {
      if (medicineId && txn.medicine_id !== medicineId) return false
      if (
        transactionType !== 'all' &&
        txn.transaction_type !== transactionType
      ) {
        return false
      }
      if (dateFilter) {
        const txnISTDate = getTodayISTDate(new Date(txn.transacted_at))
        if (txnISTDate !== dateFilter) return false
      }
      if (q) {
        const haystack = [
          txn.medicine_name,
          txn.batch_number ?? '',
          txn.transaction_type,
          txn.performed_by_name,
          txn.reference_type ?? '',
          txn.reference_id ?? '',
          txn.notes ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [transactions, search, medicineId, transactionType, dateFilter])

  function clearFilters() {
    setSearch('')
    setMedicineId('')
    setTransactionType('all')
    setDateFilter('')
  }

  return (
    <div role="tabpanel" className="space-y-5">
      {/* Immutable Ledger Notice */}
      <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
        <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-[#0F172A]">
            Read-Only Audit Ledger:
          </strong>{' '}
          Historical stock transactions cannot be edited or deleted. To correct
          a discrepancy, record a new Stock Adjustment from the Inventory
          Batches tab.
        </span>
      </div>

      {/* Filters & Table Card */}
      <div className="premium-card overflow-hidden">
        <div className="border-b border-border p-5 space-y-3">
          <div className="grid gap-3 md:grid-cols-12">
            {/* Search */}
            <div className="relative md:col-span-4">
              <label htmlFor="txn-search" className="sr-only">
                Search stock transactions
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="txn-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                maxLength={100}
                placeholder="Search medicine, batch, notes, or staff..."
                className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
              />
            </div>

            {/* Medicine */}
            <div className="md:col-span-3">
              <label htmlFor="txn-medicine" className="sr-only">
                Filter by medicine
              </label>
              <select
                id="txn-medicine"
                value={medicineId}
                onChange={(e) => setMedicineId(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="">All Medicines</option>
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Transaction Type */}
            <div className="md:col-span-3">
              <label htmlFor="txn-type" className="sr-only">
                Filter by transaction type
              </label>
              <select
                id="txn-type"
                value={transactionType}
                onChange={(e) =>
                  setTransactionType(
                    e.target.value as 'all' | StockTransactionType
                  )
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Transaction Types</option>
                {STOCK_TRANSACTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {STOCK_TRANSACTION_META[type].label} ({type})
                  </option>
                ))}
              </select>
            </div>

            {/* IST Date */}
            <div className="md:col-span-2">
              <label htmlFor="txn-date" className="sr-only">
                Filter by IST date
              </label>
              <input
                id="txn-date"
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Filter by transaction date (IST)"
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Filters
                </Button>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Showing{' '}
              <span className="font-semibold text-foreground">
                {filteredTransactions.length}
              </span>{' '}
              of {transactions.length} transactions · Newest first (IST)
            </p>
          </div>
        </div>

        {/* Empty State */}
        {filteredTransactions.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <ArrowLeftRight className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              No stock transactions found
            </h2>
            <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'No transactions match your current filter selection.'
                : 'Stock receipts and adjustments will appear here automatically.'}
            </p>
            {hasFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={clearFilters}
              >
                Clear Filters
              </Button>
            )}
          </div>
        ) : (
          /* Read-Only Transactions Table */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Date &amp; Time (IST)
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Medicine &amp; Batch
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Type
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Signed Qty
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Performed By
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Reference
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Notes
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTransactions.map((txn) => {
                  const isPositive = txn.quantity > 0
                  return (
                    <tr
                      key={txn.id}
                      className="align-top transition-colors hover:bg-slate-50/70"
                    >
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#0F172A]">
                          <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                          {formatPharmacyISTDateTime(txn.transacted_at)} IST
                        </span>
                      </td>

                      <td className="px-4 py-4">
                        <p className="text-xs font-semibold text-[#0F172A]">
                          {txn.medicine_name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          {txn.batch_number ?? 'No batch linked'}
                        </p>
                      </td>

                      <td className="px-4 py-4">
                        <StockTransactionTypeBadge
                          type={txn.transaction_type}
                        />
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-xs font-bold tabular-nums">
                        <span
                          className={
                            isPositive ? 'text-emerald-700' : 'text-[#DC2626]'
                          }
                        >
                          {isPositive ? `+${txn.quantity}` : txn.quantity}{' '}
                          <span className="font-normal text-muted-foreground">
                            {txn.medicine_unit}
                          </span>
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-xs text-[#0F172A]">
                        {txn.performed_by_name}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-xs text-muted-foreground">
                        {txn.reference_type ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                            {txn.reference_type}
                            {txn.reference_id
                              ? ` · ${txn.reference_id.slice(0, 8).toUpperCase()}`
                              : ''}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="max-w-xs px-5 py-4 text-xs text-muted-foreground">
                        {txn.notes ?? '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
