-- =============================================================================
-- Migration 037: Scoped Pharmacy Counter Payment & Patient Collection Status View
-- MED ASSIST — Phase 09L (Do Not Auto-Apply to Shared Supabase Without Approval)
-- Apply AFTER 036_separate_otp_verification_payment_and_handover.sql
--
-- Security & Integrity Guarantees:
-- 1. Extends record_invoice_payment() so PHARMACIST may record counter payments
--    STRICTLY for hospital dispensing invoices (source_reference LIKE 'DISPENSE:%')
--    whose prescription OTP has already been verified (otp_verified_at IS NOT NULL).
--    Pharmacists still CANNOT modify non-pharmacy invoices or bypass idempotency,
--    row locking, overpayment checks, or audit/notification integrity.
-- 2. Extends get_patient_pharmacy_prescriptions() (strictly auth.uid()-scoped)
--    to include authoritative physical collection state (collected_at, collector)
--    and linked invoice summary for View/Print Receipt visibility.
-- =============================================================================

BEGIN;

-- 1. Scoped Pharmacy Counter Payment inside existing atomic record_invoice_payment RPC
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
    v_rx_id        UUID;
    v_paid_before  NUMERIC(14,2);
    v_paid_after   NUMERIC(14,2);
    v_outstanding  NUMERIC(14,2);
    v_payment_id   UUID;
    v_final_status public.invoice_status;
    v_patient_uid  UUID;
    v_resp         JSONB;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'BILLING_STAFF'::public.user_role,
        'PHARMACIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN, BILLING_STAFF, or authorized PHARMACIST role required.' USING ERRCODE = '42501';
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
        IF v_idem_rec.operation_type <> 'RECORD_PAYMENT' OR v_idem_rec.request_hash <> v_req_hash THEN
            RAISE EXCEPTION 'Idempotency key reuse conflict for payment recording.' USING ERRCODE = '23505';
        END IF;
        RETURN v_idem_rec.response_payload;
    END IF;

    SELECT * INTO v_inv FROM public.invoices i WHERE i.id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice not found.' USING ERRCODE = 'P0002';
    END IF;

    -- Pharmacist scope guard: strictly limited to an exact linked DISPENSED prescription
    -- matching the invoice's patient, with an active (non-expired, <=60m) OTP verification
    IF v_role = 'PHARMACIST'::public.user_role THEN
        IF v_inv.source_reference IS NULL OR v_inv.source_reference !~ '^DISPENSE:[0-9a-fA-F\-]{36}$' THEN
            RAISE EXCEPTION 'Permission denied: pharmacists may only record counter payments for linked pharmacy dispensing invoices.'
                USING ERRCODE = '42501';
        END IF;
        v_rx_id := pg_catalog.substring(v_inv.source_reference, '^DISPENSE:([0-9a-fA-F\-]{36})$')::UUID;
        IF NOT EXISTS (
            SELECT 1
            FROM public.prescriptions rx
            JOIN public.prescription_packing_states ps ON ps.prescription_id = rx.id
            WHERE rx.id = v_rx_id
              AND rx.patient_id = v_inv.patient_id
              AND rx.status = 'DISPENSED'::public.prescription_status
              AND ps.collected_at IS NULL
              AND ps.otp_verified_at IS NOT NULL
              AND pg_catalog.now() <= ps.otp_verified_at + INTERVAL '60 minutes'
        ) THEN
            RAISE EXCEPTION 'Pharmacy counter payment requires a linked dispensed prescription with an active, unexpired OTP verification.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    IF v_inv.status IN ('DRAFT'::public.invoice_status, 'PAID'::public.invoice_status, 'CANCELLED'::public.invoice_status) THEN
        RAISE EXCEPTION 'Cannot record payment for invoice in status %.', v_inv.status USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(SUM(p.amount), 0) INTO v_paid_before
    FROM public.payments p
    WHERE p.invoice_id = p_invoice_id;

    v_outstanding := v_inv.total - v_paid_before;
    IF p_amount > v_outstanding THEN
        RAISE EXCEPTION 'Payment amount (%) exceeds remaining balance (%).', p_amount, v_outstanding USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.payments (
        invoice_id, amount, payment_method, reference_number, received_by, notes, idempotency_key
    )
    VALUES (
        p_invoice_id, p_amount, p_payment_method, v_ref_num, v_actor, v_notes, v_idem_key
    )
    RETURNING id INTO v_payment_id;

    -- Refresh authoritative invoice status after trg_sync_invoice_status
    SELECT i.status INTO v_final_status FROM public.invoices i WHERE i.id = p_invoice_id;
    v_paid_after := v_paid_before + p_amount;
    v_outstanding := GREATEST(0, v_inv.total - v_paid_after);

    SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_inv.patient_id;
    IF v_patient_uid IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient_uid,
            CASE WHEN v_final_status = 'PAID'::public.invoice_status THEN 'Invoice Paid in Full' ELSE 'Partial Payment Recorded' END,
            'Counter payment of ₹' || pg_catalog.to_char(p_amount, 'FM999999999990.00') || ' recorded for ' || v_inv.invoice_number || '.',
            'SUCCESS'::public.notification_type,
            p_invoice_id,
            'invoice',
            'pay_recorded:' || v_payment_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    v_resp := pg_catalog.jsonb_build_object(
        'payment_id',          v_payment_id,
        'invoice_id',          p_invoice_id,
        'invoice_number',      v_inv.invoice_number,
        'invoice_status',      v_final_status,
        'amount_paid',         v_paid_after,
        'outstanding_balance', v_outstanding
    );

    INSERT INTO public.billing_mutation_idempotency (actor_id, idempotency_key, operation_type, request_hash, response_payload)
    VALUES (v_actor, v_idem_key, 'RECORD_PAYMENT', v_req_hash, v_resp);

    RETURN v_resp;
END;
$$;

-- 2. Extend Patient-Scoped Prescriptions RPC with Authoritative Collection & Linked Invoice Summary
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
                'otp_verified_at', ps.otp_verified_at,
                'collected_at', ps.collected_at,
                'collected_by_type', ps.collected_by_type,
                'collected_by_name', ps.collected_by_name,
                'invoice_id', inv.id,
                'invoice_number', inv.invoice_number,
                'invoice_status', inv.status,
                'invoice_total', inv.total,
                'invoice_amount_paid', COALESCE(pay_agg.paid_sum, 0),
                'invoice_outstanding_balance', CASE WHEN inv.id IS NULL THEN NULL ELSE GREATEST(0, inv.total - COALESCE(pay_agg.paid_sum, 0)) END,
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
        LEFT JOIN LATERAL (
            SELECT i.*
            FROM public.invoices i
            WHERE i.source_reference = 'DISPENSE:' || rx.id::text
              AND i.status <> 'CANCELLED'::public.invoice_status
            ORDER BY i.created_at DESC
            LIMIT 1
        ) inv ON TRUE
        LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(p.amount), 0) AS paid_sum
            FROM public.payments p
            WHERE p.invoice_id = inv.id
        ) pay_agg ON inv.id IS NOT NULL
        WHERE rx.patient_id = v_patient_id
    ), '[]'::jsonb);
END;
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
