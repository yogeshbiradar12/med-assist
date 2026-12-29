
import type { UserRole } from '@/types/database'
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  Bed,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FilePlus2,
  FileText,
  FlaskConical,
  Heart,
  LayoutDashboard,
  PackagePlus,
  Pill,
  Receipt,
  Settings,
  Shield,
  Stethoscope,
  UserRound,
  Users,
} from 'lucide-react'

// ─── Role Metadata ──────────────────────────────

export const ROLE_META: Record<
  UserRole,
  {
    label: string
    description: string
    color: string
    bg: string
    dashboardPath: string
    emoji: string
  }
> = {
  ADMIN: {
    label: 'Administrator',
    description: 'Full system access',
    color: 'text-purple-700',
    bg: 'bg-purple-100',
    dashboardPath: '/dashboard/admin',
    emoji: '🛡️',
  },

  DOCTOR: {
    label: 'Doctor',
    description: 'Clinical care',
    color: 'text-[#0F766E]',
    bg: 'bg-[#0F766E]/10',
    dashboardPath: '/dashboard/doctor',
    emoji: '🩺',
  },

  NURSE: {
    label: 'Nurse',
    description: 'Patient care',
    color: 'text-sky-700',
    bg: 'bg-sky-100',
    dashboardPath: '/dashboard/nurse',
    emoji: '💉',
  },

  RECEPTIONIST: {
    label: 'Receptionist',
    description: 'Patient registration',
    color: 'text-orange-700',
    bg: 'bg-orange-100',
    dashboardPath: '/dashboard/receptionist',
    emoji: '📋',
  },

  PHARMACIST: {
    label: 'Pharmacist',
    description: 'Pharmacy & inventory',
    color: 'text-green-700',
    bg: 'bg-green-100',
    dashboardPath: '/dashboard/pharmacist',
    emoji: '💊',
  },

  LAB_STAFF: {
    label: 'Lab Staff',
    description: 'Laboratory operations',
    color: 'text-blue-700',
    bg: 'bg-blue-100',
    dashboardPath: '/dashboard/lab',
    emoji: '🔬',
  },

  BILLING_STAFF: {
    label: 'Billing Staff',
    description: 'Invoices & payments',
    color: 'text-yellow-700',
    bg: 'bg-yellow-100',
    dashboardPath: '/dashboard/billing',
    emoji: '🧾',
  },

  PATIENT: {
    label: 'Patient',
    description: 'Personal health portal',
    color: 'text-rose-700',
    bg: 'bg-rose-100',
    dashboardPath: '/dashboard/patient',
    emoji: '🏥',
  },
}

// ─── Navigation Item Type ──────────────────────

export type NavItem = {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  section?: string
  badge?: string
  disabled?: boolean
  comingSoon?: boolean
}

// ─── Role-Based Navigation ─────────────────────

export const ROLE_NAV: Record<UserRole, NavItem[]> = {
  ADMIN: [
    {
      label: 'Overview',
      href: '/dashboard/admin',
      icon: LayoutDashboard,
    },
    {
      label: 'Staff Management',
      href: '/dashboard/admin/staff',
      icon: Users,
      comingSoon: true,
    },
    {
      label: 'Departments',
      href: '/dashboard/admin/departments',
      icon: Activity,
      comingSoon: true,
    },
    {
      label: 'Wards & Beds',
      href: '/dashboard/admin/wards',
      icon: Bed,
    },
    {
      label: 'Patients',
      href: '/dashboard/admin/patients',
      icon: Heart,
      comingSoon: true,
    },
    {
      label: 'Emergency Requests',
      href: '/dashboard/admin/emergency',
      icon: AlertCircle,
      comingSoon: true,
    },
    {
      label: 'Audit Logs',
      href: '/dashboard/admin/audit',
      icon: FileText,
      comingSoon: true,
    },
    {
      label: 'System Settings',
      href: '/dashboard/admin/settings',
      icon: Settings,
      comingSoon: true,
    },
    {
  label: 'Staff Invitations',
  href: '/dashboard/admin/invitations',
  icon: Users,
},
{
  label: 'Hospital Workspaces',
  href: '/dashboard/admin/workspaces',
  icon: LayoutDashboard,
},
  ],

  DOCTOR: [
    {
      label: 'Overview',
      href: '/dashboard/doctor',
      icon: LayoutDashboard,
    },
    {
      label: 'Appointments',
      href: '/dashboard/doctor/appointments',
      icon: ClipboardList,
    },
    {
      label: 'Admissions',
      href: '/dashboard/doctor/admissions',
      icon: Bed,
    },
    {
      label: 'My Patients',
      href: '/dashboard/doctor/patients',
      icon: Heart,
    },
    {
      label: 'Encounters',
      href: '/dashboard/doctor/encounters',
      icon: Stethoscope,
    },
    {
      label: 'Prescriptions',
      href: '/dashboard/doctor/prescriptions',
      icon: Pill,
    },
    {
      label: 'Lab Orders',
      href: '/dashboard/doctor/lab-orders',
      icon: FlaskConical,
    },
  ],

  NURSE: [
    {
      label: 'Overview',
      href: '/dashboard/nurse',
      icon: LayoutDashboard,
    },
    {
      label: 'Assigned Patients',
      href: '/dashboard/nurse/patients',
      icon: Heart,
    },
    {
      label: 'Ward & Beds',
      href: '/dashboard/nurse/wards',
      icon: Bed,
    },
    {
      label: 'Vitals',
      href: '/dashboard/nurse/vitals',
      icon: Activity,
    },
    {
      label: 'Nursing Notes',
      href: '/dashboard/nurse/notes',
      icon: ClipboardList,
    },
  ],

  RECEPTIONIST: [
    {
      label: 'Overview',
      href: '/dashboard/receptionist',
      icon: LayoutDashboard,
    },
    {
      label: 'Patient Registration',
      href: '/dashboard/receptionist/patients',
      icon: Users,
    },
    {
      label: 'Appointments',
      href: '/dashboard/receptionist/appointments',
      icon: ClipboardList,
    },
    {
      label: 'Admissions',
      href: '/dashboard/receptionist/admissions',
      icon: Bed,
    },
    {
      label: 'Bed Availability',
      href: '/dashboard/receptionist/beds',
      icon: Bed,
    },
  ],

  PHARMACIST: [
    {
      label: 'Overview',
      href: '/dashboard/pharmacist',
      icon: LayoutDashboard,
    },
    {
      label: 'Prescription Dispensing',
      href: '/dashboard/pharmacist/dispensing',
      icon: ClipboardCheck,
      section: 'PHARMACY OPERATIONS',
    },
    {
      label: 'Emergency Medicine Finder',
      href: '/dashboard/pharmacist/emergency',
      icon: AlertCircle,
      section: 'PHARMACY OPERATIONS',
    },
    {
      label: 'Medicine Catalog',
      href: '/dashboard/pharmacist/inventory?tab=catalog',
      icon: Pill,
      section: 'INVENTORY MANAGEMENT',
    },
    {
      label: 'Inventory Batches',
      href: '/dashboard/pharmacist/inventory?tab=batches',
      icon: Boxes,
      section: 'INVENTORY MANAGEMENT',
    },
    {
      label: 'Receive Stock',
      href: '/dashboard/pharmacist/inventory?tab=batches&action=receive',
      icon: PackagePlus,
      section: 'INVENTORY MANAGEMENT',
    },
    {
      label: 'Stock Transactions',
      href: '/dashboard/pharmacist/inventory?tab=transactions',
      icon: ArrowLeftRight,
      section: 'INVENTORY MANAGEMENT',
    },
    {
      label: 'Suppliers',
      href: '/dashboard/pharmacist/suppliers',
      icon: Users,
      section: 'SUPPLIER MANAGEMENT',
    },
  ],

  LAB_STAFF: [
    {
      label: 'Overview',
      href: '/dashboard/lab',
      icon: LayoutDashboard,
    },
    {
      label: 'Lab Orders',
      href: '/dashboard/lab/orders',
      icon: ClipboardList,
    },
    {
      label: 'Results',
      href: '/dashboard/lab/results',
      icon: FlaskConical,
    },
    {
      label: 'Test Catalog',
      href: '/dashboard/lab/tests',
      icon: Activity,
    },
  ],

  BILLING_STAFF: [
    {
      label: 'Overview',
      href: '/dashboard/billing',
      icon: LayoutDashboard,
    },
    {
      label: 'Invoices',
      href: '/dashboard/billing/invoices',
      icon: FileText,
    },
    {
      label: 'Create Invoice',
      href: '/dashboard/billing/invoices/new',
      icon: FilePlus2,
    },
    {
      label: 'Dispensing Billing',
      href: '/dashboard/billing/dispensing',
      icon: Receipt,
    },
    {
      label: 'Payments',
      href: '/dashboard/billing/payments',
      icon: CreditCard,
    },
  ],

  PATIENT: [
    {
      label: 'My Health',
      href: '/dashboard/patient',
      icon: LayoutDashboard,
    },
    {
      label: 'Medical Profile',
      href: '/dashboard/patient/profile',
      icon: UserRound,
    },
    {
      label: 'Appointments',
      href: '/dashboard/patient/appointments',
      icon: ClipboardList,
    },
    {
      label: 'Admissions',
      href: '/dashboard/patient/admissions',
      icon: Bed,
    },
    {
      label: 'Medical Records',
      href: '/dashboard/patient/medical-records',
      icon: Stethoscope,
    },
    {
      label: 'Prescriptions',
      href: '/dashboard/patient/prescriptions',
      icon: Pill,
    },
    {
      label: 'Lab Reports',
      href: '/dashboard/patient/lab-reports',
      icon: FlaskConical,
    },
    {
      label: 'Invoices',
      href: '/dashboard/patient/invoices',
      icon: FileText,
    },
    {
      label: 'Payments',
      href: '/dashboard/patient/payments',
      icon: CreditCard,
    },
    {
      label: 'Emergency Medicine',
      href: '/dashboard/patient/emergency',
      icon: AlertCircle,
    },
    {
      label: 'Activate Staff Account',
      href: '/dashboard/patient/activate-staff',
      icon: Shield,
    },
    {
      label: 'Notifications',
      href: '/dashboard/patient/notifications',
      icon: AlertCircle,
      comingSoon: true,
    },
  ],
}

// ─── Route Access Configuration ────────────────

export const ROUTE_ROLE_MAP: {
  prefix: string
  roles: UserRole[]
}[] = [
  {
    prefix: '/dashboard/admin',
    roles: ['ADMIN'],
  },
  {
    prefix: '/dashboard/doctor',
    roles: ['ADMIN', 'DOCTOR'],
  },
  {
    prefix: '/dashboard/nurse',
    roles: ['ADMIN', 'NURSE'],
  },
  {
    prefix: '/dashboard/receptionist',
    roles: ['ADMIN', 'RECEPTIONIST'],
  },
  {
    prefix: '/dashboard/pharmacist',
    roles: ['ADMIN', 'PHARMACIST'],
  },
  {
    prefix: '/dashboard/lab',
    roles: ['ADMIN', 'LAB_STAFF'],
  },
  {
    prefix: '/dashboard/billing',
    roles: ['ADMIN', 'BILLING_STAFF'],
  },
  {
    prefix: '/dashboard/patient',
    roles: ['ADMIN', 'PATIENT'],
  },
]

// ─── Permission Configuration ──────────────────

export const PERMISSIONS = {
  canReadPatients: [
  'ADMIN',
  'RECEPTIONIST',
] as UserRole[],

   canWritePatients: [
    'ADMIN',
    'RECEPTIONIST',
  ] as UserRole[],

  canLinkPatientAccounts: [
    'ADMIN',
    'RECEPTIONIST',
  ] as UserRole[],

  canUnlinkPatientAccounts: [
    'ADMIN',
  ] as UserRole[],

  canManageAppointments: [
    'ADMIN',
    'RECEPTIONIST',
  ] as UserRole[],

  canManageWards: [
    'ADMIN',
  ] as UserRole[],

  canViewWardsAndBeds: [
    'ADMIN',
    'DOCTOR',
    'NURSE',
    'RECEPTIONIST',
  ] as UserRole[],

  canUpdateOperationalBedStatus: [
    'ADMIN',
    'NURSE',
  ] as UserRole[],

  canCreateAdmissions: [
    'ADMIN',
    'RECEPTIONIST',
  ] as UserRole[],

  canTransferPatients: [
    'ADMIN',
    'RECEPTIONIST',
    'DOCTOR',
  ] as UserRole[],

  canDischargePatients: [
    'ADMIN',
    'DOCTOR',
  ] as UserRole[],

  canViewAdmissions: [
    'ADMIN',
    'RECEPTIONIST',
    'DOCTOR',
    'NURSE',
    'PATIENT',
  ] as UserRole[],

  canWriteClinical: [
    'ADMIN',
    'DOCTOR',
  ] as UserRole[],

  canViewEncounters: [
    'ADMIN',
    'DOCTOR',
    'NURSE',
    'PATIENT',
  ] as UserRole[],

  canRecordVitals: [
    'ADMIN',
    'NURSE',
    'DOCTOR',
  ] as UserRole[],

  canWriteNursingNotes: [
    'ADMIN',
    'NURSE',
  ] as UserRole[],

  canViewNursingData: [
    'ADMIN',
    'DOCTOR',
    'NURSE',
  ] as UserRole[],

  canIssuePrescriptions: [
    'DOCTOR',
  ] as UserRole[],

  canViewPrescriptions: [
    'ADMIN',
    'DOCTOR',
    'PHARMACIST',
    'NURSE',
    'PATIENT',
  ] as UserRole[],

  canDispense: [
    'ADMIN',
    'PHARMACIST',
  ] as UserRole[],

  canRunLab: [
    'ADMIN',
    'LAB_STAFF',
  ] as UserRole[],

  canOrderLabTests: [
    'DOCTOR',
  ] as UserRole[],

  canProcessLabOrders: [
    'LAB_STAFF',
  ] as UserRole[],

  canManageLabCatalog: [
    'ADMIN',
  ] as UserRole[],

  canViewLabData: [
    'ADMIN',
    'DOCTOR',
    'LAB_STAFF',
    'NURSE',
    'PATIENT',
  ] as UserRole[],

  canManageBilling: [
    'ADMIN',
    'BILLING_STAFF',
  ] as UserRole[],

  canViewEmergency: [
    'ADMIN',
    'DOCTOR',
    'NURSE',
    'PHARMACIST',
  ] as UserRole[],

  isStaff: [
    'ADMIN',
    'DOCTOR',
    'NURSE',
    'RECEPTIONIST',
    'PHARMACIST',
    'LAB_STAFF',
    'BILLING_STAFF',
  ] as UserRole[],
}

// ─── Runtime Role Validation ────────────────────

export function isUserRole(
  value: unknown
): value is UserRole {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(
      ROLE_META,
      value
    )
  )
}

// ─── Dashboard Route Helper ─────────────────────

export function getDashboardPath(
  role: UserRole
): string {
  return ROLE_META[role].dashboardPath
}

// ─── Secure Route Matching ──────────────────────

export function getAllowedRolesForPath(
  pathname: string
): UserRole[] | null {
  const match = ROUTE_ROLE_MAP.find(
    (route) =>
      pathname === route.prefix ||
      pathname.startsWith(`${route.prefix}/`)
  )

  return match?.roles ?? null
}

export { Shield }
