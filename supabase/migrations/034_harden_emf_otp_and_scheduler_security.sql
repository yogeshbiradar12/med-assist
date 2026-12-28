-- =============================================================================
-- Migration 034: Harden EMF Pickup OTP Security (Zero Caller-Supplied Digests)
-- MED ASSIST — Phase 09C Security Hardening (Do Not Auto-Apply to Shared Supabase)
-- Apply AFTER 033_secure_billing_payments_and_patient_portal.sql
--
-- Critical Security Fix:
-- 1. Revokes EXECUTE on Migration 032's caller-digest OTP overloads
--    (update_emf_store_packing, reissue_emf_pickup_otp, complete_emf_otp_collection)
--    from PUBLIC, anon, and authenticated so NO client or store operator can
--    supply a chosen digest to bypass OTP verification.
-- 2. Adds per-row cryptographic otp_salt on public.emergency_pickup_otps.
-- 3. Generates 6-digit OTPs and salted SHA-256 hashes STRICTLY inside
--    PostgreSQL SECURITY DEFINER RPCs:
--      - update_emf_store_packing_v2(): store marks READY_FOR_PICKUP without
--        ever supplying a digest or seeing the OTP.
--      - issue_patient_emf_pickup_otp(): callable ONLY by the linked patient
--        (auth.uid() = patients.user_id), PHARMACIST, or ADMIN — store operators
--        are explicitly denied (42501). Returns plaintext OTP exclusively to the
--        authorized caller; NEVER persists plaintext OTP or logs it.
--      - complete_emf_otp_collection_v2(): accepts ONLY the 6-digit code,
--        hashes with otp_salt inside PostgreSQL, persists failed attempts (max 5),
--        and atomically completes external collection on match.
-- 4. Preserves migrations 001-033 untouched.
-- =============================================================================

BEGIN;

-- 1. Add per-row cryptographic salt column to emergency_pickup_otps
ALTER TABLE public.emergency_pickup_otps
    ADD COLUMN IF NOT EXISTS otp_salt TEXT;

-- 2. Revoke EXECUTE on legacy caller-digest overloads from PUBLIC, anon, authenticated
REVOKE ALL ON FUNCTION public.update_emf_store_packing(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reissue_emf_pickup_otp(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_emf_otp_collection(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- 3. Internal cryptographic 6-digit OTP + salted SHA-256 helper (not callable by clients)
CREATE OR REPLACE FUNCTION public._generate_salted_emf_otp(
    p_request_id UUID,
    OUT o_otp_code TEXT,
    OUT o_salt     TEXT,
    OUT o_digest   TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_rand_hex TEXT;
    v_num      BIGINT;
BEGIN
    -- Generate per-row 256-bit salt and uniform 6-digit code using core PG CSPRNG-backed UUIDv4 entropy
    o_salt := pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text || ':' || pg_catalog.clock_timestamp()::text, 'UTF8')),
        'hex'
    );
    v_rand_hex := pg_catalog.substr(
        pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(gen_random_uuid()::text || ':' || o_salt, 'UTF8')), 'hex'),
        1, 8
    );
    v_num := (('x' || v_rand_hex)::bit(32)::bigint & 2147483647);
    o_otp_code := pg_catalog.lpad(((v_num % 900000) + 100000)::text, 6, '0');
    o_digest := pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to('emf_otp:v2:' || o_salt || ':' || p_request_id::text || ':' || o_otp_code, 'UTF8')),
        'hex'
    );
END;
$$;

-- 4. Hardened Store Packing RPC (zero caller-supplied digest; store NEVER sees OTP)
CREATE OR REPLACE FUNCTION public.update_emf_store_packing_v2(
    p_request_id UUID,
    p_store_id   UUID,
    p_action     TEXT,
    p_notes      TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_is_operator BOOLEAN;
    v_action      TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_action, '')));
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_req         public.emergency_requests;
    v_patient_uid UUID;
    v_gen         RECORD;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = p_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_operator;

    IF v_role IS NULL OR (v_role <> 'ADMIN'::public.user_role AND NOT v_is_operator) THEN
        RAISE EXCEPTION 'Permission denied: assigned store operator or ADMIN required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR v_req.accepted_store_id IS DISTINCT FROM p_store_id THEN
        RAISE EXCEPTION 'Accepted emergency order not found for this store.' USING ERRCODE = 'P0002';
    END IF;

    IF v_action = 'START_PACKING' THEN
        IF v_req.operational_status <> 'ACCEPTED' THEN
            RAISE EXCEPTION 'Order must be ACCEPTED before starting packing.' USING ERRCODE = '22023';
        END IF;
        UPDATE public.emergency_requests SET operational_status = 'PACKING', updated_at = v_now WHERE id = p_request_id;
        RETURN 'PACKING';

    ELSIF v_action = 'RECORD_PRESCRIPTION_VERIFICATION' THEN
        IF v_req.operational_status NOT IN ('ACCEPTED', 'PACKING', 'READY_FOR_PICKUP') THEN
            RAISE EXCEPTION 'Cannot record prescription verification in status %.', v_req.operational_status USING ERRCODE = '22023';
        END IF;
        UPDATE public.emergency_requests
        SET prescription_verified_for_pickup = TRUE,
            prescription_verified_at         = v_now,
            prescription_verified_by         = v_actor,
            updated_at                       = v_now
        WHERE id = p_request_id;
        RETURN 'PRESCRIPTION_VERIFIED';

    ELSIF v_action = 'MARK_READY_FOR_PICKUP' THEN
        IF v_req.operational_status NOT IN ('ACCEPTED', 'PACKING') THEN
            RAISE EXCEPTION 'Order must be ACCEPTED or PACKING before marking Ready for Pickup.' USING ERRCODE = '22023';
        END IF;
        IF v_req.requires_prescription AND v_req.prescription_verified_for_pickup IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Prescription verification must be recorded before marking a prescription-only medicine Ready for Pickup.'
                USING ERRCODE = '22023';
        END IF;

        -- Generate OTP strictly inside DB; store operator NEVER supplies or receives it
        SELECT * INTO v_gen FROM public._generate_salted_emf_otp(p_request_id);

        UPDATE public.emergency_pickup_otps
        SET invalidated_at = v_now
        WHERE request_id = p_request_id AND is_used = FALSE AND invalidated_at IS NULL;

        INSERT INTO public.emergency_pickup_otps (
            request_id, otp_hmac_sha256, otp_salt, expires_at, attempts_used, max_attempts, issued_to_patient_id
        )
        VALUES (
            p_request_id, v_gen.o_digest, v_gen.o_salt, v_now + INTERVAL '15 minutes', 0, 5, v_req.patient_id
        );

        UPDATE public.emergency_requests
        SET operational_status = 'READY_FOR_PICKUP', updated_at = v_now
        WHERE id = p_request_id;

        IF v_req.patient_id IS NOT NULL THEN
            SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_req.patient_id;
            IF v_patient_uid IS NOT NULL THEN
                INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
                VALUES (
                    v_patient_uid,
                    'Emergency Medicine Ready for Pickup',
                    'Your emergency pickup order (' || COALESCE(v_req.collection_reference, '') || ') is ready. Open your patient portal to generate your 6-digit pickup OTP.',
                    'SUCCESS'::public.notification_type,
                    p_request_id,
                    'emergency_request',
                    'emf_ready:' || p_request_id::text
                )
                ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
            END IF;
        END IF;

        RETURN 'READY_FOR_PICKUP';
    ELSE
        RAISE EXCEPTION 'Unsupported packing action: %.', v_action USING ERRCODE = '22023';
    END IF;
END;
$$;

-- 5. Hardened Patient-Scoped OTP Issuance RPC (store operators explicitly DENIED!)
CREATE OR REPLACE FUNCTION public.issue_patient_emf_pickup_otp(
    p_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_is_store_op BOOLEAN;
    v_req         public.emergency_requests;
    v_patient_uid UUID;
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_exp         TIMESTAMPTZ := v_now + INTERVAL '15 minutes';
    v_gen         RECORD;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Emergency request not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_req.patient_id IS NOT NULL THEN
        SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_req.patient_id;
    END IF;

    -- Explicitly deny partner store operators assigned to the accepted store from issuing/reading patient OTPs
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = v_req.accepted_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_store_op;

    IF v_is_store_op AND v_role <> 'ADMIN'::public.user_role THEN
        RAISE EXCEPTION 'Permission denied: partner store operators cannot generate or view patient pickup OTPs.'
            USING ERRCODE = '42501';
    END IF;

    IF v_role IS NULL OR (
        v_actor IS DISTINCT FROM v_patient_uid
        AND v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role)
    ) THEN
        RAISE EXCEPTION 'Permission denied: only the linked patient, hospital pharmacist, or admin can issue a pickup OTP.'
            USING ERRCODE = '42501';
    END IF;

    IF v_req.operational_status <> 'READY_FOR_PICKUP' THEN
        RAISE EXCEPTION 'OTP can only be issued while order is READY_FOR_PICKUP.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_gen FROM public._generate_salted_emf_otp(p_request_id);

    UPDATE public.emergency_pickup_otps
    SET invalidated_at = v_now
    WHERE request_id = p_request_id AND is_used = FALSE AND invalidated_at IS NULL;

    INSERT INTO public.emergency_pickup_otps (
        request_id, otp_hmac_sha256, otp_salt, expires_at, attempts_used, max_attempts, issued_to_patient_id
    )
    VALUES (p_request_id, v_gen.o_digest, v_gen.o_salt, v_exp, 0, 5, v_req.patient_id);

    -- Plaintext OTP returned ONLY in this transient response; NEVER persisted or written to audit_logs
    RETURN pg_catalog.jsonb_build_object(
        'request_id', p_request_id,
        'otp_code', v_gen.o_otp_code,
        'expires_at', v_exp,
        'max_attempts', 5,
        'validity_minutes', 15
    );
END;
$$;

-- 6. Hardened Store Collection RPC (accepts ONLY 6-digit code; hashes inside DB)
CREATE OR REPLACE FUNCTION public.complete_emf_otp_collection_v2(
    p_request_id         UUID,
    p_store_id           UUID,
    p_submitted_otp_code TEXT,
    p_collector_type     TEXT,
    p_collector_name     TEXT,
    p_notes              TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor          UUID := auth.uid();
    v_role           public.user_role;
    v_is_operator    BOOLEAN;
    v_now            TIMESTAMPTZ := pg_catalog.now();
    v_req            public.emergency_requests;
    v_otp            public.emergency_pickup_otps;
    v_inv            public.partner_store_inventory;
    v_code           TEXT := pg_catalog.btrim(COALESCE(p_submitted_otp_code, ''));
    v_col_type       TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_collector_type, '')));
    v_col_name       TEXT := pg_catalog.btrim(COALESCE(p_collector_name, ''));
    v_computed_hash  TEXT;
    v_new_att        INTEGER;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = p_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_operator;

    IF v_role IS NULL OR (v_role <> 'ADMIN'::public.user_role AND NOT v_is_operator) THEN
        RAISE EXCEPTION 'Permission denied: assigned store operator or ADMIN required.' USING ERRCODE = '42501';
    END IF;

    IF v_code !~ '^\d{6}$' THEN
        RAISE EXCEPTION 'Pickup OTP must be a 6-digit numeric code.' USING ERRCODE = '22023';
    END IF;

    IF v_col_type NOT IN ('PATIENT', 'AUTHORIZED_ATTENDANT') THEN
        RAISE EXCEPTION 'Collector type must be PATIENT or AUTHORIZED_ATTENDANT.' USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_col_name) < 2 OR pg_catalog.char_length(v_col_name) > 120 THEN
        RAISE EXCEPTION 'Collector name must be between 2 and 120 characters.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR v_req.accepted_store_id IS DISTINCT FROM p_store_id THEN
        RAISE EXCEPTION 'Accepted emergency order not found for this store.' USING ERRCODE = 'P0002';
    END IF;

    IF v_req.operational_status = 'COLLECTED' THEN
        RAISE EXCEPTION 'Order has already been collected.' USING ERRCODE = '23505';
    END IF;

    IF v_req.operational_status <> 'READY_FOR_PICKUP' THEN
        RAISE EXCEPTION 'Order must be READY_FOR_PICKUP before collection.' USING ERRCODE = '22023';
    END IF;

    IF v_req.requires_prescription AND v_req.prescription_verified_for_pickup IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Prescription verification is required before external dispensing of prescription-only medicines.'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_otp
    FROM public.emergency_pickup_otps o
    WHERE o.request_id = p_request_id AND o.invalidated_at IS NULL
    ORDER BY o.created_at DESC LIMIT 1 FOR UPDATE;

    IF NOT FOUND OR v_otp.otp_salt IS NULL THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_NOT_FOUND', 'attempts_remaining', 0, 'is_locked', TRUE);
    END IF;

    IF v_otp.is_used THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_ALREADY_USED', 'attempts_remaining', 0, 'is_locked', TRUE);
    END IF;

    IF v_otp.attempts_used >= v_otp.max_attempts THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_LOCKED', 'attempts_remaining', 0, 'is_locked', TRUE);
    END IF;

    IF v_otp.expires_at <= v_now THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_EXPIRED', 'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used), 'is_locked', FALSE);
    END IF;

    v_computed_hash := pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to('emf_otp:v2:' || v_otp.otp_salt || ':' || p_request_id::text || ':' || v_code, 'UTF8')),
        'hex'
    );

    IF v_computed_hash IS DISTINCT FROM v_otp.otp_hmac_sha256 THEN
        v_new_att := v_otp.attempts_used + 1;
        UPDATE public.emergency_pickup_otps SET attempts_used = v_new_att WHERE id = v_otp.id;
        RETURN pg_catalog.jsonb_build_object(
            'verified', FALSE,
            'reason', CASE WHEN v_new_att >= v_otp.max_attempts THEN 'OTP_LOCKED' ELSE 'INVALID_OTP' END,
            'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_new_att),
            'is_locked', (v_new_att >= v_otp.max_attempts)
        );
    END IF;

    UPDATE public.emergency_pickup_otps SET is_used = TRUE, used_at = v_now WHERE id = v_otp.id;

    SELECT * INTO v_inv
    FROM public.partner_store_inventory inv
    WHERE inv.store_id = p_store_id AND inv.item_key = v_req.item_key FOR UPDATE;

    IF FOUND AND v_inv.reserved_quantity >= v_req.quantity_needed THEN
        UPDATE public.partner_store_inventory
        SET reserved_quantity = reserved_quantity - v_req.quantity_needed, updated_at = v_now
        WHERE id = v_inv.id;
    END IF;

    UPDATE public.emergency_requests
    SET status             = 'FULFILLED'::public.emergency_request_status,
        quantity_fulfilled = quantity_needed,
        operational_status = 'COLLECTED',
        stock_reserved     = FALSE,
        collected_at       = v_now,
        collected_by_type  = v_col_type,
        collected_by_name  = v_col_name,
        updated_at         = v_now
    WHERE id = p_request_id;

    IF v_req.linked_prescription_id IS NOT NULL AND v_req.linked_prescription_item_id IS NOT NULL THEN
        INSERT INTO public.prescription_external_fulfillments (
            prescription_id, prescription_item_id, emergency_request_id,
            partner_store_id, quantity_fulfilled, collected_at
        )
        VALUES (
            v_req.linked_prescription_id, v_req.linked_prescription_item_id,
            p_request_id, p_store_id, v_req.quantity_needed, v_now
        )
        ON CONFLICT (emergency_request_id) DO NOTHING;
    END IF;

    INSERT INTO public.emergency_request_events (request_id, event_type, quantity, notes, performed_by)
    VALUES (
        p_request_id, 'RECEIVED', v_req.quantity_needed,
        'Collected externally by ' || v_col_type || ' (' || v_col_name || '). Salted DB OTP verified.',
        v_actor
    );

    RETURN pg_catalog.jsonb_build_object(
        'verified', TRUE,
        'reason', 'COLLECTED',
        'collected_at', v_now,
        'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
        'is_locked', FALSE
    );
END;
$$;

-- 7. Explicit least-privilege grants for v2 OTP RPCs
REVOKE ALL ON FUNCTION public._generate_salted_emf_otp(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_emf_store_packing_v2(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.issue_patient_emf_pickup_otp(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_emf_otp_collection_v2(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_emf_store_packing_v2(UUID, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_patient_emf_pickup_otp(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_emf_otp_collection_v2(UUID, UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
