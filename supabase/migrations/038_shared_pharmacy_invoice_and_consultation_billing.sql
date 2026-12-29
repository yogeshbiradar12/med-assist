-- =============================================================================
-- Migration 038: Shared Pharmacy Invoice Generation & ₹300 Consultation Billing
-- MED ASSIST — Phase 09M (Do Not Auto-Apply to Shared Supabase Without Approval)
-- Apply AFTER 037_pharmacy_counter_payment_and_patient_collection_view.sql
--
-- Security & Concurrency Guarantees:
-- 1. Allows PHARMACIST (alongside ADMIN & BILLING_STAFF) to call
--    generate_invoice_from_dispensing() strictly for DISPENSED prescriptions
--    with persisted hospital allocations. Pharmacists still CANNOT create
--    manual/general hospital invoices.
-- 2. Concurrency-safe idempotency: if an active invoice already exists for
--    DISPENSE:<rx_id> (including concurrent Pharmacist + Billing Staff clicks),
--    returns the existing invoice_id instead of failing or duplicating.
-- 3. Adds get_billing_completed_encounters() & generate_consultation_invoice()
--    (ADMIN / BILLING_STAFF only) enforcing COMPLETED encounter status,
--    default ₹300 Doctor Consultation Fee, and duplicate prevention via
--    uq_invoices_source_reference ('CONSULT:' || encounter_id).
-- =============================================================================

BEGIN;

-- 1. Allow PHARMACIST + BILLING_STAFF + ADMIN on generate_invoice_from_dispensing (idempotent)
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
    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'BILLING_STAFF'::public.user_role,
        'PHARMACIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN, BILLING_STAFF, or PHARMACIST role required.' USING ERRCODE = '42501';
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

    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'DISPENSED'::public.prescription_status THEN
        RAISE EXCEPTION 'Only DISPENSED prescriptions can be billed.' USING ERRCODE = '22023';
    END IF;

    v_source_ref := 'DISPENSE:' || p_prescription_id::text;

    -- Idempotent reuse: if an active invoice already exists (created by Pharmacist or Billing), return it
    SELECT i.id INTO v_invoice_id
    FROM public.invoices i
    WHERE i.source_reference = v_source_ref
      AND i.status <> 'CANCELLED'::public.invoice_status
    ORDER BY i.created_at DESC
    LIMIT 1;

    IF v_invoice_id IS NOT NULL THEN
        RETURN v_invoice_id;
    END IF;

    SELECT COUNT(*)::int INTO v_alloc_cnt
    FROM public.prescription_dispensing_allocations pda
    WHERE pda.prescription_id = p_prescription_id;

    IF v_alloc_cnt = 0 THEN
        RAISE EXCEPTION 'No hospital-dispensed allocations exist for this prescription (externally picked-up items are not billed by the hospital).'
            USING ERRCODE = '22023';
    END IF;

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
        SELECT i.id INTO v_invoice_id
        FROM public.invoices i
        WHERE i.source_reference = v_source_ref
          AND i.status <> 'CANCELLED'::public.invoice_status
        LIMIT 1;
        IF v_invoice_id IS NOT NULL THEN
            RETURN v_invoice_id;
        END IF;
        RAISE;
    END;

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
            'inv_generated:' || v_invoice_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    RETURN v_invoice_id;
END;
$$;

-- 2. Completed Consultations Queue for Billing Staff (ADMIN / BILLING_STAFF only)
CREATE OR REPLACE FUNCTION public.get_billing_completed_encounters()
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
                'encounter_id',    e.id,
                'patient_id',      e.patient_id,
                'patient_name',    pt.full_name,
                'patient_mrn',     pt.mrn,
                'doctor_name',     COALESCE(dr.full_name, 'Doctor'),
                'encounter_type',  e.encounter_type,
                'ended_at',        COALESCE(e.ended_at, e.updated_at),
                'billing_status',  CASE WHEN inv.id IS NOT NULL THEN 'INVOICED' ELSE 'UNBILLED' END,
                'invoice_id',      inv.id,
                'invoice_number',  inv.invoice_number,
                'invoice_status',  inv.status
            ) ORDER BY COALESCE(e.ended_at, e.updated_at) DESC
        )
        FROM public.encounters e
        JOIN public.patients pt ON pt.id = e.patient_id
        LEFT JOIN public.profiles dr ON dr.id = e.doctor_id
        LEFT JOIN LATERAL (
            SELECT i.*
            FROM public.invoices i
            WHERE i.source_reference = 'CONSULT:' || e.id::text
              AND i.status <> 'CANCELLED'::public.invoice_status
            ORDER BY i.created_at DESC
            LIMIT 1
        ) inv ON TRUE
        WHERE e.status = 'COMPLETED'::public.encounter_status
    ), '[]'::jsonb);
END;
$$;

-- 3. Generate ₹300 Doctor Consultation Invoice (ADMIN / BILLING_STAFF only, Duplicate-Safe)
CREATE OR REPLACE FUNCTION public.generate_consultation_invoice(
    p_encounter_id UUID,
    p_fee          NUMERIC(14,2) DEFAULT 300.00
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_enc         public.encounters;
    v_doc_name    TEXT;
    v_source_ref  TEXT;
    v_fee         NUMERIC(14,2) := COALESCE(p_fee, 300.00);
    v_invoice_id  UUID;
    v_inv_number  TEXT;
    v_patient_uid UUID;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'BILLING_STAFF'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or BILLING_STAFF role required.' USING ERRCODE = '42501';
    END IF;

    IF p_encounter_id IS NULL OR v_fee <= 0 OR v_fee <> pg_catalog.round(v_fee, 2) THEN
        RAISE EXCEPTION 'Valid completed encounter ID and positive consultation fee are required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_enc FROM public.encounters e WHERE e.id = p_encounter_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Encounter not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_enc.status <> 'COMPLETED'::public.encounter_status THEN
        RAISE EXCEPTION 'Only COMPLETED consultations can be billed.' USING ERRCODE = '22023';
    END IF;

    v_source_ref := 'CONSULT:' || p_encounter_id::text;

    -- Idempotent reuse if already billed
    SELECT i.id INTO v_invoice_id
    FROM public.invoices i
    WHERE i.source_reference = v_source_ref
      AND i.status <> 'CANCELLED'::public.invoice_status
    ORDER BY i.created_at DESC
    LIMIT 1;

    IF v_invoice_id IS NOT NULL THEN
        RETURN v_invoice_id;
    END IF;

    SELECT COALESCE(p.full_name, 'Doctor') INTO v_doc_name FROM public.profiles p WHERE p.id = v_enc.doctor_id;

    BEGIN
        INSERT INTO public.invoices (
            patient_id, encounter_id, status, subtotal, discount, tax, total,
            notes, created_by, source_reference
        )
        VALUES (
            v_enc.patient_id, v_enc.id, 'DRAFT'::public.invoice_status, 0, 0, 0, 0,
            'Doctor consultation billing', v_actor, v_source_ref
        )
        RETURNING id, invoice_number INTO v_invoice_id, v_inv_number;
    EXCEPTION WHEN unique_violation THEN
        SELECT i.id INTO v_invoice_id
        FROM public.invoices i
        WHERE i.source_reference = v_source_ref
          AND i.status <> 'CANCELLED'::public.invoice_status
        LIMIT 1;
        IF v_invoice_id IS NOT NULL THEN
            RETURN v_invoice_id;
        END IF;
        RAISE;
    END;

    INSERT INTO public.invoice_items (
        invoice_id, description, category, quantity, unit_price, discount, total, source_line_reference
    )
    VALUES (
        v_invoice_id,
        'Doctor Consultation Fee — Dr. ' || COALESCE(v_doc_name, 'Doctor'),
        'CONSULTATION',
        1,
        v_fee,
        0,
        v_fee,
        'CONSULT:' || p_encounter_id::text
    );

    UPDATE public.invoices
    SET status     = 'ISSUED'::public.invoice_status,
        updated_at = pg_catalog.now()
    WHERE id = v_invoice_id;

    SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_enc.patient_id;
    IF v_patient_uid IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient_uid,
            'Consultation Invoice Issued (' || v_inv_number || ')',
            'Doctor consultation invoice of ₹' || pg_catalog.to_char(v_fee, 'FM9999999990.00') || ' has been issued.',
            'INFO'::public.notification_type,
            v_invoice_id,
            'invoice',
            'inv_generated:' || v_invoice_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    RETURN v_invoice_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_billing_completed_encounters() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_consultation_invoice(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_billing_completed_encounters() TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_consultation_invoice(UUID, NUMERIC) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
