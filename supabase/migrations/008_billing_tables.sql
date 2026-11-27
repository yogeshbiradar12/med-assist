-- =============================================================================
-- Migration 008: Billing Tables
-- invoices, invoice_items, payments
-- Run AFTER 007_emergency_tables.sql
-- =============================================================================

-- Invoice number sequence
CREATE SEQUENCE public.invoice_seq START 10001;

-- ─── invoices ─────────────────────────────────────────────────────────────────
CREATE TABLE public.invoices (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  encounter_id   UUID REFERENCES public.encounters(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL UNIQUE DEFAULT 'INV-' || LPAD(NEXTVAL('public.invoice_seq')::TEXT, 7, '0'),
  status         public.invoice_status NOT NULL DEFAULT 'DRAFT',
  subtotal       NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount       NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  tax            NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  total          NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  due_date       DATE,
  notes          TEXT,
  created_by     UUID NOT NULL REFERENCES public.profiles(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_discount_lte_subtotal CHECK (discount <= subtotal),
  CONSTRAINT chk_total_consistency CHECK (total = subtotal - discount + tax)
);

CREATE INDEX idx_invoices_patient ON public.invoices(patient_id);
CREATE INDEX idx_invoices_status ON public.invoices(status);
CREATE INDEX idx_invoices_encounter ON public.invoices(encounter_id);

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── invoice_items ────────────────────────────────────────────────────────────
CREATE TABLE public.invoice_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id  UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category    TEXT NOT NULL,  -- CONSULTATION, MEDICINE, LAB, ROOM, PROCEDURE, etc.
  quantity    NUMERIC(10,3) NOT NULL CHECK (quantity > 0),
  unit_price  NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  discount    NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total       NUMERIC(14,2) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_item_discount_lte_gross CHECK (discount <= quantity * unit_price),
  CONSTRAINT chk_item_total CHECK (total = quantity * unit_price - discount)
);

CREATE INDEX idx_invoice_items_invoice ON public.invoice_items(invoice_id);

-- Auto-recalculate invoice subtotal when items change
CREATE OR REPLACE FUNCTION public.recalculate_invoice_totals()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_invoice_id UUID;
  v_subtotal   NUMERIC(14,2);
BEGIN
  v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);

  SELECT COALESCE(SUM(total), 0) INTO v_subtotal
  FROM public.invoice_items
  WHERE invoice_id = v_invoice_id;

  UPDATE public.invoices
  SET subtotal = v_subtotal,
      total = v_subtotal - discount + tax,
      updated_at = NOW()
  WHERE id = v_invoice_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_recalculate_invoice
  AFTER INSERT OR UPDATE OR DELETE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_invoice_totals();

-- ─── payments ─────────────────────────────────────────────────────────────────
CREATE TABLE public.payments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id       UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_method   public.payment_method NOT NULL,
  reference_number TEXT,
  notes            TEXT,
  paid_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  received_by      UUID NOT NULL REFERENCES public.profiles(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_invoice ON public.payments(invoice_id);
CREATE INDEX idx_payments_paid_at ON public.payments(paid_at);

-- Auto-update invoice status after payment
CREATE OR REPLACE FUNCTION public.sync_invoice_payment_status()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_total_paid  NUMERIC(14,2);
  v_invoice_total NUMERIC(14,2);
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.payments WHERE invoice_id = NEW.invoice_id;

  SELECT total INTO v_invoice_total
  FROM public.invoices WHERE id = NEW.invoice_id;

  UPDATE public.invoices
  SET status = CASE
    WHEN v_total_paid >= v_invoice_total THEN 'PAID'::public.invoice_status
    WHEN v_total_paid > 0               THEN 'PARTIALLY_PAID'::public.invoice_status
    ELSE status
  END,
  updated_at = NOW()
  WHERE id = NEW.invoice_id AND status NOT IN ('CANCELLED', 'PAID');

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_invoice_status
  AFTER INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.sync_invoice_payment_status();
