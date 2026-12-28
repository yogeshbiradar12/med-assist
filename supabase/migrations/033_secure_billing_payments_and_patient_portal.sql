-- =============================================================================
-- Migration 033: Secure Billing, Payments & Patient Portal Live Contracts
-- MED ASSIST — Combined Phase 09B.5-6 (Do Not Auto-Apply to Shared Supabase)
-- Apply AFTER 032_secure_emergency_medicine_finder_and_pickup.sql
--
-- Security, Atomicity & Financial Integrity Guarantees:
-- 1. Respects Migration 008 triggers (trg_recalculate_invoice,
--    trg_sync_invoice_status) without double-counting invoice totals or
--    violating chk_discount_lte_subtotal / chk_total_consistency.
-- 2. Server-derived dispensing invoice generation reads ONLY persisted
--    prescription_dispensing_allocations (which already exclude externally
--    picked-up units from Migration 032). Client-supplied prices are never
--    trusted for dispensing invoices.
-- 3. Prevents duplicate invoices per dispensing source via unique index
--    uq_invoices_source_reference.
-- 4. Prevents duplicate payments, overpayment, negative amounts, and
--    concurrent balance corruption via row locking (invoices FOR UPDATE) +
--    actor-scoped, payload-hashed, advisory-locked billing_mutation_idempotency.
-- 5. All patient portal RPCs derive patient identity strictly from auth.uid()
--    via public.patients.user_id (Migration 028 linking). Never accepts or
--    trusts a client-supplied patient_id.
-- 6. Recording a payment method (CASH, CARD, UPI, etc.) records manual/counter
--    receipts and does not claim live external payment-gateway processing.
-- 7. Preserves migrations 001-032 untouched.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. Additive Schema Extensions & Direct Write Revocations
-- =============================================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE
    public.invoices,
    public.invoice_items,
    public.payments
FROM PUBLIC, anon, authenticated;

ALTER TABLE public.invoices
    ADD COLUMN IF NOT EXISTS source_reference TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_source_reference
    ON public.invoices (source_reference)
    WHERE source_reference IS NOT NULL
      AND status <> 'CANCELLED'::public.invoice_status;

ALTER TABLE public.invoice_items
    ADD COLUMN IF NOT EXISTS source_line_reference        TEXT,
    ADD COLUMN IF NOT EXISTS original_medicine_id         UUID REFERENCES public.medicines(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS actual_dispensed_medicine_id UUID REFERENCES public.medicines(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS is_substituted               BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS batch_number                 TEXT;

ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_actor_idempotency
    ON public.payments (received_by, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.billing_mutation_idempotency (
    actor_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    idempotency_key  TEXT NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9._:\-]{8,128}$'),
    operation_type   TEXT NOT NULL CHECK (operation_type IN ('RECORD_PAYMENT', 'GENERATE_DISPENSING_INVOICE')),
    request_hash     TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
    response_payload JSONB NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    PRIMARY KEY (actor_id, idempotency_key)
);

ALTER TABLE public.billing_mutation_idempotency ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.billing_mutation_idempotency FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 2. Dispensing Billing Queue & Server-Derived Dispensing Invoice RPCs
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_billing_dispensing_queue()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    RETURN COALESCE((
        WITH dispensed_rx AS (
            SELECT
                rx.id AS prescription_id,
                rx.patient_id,
                pt.full_name AS patient_name,
                pt.mrn AS patient_mrn,
                rx.dispensed_at,
                rx.dispensed_by,
                COALESCE(dp.full_name, 'Pharmacist') AS dispensed_by_name,
                'DISPENSE:' || rx.id::text AS source_reference,
                inv.id AS invoice_id,
                inv.invoice_number,
                (
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'source_line_reference', 'DISPENSE:' || rx.id::text || ':' || pda.prescription_item_id::text || ':' || pda.batch_id::text,
                            'prescription_item_id', pda.prescription_item_id,
                            'original_medicine_id', pda.original_medicine_id,
                            'actual_dispensed_medicine_id', pda.actual_dispensed_medicine_id,
                            'actual_dispensed_medicine_name', am.name,
                            'is_substituted', pda.is_substituted,
                            'batch_id', pda.batch_id,
                            'batch_number', ib.batch_number,
                            'quantity', pda.quantity,
                            'unit_selling_price', pda.unit_selling_price,
                            'line_total', pda.line_total
                        ) ORDER BY pda.dispensed_at ASC, pda.id ASC
                    )
                    FROM public.prescription_dispensing_allocations pda
                    JOIN public.medicines am ON am.id = pda.actual_dispensed_medicine_id
                    JOIN public.inventory_batches ib ON ib.id = pda.batch_id
                    WHERE pda.prescription_id = rx.id
                ) AS items,
                (
                    SELECT COALESCE(SUM(pda.line_total), 0)::numeric(14,2)
                    FROM public.prescription_dispensing_allocations pda
                    WHERE pda.prescription_id = rx.id
                ) AS estimated_total
            FROM public.prescriptions rx
            JOIN public.patients pt ON pt.id = rx.patient_id
            LEFT JOIN public.profiles dp ON dp.id = rx.dispensed_by
            LEFT JOIN public.invoices inv
              ON inv.source_reference = 'DISPENSE:' || rx.id::text
             AND inv.status <> 'CANCELLED'::public.invoice_status
            WHERE rx.status = 'DISPENSED'::public.prescription_status
              AND EXISTS (
                  SELECT 1 FROM public.prescription_dispensing_allocations pda
                  WHERE pda.prescription_id = rx.id
              )
        )
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'handoff', pg_catalog.jsonb_build_object(
                    'source_reference', d.source_reference,
                    'prescription_id', d.prescription_id,
                    'patient_id', d.patient_id,
                    'patient_name', d.patient_name,
                    'patient_mrn', d.patient_mrn,
                    'dispensed_at', d.dispensed_at,
                    'dispensed_by', d.dispensed_by,
                    'dispensed_by_name', d.dispensed_by_name,
                    'items', COALESCE(d.items, '[]'::jsonb),
                    'estimated_total', d.estimated_total
                ),
                'billing_status', CASE WHEN d.invoice_id IS NOT NULL THEN 'INVOICED' ELSE 'UNBILLED' END,
                'invoice_id', d.invoice_id,
                'invoice_number', d.invoice_number
            ) ORDER BY d.dispensed_at DESC
        )
        FROM dispensed_rx d
    ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_invoice_from_dispensing(
    p_prescription_id UUID,
    p_discount        NUMERIC(14,2) DEFAULT 0,
    p_tax             NUMERIC(14,2) DEFAULT 0,
    p_due_date        DATE DEFAULT NULL,
    p_notes           TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_rx          public.prescriptions;
    v_source_ref  TEXT;
    v_discount    NUMERIC(14,2) := COALESCE(p_discount, 0);
    v_tax         NUMERIC(14,2) := COALESCE(p_tax, 0);
    v_invoice_id  UUID;
    v_subtotal    NUMERIC(14,2);
    v_alloc_cnt   INTEGER;
    v_patient_uid UUID;
    v_inv_number  TEXT;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    IF p_prescription_id IS NULL THEN
        RAISE EXCEPTION 'Prescription ID is required.' USING ERRCODE = '22023';
    END IF;

    IF v_discount < 0 OR v_discount IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) OR v_discount <> pg_catalog.round(v_discount, 2) THEN
        RAISE EXCEPTION 'Invoice discount must be a valid non-negative amount (max 2 decimals).' USING ERRCODE = '22023';
    END IF;

    IF v_tax < 0 OR v_tax IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) OR v_tax <> pg_catalog.round(v_tax, 2) THEN
        RAISE EXCEPTION 'Invoice tax must be a valid non-negative amount (max 2 decimals).' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'DISPENSED'::public.prescription_status THEN
        RAISE EXCEPTION 'Only DISPENSED prescriptions can be billed.' USING ERRCODE = '22023';
    END IF;

    SELECT COUNT(*)::int INTO v_alloc_cnt
    FROM public.prescription_dispensing_allocations pda
    WHERE pda.prescription_id = p_prescription_id;

    IF v_alloc_cnt = 0 THEN
        RAISE EXCEPTION 'No hospital-dispensed allocations exist for this prescription (externally picked-up items are not billed by the hospital).'
            USING ERRCODE = '22023';
    END IF;

    v_source_ref := 'DISPENSE:' || p_prescription_id::text;

    -- Create DRAFT invoice with 0 subtotal/discount first so trg_recalculate_invoice computes subtotal cleanly
    BEGIN
        INSERT INTO public.invoices (
            patient_id, encounter_id, status, subtotal, discount, tax, total,
            due_date, notes, created_by, source_reference
        )
        VALUES (
            v_rx.patient_id, v_rx.encounter_id, 'DRAFT'::public.invoice_status, 0, 0, 0, 0,
            p_due_date, NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), ''), v_actor, v_source_ref
        )
        RETURNING id, invoice_number INTO v_invoice_id, v_inv_number;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'An invoice has already been generated for this dispensed prescription.'
            USING ERRCODE = '23505';
    END;

    -- Insert server-derived invoice items from persisted FEFO allocations (actual dispensed/substituted medicine & price)
    INSERT INTO public.invoice_items (
        invoice_id, description, category, quantity, unit_price, discount, total,
        source_line_reference, original_medicine_id, actual_dispensed_medicine_id,
        is_substituted, batch_number
    )
    SELECT
        v_invoice_id,
        am.name || CASE WHEN pda.is_substituted THEN ' (Approved Generic Substitution)' ELSE '' END || ' · Batch ' || ib.batch_number,
        'MEDICINE',
        pda.quantity::numeric(10,3),
        pda.unit_selling_price,
        0,
        pg_catalog.round(pda.quantity::numeric * pda.unit_selling_price, 2),
        'DISPENSE:' || p_prescription_id::text || ':' || pda.prescription_item_id::text || ':' || pda.batch_id::text,
        pda.original_medicine_id,
        pda.actual_dispensed_medicine_id,
        pda.is_substituted,
        ib.batch_number
    FROM public.prescription_dispensing_allocations pda
    JOIN public.medicines am ON am.id = pda.actual_dispensed_medicine_id
    JOIN public.inventory_batches ib ON ib.id = pda.batch_id
    WHERE pda.prescription_id = p_prescription_id
    ORDER BY pda.dispensed_at ASC, pda.id ASC;

    -- Read trigger-computed subtotal and apply validated header discount + tax + ISSUED status
    SELECT i.subtotal INTO v_subtotal FROM public.invoices i WHERE i.id = v_invoice_id;

    IF v_discount > v_subtotal THEN
        RAISE EXCEPTION 'Invoice discount (%) cannot exceed subtotal (%).', v_discount, v_subtotal USING ERRCODE = '22023';
    END IF;

    UPDATE public.invoices
    SET discount   = v_discount,
        tax        = v_tax,
        total      = v_subtotal - v_discount + v_tax,
        status     = 'ISSUED'::public.invoice_status,
        updated_at = pg_catalog.now()
    WHERE id = v_invoice_id;

    SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_rx.patient_id;
    IF v_patient_uid IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient_uid,
            'Invoice Generated (' || v_inv_number || ')',
            'A pharmacy invoice of ₹' || pg_catalog.to_char(v_subtotal - v_discount + v_tax, 'FM9999999990.00') || ' has been issued.',
            'INFO'::public.notification_type,
            v_invoice_id,
            'invoice',
            'inv_issued:' || v_invoice_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    RETURN v_invoice_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_manual_invoice(
    p_patient_id        UUID,
    p_items             JSONB,
    p_encounter_id      UUID DEFAULT NULL,
    p_discount          NUMERIC(14,2) DEFAULT 0,
    p_tax               NUMERIC(14,2) DEFAULT 0,
    p_due_date          DATE DEFAULT NULL,
    p_notes             TEXT DEFAULT NULL,
    p_issue_immediately BOOLEAN DEFAULT TRUE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_role       public.user_role;
    v_discount   NUMERIC(14,2) := COALESCE(p_discount, 0);
    v_tax        NUMERIC(14,2) := COALESCE(p_tax, 0);
    v_invoice_id UUID;
    v_subtotal   NUMERIC(14,2);
    v_item       JSONB;
    v_qty        NUMERIC(10,3);
    v_price      NUMERIC(12,2);
    v_item_disc  NUMERIC(12,2);
    v_line_tot   NUMERIC(14,2);
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    IF p_patient_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.patients pt WHERE pt.id = p_patient_id) THEN
        RAISE EXCEPTION 'Valid patient ID is required.' USING ERRCODE = 'P0002';
    END IF;

    IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' OR pg_catalog.jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'At least one invoice line item is required.' USING ERRCODE = '22023';
    END IF;

    IF v_discount < 0 OR v_tax < 0 THEN
        RAISE EXCEPTION 'Discount and tax cannot be negative.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.invoices (
        patient_id, encounter_id, status, subtotal, discount, tax, total,
        due_date, notes, created_by
    )
    VALUES (
        p_patient_id, p_encounter_id, 'DRAFT'::public.invoice_status, 0, 0, 0, 0,
        p_due_date, NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), ''), v_actor
    )
    RETURNING id INTO v_invoice_id;

    FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
    LOOP
        v_qty       := (v_item->>'quantity')::numeric(10,3);
        v_price     := (v_item->>'unit_price')::numeric(12,2);
        v_item_disc := COALESCE((v_item->>'discount')::numeric(12,2), 0);

        IF v_qty IS NULL OR v_qty <= 0 OR v_price IS NULL OR v_price < 0 OR v_item_disc < 0 THEN
            RAISE EXCEPTION 'Invalid invoice line item quantity, unit price, or discount.' USING ERRCODE = '22023';
        END IF;

        v_line_tot := pg_catalog.round(v_qty * v_price - v_item_disc, 2);
        IF v_line_tot < 0 THEN
            RAISE EXCEPTION 'Line item discount cannot exceed gross line total.' USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.invoice_items (invoice_id, description, category, quantity, unit_price, discount, total)
        VALUES (
            v_invoice_id,
            pg_catalog.btrim(COALESCE(v_item->>'description', '')),
            pg_catalog.upper(pg_catalog.btrim(COALESCE(v_item->>'category', 'OTHER'))),
            v_qty, v_price, v_item_disc, v_line_tot
        );
    END LOOP;

    SELECT i.subtotal INTO v_subtotal FROM public.invoices i WHERE i.id = v_invoice_id;
    IF v_discount > v_subtotal THEN
        RAISE EXCEPTION 'Invoice discount (%) cannot exceed subtotal (%).', v_discount, v_subtotal USING ERRCODE = '22023';
    END IF;

    UPDATE public.invoices
    SET discount   = v_discount,
        tax        = v_tax,
        total      = v_subtotal - v_discount + v_tax,
        status     = CASE WHEN COALESCE(p_issue_immediately, TRUE) THEN 'ISSUED'::public.invoice_status ELSE 'DRAFT'::public.invoice_status END,
        updated_at = pg_catalog.now()
    WHERE id = v_invoice_id;

    RETURN v_invoice_id;
END;
$$;

-- =============================================================================
-- 3. Atomic, Idempotent, Overpayment-Safe Payment Recording RPC
-- =============================================================================

CREATE OR REPLACE FUNCTION public.record_invoice_payment(
    p_invoice_id       UUID,
    p_amount           NUMERIC(14,2),
    p_payment_method   public.payment_method,
    p_idempotency_key  TEXT,
    p_reference_number TEXT DEFAULT NULL,
    p_notes            TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor        UUID := auth.uid();
    v_role         public.user_role;
    v_idem_key     TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), '');
    v_ref_num      TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_reference_number, '')), '');
    v_notes        TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '');
    v_canon        TEXT;
    v_req_hash     TEXT;
    v_idem_rec     public.billing_mutation_idempotency;
    v_inv          public.invoices;
    v_paid_before  NUMERIC(14,2);
    v_paid_after   NUMERIC(14,2);
    v_outstanding  NUMERIC(14,2);
    v_payment_id   UUID;
    v_final_status public.invoice_status;
    v_patient_uid  UUID;
    v_resp         JSONB;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    IF v_idem_key IS NULL OR v_idem_key !~ '^[A-Za-z0-9._:\-]{8,128}$' THEN
        RAISE EXCEPTION 'Valid idempotency key (8-128 chars) is required for payment recording.' USING ERRCODE = '22023';
    END IF;

    IF p_invoice_id IS NULL OR p_payment_method IS NULL THEN
        RAISE EXCEPTION 'Invoice ID and payment method are required.' USING ERRCODE = '22023';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 OR p_amount IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) OR p_amount <> pg_catalog.round(p_amount, 2) THEN
        RAISE EXCEPTION 'Payment amount must be a positive monetary value (max 2 decimals).' USING ERRCODE = '22023';
    END IF;

    v_canon := pg_catalog.jsonb_build_object(
        'op', 'RECORD_PAYMENT',
        'invoice_id', p_invoice_id::text,
        'amount', pg_catalog.to_char(p_amount, 'FM999999999990.00'),
        'payment_method', p_payment_method::text,
        'reference_number', COALESCE(v_ref_num, ''),
        'notes', COALESCE(v_notes, '')
    )::text;
    v_req_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_canon, 'UTF8')), 'hex');

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('billing_idem:' || v_actor::text || ':' || v_idem_key, 0)
    );

    SELECT * INTO v_idem_rec
    FROM public.billing_mutation_idempotency bmi
    WHERE bmi.actor_id = v_actor AND bmi.idempotency_key = v_idem_key;

    IF FOUND THEN
        IF v_idem_rec.operation_type IS DISTINCT FROM 'RECORD_PAYMENT' OR v_idem_rec.request_hash IS DISTINCT FROM v_req_hash THEN
            RAISE EXCEPTION 'Idempotency key was already used with a different payment payload.' USING ERRCODE = '22023';
        END IF;
        RETURN v_idem_rec.response_payload;
    END IF;

    -- Lock invoice row FOR UPDATE to serialize concurrent payments & prevent overpayment
    SELECT * INTO v_inv FROM public.invoices i WHERE i.id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_inv.status IN ('DRAFT'::public.invoice_status, 'CANCELLED'::public.invoice_status, 'PAID'::public.invoice_status) THEN
        RAISE EXCEPTION 'Invoice % is not eligible for payment (status: %).', v_inv.invoice_number, v_inv.status
            USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(SUM(pay.amount), 0)::numeric(14,2)
    INTO v_paid_before
    FROM public.payments pay
    WHERE pay.invoice_id = p_invoice_id;

    IF v_paid_before + p_amount > v_inv.total THEN
        RAISE EXCEPTION 'Overpayment rejected: payment of % exceeds remaining balance of %.',
            p_amount, (v_inv.total - v_paid_before)
            USING ERRCODE = '22023';
    END IF;

    -- Insert payment (trg_sync_invoice_status updates invoices.status cleanly to PARTIALLY_PAID / PAID)
    INSERT INTO public.payments (
        invoice_id, amount, payment_method, reference_number, notes, received_by, idempotency_key
    )
    VALUES (
        p_invoice_id, p_amount, p_payment_method, v_ref_num, v_notes, v_actor, v_idem_key
    )
    RETURNING id INTO v_payment_id;

    v_paid_after := v_paid_before + p_amount;
    v_outstanding := GREATEST(0, v_inv.total - v_paid_after);
    SELECT i.status INTO v_final_status FROM public.invoices i WHERE i.id = p_invoice_id;

    SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_inv.patient_id;
    IF v_patient_uid IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient_uid,
            'Payment Recorded (' || v_inv.invoice_number || ')',
            'Payment of ₹' || pg_catalog.to_char(p_amount, 'FM9999999990.00') || ' via ' || p_payment_method::text || ' recorded.',
            'SUCCESS'::public.notification_type,
            v_payment_id,
            'payment',
            'pay_rec:' || v_payment_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    v_resp := pg_catalog.jsonb_build_object(
        'payment_id', v_payment_id,
        'invoice_id', p_invoice_id,
        'invoice_number', v_inv.invoice_number,
        'amount', p_amount,
        'amount_paid', v_paid_after,
        'outstanding_balance', v_outstanding,
        'invoice_status', v_final_status
    );

    INSERT INTO public.billing_mutation_idempotency (actor_id, idempotency_key, operation_type, request_hash, response_payload)
    VALUES (v_actor, v_idem_key, 'RECORD_PAYMENT', v_req_hash, v_resp);

    RETURN v_resp;
END;
$$;

-- =============================================================================
-- 4. Billing Read & Dashboard KPI RPCs (ADMIN, BILLING_STAFF)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_billing_invoices(
    p_invoice_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    RETURN COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'invoice', pg_catalog.jsonb_build_object(
                    'id', inv.id, 'patient_id', inv.patient_id, 'encounter_id', inv.encounter_id,
                    'invoice_number', inv.invoice_number, 'status', inv.status,
                    'subtotal', inv.subtotal, 'discount', inv.discount, 'tax', inv.tax, 'total', inv.total,
                    'due_date', inv.due_date, 'notes', inv.notes, 'created_by', inv.created_by,
                    'created_at', inv.created_at, 'updated_at', inv.updated_at,
                    'patient_name', pt.full_name, 'patient_mrn', pt.mrn,
                    'created_by_name', COALESCE(cb.full_name, 'Billing Staff'),
                    'source_reference', inv.source_reference,
                    'amount_paid', COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.invoice_id = inv.id), 0),
                    'outstanding_balance', GREATEST(0, inv.total - COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.invoice_id = inv.id), 0)),
                    'item_count', (SELECT COUNT(*)::int FROM public.invoice_items ii WHERE ii.invoice_id = inv.id),
                    'has_substituted_medicine', EXISTS (SELECT 1 FROM public.invoice_items ii WHERE ii.invoice_id = inv.id AND ii.is_substituted = TRUE)
                ),
                'patient', pg_catalog.jsonb_build_object(
                    'id', pt.id, 'mrn', pt.mrn, 'full_name', pt.full_name, 'phone', COALESCE(pt.phone, ''), 'email', pt.email
                ),
                'items', COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'id', ii.id, 'invoice_id', ii.invoice_id, 'description', ii.description,
                            'category', ii.category, 'quantity', ii.quantity, 'unit_price', ii.unit_price,
                            'discount', ii.discount, 'total', ii.total, 'created_at', ii.created_at,
                            'original_medicine_id', ii.original_medicine_id,
                            'actual_dispensed_medicine_id', ii.actual_dispensed_medicine_id,
                            'is_substituted', ii.is_substituted, 'batch_number', ii.batch_number,
                            'source_line_reference', ii.source_line_reference
                        ) ORDER BY ii.created_at ASC, ii.id ASC
                    )
                    FROM public.invoice_items ii WHERE ii.invoice_id = inv.id
                ), '[]'::jsonb),
                'payments', COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'id', pay.id, 'invoice_id', pay.invoice_id, 'amount', pay.amount,
                            'payment_method', pay.payment_method, 'reference_number', pay.reference_number,
                            'notes', pay.notes, 'paid_at', pay.paid_at, 'received_by', pay.received_by,
                            'created_at', pay.created_at, 'invoice_number', inv.invoice_number,
                            'patient_id', inv.patient_id, 'patient_name', pt.full_name, 'patient_mrn', pt.mrn,
                            'received_by_name', COALESCE(rb.full_name, 'Billing Staff'),
                            'idempotency_key', pay.idempotency_key
                        ) ORDER BY pay.paid_at DESC, pay.id DESC
                    )
                    FROM public.payments pay
                    LEFT JOIN public.profiles rb ON rb.id = pay.received_by
                    WHERE pay.invoice_id = inv.id
                ), '[]'::jsonb)
            ) ORDER BY inv.created_at DESC
        )
        FROM public.invoices inv
        JOIN public.patients pt ON pt.id = inv.patient_id
        LEFT JOIN public.profiles cb ON cb.id = inv.created_by
        WHERE p_invoice_id IS NULL OR inv.id = p_invoice_id
    ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_billing_patients()
RETURNS TABLE (
    id        UUID,
    mrn       TEXT,
    full_name TEXT,
    phone     TEXT,
    email     TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT pt.id, pt.mrn, pt.full_name, COALESCE(pt.phone, ''), pt.email
    FROM public.patients pt
    ORDER BY pt.full_name ASC;
END;
$$;

-- =============================================================================
-- 5. Patient-Scoped Live Portal RPCs (Derived Strictly from auth.uid())
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_patient_billing_invoices()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_patient_id UUID;
BEGIN
    SELECT pt.id INTO v_patient_id FROM public.patients pt WHERE pt.user_id = v_actor;
    IF v_patient_id IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    RETURN COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'patient_id', inv.patient_id,
                'invoice_id', inv.id,
                'invoice_number', inv.invoice_number,
                'status', inv.status,
                'issued_at', inv.created_at,
                'due_date', inv.due_date,
                'subtotal', inv.subtotal,
                'discount', inv.discount,
                'tax', inv.tax,
                'total', inv.total,
                'amount_paid', COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.invoice_id = inv.id), 0),
                'outstanding_balance', GREATEST(0, inv.total - COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.invoice_id = inv.id), 0)),
                'items', COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'id', ii.id, 'description', ii.description, 'category', ii.category,
                            'quantity', ii.quantity, 'unit_price', ii.unit_price, 'discount', ii.discount,
                            'total', ii.total, 'is_substituted', ii.is_substituted
                        ) ORDER BY ii.created_at ASC
                    )
                    FROM public.invoice_items ii WHERE ii.invoice_id = inv.id
                ), '[]'::jsonb),
                'payments', COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'id', pay.id, 'amount', pay.amount, 'payment_method', pay.payment_method,
                            'reference_number', pay.reference_number, 'paid_at', pay.paid_at
                        ) ORDER BY pay.paid_at DESC
                    )
                    FROM public.payments pay WHERE pay.invoice_id = inv.id
                ), '[]'::jsonb)
            ) ORDER BY inv.created_at DESC
        )
        FROM public.invoices inv
        WHERE inv.patient_id = v_patient_id
          AND inv.status <> 'DRAFT'::public.invoice_status
    ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_patient_pharmacy_prescriptions()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_patient_id UUID;
BEGIN
    SELECT pt.id INTO v_patient_id FROM public.patients pt WHERE pt.user_id = v_actor;
    IF v_patient_id IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    RETURN COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'prescription_id', rx.id,
                'status', rx.status,
                'packing_status', CASE WHEN rx.status = 'DISPENSED'::public.prescription_status THEN 'DISPENSED' ELSE COALESCE(ps.packing_status, 'NEW_PRESCRIPTION') END,
                'doctor_name', COALESCE(doc.full_name, 'Doctor'),
                'created_at', rx.created_at,
                'dispensed_at', rx.dispensed_at,
                'items', COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'item_id', pi.id,
                            'medicine_name', m.name,
                            'strength', m.strength,
                            'form', m.form,
                            'quantity', pi.quantity,
                            'dosage', pi.dosage,
                            'frequency', pi.frequency,
                            'duration_days', pi.duration_days,
                            'external_fulfilled_quantity', COALESCE((
                                SELECT SUM(ef.quantity_fulfilled)::int
                                FROM public.prescription_external_fulfillments ef
                                WHERE ef.prescription_item_id = pi.id
                            ), 0),
                            'dispensed_medicine_name', (
                                SELECT am.name
                                FROM public.prescription_dispensing_allocations pda
                                JOIN public.medicines am ON am.id = pda.actual_dispensed_medicine_id
                                WHERE pda.prescription_item_id = pi.id
                                LIMIT 1
                            ),
                            'is_substituted', EXISTS (
                                SELECT 1 FROM public.prescription_dispensing_allocations pda
                                WHERE pda.prescription_item_id = pi.id AND pda.is_substituted = TRUE
                            )
                        ) ORDER BY pi.created_at ASC
                    )
                    FROM public.prescription_items pi
                    JOIN public.medicines m ON m.id = pi.medicine_id
                    WHERE pi.prescription_id = rx.id
                ), '[]'::jsonb)
            ) ORDER BY rx.created_at DESC
        )
        FROM public.prescriptions rx
        LEFT JOIN public.profiles doc ON doc.id = rx.doctor_id
        LEFT JOIN public.prescription_packing_states ps ON ps.prescription_id = rx.id
        WHERE rx.patient_id = v_patient_id
    ), '[]'::jsonb);
END;
$$;

-- =============================================================================
-- 6. Explicit Least-Privilege Function Grants
-- =============================================================================

REVOKE ALL ON FUNCTION public.get_billing_dispensing_queue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_invoice_from_dispensing(UUID, NUMERIC, NUMERIC, DATE, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_manual_invoice(UUID, JSONB, UUID, NUMERIC, NUMERIC, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_invoice_payment(UUID, NUMERIC, public.payment_method, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_billing_invoices(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_billing_patients() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_patient_billing_invoices() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_patient_pharmacy_prescriptions() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_billing_dispensing_queue() TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_invoice_from_dispensing(UUID, NUMERIC, NUMERIC, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_manual_invoice(UUID, JSONB, UUID, NUMERIC, NUMERIC, DATE, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_invoice_payment(UUID, NUMERIC, public.payment_method, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_billing_invoices(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_billing_patients() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_patient_billing_invoices() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_patient_pharmacy_prescriptions() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
