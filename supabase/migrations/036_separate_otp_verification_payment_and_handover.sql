-- =============================================================================
-- Migration 036: Separate Hospital OTP Verification, Full Payment & Physical Handover
-- MED ASSIST — Final Workflow Correction (Do Not Auto-Apply to Shared Supabase)
-- Apply AFTER 035_hospital_collection_otp_and_pharmacist_invoice_view.sql
--
-- Enforced Workflow Sequence:
--   1. Dispensed (FEFO stock allocated once)
--   2. OTP Verification (verify_prescription_collection_otp) — verifies patient
--      or patient-authorized attendant 6-digit OTP BEFORE payment is required;
--      records otp_verified_at + verified collector identity; does NOT mark
--      physical handover yet.
--   3. Full Payment (existing Billing RPCs: generate_invoice_from_dispensing +
--      record_invoice_payment -> invoices.status = 'PAID').
--   4. Physical Medicine Handover (complete_prescription_handover) — requires
--      BOTH otp_verified_at IS NOT NULL AND authoritative invoice PAID, with
--      deterministic FOR UPDATE locking to prevent concurrent double handover.
--   5. Patient Receipt (/dashboard/patient/invoices/[id] printable receipt).
-- =============================================================================

BEGIN;

-- 1. Add OTP verification tracking columns distinct from physical handover (collected_at)
ALTER TABLE public.prescription_packing_states
    ADD COLUMN IF NOT EXISTS otp_verified_at             TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS otp_verified_by             UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS otp_verified_collector_type TEXT CHECK (otp_verified_collector_type IS NULL OR otp_verified_collector_type IN ('PATIENT', 'AUTHORIZED_ATTENDANT')),
    ADD COLUMN IF NOT EXISTS otp_verified_collector_name TEXT;

-- 2. Update Patient OTP Issuance to also reject re-issuance once OTP is already verified
CREATE OR REPLACE FUNCTION public.issue_patient_prescription_collection_otp(
    p_prescription_id           UUID,
    p_authorized_attendant_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor          UUID := auth.uid();
    v_patient_id     UUID;
    v_rx             public.prescriptions;
    v_pack           public.prescription_packing_states;
    v_now            TIMESTAMPTZ := pg_catalog.now();
    v_gen            RECORD;
    v_expires_at     TIMESTAMPTZ := v_now + INTERVAL '15 minutes';
    v_attendant_name TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_authorized_attendant_name, '')), '');
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
    END IF;

    IF v_attendant_name IS NOT NULL AND (pg_catalog.char_length(v_attendant_name) < 2 OR pg_catalog.char_length(v_attendant_name) > 120) THEN
        RAISE EXCEPTION 'Authorized attendant name must be between 2 and 120 characters.' USING ERRCODE = '22023';
    END IF;

    SELECT pt.id INTO v_patient_id
    FROM public.patients pt
    WHERE pt.user_id = v_actor
    LIMIT 1;

    IF v_patient_id IS NULL THEN
        RAISE EXCEPTION 'Permission denied: only the linked patient may issue a hospital collection OTP.'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rx
    FROM public.prescriptions rx
    WHERE rx.id = p_prescription_id
      AND rx.patient_id = v_patient_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found for your patient account.' USING ERRCODE = 'P0002';
    END IF;

    SELECT * INTO v_pack
    FROM public.prescription_packing_states ps
    WHERE ps.prescription_id = p_prescription_id;

    IF v_pack.collected_at IS NOT NULL THEN
        RAISE EXCEPTION 'This prescription has already been physically handed over.' USING ERRCODE = '22023';
    END IF;

    -- Allow re-issuance if prior OTP verification expired (>60 min) OR patient is changing
    -- the authorized collector (which invalidates the prior verification immediately).
    IF v_pack.otp_verified_at IS NOT NULL THEN
        IF v_now <= v_pack.otp_verified_at + INTERVAL '60 minutes'
           AND (
               (v_attendant_name IS NULL AND v_pack.otp_verified_collector_type = 'PATIENT')
               OR (v_attendant_name IS NOT NULL
                   AND v_pack.otp_verified_collector_type = 'AUTHORIZED_ATTENDANT'
                   AND pg_catalog.lower(v_attendant_name) = pg_catalog.lower(COALESCE(v_pack.otp_verified_collector_name, '')))
           ) THEN
            RAISE EXCEPTION 'Collection OTP is already verified for this collector. Complete payment and physical handover.'
                USING ERRCODE = '22023';
        END IF;

        -- Invalidate prior OTP verification (expired or collector changed)
        UPDATE public.prescription_packing_states
        SET otp_verified_at             = NULL,
            otp_verified_by             = NULL,
            otp_verified_collector_type = NULL,
            otp_verified_collector_name = NULL,
            updated_at                  = v_now
        WHERE prescription_id = p_prescription_id;
    END IF;

    IF v_rx.status <> 'DISPENSED'::public.prescription_status
       AND COALESCE(v_pack.packing_status, 'NEW_PRESCRIPTION') <> 'READY_FOR_COLLECTION' THEN
        RAISE EXCEPTION 'Collection OTP is available once the pharmacy prepares or dispenses your prescription.'
            USING ERRCODE = '22023';
    END IF;

    -- Prevent OTP regeneration from bypassing a 5-attempt lockout (30-minute persistent cooldown)
    IF EXISTS (
        SELECT 1
        FROM public.prescription_collection_otps o
        WHERE o.prescription_id = p_prescription_id
          AND o.attempts_used >= o.max_attempts
          AND o.created_at > v_now - INTERVAL '30 minutes'
    ) THEN
        RAISE EXCEPTION 'Collection OTP is temporarily locked after too many failed verification attempts. Wait 30 minutes before requesting a new code.'
            USING ERRCODE = '22023';
    END IF;

    -- Rate-limit OTP issuance (max 3 codes per 15 minutes per prescription)
    IF (
        SELECT count(*)
        FROM public.prescription_collection_otps o
        WHERE o.prescription_id = p_prescription_id
          AND o.created_at > v_now - INTERVAL '15 minutes'
    ) >= 3 THEN
        RAISE EXCEPTION 'OTP generation rate limit reached (max 3 codes per 15 minutes). Please wait before requesting a new code.'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_gen FROM public._generate_salted_rx_otp(p_prescription_id);

    UPDATE public.prescription_collection_otps
    SET invalidated_at = v_now
    WHERE prescription_id = p_prescription_id
      AND is_used = FALSE
      AND invalidated_at IS NULL;

    INSERT INTO public.prescription_collection_otps (
        prescription_id, otp_digest_sha256, otp_salt, expires_at,
        attempts_used, max_attempts, issued_to_patient_id, authorized_attendant_name
    )
    VALUES (
        p_prescription_id, v_gen.o_digest, v_gen.o_salt, v_expires_at,
        0, 5, v_patient_id, v_attendant_name
    );

    RETURN pg_catalog.jsonb_build_object(
        'prescription_id',           p_prescription_id,
        'otp_code',                  v_gen.o_otp_code,
        'expires_at',                v_expires_at,
        'max_attempts',              5,
        'authorized_attendant_name', v_attendant_name
    );
END;
$$;

-- 3. Step 1 RPC: Verify Hospital Collection OTP (Does NOT require payment yet; does NOT mark physical handover)
CREATE OR REPLACE FUNCTION public.verify_prescription_collection_otp(
    p_prescription_id    UUID,
    p_submitted_otp_code TEXT,
    p_collector_type     TEXT DEFAULT 'PATIENT',
    p_collector_name     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor          UUID := auth.uid();
    v_role           public.user_role;
    v_now            TIMESTAMPTZ := pg_catalog.now();
    v_rx             public.prescriptions;
    v_patient        public.patients;
    v_pack           public.prescription_packing_states;
    v_otp            public.prescription_collection_otps;
    v_clean_otp      TEXT := pg_catalog.btrim(COALESCE(p_submitted_otp_code, ''));
    v_collector_type TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_collector_type, 'PATIENT')));
    v_collector_name TEXT := pg_catalog.btrim(COALESCE(p_collector_name, ''));
    v_recorded_name  TEXT;
    v_expected_hex   TEXT;
BEGIN
    SELECT p.role INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: PHARMACIST or ADMIN role required.' USING ERRCODE = '42501';
    END IF;

    IF v_collector_type NOT IN ('PATIENT', 'AUTHORIZED_ATTENDANT') THEN
        RAISE EXCEPTION 'Invalid collector type.' USING ERRCODE = '22023';
    END IF;

    IF v_clean_otp !~ '^[0-9]{6}$' THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'INVALID_FORMAT',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    SELECT * INTO v_rx
    FROM public.prescriptions rx
    WHERE rx.id = p_prescription_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'DISPENSED'::public.prescription_status THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'NOT_DISPENSED',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    SELECT * INTO v_patient
    FROM public.patients pt
    WHERE pt.id = v_rx.patient_id;

    SELECT * INTO v_pack
    FROM public.prescription_packing_states ps
    WHERE ps.prescription_id = p_prescription_id
    FOR UPDATE;

    IF v_pack.collected_at IS NOT NULL THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'ALREADY_COLLECTED',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    IF v_pack.otp_verified_at IS NOT NULL AND v_now <= v_pack.otp_verified_at + INTERVAL '60 minutes' THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'ALREADY_OTP_VERIFIED',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    -- Require an active generated invoice before OTP verification (payment settled before handover)
    IF NOT EXISTS (
        SELECT 1
        FROM public.invoices inv
        WHERE inv.source_reference = 'DISPENSE:' || p_prescription_id::text
          AND inv.status <> 'CANCELLED'::public.invoice_status
    ) THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'INVOICE_REQUIRED',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    SELECT * INTO v_otp
    FROM public.prescription_collection_otps o
    WHERE o.prescription_id = p_prescription_id
      AND o.is_used = FALSE
      AND o.invalidated_at IS NULL
    ORDER BY o.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'NO_ACTIVE_OTP',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    IF v_now >= v_otp.expires_at THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'EXPIRED',
            'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
            'is_locked', false
        );
    END IF;

    IF v_otp.attempts_used >= v_otp.max_attempts THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'LOCKED',
            'attempts_remaining', 0, 'is_locked', true
        );
    END IF;

    IF v_collector_type = 'AUTHORIZED_ATTENDANT' THEN
        IF v_otp.authorized_attendant_name IS NULL THEN
            RETURN pg_catalog.jsonb_build_object(
                'verified', false, 'reason', 'ATTENDANT_NOT_AUTHORIZED',
                'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
                'is_locked', false
            );
        END IF;
        IF v_collector_name = '' OR pg_catalog.lower(v_collector_name) <> pg_catalog.lower(pg_catalog.btrim(v_otp.authorized_attendant_name)) THEN
            RETURN pg_catalog.jsonb_build_object(
                'verified', false, 'reason', 'ATTENDANT_MISMATCH',
                'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
                'is_locked', false
            );
        END IF;
        v_recorded_name := pg_catalog.btrim(v_otp.authorized_attendant_name);
    ELSE
        v_recorded_name := COALESCE(NULLIF(pg_catalog.btrim(v_patient.full_name), ''), 'Patient');
    END IF;

    v_expected_hex := pg_catalog.encode(
        extensions.digest(
            v_otp.otp_salt || ':RX:' || p_prescription_id::text || ':' || v_clean_otp,
            'sha256'
        ),
        'hex'
    );

    IF v_expected_hex <> v_otp.otp_digest_sha256 THEN
        UPDATE public.prescription_collection_otps
        SET attempts_used = attempts_used + 1
        WHERE id = v_otp.id;

        RETURN pg_catalog.jsonb_build_object(
            'verified', false,
            'reason', CASE WHEN (v_otp.attempts_used + 1) >= v_otp.max_attempts THEN 'LOCKED' ELSE 'INVALID_OTP' END,
            'attempts_remaining', GREATEST(0, v_otp.max_attempts - (v_otp.attempts_used + 1)),
            'is_locked', (v_otp.attempts_used + 1) >= v_otp.max_attempts
        );
    END IF;

    -- Valid OTP: consume single-use code & record OTP verification (handover remains pending payment)
    UPDATE public.prescription_collection_otps
    SET is_used = TRUE, used_at = v_now
    WHERE id = v_otp.id;

    INSERT INTO public.prescription_packing_states (
        prescription_id, packing_status, packed_by, packing_started_at, packing_completed_at,
        otp_verified_at, otp_verified_by, otp_verified_collector_type, otp_verified_collector_name
    )
    VALUES (
        p_prescription_id, 'DISPENSED', v_actor, v_now, v_now,
        v_now, v_actor, v_collector_type, v_recorded_name
    )
    ON CONFLICT (prescription_id) DO UPDATE
    SET otp_verified_at             = v_now,
        otp_verified_by             = v_actor,
        otp_verified_collector_type = v_collector_type,
        otp_verified_collector_name = v_recorded_name,
        updated_at                  = v_now;

    RETURN pg_catalog.jsonb_build_object(
        'verified',           true,
        'reason',             'OTP_VERIFIED',
        'otp_verified_at',    v_now,
        'collector_type',     v_collector_type,
        'collector_name',     v_recorded_name,
        'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
        'is_locked',          false
    );
END;
$$;

-- 4. Step 3 RPC: Complete Physical Medicine Handover (Requires BOTH OTP Verified AND Full Payment PAID)
CREATE OR REPLACE FUNCTION public.complete_prescription_handover(
    p_prescription_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_role    public.user_role;
    v_now     TIMESTAMPTZ := pg_catalog.now();
    v_rx      public.prescriptions;
    v_patient public.patients;
    v_pack    public.prescription_packing_states;
    v_inv     public.invoices;
    v_paid    NUMERIC(12,2) := 0;
BEGIN
    SELECT p.role INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: PHARMACIST or ADMIN role required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rx
    FROM public.prescriptions rx
    WHERE rx.id = p_prescription_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'DISPENSED'::public.prescription_status THEN
        RETURN pg_catalog.jsonb_build_object('completed', false, 'reason', 'NOT_DISPENSED');
    END IF;

    SELECT * INTO v_pack
    FROM public.prescription_packing_states ps
    WHERE ps.prescription_id = p_prescription_id
    FOR UPDATE;

    IF v_pack.collected_at IS NOT NULL THEN
        RETURN pg_catalog.jsonb_build_object('completed', false, 'reason', 'ALREADY_COLLECTED');
    END IF;

    IF v_pack.otp_verified_at IS NULL THEN
        RETURN pg_catalog.jsonb_build_object('completed', false, 'reason', 'OTP_VERIFICATION_REQUIRED');
    END IF;

    -- Enforce bounded 60-minute validity for OTP verification prior to physical handover
    IF v_now > v_pack.otp_verified_at + INTERVAL '60 minutes' THEN
        UPDATE public.prescription_packing_states
        SET otp_verified_at             = NULL,
            otp_verified_by             = NULL,
            otp_verified_collector_type = NULL,
            otp_verified_collector_name = NULL,
            updated_at                  = v_now
        WHERE prescription_id = p_prescription_id;

        RETURN pg_catalog.jsonb_build_object('completed', false, 'reason', 'OTP_VERIFICATION_EXPIRED');
    END IF;

    -- Server-side full-payment gate (cannot be bypassed)
    SELECT * INTO v_inv
    FROM public.invoices inv
    WHERE inv.source_reference = 'DISPENSE:' || p_prescription_id::text
      AND inv.status <> 'CANCELLED'::public.invoice_status
    ORDER BY inv.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF v_inv.id IS NULL THEN
        RETURN pg_catalog.jsonb_build_object('completed', false, 'reason', 'INVOICE_REQUIRED');
    END IF;

    SELECT COALESCE(SUM(p.amount), 0) INTO v_paid
    FROM public.payments p
    WHERE p.invoice_id = v_inv.id;

    IF v_inv.status <> 'PAID'::public.invoice_status OR v_paid < v_inv.total THEN
        RETURN pg_catalog.jsonb_build_object(
            'completed', false,
            'reason', 'UNPAID_INVOICE',
            'outstanding_balance', GREATEST(0, v_inv.total - v_paid)
        );
    END IF;

    SELECT * INTO v_patient FROM public.patients pt WHERE pt.id = v_rx.patient_id;

    UPDATE public.prescription_packing_states
    SET collected_at          = v_now,
        collected_by_type     = COALESCE(v_pack.otp_verified_collector_type, 'PATIENT'),
        collected_by_name     = COALESCE(v_pack.otp_verified_collector_name, v_patient.full_name, 'Patient'),
        collected_verified_by = v_actor,
        updated_at            = v_now
    WHERE prescription_id = p_prescription_id;

    IF v_patient.user_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient.user_id,
            'Hospital Medicines Handed Over',
            'Your prescribed medicines have been physically handed over at the hospital pharmacy counter after OTP verification and payment.',
            'SUCCESS'::public.notification_type,
            p_prescription_id,
            'prescription',
            'rx_collected:' || p_prescription_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'completed',         true,
        'reason',            'HANDED_OVER',
        'collected_at',      v_now,
        'collected_by_type', COALESCE(v_pack.otp_verified_collector_type, 'PATIENT'),
        'collected_by_name', COALESCE(v_pack.otp_verified_collector_name, v_patient.full_name, 'Patient'),
        'invoice_number',    v_inv.invoice_number
    );
END;
$$;

-- 5. Update Pharmacist Read-Only Invoice & Collection View to expose otp_verified_* state
CREATE OR REPLACE FUNCTION public.get_pharmacist_prescription_invoice(
    p_prescription_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_role       public.user_role;
    v_inv        public.invoices;
    v_pack       public.prescription_packing_states;
    v_active_att TEXT;
    v_paid       NUMERIC(12,2) := 0;
    v_pay_cnt    INTEGER := 0;
BEGIN
    SELECT p.role INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: PHARMACIST or ADMIN role required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_pack
    FROM public.prescription_packing_states ps
    WHERE ps.prescription_id = p_prescription_id;

    SELECT o.authorized_attendant_name INTO v_active_att
    FROM public.prescription_collection_otps o
    WHERE o.prescription_id = p_prescription_id
      AND o.is_used = FALSE
      AND o.invalidated_at IS NULL
      AND o.expires_at > pg_catalog.now()
    ORDER BY o.created_at DESC
    LIMIT 1;

    SELECT * INTO v_inv
    FROM public.invoices inv
    WHERE inv.source_reference = 'DISPENSE:' || p_prescription_id::text
      AND inv.status <> 'CANCELLED'::public.invoice_status
    ORDER BY inv.created_at DESC
    LIMIT 1;

    IF v_inv.id IS NOT NULL THEN
        SELECT COALESCE(SUM(p.amount), 0), count(*)
          INTO v_paid, v_pay_cnt
        FROM public.payments p
        WHERE p.invoice_id = v_inv.id;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'prescription_id', p_prescription_id,
        'invoice', CASE
            WHEN v_inv.id IS NULL THEN NULL
            ELSE pg_catalog.jsonb_build_object(
                'invoice_id',          v_inv.id,
                'invoice_number',      v_inv.invoice_number,
                'status',              v_inv.status,
                'subtotal',            v_inv.subtotal,
                'discount',            v_inv.discount,
                'tax',                 v_inv.tax,
                'total',               v_inv.total,
                'amount_paid',         v_paid,
                'outstanding_balance', GREATEST(0, v_inv.total - v_paid),
                'payment_count',       v_pay_cnt,
                'issued_at',           v_inv.created_at
            )
        END,
        'collection', pg_catalog.jsonb_build_object(
            'otp_verified_at',             v_pack.otp_verified_at,
            'otp_verified_collector_type', v_pack.otp_verified_collector_type,
            'otp_verified_collector_name', v_pack.otp_verified_collector_name,
            'collected_at',                v_pack.collected_at,
            'collected_by_type',           v_pack.collected_by_type,
            'collected_by_name',           v_pack.collected_by_name,
            'authorized_attendant_name',   v_active_att
        )
    );
END;
$$;

-- 6. Strict Function Privileges
REVOKE ALL ON FUNCTION public.complete_prescription_handover(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_prescription_handover(UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
