-- =============================================================================
-- Migration 006: Laboratory Tables
-- lab_tests, lab_orders, lab_results
-- Run AFTER 005_pharmacy_tables.sql
-- =============================================================================

-- ─── lab_tests ───────────────────────────────────────────────────────────────
CREATE TABLE public.lab_tests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 200),
  code             TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_\-]{2,30}$'),
  category         TEXT NOT NULL,  -- HEMATOLOGY, BIOCHEMISTRY, MICROBIOLOGY, etc.
  description      TEXT,
  unit             TEXT,
  normal_range     TEXT,
  turnaround_hours SMALLINT CHECK (turnaround_hours > 0),
  price            NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lab_tests_code ON public.lab_tests(code);
CREATE INDEX idx_lab_tests_category ON public.lab_tests(category);

CREATE TRIGGER trg_lab_tests_updated_at
  BEFORE UPDATE ON public.lab_tests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── lab_orders ───────────────────────────────────────────────────────────────
CREATE TABLE public.lab_orders (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES public.encounters(id) ON DELETE RESTRICT,
  patient_id   UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  ordered_by   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status       public.lab_order_status NOT NULL DEFAULT 'PENDING',
  notes        TEXT,
  ordered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lab_orders_patient ON public.lab_orders(patient_id);
CREATE INDEX idx_lab_orders_encounter ON public.lab_orders(encounter_id);
CREATE INDEX idx_lab_orders_status ON public.lab_orders(status);

CREATE TRIGGER trg_lab_orders_updated_at
  BEFORE UPDATE ON public.lab_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── lab_results ──────────────────────────────────────────────────────────────
CREATE TABLE public.lab_results (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_order_id    UUID NOT NULL REFERENCES public.lab_orders(id) ON DELETE RESTRICT,
  lab_test_id     UUID NOT NULL REFERENCES public.lab_tests(id) ON DELETE RESTRICT,
  patient_id      UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  value           TEXT,
  unit            TEXT,
  status          public.lab_result_status NOT NULL DEFAULT 'NORMAL',
  interpreted_by  UUID REFERENCES public.profiles(id),
  notes           TEXT,
  resulted_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lab_results_order ON public.lab_results(lab_order_id);
CREATE INDEX idx_lab_results_patient ON public.lab_results(patient_id);
CREATE INDEX idx_lab_results_status ON public.lab_results(status);

CREATE TRIGGER trg_lab_results_updated_at
  BEFORE UPDATE ON public.lab_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-update lab_order status when all results are in
CREATE OR REPLACE FUNCTION public.sync_lab_order_status()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_pending_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_pending_count
  FROM public.lab_results
  WHERE lab_order_id = NEW.lab_order_id
    AND resulted_at IS NULL;

  IF v_pending_count = 0 THEN
    UPDATE public.lab_orders
    SET status = 'COMPLETED', updated_at = NOW()
    WHERE id = NEW.lab_order_id AND status != 'CANCELLED';
  ELSE
    UPDATE public.lab_orders
    SET status = 'IN_PROGRESS', updated_at = NOW()
    WHERE id = NEW.lab_order_id AND status = 'PENDING';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_lab_order_status
  AFTER INSERT OR UPDATE ON public.lab_results
  FOR EACH ROW EXECUTE FUNCTION public.sync_lab_order_status();
