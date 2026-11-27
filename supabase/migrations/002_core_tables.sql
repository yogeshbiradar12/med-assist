-- =============================================================================
-- Migration 002: Core Tables
-- profiles, staff_profiles, patients, departments, doctor_schedules
-- Run AFTER 001_enums.sql
-- =============================================================================

-- ─── Helper: auto-update updated_at ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ─── profiles ─────────────────────────────────────────────────────────────────
-- Extends auth.users 1-to-1. Created automatically on user signup.
CREATE TABLE public.profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name     TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 100),
  avatar_url    TEXT,
  phone         TEXT CHECK (phone ~ '^\+?[0-9\s\-]{7,20}$'),
  role          public.user_role NOT NULL DEFAULT 'PATIENT',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── departments ─────────────────────────────────────────────────────────────
CREATE TABLE public.departments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  code        TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_]{2,20}$'),
  description TEXT,
  head_id     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  location    TEXT,
  phone       TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_departments_code ON public.departments(code);

CREATE TRIGGER trg_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── staff_profiles ───────────────────────────────────────────────────────────
CREATE TABLE public.staff_profiles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  department_id   UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  employee_id     TEXT NOT NULL UNIQUE CHECK (char_length(employee_id) BETWEEN 3 AND 30),
  designation     TEXT,
  specialization  TEXT,
  license_number  TEXT UNIQUE,
  joining_date    DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_staff_profiles_department ON public.staff_profiles(department_id);
CREATE INDEX idx_staff_profiles_employee_id ON public.staff_profiles(employee_id);

CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── patients ─────────────────────────────────────────────────────────────────
CREATE TABLE public.patients (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  mrn                     TEXT NOT NULL UNIQUE,  -- Medical Record Number
  full_name               TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 100),
  date_of_birth           DATE NOT NULL CHECK (date_of_birth <= CURRENT_DATE),
  gender                  public.gender NOT NULL,
  blood_group             TEXT CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  phone                   TEXT NOT NULL,
  email                   TEXT CHECK (email ~ '^[^@]+@[^@]+\.[^@]+$'),
  address                 TEXT,
  emergency_contact_name  TEXT,
  emergency_contact_phone TEXT,
  allergies               TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_patients_mrn ON public.patients(mrn);
CREATE INDEX idx_patients_full_name ON public.patients(full_name);
CREATE INDEX idx_patients_user_id ON public.patients(user_id);

CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-generate MRN: MED-YYYYNNNNNN
CREATE OR REPLACE FUNCTION public.generate_mrn()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.mrn IS NULL OR NEW.mrn = '' THEN
    NEW.mrn := 'MED-' || TO_CHAR(NOW(), 'YYYY') ||
               LPAD(NEXTVAL('public.mrn_seq')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END;
$$;

CREATE SEQUENCE public.mrn_seq START 1000;

CREATE TRIGGER trg_patients_mrn
  BEFORE INSERT ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.generate_mrn();

-- ─── doctor_schedules ─────────────────────────────────────────────────────────
CREATE TABLE public.doctor_schedules (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id            UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  department_id        UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  day_of_week          SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Sun
  start_time           TIME NOT NULL,
  end_time             TIME NOT NULL CHECK (end_time > start_time),
  slot_duration_minutes SMALLINT NOT NULL DEFAULT 30 CHECK (slot_duration_minutes BETWEEN 5 AND 240),
  max_appointments     SMALLINT NOT NULL DEFAULT 20 CHECK (max_appointments > 0),
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (doctor_id, department_id, day_of_week, start_time)
);

CREATE INDEX idx_doctor_schedules_doctor ON public.doctor_schedules(doctor_id);
CREATE INDEX idx_doctor_schedules_dept ON public.doctor_schedules(department_id);

CREATE TRIGGER trg_doctor_schedules_updated_at
  BEFORE UPDATE ON public.doctor_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
