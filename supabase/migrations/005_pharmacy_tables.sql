-- =============================================================================
-- Migration 005: Pharmacy Tables
-- medicines, inventory_batches, stock_transactions
-- Run AFTER 004_clinical_tables.sql
-- =============================================================================

-- ─── medicines ───────────────────────────────────────────────────────────────
CREATE TABLE public.medicines (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  generic_name         TEXT,
  brand                TEXT,
  category             TEXT NOT NULL,  -- ANTIBIOTIC, ANALGESIC, etc.
  form                 TEXT NOT NULL,  -- TABLET, CAPSULE, SYRUP, INJECTION, etc.
  strength             TEXT,
  unit                 TEXT NOT NULL DEFAULT 'units',
  requires_prescription BOOLEAN NOT NULL DEFAULT TRUE,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_medicines_name ON public.medicines(name);
CREATE INDEX idx_medicines_generic ON public.medicines(generic_name);
CREATE INDEX idx_medicines_category ON public.medicines(category);

CREATE TRIGGER trg_medicines_updated_at
  BEFORE UPDATE ON public.medicines
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Add FK from prescription_items to medicines (deferred from migration 004)
ALTER TABLE public.prescription_items
  ADD CONSTRAINT fk_prescription_items_medicine
  FOREIGN KEY (medicine_id) REFERENCES public.medicines(id) ON DELETE RESTRICT;

-- ─── inventory_batches ────────────────────────────────────────────────────────
CREATE TABLE public.inventory_batches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id     UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  batch_number    TEXT NOT NULL,
  quantity        INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  unit_cost       NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),
  selling_price   NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
  manufacture_date DATE,
  expiry_date     DATE NOT NULL,
  supplier_id     UUID,  -- FK added in migration 007
  received_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (medicine_id, batch_number),
  CONSTRAINT chk_expiry_after_manufacture CHECK (
    manufacture_date IS NULL OR expiry_date > manufacture_date
  ),
  CONSTRAINT chk_expiry_future CHECK (expiry_date >= CURRENT_DATE - INTERVAL '1 day')
);

CREATE INDEX idx_inventory_batches_medicine ON public.inventory_batches(medicine_id);
CREATE INDEX idx_inventory_batches_expiry ON public.inventory_batches(expiry_date);
CREATE INDEX idx_inventory_batches_supplier ON public.inventory_batches(supplier_id);

CREATE TRIGGER trg_inventory_batches_updated_at
  BEFORE UPDATE ON public.inventory_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── stock_transactions ───────────────────────────────────────────────────────
CREATE TABLE public.stock_transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id      UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  batch_id         UUID REFERENCES public.inventory_batches(id) ON DELETE SET NULL,
  transaction_type public.stock_transaction_type NOT NULL,
  quantity         INTEGER NOT NULL CHECK (quantity != 0),
  reference_id     UUID,    -- generic reference (prescription_id, lab_order_id, etc.)
  reference_type   TEXT,    -- 'prescription', 'emergency_request', etc.
  performed_by     UUID NOT NULL REFERENCES public.profiles(id),
  notes            TEXT,
  transacted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stock_transactions_medicine ON public.stock_transactions(medicine_id);
CREATE INDEX idx_stock_transactions_batch ON public.stock_transactions(batch_id);
CREATE INDEX idx_stock_transactions_type ON public.stock_transactions(transaction_type);
CREATE INDEX idx_stock_transactions_at ON public.stock_transactions(transacted_at);

-- Function: apply stock transaction and update batch quantity atomically
CREATE OR REPLACE FUNCTION public.apply_stock_transaction(
  p_medicine_id      UUID,
  p_batch_id         UUID,
  p_transaction_type public.stock_transaction_type,
  p_quantity         INTEGER,
  p_performed_by     UUID,
  p_reference_id     UUID DEFAULT NULL,
  p_reference_type   TEXT DEFAULT NULL,
  p_notes            TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_signed_qty INTEGER;
  v_txn_id     UUID;
BEGIN
  -- Determine signed quantity: OUT and EXPIRED reduce stock
  v_signed_qty := CASE
    WHEN p_transaction_type IN ('OUT', 'EXPIRED') THEN -ABS(p_quantity)
    WHEN p_transaction_type = 'ADJUSTMENT'        THEN p_quantity  -- caller signs
    ELSE ABS(p_quantity)
  END;

  -- Validate sufficient stock for OUT transactions
  IF v_signed_qty < 0 AND p_batch_id IS NOT NULL THEN
    IF (SELECT quantity FROM public.inventory_batches WHERE id = p_batch_id) + v_signed_qty < 0 THEN
      RAISE EXCEPTION 'Insufficient stock in batch %', p_batch_id;
    END IF;
  END IF;

  -- Update batch quantity
  IF p_batch_id IS NOT NULL THEN
    UPDATE public.inventory_batches
    SET quantity = quantity + v_signed_qty, updated_at = NOW()
    WHERE id = p_batch_id;
  END IF;

  -- Insert transaction record
  INSERT INTO public.stock_transactions (
    medicine_id, batch_id, transaction_type, quantity,
    reference_id, reference_type, performed_by, notes
  )
  VALUES (
    p_medicine_id, p_batch_id, p_transaction_type, v_signed_qty,
    p_reference_id, p_reference_type, p_performed_by, p_notes
  )
  RETURNING id INTO v_txn_id;

  RETURN v_txn_id;
END;
$$;
