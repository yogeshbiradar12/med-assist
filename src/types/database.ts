export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

// ─── Enumerations ─────────────────────────────────────────────────────────────

export type UserRole =
  | 'ADMIN'
  | 'DOCTOR'
  | 'NURSE'
  | 'RECEPTIONIST'
  | 'PHARMACIST'
  | 'LAB_STAFF'
  | 'BILLING_STAFF'
  | 'PATIENT'

export type Gender = 'MALE' | 'FEMALE' | 'OTHER'

export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'

export type AppointmentRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export type BedStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | 'RESERVED'

export type AdmissionStatus = 'ADMITTED' | 'DISCHARGED' | 'TRANSFERRED'

export type EncounterType = 'OUTPATIENT' | 'INPATIENT' | 'EMERGENCY' | 'TELEMEDICINE'

export type EncounterStatus = 'OPEN' | 'COMPLETED' | 'CANCELLED'

export type PrescriptionStatus = 'PENDING' | 'DISPENSED' | 'CANCELLED'

export type StockTransactionType = 'IN' | 'OUT' | 'ADJUSTMENT' | 'RETURN' | 'EXPIRED'

export type LabOrderStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'

export type LabResultStatus = 'NORMAL' | 'ABNORMAL' | 'CRITICAL'

export type EmergencyRequestStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'PARTIALLY_FULFILLED'
  | 'FULFILLED'
  | 'REJECTED'
  | 'CANCELLED'

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'CANCELLED'

export type PaymentMethod = 'CASH' | 'CARD' | 'INSURANCE' | 'BANK_TRANSFER' | 'UPI'

export type NotificationType = 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS'

// ─── Database Row Types ───────────────────────────────────────────────────────

export type Profile = {
  id: string
  full_name: string
  avatar_url: string | null
  phone: string | null
  role: UserRole
  is_active: boolean
  created_at: string
  updated_at: string
}

export type StaffProfile = {
  id: string
  user_id: string
  department_id: string | null
  employee_id: string
  designation: string | null
  specialization: string | null
  license_number: string | null
  joining_date: string | null
  created_at: string
  updated_at: string
}

export type Patient = {
  id: string
  user_id: string | null
  mrn: string
  full_name: string
  date_of_birth: string
  gender: Gender
  blood_group: string | null
  phone: string
  email: string | null
  address: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  allergies: string | null
  created_at: string
  updated_at: string
}

export type Department = {
  id: string
  name: string
  code: string
  description: string | null
  head_id: string | null
  location: string | null
  phone: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type DoctorSchedule = {
  id: string
  doctor_id: string
  department_id: string
  day_of_week: number
  start_time: string
  end_time: string
  slot_duration_minutes: number
  max_appointments: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export type Appointment = {
  id: string
  patient_id: string
  doctor_id: string
  department_id: string
  scheduled_at: string
  duration_minutes: number
  status: AppointmentStatus
  reason: string | null
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type Ward = {
  id: string
  name: string
  department_id: string
  ward_type: string
  total_beds: number
  floor: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type Bed = {
  id: string
  ward_id: string
  bed_number: string
  status: BedStatus
  bed_type: string | null
  created_at: string
  updated_at: string
}

export type Admission = {
  id: string
  patient_id: string
  bed_id: string
  ward_id: string
  doctor_id: string
  admitted_at: string
  discharged_at: string | null
  status: AdmissionStatus
  admission_reason: string
  discharge_summary: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type Encounter = {
  id: string
  patient_id: string
  doctor_id: string
  appointment_id: string | null
  admission_id: string | null
  encounter_type: EncounterType
  status: EncounterStatus
  chief_complaint: string | null
  diagnosis: string | null
  treatment_plan: string | null
  started_at: string
  ended_at: string | null
  created_at: string
  updated_at: string
}

export type Vital = {
  id: string
  encounter_id: string
  patient_id: string
  recorded_by: string
  temperature_celsius: number | null
  blood_pressure_systolic: number | null
  blood_pressure_diastolic: number | null
  heart_rate_bpm: number | null
  respiratory_rate: number | null
  oxygen_saturation: number | null
  weight_kg: number | null
  height_cm: number | null
  notes: string | null
  recorded_at: string
  created_at: string
}

export type NursingNote = {
  id: string
  encounter_id: string
  patient_id: string
  nurse_id: string
  note: string
  noted_at: string
  created_at: string
}

export type Prescription = {
  id: string
  encounter_id: string
  patient_id: string
  doctor_id: string
  status: PrescriptionStatus
  notes: string | null
  dispensed_at: string | null
  dispensed_by: string | null
  created_at: string
  updated_at: string
}

export type PrescriptionItem = {
  id: string
  prescription_id: string
  medicine_id: string
  dosage: string
  frequency: string
  duration_days: number
  quantity: number
  instructions: string | null
  created_at: string
}

export type Medicine = {
  id: string
  name: string
  generic_name: string | null
  brand: string | null
  category: string
  form: string
  strength: string | null
  unit: string
  requires_prescription: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}

export type InventoryBatch = {
  id: string
  medicine_id: string
  batch_number: string
  quantity: number
  unit_cost: number
  selling_price: number
  manufacture_date: string | null
  expiry_date: string
  supplier_id: string | null
  received_at: string
  created_at: string
  updated_at: string
}

export type StockTransaction = {
  id: string
  medicine_id: string
  batch_id: string | null
  transaction_type: StockTransactionType
  quantity: number
  reference_id: string | null
  reference_type: string | null
  performed_by: string
  notes: string | null
  transacted_at: string
  created_at: string
}

export type LabTest = {
  id: string
  name: string
  code: string
  category: string
  description: string | null
  unit: string | null
  normal_range: string | null
  turnaround_hours: number | null
  price: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export type LabOrder = {
  id: string
  encounter_id: string
  patient_id: string
  ordered_by: string
  status: LabOrderStatus
  notes: string | null
  ordered_at: string
  created_at: string
  updated_at: string
}

export type LabResult = {
  id: string
  lab_order_id: string
  lab_test_id: string
  patient_id: string
  value: string | null
  unit: string | null
  status: LabResultStatus
  interpreted_by: string | null
  notes: string | null
  resulted_at: string | null
  created_at: string
  updated_at: string
}

export type Supplier = {
  id: string
  name: string
  contact_person: string | null
  phone: string
  email: string | null
  address: string | null
  license_number: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type SupplierMedicine = {
  id: string
  supplier_id: string
  medicine_id: string
  unit_price: number
  lead_time_days: number | null
  is_preferred: boolean
  created_at: string
  updated_at: string
}

export type EmergencyRequest = {
  id: string
  requested_by: string
  medicine_id: string
  quantity_needed: number
  quantity_fulfilled: number
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  status: EmergencyRequestStatus
  reason: string
  needed_by: string | null
  created_at: string
  updated_at: string
}

export type EmergencyRequestEvent = {
  id: string
  request_id: string
  supplier_id: string | null
  event_type: string
  quantity: number | null
  notes: string | null
  performed_by: string
  created_at: string
}

export type Invoice = {
  id: string
  patient_id: string
  encounter_id: string | null
  invoice_number: string
  status: InvoiceStatus
  subtotal: number
  discount: number
  tax: number
  total: number
  due_date: string | null
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type InvoiceItem = {
  id: string
  invoice_id: string
  description: string
  category: string
  quantity: number
  unit_price: number
  discount: number
  total: number
  created_at: string
}

export type Payment = {
  id: string
  invoice_id: string
  amount: number
  payment_method: PaymentMethod
  reference_number: string | null
  notes: string | null
  paid_at: string
  received_by: string
  created_at: string
}

export type Notification = {
  id: string
  user_id: string
  title: string
  body: string
  type: NotificationType
  is_read: boolean
  reference_id: string | null
  reference_type: string | null
  created_at: string
}

export type AuditLog = {
  id: string
  user_id: string | null
  action: string
  table_name: string
  record_id: string | null
  old_data: Json | null
  new_data: Json | null
  ip_address: string | null
  user_agent: string | null
  created_at: string
}

export type StaffRole = Exclude<UserRole, 'ADMIN' | 'PATIENT'>

export type StaffInvitation = {
  id: string
  email: string
  role: StaffRole
  token_hash: string
  created_by: string | null
  created_at: string
  expires_at: string
  used_at: string | null
  used_by: string | null
  revoked_at: string | null
}

export type StaffInvitationSummary = Pick<StaffInvitation,
  'id' | 'email' | 'role' | 'created_at' | 'expires_at' | 'used_at' | 'revoked_at'>

export type CreatedStaffInvitation = {
  invitation_id: string
  invitation_code: string
  expires_at: string
}

export type BookingDoctor = {
  doctor_id: string
  doctor_name: string
  department_name: string
}

export type AppointmentSummary = {
  appointment_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  doctor_id: string
  doctor_name: string
  department_name: string
  scheduled_at: string
  duration_minutes: number
  status: AppointmentStatus
  reason: string | null
}

export type AdmissionDoctor = {
  doctor_id: string
  doctor_name: string
  department_id: string
  department_name: string
  specialization: string | null
}

export type AdmissionSummary = {
  admission_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  patient_gender: Gender
  patient_blood_group: string | null
  doctor_id: string
  doctor_name: string
  ward_id: string
  ward_name: string
  ward_type: string
  ward_floor: string | null
  department_id: string
  department_name: string
  bed_id: string
  bed_number: string
  bed_type: string | null
  admitted_at: string
  discharged_at: string | null
  status: AdmissionStatus
  admission_reason: string
  discharge_summary: string | null
}

export type AdmissionStats = {
  active_count: number
  discharged_count: number
  transferred_count: number
  total_count: number
}

export type DoctorAssignedPatient = {
  patient_id: string
  patient_name: string
  patient_mrn: string
  date_of_birth: string
  gender: Gender
  blood_group: string | null
  allergies: string | null
  total_appointments: number
  latest_appointment_id: string | null
  latest_appointment_at: string | null
  latest_appointment_status: AppointmentStatus | null
  active_admission_id: string | null
  active_ward_name: string | null
  active_bed_number: string | null
  total_encounters: number
  open_encounter_id: string | null
  latest_encounter_at: string | null
}

export type ClinicalEncounterSummary = {
  encounter_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  patient_gender: Gender
  patient_blood_group: string | null
  patient_allergies: string | null
  doctor_id: string
  doctor_name: string
  department_name: string
  appointment_id: string | null
  appointment_scheduled_at: string | null
  appointment_status: AppointmentStatus | null
  admission_id: string | null
  admission_status: AdmissionStatus | null
  ward_name: string | null
  bed_number: string | null
  encounter_type: EncounterType
  status: EncounterStatus
  chief_complaint: string | null
  diagnosis: string | null
  treatment_plan: string | null
  started_at: string
  ended_at: string | null
  updated_at: string
}

export type DoctorConsultationStats = {
  today_appointments: number
  assigned_patients: number
  active_admissions: number
  open_encounters: number
  completed_encounters: number
  total_encounters: number
}

export type NursingDashboardStats = {
  assigned_department_id: string | null
  assigned_department_name: string | null
  active_inpatients: number
  open_ipd_encounters: number
  vitals_today: number
  notes_today: number
  patients_with_vitals_today: number
}

export type NurseAssignedPatient = {
  admission_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  patient_gender: Gender
  patient_blood_group: string | null
  patient_allergies: string | null
  doctor_id: string
  doctor_name: string
  ward_id: string
  ward_name: string
  ward_floor: string | null
  department_id: string
  department_name: string
  bed_id: string
  bed_number: string
  admitted_at: string
  admission_reason: string
  admission_status: AdmissionStatus
  open_encounter_id: string | null
  open_encounter_started_at: string | null
  latest_encounter_id: string | null
  latest_encounter_status: EncounterStatus | null
  latest_vital_id: string | null
  latest_vital_recorded_at: string | null
  latest_temperature_celsius: number | null
  latest_bp_systolic: number | null
  latest_bp_diastolic: number | null
  latest_heart_rate_bpm: number | null
  latest_respiratory_rate: number | null
  latest_oxygen_saturation: number | null
  latest_weight_kg: number | null
  latest_height_cm: number | null
  total_vitals_count: number
  total_notes_count: number
  latest_note_text: string | null
  latest_note_at: string | null
  latest_note_author: string | null
}

export type PatientVitalSummary = {
  vital_id: string
  encounter_id: string
  encounter_type: EncounterType
  encounter_status: EncounterStatus
  admission_id: string | null
  ward_name: string | null
  bed_number: string | null
  patient_id: string
  patient_name: string
  patient_mrn: string
  recorded_by: string
  recorded_by_name: string
  recorded_by_role: UserRole
  temperature_celsius: number | null
  blood_pressure_systolic: number | null
  blood_pressure_diastolic: number | null
  heart_rate_bpm: number | null
  respiratory_rate: number | null
  oxygen_saturation: number | null
  weight_kg: number | null
  height_cm: number | null
  notes: string | null
  recorded_at: string
  created_at: string
}

export type NursingNoteSummary = {
  note_id: string
  encounter_id: string
  encounter_type: EncounterType
  encounter_status: EncounterStatus
  admission_id: string | null
  ward_name: string | null
  bed_number: string | null
  patient_id: string
  patient_name: string
  patient_mrn: string
  nurse_id: string
  nurse_name: string
  nurse_role: UserRole
  note: string
  noted_at: string
  created_at: string
}

export type DoctorPrescriptionStats = {
  total_prescriptions: number
  pending_prescriptions: number
  dispensed_prescriptions: number
  cancelled_prescriptions: number
  prescriptions_today: number
  open_encounters_available: number
}

export type PrescriptionSummary = {
  prescription_id: string
  encounter_id: string
  encounter_type: EncounterType
  encounter_status: EncounterStatus
  encounter_started_at: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  patient_gender: Gender
  patient_date_of_birth: string
  patient_allergies: string | null
  doctor_id: string
  doctor_name: string
  department_name: string
  doctor_specialization: string | null
  doctor_license_number: string | null
  status: PrescriptionStatus
  notes: string | null
  dispensed_at: string | null
  dispensed_by_name: string | null
  item_count: number
  total_quantity: number
  created_at: string
  updated_at: string
}

export type PrescriptionItemDetail = {
  item_id: string
  prescription_id: string
  medicine_id: string
  medicine_name: string
  generic_name: string | null
  brand: string | null
  category: string
  form: string
  strength: string | null
  unit: string
  requires_prescription: boolean
  dosage: string
  frequency: string
  duration_days: number
  quantity: number
  instructions: string | null
  created_at: string
}

export type CatalogMedicineOption = Pick<
  Medicine,
  | 'id'
  | 'name'
  | 'generic_name'
  | 'brand'
  | 'category'
  | 'form'
  | 'strength'
  | 'unit'
  | 'requires_prescription'
>

export type LabDashboardStats = {
  total_orders: number
  pending_orders: number
  in_progress_orders: number
  completed_orders: number
  cancelled_orders: number
  orders_today: number
  pending_results: number
  finalized_results_today: number
  critical_results: number
  active_tests: number
}

export type LabOrderSummary = {
  lab_order_id: string
  encounter_id: string
  encounter_type: EncounterType
  encounter_status: EncounterStatus
  patient_id: string
  patient_name: string
  patient_mrn: string
  patient_gender: Gender
  patient_date_of_birth: string
  ordered_by: string
  doctor_name: string
  department_name: string
  status: LabOrderStatus
  notes: string | null
  ordered_at: string
  updated_at: string
  test_count: number
  finalized_count: number
  pending_count: number
  critical_count: number
  test_names: string
}

export type LabResultDetail = {
  result_id: string
  lab_order_id: string
  order_status: LabOrderStatus
  ordered_at: string
  encounter_id: string
  lab_test_id: string
  test_name: string
  test_code: string
  test_category: string
  catalog_unit: string | null
  catalog_normal_range: string | null
  turnaround_hours: number | null
  patient_id: string
  patient_name: string
  patient_mrn: string
  ordered_by: string
  doctor_name: string
  value: string | null
  unit: string | null
  status: LabResultStatus | null
  interpreted_by: string | null
  interpreted_by_name: string | null
  notes: string | null
  resulted_at: string | null
  updated_at: string
}

export type PatientAccountLinkInfo = {
  patient_id: string
  patient_mrn: string
  is_linked: boolean
  linked_user_id: string | null
  account_full_name: string | null
  account_email: string | null
  account_is_active: boolean | null
  email_verified_at: string | null
}

export type EligiblePatientAccountLookup = {
  user_id: string
  full_name: string
  email: string
  role: UserRole
  is_active: boolean
  is_email_verified: boolean
  email_verified_at: string | null
  is_staff_account: boolean
  already_linked_patient_id: string | null
  already_linked_patient_mrn: string | null
  is_eligible: boolean
  ineligibility_reason: string | null
}

export type LinkPatientAccountResponse = {
  patient_id: string
  patient_mrn: string
  linked_user_id: string
  linked_email: string
  linked_full_name: string
}

export type PatientPortalSummary = {
  patient_id: string
  mrn: string
  full_name: string
  date_of_birth: string
  gender: Gender
  blood_group: string | null
  phone: string
  email: string | null
  address: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  allergies: string | null
  created_at: string
  updated_at: string
  upcoming_appointments_count: number
  total_appointments_count: number
  active_admissions_count: number
  total_admissions_count: number
  completed_encounters_count: number
  prescriptions_count: number
  finalized_lab_reports_count: number
  unread_notifications_count: number
}

export type AppointmentRequest = {
  id: string
  patient_id: string
  requested_by: string
  doctor_id: string
  department_id: string
  requested_at: string
  duration_minutes: number
  reason: string | null
  status: AppointmentRequestStatus
  appointment_id: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  rejection_reason: string | null
  created_at: string
  updated_at: string
}

export type AppointmentRequestSummary = {
  request_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  doctor_id: string
  doctor_name: string
  department_id: string
  department_name: string
  requested_at: string
  duration_minutes: number
  reason: string | null
  status: AppointmentRequestStatus
  appointment_id: string | null
  appointment_status: AppointmentStatus | null
  reviewed_by: string | null
  reviewed_by_name: string | null
  reviewed_at: string | null
  rejection_reason: string | null
  created_at: string
}

export type PatientBookingDoctor = {
  doctor_id: string
  doctor_name: string
  department_id: string
  department_name: string
  specialization: string | null
}

export type DoctorBookedSlot = {
  doctor_id: string
  scheduled_at: string
  duration_minutes: number
  is_own_appointment: boolean
}

// ─── Database Schema ───────────────────────────────────────────────────────────

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile
        Insert: Omit<Profile, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Profile, 'id'>>
        Relationships: []
      }
      staff_profiles: {
        Row: StaffProfile
        Insert: Omit<StaffProfile, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<StaffProfile, 'id'>>
        Relationships: []
      }
      patients: {
        Row: Patient
        Insert: Omit<Patient, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Patient, 'id'>>
        Relationships: []
      }
      departments: {
        Row: Department
        Insert: Omit<Department, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Department, 'id'>>
        Relationships: []
      }
      doctor_schedules: {
        Row: DoctorSchedule
        Insert: Omit<DoctorSchedule, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<DoctorSchedule, 'id'>>
        Relationships: []
      }
      appointments: {
        Row: Appointment
        Insert: Omit<Appointment, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Appointment, 'id'>>
        Relationships: []
      }
      appointment_requests: {
        Row: AppointmentRequest
        Insert: Omit<AppointmentRequest, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<AppointmentRequest, 'id'>>
        Relationships: []
      }
      wards: {
        Row: Ward
        Insert: Omit<Ward, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Ward, 'id'>>
        Relationships: []
      }
      beds: {
        Row: Bed
        Insert: Omit<Bed, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Bed, 'id'>>
        Relationships: []
      }
      admissions: {
        Row: Admission
        Insert: Omit<Admission, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Admission, 'id'>>
        Relationships: []
      }
      encounters: {
        Row: Encounter
        Insert: Omit<Encounter, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Encounter, 'id'>>
        Relationships: []
      }
      vitals: {
        Row: Vital
        Insert: Omit<Vital, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<Vital, 'id'>>
        Relationships: []
      }
      nursing_notes: {
        Row: NursingNote
        Insert: Omit<NursingNote, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<NursingNote, 'id'>>
        Relationships: []
      }
      prescriptions: {
        Row: Prescription
        Insert: Omit<Prescription, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Prescription, 'id'>>
        Relationships: []
      }
      prescription_items: {
        Row: PrescriptionItem
        Insert: Omit<PrescriptionItem, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<PrescriptionItem, 'id'>>
        Relationships: []
      }
      medicines: {
        Row: Medicine
        Insert: Omit<Medicine, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Medicine, 'id'>>
        Relationships: []
      }
      inventory_batches: {
        Row: InventoryBatch
        Insert: Omit<InventoryBatch, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<InventoryBatch, 'id'>>
        Relationships: []
      }
      stock_transactions: {
        Row: StockTransaction
        Insert: Omit<StockTransaction, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<StockTransaction, 'id'>>
        Relationships: []
      }
      lab_tests: {
        Row: LabTest
        Insert: Omit<LabTest, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<LabTest, 'id'>>
        Relationships: []
      }
      lab_orders: {
        Row: LabOrder
        Insert: Omit<LabOrder, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<LabOrder, 'id'>>
        Relationships: []
      }
      lab_results: {
        Row: LabResult
        Insert: Omit<LabResult, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<LabResult, 'id'>>
        Relationships: []
      }
      suppliers: {
        Row: Supplier
        Insert: Omit<Supplier, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Supplier, 'id'>>
        Relationships: []
      }
      supplier_medicines: {
        Row: SupplierMedicine
        Insert: Omit<SupplierMedicine, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<SupplierMedicine, 'id'>>
        Relationships: []
      }
      emergency_requests: {
        Row: EmergencyRequest
        Insert: Omit<EmergencyRequest, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<EmergencyRequest, 'id'>>
        Relationships: []
      }
      emergency_request_events: {
        Row: EmergencyRequestEvent
        Insert: Omit<EmergencyRequestEvent, 'created_at'> & {
          created_at?: string
        }
        Update: Partial<Omit<EmergencyRequestEvent, 'id'>>
        Relationships: []
      }
      invoices: {
        Row: Invoice
        Insert: Omit<Invoice, 'created_at' | 'updated_at'> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Invoice, 'id'>>
        Relationships: []
      }
      invoice_items: {
        Row: InvoiceItem
        Insert: Omit<InvoiceItem, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<InvoiceItem, 'id'>>
        Relationships: []
      }
      payments: {
        Row: Payment
        Insert: Omit<Payment, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<Payment, 'id'>>
        Relationships: []
      }
      notifications: {
        Row: Notification
        Insert: Omit<Notification, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<Notification, 'id'>>
        Relationships: []
      }
      staff_invitations: {
        Row: StaffInvitation
        Insert: {
          id?: string
          email: string
          role: StaffRole
          token_hash: string
          created_by?: string | null
          created_at?: string
          expires_at: string
          used_at?: string | null
          used_by?: string | null
          revoked_at?: string | null
        }
        Update: Partial<StaffInvitation>
        Relationships: [
          { foreignKeyName: 'staff_invitations_created_by_fkey'; columns: ['created_by']; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ['id'] },
          { foreignKeyName: 'staff_invitations_used_by_fkey'; columns: ['used_by']; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ['id'] },
        ]
      }
      audit_logs: {
        Row: AuditLog
        Insert: Omit<AuditLog, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<AuditLog, 'id'>>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      register_patient: {
        Args: {
          p_full_name: string
          p_date_of_birth: string
          p_gender: Gender
          p_phone: string
          p_blood_group?: string | null
          p_email?: string | null
          p_address?: string | null
          p_emergency_contact_name?: string | null
          p_emergency_contact_phone?: string | null
          p_allergies?: string | null
        }
        Returns: {
          patient_id: string
          patient_mrn: string
        }[]
      }

update_patient: {
  Args: {
    p_patient_id: string
    p_expected_updated_at: string
    p_full_name: string
    p_date_of_birth: string
    p_gender: Gender
    p_phone: string
    p_blood_group?: string | null
    p_email?: string | null
    p_address?: string | null
    p_emergency_contact_name?: string | null
    p_emergency_contact_phone?: string | null
    p_allergies?: string | null
  }
  Returns: {
    patient_id: string
    patient_mrn: string
    patient_updated_at: string
  }[]
}

      create_staff_invitation: {
        Args: { p_email: string; p_role: StaffRole }
        Returns: CreatedStaffInvitation[]
      }
      list_staff_invitations: {
        Args: Record<string, never>
        Returns: StaffInvitationSummary[]
      }
      redeem_staff_invitation: {
        Args: { p_code: string }
        Returns: StaffRole
      }
      revoke_staff_invitation: {
        Args: { p_invitation_id: string }
        Returns: boolean
      }
      is_staff: {
        Args: Record<string, never>
        Returns: boolean
      }
      health_check: {
        Args: Record<string, never>
        Returns: boolean
      }
      get_current_user_role: {
        Args: Record<string, never>
        Returns: UserRole | null
      }
      has_role: {
        Args: { required_role: UserRole }
        Returns: boolean
      }
      book_appointment: {
        Args: {
          p_patient_id: string
          p_doctor_id: string
          p_scheduled_at: string
          p_reason?: string | null
        }
        Returns: string
      }
      get_booking_doctors: {
        Args: Record<string, never>
        Returns: BookingDoctor[]
      }
      get_appointments: {
        Args: Record<string, never>
        Returns: AppointmentSummary[]
      }
      update_appointment_status: {
        Args: {
          p_appointment_id: string
          p_status: AppointmentStatus
        }
        Returns: string
      }
      create_ward: {
        Args: {
          p_name: string
          p_department_id: string
          p_ward_type: string
          p_total_beds: number
          p_floor?: string | null
          p_is_active?: boolean
        }
        Returns: string
      }
      update_ward: {
        Args: {
          p_ward_id: string
          p_name: string
          p_department_id: string
          p_ward_type: string
          p_total_beds: number
          p_floor?: string | null
          p_is_active?: boolean
        }
        Returns: string
      }
      create_bed: {
        Args: {
          p_ward_id: string
          p_bed_number: string
          p_bed_type?: string | null
          p_status?: BedStatus
        }
        Returns: string
      }
      update_bed: {
        Args: {
          p_bed_id: string
          p_bed_number: string
          p_bed_type?: string | null
        }
        Returns: string
      }
      update_bed_status: {
        Args: {
          p_bed_id: string
          p_status: BedStatus
        }
        Returns: string
      }
      get_admission_doctors: {
        Args: Record<string, never>
        Returns: AdmissionDoctor[]
      }
      get_admissions: {
        Args: Record<string, never>
        Returns: AdmissionSummary[]
      }
      get_admission_stats: {
        Args: Record<string, never>
        Returns: AdmissionStats[]
      }
      admit_patient: {
        Args: {
          p_patient_id: string
          p_doctor_id: string
          p_ward_id: string
          p_bed_id: string
          p_admission_reason: string
        }
        Returns: string
      }
      transfer_patient: {
        Args: {
          p_admission_id: string
          p_target_ward_id: string
          p_target_bed_id: string
          p_transfer_reason?: string | null
        }
        Returns: string
      }
      discharge_patient: {
        Args: {
          p_admission_id: string
          p_discharge_summary: string
        }
        Returns: string
      }
      get_doctor_assigned_patients: {
        Args: Record<string, never>
        Returns: DoctorAssignedPatient[]
      }
      get_encounters: {
        Args: Record<string, never>
        Returns: ClinicalEncounterSummary[]
      }
      get_encounter_by_id: {
        Args: {
          p_encounter_id: string
        }
        Returns: ClinicalEncounterSummary[]
      }
      get_doctor_consultation_stats: {
        Args: Record<string, never>
        Returns: DoctorConsultationStats[]
      }
      start_opd_consultation: {
        Args: {
          p_appointment_id: string
        }
        Returns: string
      }
      start_ipd_consultation: {
        Args: {
          p_admission_id: string
        }
        Returns: string
      }
      update_clinical_encounter: {
        Args: {
          p_encounter_id: string
          p_chief_complaint: string
          p_diagnosis: string
          p_treatment_plan: string
        }
        Returns: string
      }
      complete_clinical_encounter: {
        Args: {
          p_encounter_id: string
          p_chief_complaint: string
          p_diagnosis: string
          p_treatment_plan: string
        }
        Returns: string
      }
      get_nursing_dashboard_stats: {
        Args: Record<string, never>
        Returns: NursingDashboardStats[]
      }
      get_nurse_assigned_patients: {
        Args: Record<string, never>
        Returns: NurseAssignedPatient[]
      }
      get_patient_vitals: {
        Args: {
          p_encounter_id?: string | null
          p_patient_id?: string | null
        }
        Returns: PatientVitalSummary[]
      }
      get_nursing_notes: {
        Args: {
          p_encounter_id?: string | null
          p_patient_id?: string | null
        }
        Returns: NursingNoteSummary[]
      }
      record_patient_vitals: {
        Args: {
          p_encounter_id: string
          p_patient_id?: string | null
          p_temperature_celsius?: number | null
          p_blood_pressure_systolic?: number | null
          p_blood_pressure_diastolic?: number | null
          p_heart_rate_bpm?: number | null
          p_respiratory_rate?: number | null
          p_oxygen_saturation?: number | null
          p_weight_kg?: number | null
          p_height_cm?: number | null
          p_notes?: string | null
          p_recorded_at?: string | null
        }
        Returns: string
      }
      record_nursing_note: {
        Args: {
          p_encounter_id: string
          p_note: string
          p_patient_id?: string | null
          p_noted_at?: string | null
        }
        Returns: string
      }
      get_doctor_prescription_stats: {
        Args: Record<string, never>
        Returns: DoctorPrescriptionStats[]
      }
      get_prescriptions: {
        Args: {
          p_encounter_id?: string | null
          p_patient_id?: string | null
          p_status?: PrescriptionStatus | null
        }
        Returns: PrescriptionSummary[]
      }
      get_prescription_by_id: {
        Args: {
          p_prescription_id: string
        }
        Returns: PrescriptionSummary[]
      }
      get_prescription_items: {
        Args: {
          p_prescription_id: string
        }
        Returns: PrescriptionItemDetail[]
      }
      create_prescription: {
        Args: {
          p_encounter_id: string
          p_items: Json
          p_notes?: string | null
          p_patient_id?: string | null
        }
        Returns: string
      }
      get_lab_dashboard_stats: {
        Args: Record<string, never>
        Returns: LabDashboardStats[]
      }
      get_lab_orders: {
        Args: {
          p_encounter_id?: string | null
          p_patient_id?: string | null
          p_status?: LabOrderStatus | null
        }
        Returns: LabOrderSummary[]
      }
      get_lab_order_by_id: {
        Args: {
          p_lab_order_id: string
        }
        Returns: LabOrderSummary[]
      }
      get_lab_results: {
        Args: {
          p_lab_order_id?: string | null
          p_patient_id?: string | null
          p_status?: LabResultStatus | null
          p_only_finalized?: boolean
        }
        Returns: LabResultDetail[]
      }
      create_lab_order: {
        Args: {
          p_encounter_id: string
          p_test_ids: string[]
          p_notes?: string | null
          p_patient_id?: string | null
        }
        Returns: string
      }
      update_lab_order_status: {
        Args: {
          p_lab_order_id: string
          p_status: LabOrderStatus
        }
        Returns: string
      }
      record_lab_result: {
        Args: {
          p_lab_result_id: string
          p_value: string
          p_status: LabResultStatus
          p_unit?: string | null
          p_notes?: string | null
          p_finalize?: boolean
        }
        Returns: string
      }
      create_lab_test: {
        Args: {
          p_name: string
          p_code: string
          p_category: string
          p_price: number
          p_description?: string | null
          p_unit?: string | null
          p_normal_range?: string | null
          p_turnaround_hours?: number | null
          p_is_active?: boolean
        }
        Returns: string
      }
      update_lab_test: {
        Args: {
          p_test_id: string
          p_name: string
          p_code: string
          p_category: string
          p_price: number
          p_description?: string | null
          p_unit?: string | null
          p_normal_range?: string | null
          p_turnaround_hours?: number | null
          p_is_active?: boolean
        }
        Returns: string
      }
      get_patient_account_link_info: {
        Args: {
          p_patient_id: string
        }
        Returns: PatientAccountLinkInfo[]
      }
      lookup_eligible_patient_account: {
        Args: {
          p_email: string
        }
        Returns: EligiblePatientAccountLookup[]
      }
      link_patient_account: {
        Args: {
          p_patient_id: string
          p_account_email: string
          p_identity_verified?: boolean
        }
        Returns: LinkPatientAccountResponse[]
      }
      unlink_patient_account: {
        Args: {
          p_patient_id: string
          p_reason: string
        }
        Returns: boolean
      }
      get_patient_portal_summary: {
        Args: Record<string, never>
        Returns: PatientPortalSummary[]
      }
      get_patient_booking_doctors: {
        Args: Record<string, never>
        Returns: PatientBookingDoctor[]
      }
      get_doctor_booked_slots: {
        Args: {
          p_from_date?: string | null
        }
        Returns: DoctorBookedSlot[]
      }
      submit_appointment_request: {
        Args: {
          p_doctor_id: string
          p_scheduled_at: string
          p_reason: string
        }
        Returns: string
      }
      approve_appointment_request: {
        Args: {
          p_request_id: string
        }
        Returns: string
      }
      reject_appointment_request: {
        Args: {
          p_request_id: string
          p_rejection_reason: string
        }
        Returns: string
      }
      get_appointment_requests: {
        Args: {
          p_status?: AppointmentRequestStatus | null
        }
        Returns: AppointmentRequestSummary[]
      }
      get_pending_appointment_requests_count: {
        Args: Record<string, never>
        Returns: number
      }
    }
    Enums: {
      user_role: UserRole
      gender: Gender
      appointment_status: AppointmentStatus
      appointment_request_status: AppointmentRequestStatus
      bed_status: BedStatus
      admission_status: AdmissionStatus
      encounter_type: EncounterType
      encounter_status: EncounterStatus
      prescription_status: PrescriptionStatus
      stock_transaction_type: StockTransactionType
      lab_order_status: LabOrderStatus
      lab_result_status: LabResultStatus
      emergency_request_status: EmergencyRequestStatus
      invoice_status: InvoiceStatus
      payment_method: PaymentMethod
      notification_type: NotificationType
    }
  }
}
