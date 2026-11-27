-- =============================================================================
-- Migration 010: Row Level Security Policies
-- Least-privilege RLS for all 29 tables
-- Run AFTER 009_system_tables.sql
-- =============================================================================

-- ─── Helper functions ─────────────────────────────────────────────────────────

-- Get current user's role (cached for performance)
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.user_role LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- Check if current user has a given role
CREATE OR REPLACE FUNCTION public.has_role(required_role public.user_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = required_role AND is_active = TRUE
  );
$$;

-- Check if current user is staff (not a plain PATIENT)
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role != 'PATIENT'
      AND is_active = TRUE
  );
$$;

-- Auto-create profile on new user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(
      (NEW.raw_user_meta_data->>'role')::public.user_role,
      'PATIENT'
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =============================================================================
-- Enable RLS on all tables
-- =============================================================================

ALTER TABLE public.profiles              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_schedules      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wards                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beds                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admissions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.encounters            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vitals                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nursing_notes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transactions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_tests             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_orders            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_results           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_medicines    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_requests    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_request_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs            ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- profiles policies
-- =============================================================================

-- Users can read their own profile
CREATE POLICY "profiles: own read" ON public.profiles
  FOR SELECT USING (id = auth.uid());

-- Staff can read all profiles
CREATE POLICY "profiles: staff read" ON public.profiles
  FOR SELECT USING (public.is_staff());

-- Users can update their own non-role fields
CREATE POLICY "profiles: own update" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()));

-- Only ADMIN can update roles
CREATE POLICY "profiles: admin manage" ON public.profiles
  FOR ALL USING (public.has_role('ADMIN'));

-- =============================================================================
-- staff_profiles policies
-- =============================================================================

CREATE POLICY "staff_profiles: staff read" ON public.staff_profiles
  FOR SELECT USING (public.is_staff());

CREATE POLICY "staff_profiles: own read" ON public.staff_profiles
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "staff_profiles: admin manage" ON public.staff_profiles
  FOR ALL USING (public.has_role('ADMIN'));

-- =============================================================================
-- patients policies
-- =============================================================================

-- Patients can only see their own record
CREATE POLICY "patients: patient own read" ON public.patients
  FOR SELECT USING (user_id = auth.uid());

-- Clinical staff, receptionists and admins can read all patient records
CREATE POLICY "patients: clinical read" ON public.patients
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'BILLING_STAFF')
  );

-- Clinical staff and receptionists can create/update (not delete) patient records
CREATE POLICY "patients: clinical write" ON public.patients
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST')
  );

CREATE POLICY "patients: clinical update" ON public.patients
  FOR UPDATE USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST')
  );

-- =============================================================================
-- departments policies
-- =============================================================================

CREATE POLICY "departments: authenticated read" ON public.departments
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "departments: admin manage" ON public.departments
  FOR ALL USING (public.has_role('ADMIN'));

-- =============================================================================
-- doctor_schedules policies
-- =============================================================================

CREATE POLICY "doctor_schedules: authenticated read" ON public.doctor_schedules
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "doctor_schedules: admin manage" ON public.doctor_schedules
  FOR ALL USING (public.has_role('ADMIN'));

CREATE POLICY "doctor_schedules: doctor own manage" ON public.doctor_schedules
  FOR ALL USING (doctor_id = auth.uid() AND public.has_role('DOCTOR'));

-- =============================================================================
-- appointments policies
-- =============================================================================

-- Patients see their own appointments
CREATE POLICY "appointments: patient own read" ON public.appointments
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

-- Doctors see their own appointments
CREATE POLICY "appointments: doctor own read" ON public.appointments
  FOR SELECT USING (doctor_id = auth.uid() AND public.has_role('DOCTOR'));

-- Staff can read all
CREATE POLICY "appointments: staff read" ON public.appointments
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'NURSE', 'RECEPTIONIST')
  );

-- Receptionists and admins can create/update/delete
CREATE POLICY "appointments: receptionist manage" ON public.appointments
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'RECEPTIONIST')
  );

CREATE POLICY "appointments: doctor update" ON public.appointments
  FOR UPDATE USING (doctor_id = auth.uid() AND public.has_role('DOCTOR'));

-- =============================================================================
-- wards and beds policies
-- =============================================================================

CREATE POLICY "wards: staff read" ON public.wards
  FOR SELECT USING (public.is_staff());

CREATE POLICY "wards: admin manage" ON public.wards
  FOR ALL USING (public.has_role('ADMIN'));

CREATE POLICY "beds: staff read" ON public.beds
  FOR SELECT USING (public.is_staff());

CREATE POLICY "beds: admin manage" ON public.beds
  FOR ALL USING (public.has_role('ADMIN'));

-- =============================================================================
-- admissions policies
-- =============================================================================

CREATE POLICY "admissions: clinical read" ON public.admissions
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST')
  );

CREATE POLICY "admissions: patient own read" ON public.admissions
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "admissions: clinical write" ON public.admissions
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE')
  );

-- =============================================================================
-- encounters policies
-- =============================================================================

CREATE POLICY "encounters: clinical read" ON public.encounters
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE')
  );

CREATE POLICY "encounters: patient own read" ON public.encounters
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "encounters: doctor write" ON public.encounters
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR')
  );

-- =============================================================================
-- vitals and nursing_notes policies
-- =============================================================================

CREATE POLICY "vitals: clinical read" ON public.vitals
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE')
  );

CREATE POLICY "vitals: patient own read" ON public.vitals
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "vitals: clinical write" ON public.vitals
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE')
  );

CREATE POLICY "nursing_notes: nursing read" ON public.nursing_notes
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE')
  );

CREATE POLICY "nursing_notes: nursing write" ON public.nursing_notes
  FOR INSERT WITH CHECK (public.has_role('NURSE') OR public.has_role('ADMIN'));

-- =============================================================================
-- prescriptions and prescription_items policies
-- =============================================================================

CREATE POLICY "prescriptions: clinical read" ON public.prescriptions
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'PHARMACIST')
  );

CREATE POLICY "prescriptions: patient own read" ON public.prescriptions
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "prescriptions: doctor write" ON public.prescriptions
  FOR INSERT WITH CHECK (public.has_role('DOCTOR') OR public.has_role('ADMIN'));

CREATE POLICY "prescriptions: pharmacist update" ON public.prescriptions
  FOR UPDATE USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "prescription_items: clinical read" ON public.prescription_items
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'PHARMACIST')
  );

CREATE POLICY "prescription_items: patient own read" ON public.prescription_items
  FOR SELECT USING (
    prescription_id IN (
      SELECT p.id FROM public.prescriptions p
      JOIN public.patients pat ON p.patient_id = pat.id
      WHERE pat.user_id = auth.uid()
    )
  );

CREATE POLICY "prescription_items: doctor write" ON public.prescription_items
  FOR INSERT WITH CHECK (public.has_role('DOCTOR') OR public.has_role('ADMIN'));

-- =============================================================================
-- medicines policies
-- =============================================================================

CREATE POLICY "medicines: authenticated read" ON public.medicines
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "medicines: pharmacy manage" ON public.medicines
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

-- =============================================================================
-- inventory_batches and stock_transactions policies
-- =============================================================================

CREATE POLICY "inventory_batches: pharmacy read" ON public.inventory_batches
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST', 'DOCTOR', 'NURSE')
  );

CREATE POLICY "inventory_batches: pharmacy manage" ON public.inventory_batches
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "stock_transactions: pharmacy read" ON public.stock_transactions
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "stock_transactions: pharmacy write" ON public.stock_transactions
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

-- =============================================================================
-- lab policies
-- =============================================================================

CREATE POLICY "lab_tests: authenticated read" ON public.lab_tests
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "lab_tests: admin manage" ON public.lab_tests
  FOR ALL USING (public.has_role('ADMIN'));

CREATE POLICY "lab_orders: lab clinical read" ON public.lab_orders
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'LAB_STAFF')
  );

CREATE POLICY "lab_orders: patient own read" ON public.lab_orders
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "lab_orders: doctor write" ON public.lab_orders
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR')
  );

CREATE POLICY "lab_orders: lab update" ON public.lab_orders
  FOR UPDATE USING (
    public.get_current_user_role() IN ('ADMIN', 'LAB_STAFF')
  );

CREATE POLICY "lab_results: lab clinical read" ON public.lab_results
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'LAB_STAFF')
  );

CREATE POLICY "lab_results: patient own read" ON public.lab_results
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "lab_results: lab write" ON public.lab_results
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'LAB_STAFF')
  );

-- =============================================================================
-- emergency and supplier policies
-- =============================================================================

CREATE POLICY "suppliers: pharmacy read" ON public.suppliers
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "suppliers: admin manage" ON public.suppliers
  FOR ALL USING (public.has_role('ADMIN'));

CREATE POLICY "supplier_medicines: pharmacy read" ON public.supplier_medicines
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "supplier_medicines: admin manage" ON public.supplier_medicines
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "emergency_requests: clinical read" ON public.emergency_requests
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'PHARMACIST')
  );

CREATE POLICY "emergency_requests: clinical write" ON public.emergency_requests
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'PHARMACIST')
  );

CREATE POLICY "emergency_requests: pharmacy update" ON public.emergency_requests
  FOR UPDATE USING (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

CREATE POLICY "emergency_events: clinical read" ON public.emergency_request_events
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'DOCTOR', 'NURSE', 'PHARMACIST')
  );

CREATE POLICY "emergency_events: pharmacy write" ON public.emergency_request_events
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'PHARMACIST')
  );

-- =============================================================================
-- billing policies
-- =============================================================================

CREATE POLICY "invoices: billing read" ON public.invoices
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'BILLING_STAFF')
  );

CREATE POLICY "invoices: patient own read" ON public.invoices
  FOR SELECT USING (
    patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
  );

CREATE POLICY "invoices: billing manage" ON public.invoices
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'BILLING_STAFF')
  );

CREATE POLICY "invoice_items: billing read" ON public.invoice_items
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'BILLING_STAFF')
  );

CREATE POLICY "invoice_items: patient own read" ON public.invoice_items
  FOR SELECT USING (
    invoice_id IN (
      SELECT i.id FROM public.invoices i
      JOIN public.patients p ON i.patient_id = p.id
      WHERE p.user_id = auth.uid()
    )
  );

CREATE POLICY "invoice_items: billing write" ON public.invoice_items
  FOR ALL USING (
    public.get_current_user_role() IN ('ADMIN', 'BILLING_STAFF')
  );

CREATE POLICY "payments: billing read" ON public.payments
  FOR SELECT USING (
    public.get_current_user_role() IN ('ADMIN', 'BILLING_STAFF')
  );

CREATE POLICY "payments: patient own read" ON public.payments
  FOR SELECT USING (
    invoice_id IN (
      SELECT i.id FROM public.invoices i
      JOIN public.patients p ON i.patient_id = p.id
      WHERE p.user_id = auth.uid()
    )
  );

CREATE POLICY "payments: billing write" ON public.payments
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('ADMIN', 'BILLING_STAFF')
  );

-- =============================================================================
-- notifications and audit_logs policies
-- =============================================================================

CREATE POLICY "notifications: own read" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "notifications: own update" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "notifications: system insert" ON public.notifications
  FOR INSERT WITH CHECK (public.is_staff());

CREATE POLICY "audit_logs: admin read" ON public.audit_logs
  FOR SELECT USING (public.has_role('ADMIN'));

-- audit_logs insert is done by SECURITY DEFINER trigger only — no direct INSERT policy needed
