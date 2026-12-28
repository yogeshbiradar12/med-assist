-- =============================================================================
-- Migration 035: Hospital Pharmacy Collection OTP & Pharmacist Read-Only Invoice View
-- MED ASSIST — Final Phase (Do Not Auto-Apply to Shared Supabase Without Approval)
-- Apply AFTER 034_harden_emf_otp_and_scheduler_security.sql
--
-- Security, Payment & Concurrency Guarantees:
-- 1. Hardened 6-digit salted OTP for hospital pharmacy counter collection
--    (256-bit per-row salt, SHA-256 salted digest, 15-minute expiry, 5-attempt
--    lockout persisted on failed attempts, single-use invalidation, zero
--    plaintext storage, RLS enabled, REVOKE ALL from PUBLIC/anon/authenticated).
-- 2. Full-Payment Gate Enforced Server-Side:
--    - verify_prescription_collection_otp() locks and checks the single
--      authoritative public.invoices row (source_reference = 'DISPENSE:' || rx_id)
--      and its public.payments sum. Counter collection is rejected if no
--      authoritative invoice exists, status <> 'PAID', or paid < total.
--    - Direct RPC calls cannot bypass the payment gate.
-- 3. Explicit Patient Authorization for Attendant Collection:
--    - Only the authenticated linked PATIENT may authorize an attendant by
--      recording authorized_attendant_name when issuing the collection OTP.
--    - Selecting AUTHORIZED_ATTENDANT at the pharmacy counter is rejected
--      unless the active OTP carries a patient-recorded authorized_attendant_name
--      matching the submitted collector name.
-- 4. Concurrency & Replay Protection:
--    - Deterministic row locking (prescriptions -> prescription_packing_states ->
--      invoices -> prescription_collection_otps) prevents concurrent double
--      collection and rejects reused/expired/locked OTPs.
-- 5. Pharmacist Read-Only Authoritative Invoice Visibility:
--    - get_pharmacist_prescription_invoice() returns the single authoritative
--      public.invoices + public.payments summary and collection state with
--      zero write privileges for pharmacists.
-- =============================================================================

BEGIN;

-- 1. Extend prescription_packing_states for physical counter collection tracking
ALTER TABLE public.prescription_packing_states
    ADD COLUMN IF NOT EXISTS collected_at          TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS collected_by_type     TEXT CHECK (collected_by_type IS NULL OR collected_by_type IN ('PATIENT', 'AUTHORIZED_ATTENDANT')),
    ADD COLUMN IF NOT EXISTS collected_by_name     TEXT,
    ADD COLUMN IF NOT EXISTS collected_verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. Hardened Hospital Collection OTP Table (Zero Direct Client Access)
CREATE TABLE IF NOT EXISTS public.prescription_collection_otps (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id           UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
    otp_digest_sha256         TEXT NOT NULL CHECK (otp_digest_sha256 ~ '^[0-9a-f]{64}$'),
    otp_salt                  TEXT NOT NULL CHECK (otp_salt ~ '^[0-9a-f]{64}$'),
    expires_at                TIMESTAMPTZ NOT NULL,
    attempts_used             INTEGER NOT NULL DEFAULT 0 CHECK (attempts_used >= 0),
    max_attempts              INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
    is_used                   BOOLEAN NOT NULL DEFAULT FALSE,
    used_at                   TIMESTAMPTZ,
    invalidated_at            TIMESTAMPTZ,
    issued_to_patient_id      UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    authorized_attendant_name TEXT CHECK (authorized_attendant_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(authorized_attendant_name)) BETWEEN 2 AND 120),
    created_at                TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.prescription_collection_otps
    ADD COLUMN IF NOT EXISTS authorized_attendant_name TEXT CHECK (authorized_attendant_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(authorized_attendant_name)) BETWEEN 2 AND 120);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rx_one_active_collection_otp
    ON public.prescription_collection_otps (prescription_id)
    WHERE is_used = FALSE AND invalidated_at IS NULL;

ALTER TABLE public.prescription_collection_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.prescription_collection_otps FROM PUBLIC, anon, authenticated;

-- 3. Internal Cryptographic 6-Digit Salted OTP Generator (Not Client-Callable)
CREATE OR REPLACE FUNCTION public._generate_salted_rx_otp(
    p_prescription_id UUID,
    OUT o_otp_code    TEXT,
    OUT o_salt        TEXT,
    OUT o_digest      TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_rand_bytes BYTEA;
    v_rand_int   BIGINT;
    v_otp_num    INTEGER;
BEGIN
    v_rand_bytes := extensions.gen_random_bytes(4);
    v_rand_int :=
        (pg_catalog.get_byte(v_rand_bytes, 0)::bigint << 24) |
        (pg_catalog.get_byte(v_rand_bytes, 1)::bigint << 16) |
        (pg_catalog.get_byte(v_rand_bytes, 2)::bigint << 8)  |
         pg_catalog.get_byte(v_rand_bytes, 3)::bigint;

    v_otp_num := 100000 + (v_rand_int % 900000)::integer;
    o_otp_code := pg_catalog.lpad(v_otp_num::text, 6, '0');
    o_salt := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
    o_digest := pg_catalog.encode(
        extensions.digest(
            o_salt || ':RX:' || p_prescription_id::text || ':' || o_otp_code,
            'sha256'
        ),
        'hex'
    );
END;
$$;

-- Drop legacy 1-arg overload if present from local testing so only 2-arg default signature exists
DROP FUNCTION IF EXISTS public.issue_patient_prescription_collection_otp(UUID);

-- 4. Patient-Scoped Hospital Collection OTP Issuance (Patient-Only, Optional Explicit Attendant Authorization)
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
        RAISE EXCEPTION 'This prescription has already been physically collected.' USING ERRCODE = '22023';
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

-- 5. Pharmacist/Admin Counter Collection OTP Verification (Full-Payment Gate + Attendant Auth + Single-Use)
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
    v_inv            public.invoices;
    v_paid           NUMERIC(12,2) := 0;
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

    -- Lock prescription first to serialize all concurrent collection attempts
    SELECT * INTO v_rx
    FROM public.prescriptions rx
    WHERE rx.id = p_prescription_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    -- Require prescription to be DISPENSED before physical counter collection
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

    -- Server-side full-payment gate (cannot be bypassed by direct RPC calls)
    SELECT * INTO v_inv
    FROM public.invoices inv
    WHERE inv.source_reference = 'DISPENSE:' || p_prescription_id::text
      AND inv.status <> 'CANCELLED'::public.invoice_status
    ORDER BY inv.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF v_inv.id IS NULL THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'INVOICE_REQUIRED',
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    SELECT COALESCE(SUM(p.amount), 0) INTO v_paid
    FROM public.payments p
    WHERE p.invoice_id = v_inv.id;

    IF v_inv.status <> 'PAID'::public.invoice_status OR v_paid < v_inv.total THEN
        RETURN pg_catalog.jsonb_build_object(
            'verified', false, 'reason', 'UNPAID_INVOICE',
            'outstanding_balance', GREATEST(0, v_inv.total - v_paid),
            'attempts_remaining', 0, 'is_locked', false
        );
    END IF;

    -- Lock active unused OTP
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

    -- Verify explicit patient authorization for AUTHORIZED_ATTENDANT collection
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
        -- Always record the authoritative linked patient name, never an arbitrary caller-supplied string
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

    -- Valid OTP + Full Payment + Authorized Collector: mark single-use consumed + record physical collection atomically
    UPDATE public.prescription_collection_otps
    SET is_used = TRUE, used_at = v_now
    WHERE id = v_otp.id;

    INSERT INTO public.prescription_packing_states (
        prescription_id, packing_status, packed_by, packing_started_at, packing_completed_at,
        collected_at, collected_by_type, collected_by_name, collected_verified_by
    )
    VALUES (
        p_prescription_id,
        CASE WHEN v_rx.status = 'DISPENSED'::public.prescription_status THEN 'DISPENSED' ELSE 'READY_FOR_COLLECTION' END,
        v_actor, v_now, v_now,
        v_now, v_collector_type, v_recorded_name, v_actor
    )
    ON CONFLICT (prescription_id) DO UPDATE
    SET collected_at          = v_now,
        collected_by_type     = v_collector_type,
        collected_by_name     = v_recorded_name,
        collected_verified_by = v_actor,
        updated_at            = v_now;

    IF v_patient.user_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient.user_id,
            'Hospital Medicines Collected',
            'Your prescribed medicines have been verified via OTP and handed over at the hospital pharmacy counter.',
            'SUCCESS'::public.notification_type,
            p_prescription_id,
            'prescription',
            'rx_collected:' || p_prescription_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'verified',           true,
        'reason',             'COLLECTED',
        'collected_at',       v_now,
        'collected_by_type',  v_collector_type,
        'collected_by_name',  v_recorded_name,
        'invoice_number',     v_inv.invoice_number,
        'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
        'is_locked',          false
    );
END;
$$;

-- 6. Pharmacist Read-Only Authoritative Invoice & Physical Collection Visibility RPC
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
    v_actor          UUID := auth.uid();
    v_role           public.user_role;
    v_inv            public.invoices;
    v_pack           public.prescription_packing_states;
    v_active_att     TEXT;
    v_paid           NUMERIC(12,2) := 0;
    v_pay_cnt        INTEGER := 0;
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
            'collected_at',              v_pack.collected_at,
            'collected_by_type',         v_pack.collected_by_type,
            'collected_by_name',         v_pack.collected_by_name,
            'authorized_attendant_name', v_active_att
        )
    );
END;
$$;

-- 7. Strict Function Privileges
REVOKE ALL ON FUNCTION public._generate_salted_rx_otp(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.issue_patient_prescription_collection_otp(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_prescription_collection_otp(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacist_prescription_invoice(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.issue_patient_prescription_collection_otp(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_prescription_collection_otp(UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacist_prescription_invoice(UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
