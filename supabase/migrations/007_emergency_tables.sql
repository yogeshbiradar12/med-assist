-- =============================================================================
-- Migration 007: Emergency Medicine Tables
-- suppliers, supplier_medicines, emergency_requests, emergency_request_events
-- Run AFTER 006_laboratory_tables.sql
-- =============================================================================

-- ─── suppliers ───────────────────────────────────────────────────────────────
CREATE TABLE public.suppliers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 200),
  contact_person  TEXT,
  phone           TEXT NOT NULL,
  email           TEXT CHECK (email ~ '^[^@]+@[^@]+\.[^@]+$'),
  address         TEXT,
  license_number  TEXT UNIQUE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_suppliers_name ON public.suppliers(name);

CREATE TRIGGER trg_suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Add FK from inventory_batches to suppliers (deferred from migration 005)
ALTER TABLE public.inventory_batches
  ADD CONSTRAINT fk_inventory_batches_supplier
  FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;

-- ─── supplier_medicines ───────────────────────────────────────────────────────
CREATE TABLE public.supplier_medicines (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id    UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  medicine_id    UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  unit_price     NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  lead_time_days SMALLINT CHECK (lead_time_days >= 0),
  is_preferred   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (supplier_id, medicine_id)
);

CREATE INDEX idx_supplier_medicines_supplier ON public.supplier_medicines(supplier_id);
CREATE INDEX idx_supplier_medicines_medicine ON public.supplier_medicines(medicine_id);

CREATE TRIGGER trg_supplier_medicines_updated_at
  BEFORE UPDATE ON public.supplier_medicines
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── emergency_requests ───────────────────────────────────────────────────────
CREATE TABLE public.emergency_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  medicine_id        UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  quantity_needed    INTEGER NOT NULL CHECK (quantity_needed > 0),
  quantity_fulfilled INTEGER NOT NULL DEFAULT 0 CHECK (quantity_fulfilled >= 0),
  priority           public.emergency_priority NOT NULL DEFAULT 'HIGH',
  status             public.emergency_request_status NOT NULL DEFAULT 'PENDING',
  reason             TEXT NOT NULL CHECK (char_length(reason) >= 10),
  needed_by          TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_fulfilled_lte_needed CHECK (quantity_fulfilled <= quantity_needed)
);

CREATE INDEX idx_emergency_requests_status ON public.emergency_requests(status);
CREATE INDEX idx_emergency_requests_medicine ON public.emergency_requests(medicine_id);
CREATE INDEX idx_emergency_requests_priority ON public.emergency_requests(priority);

CREATE TRIGGER trg_emergency_requests_updated_at
  BEFORE UPDATE ON public.emergency_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── emergency_request_events ─────────────────────────────────────────────────
CREATE TABLE public.emergency_request_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id   UUID NOT NULL REFERENCES public.emergency_requests(id) ON DELETE CASCADE,
  supplier_id  UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  event_type   TEXT NOT NULL,  -- CONTACTED, QUOTED, DISPATCHED, RECEIVED, REJECTED
  quantity     INTEGER CHECK (quantity > 0),
  notes        TEXT,
  performed_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_emergency_events_request ON public.emergency_request_events(request_id);
CREATE INDEX idx_emergency_events_supplier ON public.emergency_request_events(supplier_id);
