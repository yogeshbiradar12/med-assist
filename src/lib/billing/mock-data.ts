import type { Invoice, Payment } from '@/types/database'
import type { DispensingBillingHandoff } from '@/lib/pharmacy/dispensing-types'
import type { BillingPatientOption, InvoiceItemDetail } from './types'
import { addDaysToISODate, getBillingTodayISTDate } from './utils'

export const MOCK_BILLING_USER_ID = '92000000-0000-0000-0000-000000000001'
export const MOCK_BILLING_USER_NAME = 'Deepa Krishnan (Preview)'

export type MockPaymentRecord = Payment & {
  idempotency_key: string | null
}

export type MockBillingState = {
  nextInvoiceSeq: number
  patients: BillingPatientOption[]
  invoices: Invoice[]
  invoiceItems: InvoiceItemDetail[]
  invoiceSourceRefs: Record<string, string>
  payments: MockPaymentRecord[]
  dispensingHandoffs: DispensingBillingHandoff[]
  actorNames: Record<string, string>
}

function toISTTimestamp(isoDate: string, time = '10:00:00'): string {
  return `${isoDate}T${time}+05:30`
}

export function createInitialMockBillingState(
  todayIST: string = getBillingTodayISTDate()
): MockBillingState {
  const patients: BillingPatientOption[] = [
    {
      id: '71000000-0000-0000-0000-000000000001',
      mrn: 'MRN-2026-0101',
      full_name: 'Meera Iyer (Fictional)',
      phone: '+91-98100-00101',
      email: 'meera.iyer@medassist.test',
    },
    {
      id: '71000000-0000-0000-0000-000000000002',
      mrn: 'MRN-2026-0102',
      full_name: 'Rohan Deshmukh (Fictional)',
      phone: '+91-98100-00102',
      email: 'rohan.d@medassist.test',
    },
    {
      id: '71000000-0000-0000-0000-000000000004',
      mrn: 'MRN-2026-0104',
      full_name: 'Suresh Nair (Fictional)',
      phone: '+91-98100-00104',
      email: 'suresh.n@medassist.test',
    },
    {
      id: '71000000-0000-0000-0000-000000000005',
      mrn: 'MRN-2026-0105',
      full_name: 'Kavya Sharma (Fictional)',
      phone: '+91-98100-00105',
      email: 'kavya.s@medassist.test',
    },
  ]

  const inv1At = toISTTimestamp(addDaysToISODate(todayIST, -1), '15:10:00')
  const inv2At = toISTTimestamp(todayIST, '09:30:00')
  const inv3At = toISTTimestamp(addDaysToISODate(todayIST, -10), '11:00:00')
  const inv4At = toISTTimestamp(todayIST, '11:15:00')

  const invoices: Invoice[] = [
    // 1. PAID — Sourced from dispensed RX-0005 (Ibuprofen 400mg)
    {
      id: '88000000-0000-0000-0000-000000000001',
      patient_id: '71000000-0000-0000-0000-000000000005',
      encounter_id: 'f5000000-0000-0000-0000-000000000005',
      invoice_number: 'INV-0010001',
      status: 'PAID',
      subtotal: 567.5,
      discount: 0,
      tax: 0,
      total: 567.5,
      due_date: addDaysToISODate(todayIST, 6),
      notes: 'OPD orthopedic consultation and dispensed anti-inflammatory medication.',
      created_by: MOCK_BILLING_USER_ID,
      created_at: inv1At,
      updated_at: toISTTimestamp(todayIST, '10:05:00'),
    },
    // 2. PARTIALLY_PAID — Consultation + Lab
    {
      id: '88000000-0000-0000-0000-000000000002',
      patient_id: '71000000-0000-0000-0000-000000000001',
      encounter_id: 'f5000000-0000-0000-0000-000000000001',
      invoice_number: 'INV-0010002',
      status: 'PARTIALLY_PAID',
      subtotal: 1500,
      discount: 100,
      tax: 0,
      total: 1400,
      due_date: addDaysToISODate(todayIST, 7),
      notes: 'General medicine consultation and diagnostic panel.',
      created_by: MOCK_BILLING_USER_ID,
      created_at: inv2At,
      updated_at: toISTTimestamp(todayIST, '10:45:00'),
    },
    // 3. OVERDUE — Emergency stabilization
    {
      id: '88000000-0000-0000-0000-000000000003',
      patient_id: '71000000-0000-0000-0000-000000000004',
      encounter_id: 'f5000000-0000-0000-0000-000000000004',
      invoice_number: 'INV-0010003',
      status: 'OVERDUE',
      subtotal: 2450,
      discount: 0,
      tax: 0,
      total: 2450,
      due_date: addDaysToISODate(todayIST, -3),
      notes: 'Emergency ward observation and ECG monitoring.',
      created_by: MOCK_BILLING_USER_ID,
      created_at: inv3At,
      updated_at: inv3At,
    },
    // 4. ISSUED — Freshly issued OPD invoice
    {
      id: '88000000-0000-0000-0000-000000000004',
      patient_id: '71000000-0000-0000-0000-000000000002',
      encounter_id: 'f5000000-0000-0000-0000-000000000002',
      invoice_number: 'INV-0010004',
      status: 'ISSUED',
      subtotal: 800,
      discount: 0,
      tax: 0,
      total: 800,
      due_date: addDaysToISODate(todayIST, 7),
      notes: 'Outpatient consultation fee.',
      created_by: MOCK_BILLING_USER_ID,
      created_at: inv4At,
      updated_at: inv4At,
    },
  ]

  const invoiceItems: InvoiceItemDetail[] = [
    {
      id: '88100000-0000-0000-0000-000000000001',
      invoice_id: '88000000-0000-0000-0000-000000000001',
      description: 'Orthopedics OPD Consultation',
      category: 'CONSULTATION',
      quantity: 1,
      unit_price: 500,
      discount: 0,
      total: 500,
      created_at: inv1At,
    },
    {
      id: '88100000-0000-0000-0000-000000000002',
      invoice_id: '88000000-0000-0000-0000-000000000001',
      description: 'Ibuprofen 400mg (Batch IBU-2026-04)',
      category: 'MEDICINE',
      quantity: 15,
      unit_price: 4.5,
      discount: 0,
      total: 67.5,
      created_at: inv1At,
      original_medicine_id: 'c1000000-0000-0000-0000-000000000002',
      actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000002',
      is_substituted: false,
      batch_number: 'IBU-2026-04',
      source_line_reference:
        'DISPENSE:a4000000-0000-0000-0000-000000000005:a4100000-0000-0000-0000-000000000006:b2000000-0000-0000-0000-000000000003',
    },
    {
      id: '88100000-0000-0000-0000-000000000003',
      invoice_id: '88000000-0000-0000-0000-000000000002',
      description: 'General Medicine Consultation',
      category: 'CONSULTATION',
      quantity: 1,
      unit_price: 600,
      discount: 0,
      total: 600,
      created_at: inv2At,
    },
    {
      id: '88100000-0000-0000-0000-000000000004',
      invoice_id: '88000000-0000-0000-0000-000000000002',
      description: 'Complete Blood Count + Lipid Profile',
      category: 'LAB',
      quantity: 1,
      unit_price: 900,
      discount: 0,
      total: 900,
      created_at: inv2At,
    },
    {
      id: '88100000-0000-0000-0000-000000000005',
      invoice_id: '88000000-0000-0000-0000-000000000003',
      description: 'Emergency Ward Observation Bed (1 Day)',
      category: 'ROOM',
      quantity: 1,
      unit_price: 2050,
      discount: 0,
      total: 2050,
      created_at: inv3At,
    },
    {
      id: '88100000-0000-0000-0000-000000000006',
      invoice_id: '88000000-0000-0000-0000-000000000003',
      description: '12-Lead ECG Monitoring',
      category: 'PROCEDURE',
      quantity: 1,
      unit_price: 400,
      discount: 0,
      total: 400,
      created_at: inv3At,
    },
    {
      id: '88100000-0000-0000-0000-000000000007',
      invoice_id: '88000000-0000-0000-0000-000000000004',
      description: 'Outpatient Consultation — Dr. Priya Nair',
      category: 'CONSULTATION',
      quantity: 1,
      unit_price: 800,
      discount: 0,
      total: 800,
      created_at: inv4At,
    },
  ]

  const invoiceSourceRefs: Record<string, string> = {
    '88000000-0000-0000-0000-000000000001':
      'DISPENSE:a4000000-0000-0000-0000-000000000005',
  }

  const payments: MockPaymentRecord[] = [
    {
      id: '89000000-0000-0000-0000-000000000001',
      invoice_id: '88000000-0000-0000-0000-000000000001',
      amount: 567.5,
      payment_method: 'UPI',
      reference_number: 'UPI-REF-2026001',
      notes: 'Full settlement recorded manually at pharmacy billing counter.',
      paid_at: toISTTimestamp(todayIST, '10:05:00'),
      received_by: MOCK_BILLING_USER_ID,
      created_at: toISTTimestamp(todayIST, '10:05:00'),
      idempotency_key: 'SEED-PAY-0001',
    },
    {
      id: '89000000-0000-0000-0000-000000000002',
      invoice_id: '88000000-0000-0000-0000-000000000002',
      amount: 700,
      payment_method: 'CASH',
      reference_number: 'CASH-RCPT-402',
      notes: 'Advance partial payment at billing desk.',
      paid_at: toISTTimestamp(todayIST, '10:45:00'),
      received_by: MOCK_BILLING_USER_ID,
      created_at: toISTTimestamp(todayIST, '10:45:00'),
      idempotency_key: 'SEED-PAY-0002',
    },
  ]

  // Fictional DispensingBillingHandoff fixtures matching Phase 03 contract
  // (server-controlled preview fixtures; never leaks another actor's private store)
  const dispensingHandoffs: DispensingBillingHandoff[] = [
    // 1. Already invoiced (INV-0010001)
    {
      source_reference: 'DISPENSE:a4000000-0000-0000-0000-000000000005',
      prescription_id: 'a4000000-0000-0000-0000-000000000005',
      patient_id: '71000000-0000-0000-0000-000000000005',
      patient_name: 'Kavya Sharma (Fictional)',
      patient_mrn: 'MRN-2026-0105',
      dispensed_at: toISTTimestamp(addDaysToISODate(todayIST, -1), '14:55:00'),
      dispensed_by: '91000000-0000-0000-0000-000000000001',
      dispensed_by_name: 'Kavita Reddy (Preview)',
      items: [
        {
          source_line_reference:
            'DISPENSE:a4000000-0000-0000-0000-000000000005:a4100000-0000-0000-0000-000000000006:b2000000-0000-0000-0000-000000000003',
          prescription_item_id: 'a4100000-0000-0000-0000-000000000006',
          original_medicine_id: 'c1000000-0000-0000-0000-000000000002',
          actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000002',
          actual_dispensed_medicine_name: 'Ibuprofen 400mg',
          is_substituted: false,
          batch_id: 'b2000000-0000-0000-0000-000000000003',
          batch_number: 'IBU-2026-04',
          quantity: 15,
          unit_selling_price: 4.5,
          line_total: 67.5,
        },
      ],
      estimated_total: 67.5,
    },
    // 2. Unbilled — Multi-batch FEFO dispensing (Meera Iyer)
    {
      source_reference: 'DISPENSE:a4000000-0000-0000-0000-000000000001',
      prescription_id: 'a4000000-0000-0000-0000-000000000001',
      patient_id: '71000000-0000-0000-0000-000000000001',
      patient_name: 'Meera Iyer (Fictional)',
      patient_mrn: 'MRN-2026-0101',
      dispensed_at: toISTTimestamp(todayIST, '09:40:00'),
      dispensed_by: '91000000-0000-0000-0000-000000000001',
      dispensed_by_name: 'Kavita Reddy (Preview)',
      items: [
        {
          source_line_reference:
            'DISPENSE:a4000000-0000-0000-0000-000000000001:a4100000-0000-0000-0000-000000000001:b2000000-0000-0000-0000-000000000002',
          prescription_item_id: 'a4100000-0000-0000-0000-000000000001',
          original_medicine_id: 'c1000000-0000-0000-0000-000000000001',
          actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000001',
          actual_dispensed_medicine_name: 'Amoxicillin 500mg',
          is_substituted: false,
          batch_id: 'b2000000-0000-0000-0000-000000000002',
          batch_number: 'AMX-2025-11',
          quantity: 24,
          unit_selling_price: 9.0,
          line_total: 216.0,
        },
        {
          source_line_reference:
            'DISPENSE:a4000000-0000-0000-0000-000000000001:a4100000-0000-0000-0000-000000000001:b2000000-0000-0000-0000-000000000001',
          prescription_item_id: 'a4100000-0000-0000-0000-000000000001',
          original_medicine_id: 'c1000000-0000-0000-0000-000000000001',
          actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000001',
          actual_dispensed_medicine_name: 'Amoxicillin 500mg',
          is_substituted: false,
          batch_id: 'b2000000-0000-0000-0000-000000000001',
          batch_number: 'AMX-2026-01',
          quantity: 6,
          unit_selling_price: 9.0,
          line_total: 54.0,
        },
        {
          source_line_reference:
            'DISPENSE:a4000000-0000-0000-0000-000000000001:a4100000-0000-0000-0000-000000000002:b2000000-0000-0000-0000-000000000010',
          prescription_item_id: 'a4100000-0000-0000-0000-000000000002',
          original_medicine_id: 'c1000000-0000-0000-0000-000000000008',
          actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000008',
          actual_dispensed_medicine_name: 'Paracetamol 500mg',
          is_substituted: false,
          batch_id: 'b2000000-0000-0000-0000-000000000010',
          batch_number: 'PCM-2026-07',
          quantity: 20,
          unit_selling_price: 2.5,
          line_total: 50.0,
        },
      ],
      estimated_total: 320.0,
    },
    // 3. Unbilled — Approved Generic Substitution (Ciprofloxacin 500mg -> Ciplox 500mg @ ₹10.50)
    {
      source_reference: 'DISPENSE:a4000000-0000-0000-0000-000000000002',
      prescription_id: 'a4000000-0000-0000-0000-000000000002',
      patient_id: '71000000-0000-0000-0000-000000000002',
      patient_name: 'Rohan Deshmukh (Fictional)',
      patient_mrn: 'MRN-2026-0102',
      dispensed_at: toISTTimestamp(todayIST, '10:25:00'),
      dispensed_by: '91000000-0000-0000-0000-000000000001',
      dispensed_by_name: 'Kavita Reddy (Preview)',
      items: [
        {
          source_line_reference:
            'DISPENSE:a4000000-0000-0000-0000-000000000002:a4100000-0000-0000-0000-000000000003:b2000000-0000-0000-0000-000000000013',
          prescription_item_id: 'a4100000-0000-0000-0000-000000000003',
          original_medicine_id: 'c1000000-0000-0000-0000-000000000009',
          actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000012',
          actual_dispensed_medicine_name: 'Ciplox 500mg',
          is_substituted: true,
          batch_id: 'b2000000-0000-0000-0000-000000000013',
          batch_number: 'CPX-2026-01',
          quantity: 14,
          unit_selling_price: 10.5,
          line_total: 147.0,
        },
      ],
      estimated_total: 147.0,
    },
  ]

  return {
    nextInvoiceSeq: 10005,
    patients,
    invoices,
    invoiceItems,
    invoiceSourceRefs,
    payments,
    dispensingHandoffs,
    actorNames: {
      [MOCK_BILLING_USER_ID]: MOCK_BILLING_USER_NAME,
    },
  }
}
