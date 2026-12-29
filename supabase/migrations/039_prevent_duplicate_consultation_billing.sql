-- =============================================================================
-- Migration 039: Prevent Duplicate Consultation Billing Across Manual &
--                Encounter-Linked Invoice Generation
-- MED ASSIST — Phase 09M Corrective Hardening (Apply AFTER Migration 038)
--
-- Security & Concurrency Guarantees:
-- 1. Serializes consultation billing per encounter via FOR UPDATE on
--    public.encounters across BOTH generate_consultation_invoice() and
--    create_manual_invoice() when an encounter_id + CONSULTATION item is used.
-- 2. Prevents both creation orders from duplicating the consultation charge:
--    - Encounter-linked ₹300 first -> manual consultation invoice rejected (23505).
--    - Manual consultation invoice first -> encounter-linked RPC reuses existing
--      consultation invoice idempotently and UI marks encounter INVOICED.
-- 3. Safely recognizes pre-existing manual consultation invoices (source_reference
--    IS NULL) without mutating existing rows or weakening permissions.
-- 4. Preserves all pharmacist invoice generation, OTP, payment, and handover RPCs.
-- =============================================================================

BEGIN;

-- 1. Harden create_manual_invoice against duplicate encounter-linked consultation billing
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
    v_actor                UUID := auth.uid();
    v_role                 public.user_role;
    v_discount             NUMERIC(14,2) := COALESCE(p_discount, 0);
    v_tax                  NUMERIC(14,2) := COALESCE(p_tax, 0);
    v_invoice_id           UUID;
    v_subtotal             NUMERIC(14,2);
    v_item                 JSONB;
    v_qty                  NUMERIC(10,3);
    v_price                NUMERIC(12,2);
    v_item_disc            NUMERIC(12,2);
    v_line_tot             NUMERIC(14,2);
    v_has_consultation     BOOLEAN := FALSE;
    v_enc                  public.encounters;
    v_existing_consult_inv UUID;
    v_source_ref           TEXT := NULL;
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

    SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.jsonb_array_elements(p_items) elem
        WHERE pg_catalog.upper(pg_catalog.btrim(COALESCE(elem->>'category', 'OTHER'))) = 'CONSULTATION'
    ) INTO v_has_consultation;

    IF p_encounter_id IS NOT NULL AND v_has_consultation THEN
        -- Serialize with generate_consultation_invoice() on the same encounter
        SELECT * INTO v_enc FROM public.encounters e WHERE e.id = p_encounter_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Encounter not found.' USING ERRCODE = 'P0002';
        END IF;

        IF v_enc.patient_id <> p_patient_id THEN
            RAISE EXCEPTION 'Encounter does not belong to the selected patient.' USING ERRCODE = '22023';
        END IF;

        v_source_ref := 'CONSULT:' || p_encounter_id::text;

        SELECT i.id INTO v_existing_consult_inv
        FROM public.invoices i
        WHERE i.status <> 'CANCELLED'::public.invoice_status
          AND (
              i.source_reference = v_source_ref
              OR (
                  i.encounter_id = p_encounter_id
                  AND EXISTS (
                      SELECT 1
                      FROM public.invoice_items ii
                      WHERE ii.invoice_id = i.id
                        AND pg_catalog.upper(pg_catalog.btrim(COALESCE(ii.category, ''))) = 'CONSULTATION'
                  )
              )
          )
        LIMIT 1;

        IF v_existing_consult_inv IS NOT NULL THEN
            RAISE EXCEPTION 'A consultation invoice already exists for this encounter.' USING ERRCODE = '23505';
        END IF;
    END IF;

    INSERT INTO public.invoices (
        patient_id, encounter_id, status, subtotal, discount, tax, total,
        due_date, notes, created_by, source_reference
    )
    VALUES (
        p_patient_id, p_encounter_id, 'DRAFT'::public.invoice_status, 0, 0, 0, 0,
        p_due_date, NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), ''), v_actor, v_source_ref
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

-- 2. Update generate_consultation_invoice to also detect pre-existing manual consultation invoices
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

    -- Idempotent reuse: detect both encounter-linked CONSULT: invoices and pre-existing manual CONSULTATION invoices
    SELECT i.id INTO v_invoice_id
    FROM public.invoices i
    WHERE i.status <> 'CANCELLED'::public.invoice_status
      AND (
          i.source_reference = v_source_ref
          OR (
              i.encounter_id = p_encounter_id
              AND EXISTS (
                  SELECT 1
                  FROM public.invoice_items ii
                  WHERE ii.invoice_id = i.id
                    AND pg_catalog.upper(pg_catalog.btrim(COALESCE(ii.category, ''))) = 'CONSULTATION'
              )
          )
      )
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

-- 3. Update get_billing_completed_encounters to also recognize pre-existing manual consultation invoices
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
            WHERE i.status <> 'CANCELLED'::public.invoice_status
              AND (
                  i.source_reference = 'CONSULT:' || e.id::text
                  OR (
                      i.encounter_id = e.id
                      AND EXISTS (
                          SELECT 1
                          FROM public.invoice_items ii
                          WHERE ii.invoice_id = i.id
                            AND pg_catalog.upper(pg_catalog.btrim(COALESCE(ii.category, ''))) = 'CONSULTATION'
                      )
                  )
              )
            ORDER BY i.created_at DESC
            LIMIT 1
        ) inv ON TRUE
        WHERE e.status = 'COMPLETED'::public.encounter_status
    ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_invoice(UUID, JSONB, UUID, NUMERIC, NUMERIC, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_billing_completed_encounters() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_consultation_invoice(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_manual_invoice(UUID, JSONB, UUID, NUMERIC, NUMERIC, DATE, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_billing_completed_encounters() TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_consultation_invoice(UUID, NUMERIC) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
