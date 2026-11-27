-- =============================================================================
-- Migration 003: Hospital Operations Tables
-- appointments, wards, beds, admissions
-- Run AFTER 002_core_tables.sql
-- =============================================================================

-- ─── appointments ─────────────────────────────────────────────────────────────
CREATE TABLE public.appointments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id       UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  department_id    UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  scheduled_at     TIMESTAMPTZ NOT NULL,
  duration_minutes SMALLINT NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 240),
  status           public.appointment_status NOT NULL DEFAULT 'SCHEDULED',
  reason           TEXT,
  notes            TEXT,
  created_by       UUID NOT NULL REFERENCES public.profiles(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_appointments_patient ON public.appointments(patient_id);
CREATE INDEX idx_appointments_doctor ON public.appointments(doctor_id);
CREATE INDEX idx_appointments_scheduled ON public.appointments(scheduled_at);
CREATE INDEX idx_appointments_status ON public.appointments(status);

CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── wards ───────────────────────────────────────────────────────────────────
CREATE TABLE public.wards (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  ward_type     TEXT NOT NULL,  -- GENERAL, ICU, PEDIATRIC, MATERNITY, etc.
  total_beds    SMALLINT NOT NULL CHECK (total_beds > 0),
  floor         TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wards_department ON public.wards(department_id);

CREATE TRIGGER trg_wards_updated_at
  BEFORE UPDATE ON public.wards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── beds ────────────────────────────────────────────────────────────────────
CREATE TABLE public.beds (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ward_id     UUID NOT NULL REFERENCES public.wards(id) ON DELETE RESTRICT,
  bed_number  TEXT NOT NULL,
  status      public.bed_status NOT NULL DEFAULT 'AVAILABLE',
  bed_type    TEXT,  -- STANDARD, ICU, ISOLATION, etc.
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ward_id, bed_number)
);

CREATE INDEX idx_beds_ward ON public.beds(ward_id);
CREATE INDEX idx_beds_status ON public.beds(status);

CREATE TRIGGER trg_beds_updated_at
  BEFORE UPDATE ON public.beds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── admissions ──────────────────────────────────────────────────────────────
CREATE TABLE public.admissions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  bed_id            UUID NOT NULL REFERENCES public.beds(id) ON DELETE RESTRICT,
  ward_id           UUID NOT NULL REFERENCES public.wards(id) ON DELETE RESTRICT,
  doctor_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  admitted_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  discharged_at     TIMESTAMPTZ,
  status            public.admission_status NOT NULL DEFAULT 'ADMITTED',
  admission_reason  TEXT NOT NULL,
  discharge_summary TEXT,
  created_by        UUID NOT NULL REFERENCES public.profiles(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_discharge_after_admit CHECK (discharged_at IS NULL OR discharged_at > admitted_at)
);

CREATE INDEX idx_admissions_patient ON public.admissions(patient_id);
CREATE INDEX idx_admissions_bed ON public.admissions(bed_id);
CREATE INDEX idx_admissions_status ON public.admissions(status);

CREATE TRIGGER trg_admissions_updated_at
  BEFORE UPDATE ON public.admissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent duplicate active bed assignment
CREATE UNIQUE INDEX idx_admissions_active_bed
  ON public.admissions(bed_id)
  WHERE status = 'ADMITTED';

-- Auto-update bed status on admission
CREATE OR REPLACE FUNCTION public.sync_bed_status_on_admission()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'ADMITTED' THEN
    UPDATE public.beds SET status = 'OCCUPIED' WHERE id = NEW.bed_id;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IN ('DISCHARGED', 'TRANSFERRED')
        AND OLD.status = 'ADMITTED' THEN
    UPDATE public.beds SET status = 'AVAILABLE' WHERE id = NEW.bed_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_bed_status
  AFTER INSERT OR UPDATE ON public.admissions
  FOR EACH ROW EXECUTE FUNCTION public.sync_bed_status_on_admission();
