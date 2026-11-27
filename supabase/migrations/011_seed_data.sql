-- =============================================================================
-- Migration 011: Seed Data (Fictional)
-- Run AFTER 010_rls_policies.sql
-- Demo staff accounts will be created separately in Phase 2.
-- Fixed UUIDs ensure consistent references across seed runs.
-- =============================================================================

BEGIN;

-- Departments
INSERT INTO public.departments
(id, name, code, description, location, phone) VALUES
  ('d1000000-0000-0000-0000-000000000001', 'Emergency Medicine', 'EMERG', '24/7 emergency care unit', 'Ground Floor, Block A', '+91-11-2345-0101'),
  ('d1000000-0000-0000-0000-000000000002', 'Cardiology', 'CARDIO', 'Heart and cardiovascular diseases', 'Floor 2, Block B', '+91-11-2345-0102'),
  ('d1000000-0000-0000-0000-000000000003', 'Orthopedics', 'ORTHO', 'Bone, joint and muscle disorders', 'Floor 3, Block B', '+91-11-2345-0103'),
  ('d1000000-0000-0000-0000-000000000004', 'Pediatrics', 'PEDS', 'Child health and development', 'Floor 1, Block C', '+91-11-2345-0104'),
  ('d1000000-0000-0000-0000-000000000005', 'General Medicine', 'GENMED', 'General outpatient consultations', 'Floor 1, Block A', '+91-11-2345-0105'),
  ('d1000000-0000-0000-0000-000000000006', 'Pharmacy', 'PHARM', 'Hospital pharmacy services', 'Ground Floor, Block C', '+91-11-2345-0106'),
  ('d1000000-0000-0000-0000-000000000007', 'Laboratory', 'LAB', 'Diagnostic and pathology lab', 'Lower Ground, Block A', '+91-11-2345-0107'),
  ('d1000000-0000-0000-0000-000000000008', 'Billing & Accounts', 'BILLING', 'Patient billing and insurance', 'Ground Floor, Block D', '+91-11-2345-0108')
ON CONFLICT (id) DO NOTHING;

-- Wards
INSERT INTO public.wards
(id, name, department_id, ward_type, total_beds, floor) VALUES
  ('a1000000-0000-0000-0000-000000000001', 'Emergency Ward', 'd1000000-0000-0000-0000-000000000001', 'EMERGENCY', 20, 'Ground Floor'),
  ('a1000000-0000-0000-0000-000000000002', 'General Ward A', 'd1000000-0000-0000-0000-000000000005', 'GENERAL', 30, 'Floor 1'),
  ('a1000000-0000-0000-0000-000000000003', 'Cardiac ICU', 'd1000000-0000-0000-0000-000000000002', 'ICU', 10, 'Floor 2'),
  ('a1000000-0000-0000-0000-000000000004', 'Pediatric Ward', 'd1000000-0000-0000-0000-000000000004', 'PEDIATRIC', 15, 'Floor 1'),
  ('a1000000-0000-0000-0000-000000000005', 'Orthopedic Ward', 'd1000000-0000-0000-0000-000000000003', 'GENERAL', 20, 'Floor 3')
ON CONFLICT (id) DO NOTHING;

-- Beds
INSERT INTO public.beds
(id, ward_id, bed_number, bed_type) VALUES
  ('b1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'E-01', 'EMERGENCY'),
  ('b1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001', 'E-02', 'EMERGENCY'),
  ('b1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000002', 'G-01', 'STANDARD'),
  ('b1000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000002', 'G-02', 'STANDARD'),
  ('b1000000-0000-0000-0000-000000000005', 'a1000000-0000-0000-0000-000000000003', 'IC-01', 'ICU'),
  ('b1000000-0000-0000-0000-000000000006', 'a1000000-0000-0000-0000-000000000003', 'IC-02', 'ICU')
ON CONFLICT (id) DO NOTHING;

-- Medicines
INSERT INTO public.medicines
(id, name, generic_name, brand, category, form, strength, unit, requires_prescription) VALUES
  ('c1000000-0000-0000-0000-000000000001', 'Amoxicillin 500mg', 'Amoxicillin', 'Amoxil', 'ANTIBIOTIC', 'CAPSULE', '500mg', 'capsules', TRUE),
  ('c1000000-0000-0000-0000-000000000002', 'Ibuprofen 400mg', 'Ibuprofen', 'Brufen', 'ANALGESIC', 'TABLET', '400mg', 'tablets', FALSE),
  ('c1000000-0000-0000-0000-000000000003', 'Metformin 500mg', 'Metformin HCl', 'Glucophage', 'ANTIDIABETIC', 'TABLET', '500mg', 'tablets', TRUE),
  ('c1000000-0000-0000-0000-000000000004', 'Atorvastatin 20mg', 'Atorvastatin', 'Lipitor', 'STATIN', 'TABLET', '20mg', 'tablets', TRUE),
  ('c1000000-0000-0000-0000-000000000005', 'Omeprazole 20mg', 'Omeprazole', 'Prilosec', 'ANTACID', 'CAPSULE', '20mg', 'capsules', FALSE),
  ('c1000000-0000-0000-0000-000000000006', 'Adrenaline 1mg/mL', 'Epinephrine', 'EpiPen', 'EMERGENCY', 'INJECTION', '1mg/mL', 'vials', TRUE),
  ('c1000000-0000-0000-0000-000000000007', 'Normal Saline 0.9%', 'Sodium Chloride', NULL, 'IV_FLUID', 'INFUSION', '0.9%', 'bags', TRUE),
  ('c1000000-0000-0000-0000-000000000008', 'Paracetamol 500mg', 'Acetaminophen', 'Calpol', 'ANALGESIC', 'TABLET', '500mg', 'tablets', FALSE),
  ('c1000000-0000-0000-0000-000000000009', 'Ciprofloxacin 500mg', 'Ciprofloxacin', 'Cipro', 'ANTIBIOTIC', 'TABLET', '500mg', 'tablets', TRUE),
  ('c1000000-0000-0000-0000-000000000010', 'Morphine 10mg/mL', 'Morphine Sulfate', NULL, 'OPIOID', 'INJECTION', '10mg/mL', 'ampoules', TRUE)
ON CONFLICT (id) DO NOTHING;

-- Suppliers
INSERT INTO public.suppliers
(id, name, contact_person, phone, email, address, license_number) VALUES
  ('e1000000-0000-0000-0000-000000000001', 'Apex Pharma Distributors', 'Ramesh Gupta', '+91-99001-11001', 'ramesh@apexpharma.test', 'Industrial Area, Delhi', 'DL-PHARMA-20201'),
  ('e1000000-0000-0000-0000-000000000002', 'MedLine Supplies Pvt Ltd', 'Sunita Sharma', '+91-99001-22002', 'sunita@medlinesupply.test', 'Sector 18, Noida', 'UP-PHARMA-30312'),
  ('e1000000-0000-0000-0000-000000000003', 'HealthBridge Logistics', 'Arun Verma', '+91-99001-33003', 'arun@healthbridge.test', 'Andheri East, Mumbai', 'MH-PHARMA-40423')
ON CONFLICT (id) DO NOTHING;

-- Lab Tests
INSERT INTO public.lab_tests
(id, name, code, category, unit, normal_range, turnaround_hours, price) VALUES
  ('f1000000-0000-0000-0000-000000000001', 'Complete Blood Count', 'CBC', 'HEMATOLOGY', NULL, NULL, 4, 350.00),
  ('f1000000-0000-0000-0000-000000000002', 'Blood Glucose (Fasting)', 'FBS', 'BIOCHEMISTRY', 'mg/dL', '70-100', 2, 120.00),
  ('f1000000-0000-0000-0000-000000000003', 'Lipid Profile', 'LIPID', 'BIOCHEMISTRY', NULL, NULL, 6, 550.00),
  ('f1000000-0000-0000-0000-000000000004', 'Thyroid Stimulating Hormone', 'TSH', 'ENDOCRINOLOGY', 'mIU/L', '0.4-4.0', 8, 450.00),
  ('f1000000-0000-0000-0000-000000000005', 'Urine Routine Examination', 'URE', 'URINALYSIS', NULL, NULL, 2, 150.00),
  ('f1000000-0000-0000-0000-000000000006', 'HbA1c', 'HBA1C', 'BIOCHEMISTRY', '%', '<5.7 normal', 6, 600.00),
  ('f1000000-0000-0000-0000-000000000007', 'Chest X-Ray', 'CXR', 'RADIOLOGY', NULL, NULL, 1, 800.00),
  ('f1000000-0000-0000-0000-000000000008', 'ECG (12-lead)', 'ECG', 'CARDIOLOGY', NULL, NULL, 1, 400.00)
ON CONFLICT (id) DO NOTHING;

COMMIT;