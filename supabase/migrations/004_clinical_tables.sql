-- =============================================================================
-- Migration 004: Clinical Tables
-- encounters, vitals, nursing_notes, prescriptions, prescription_items
-- Run AFTER 003_hospital_operations.sql
-- =============================================================================

-- ─── encounters ───────────────────────────────────────────────────────────────
CREATE TABLE public.encounters (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  appointment_id  UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  admission_id    UUID REFERENCES public.admissions(id) ON DELETE SET NULL,
  encounter_type  public.encounter_type NOT NULL,
  status          public.encounter_status NOT NULL DEFAULT 'OPEN',
  chief_complaint TEXT,
  diagnosis       TEXT,
  treatment_plan  TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at        TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_encounter_end_after_start CHECK (ended_at IS NULL OR ended_at > started_at)
);

CREATE INDEX idx_encounters_patient ON public.encounters(patient_id);
CREATE INDEX idx_encounters_doctor ON public.encounters(doctor_id);
CREATE INDEX idx_encounters_status ON public.encounters(status);
CREATE INDEX idx_encounters_started_at ON public.encounters(started_at);

CREATE TRIGGER trg_encounters_updated_at
  BEFORE UPDATE ON public.encounters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── vitals ──────────────────────────────────────────────────────────────────
CREATE TABLE public.vitals (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id             UUID NOT NULL REFERENCES public.encounters(id) ON DELETE CASCADE,
  patient_id               UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  recorded_by              UUID NOT NULL REFERENCES public.profiles(id),
  temperature_celsius      NUMERIC(5,2) CHECK (temperature_celsius BETWEEN 25 AND 45),
  blood_pressure_systolic  SMALLINT CHECK (blood_pressure_systolic BETWEEN 50 AND 300),
  blood_pressure_diastolic SMALLINT CHECK (blood_pressure_diastolic BETWEEN 20 AND 200),
  heart_rate_bpm           SMALLINT CHECK (heart_rate_bpm BETWEEN 20 AND 300),
  respiratory_rate         SMALLINT CHECK (respiratory_rate BETWEEN 4 AND 60),
  oxygen_saturation        NUMERIC(5,2) CHECK (oxygen_saturation BETWEEN 50 AND 100),
  weight_kg                NUMERIC(6,2) CHECK (weight_kg BETWEEN 0.5 AND 500),
  height_cm                NUMERIC(6,2) CHECK (height_cm BETWEEN 20 AND 300),
  notes                    TEXT,
  recorded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vitals_encounter ON public.vitals(encounter_id);
CREATE INDEX idx_vitals_patient ON public.vitals(patient_id);
CREATE INDEX idx_vitals_recorded_at ON public.vitals(recorded_at);

-- ─── nursing_notes ────────────────────────────────────────────────────────────
CREATE TABLE public.nursing_notes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES public.encounters(id) ON DELETE CASCADE,
  patient_id   UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  nurse_id     UUID NOT NULL REFERENCES public.profiles(id),
  note         TEXT NOT NULL CHECK (char_length(note) > 0),
  noted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_nursing_notes_encounter ON public.nursing_notes(encounter_id);
CREATE INDEX idx_nursing_notes_patient ON public.nursing_notes(patient_id);
CREATE INDEX idx_nursing_notes_nurse ON public.nursing_notes(nurse_id);

-- ─── prescriptions ────────────────────────────────────────────────────────────
CREATE TABLE public.prescriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES public.encounters(id) ON DELETE RESTRICT,
  patient_id   UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status       public.prescription_status NOT NULL DEFAULT 'PENDING',
  notes        TEXT,
  dispensed_at TIMESTAMPTZ,
  dispensed_by UUID REFERENCES public.profiles(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_prescriptions_patient ON public.prescriptions(patient_id);
CREATE INDEX idx_prescriptions_encounter ON public.prescriptions(encounter_id);
CREATE INDEX idx_prescriptions_status ON public.prescriptions(status);

CREATE TRIGGER trg_prescriptions_updated_at
  BEFORE UPDATE ON public.prescriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── prescription_items ────────────────────────────────────────────────────────
-- medicine_id FK will be added in 005 after medicines table is created
CREATE TABLE public.prescription_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  medicine_id     UUID NOT NULL,  -- FK added in migration 005
  dosage          TEXT NOT NULL,
  frequency       TEXT NOT NULL,
  duration_days   SMALLINT NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  quantity        SMALLINT NOT NULL CHECK (quantity > 0),
  instructions    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_prescription_items_prescription ON public.prescription_items(prescription_id);
CREATE INDEX idx_prescription_items_medicine ON public.prescription_items(medicine_id);
