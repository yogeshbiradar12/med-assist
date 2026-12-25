-- =============================================================================
-- Migration 028: Secure Patient Portal Summary & Authorized Account Linking
-- MED ASSIST — Stage 10: Patient Portal Integration
-- Coordinate migration number (028) with teammates (Tauz) before applying.
--
-- Security, Authorization & Privacy Guarantees:
-- 1. Patient account linking is restricted to active authenticated ADMIN and
--    RECEPTIONIST staff via public.link_patient_account().
-- 2. Never auto-links by name, phone, email, or MRN; requires explicit staff
--    identity-verification confirmation (p_identity_verified = true) and exact
--    verified email lookup via public.lookup_eligible_patient_account().
-- 3. Target account MUST have a verified email (auth.users.email_confirmed_at
--    IS NOT NULL), an active profile (is_active = true), role = 'PATIENT',
--    NO row in public.staff_profiles, and NO existing link in public.patients.
-- 4. Lock ordering (auth.users FOR SHARE -> public.profiles FOR UPDATE ->
--    public.patients FOR UPDATE) matches migration 015 redeem_staff_invitation()
--    to prevent deadlocks and race conditions between staff onboarding and
--    patient account linking.
-- 5. Prevents duplicate linking (locked check + existing UNIQUE constraint on
--    patients.user_id) and prevents silent/unauthorized reassignment (rejects
--    linking if patients.user_id is already populated). Unlinking is restricted
--    strictly to ADMIN via public.unlink_patient_account() with a mandatory
--    audit reason.
-- 6. Preserves existing audit_patients trigger (migration 009/016) AND records
--    domain-level PATIENT_ACCOUNT_LINKED / PATIENT_ACCOUNT_UNLINKED events in
--    public.audit_logs.
-- 7. public.get_patient_portal_summary() derives patient identity strictly from
--    auth.uid() (patients.user_id = auth.uid()), enforces active account checks,
--    and returns exact uncapped portal counts matching migrations 020-027
--    (COMPLETED encounters, COMPLETED prescriptions, COMPLETED+finalized labs).
-- 8. Preserves direct write revocations on public.patients so patients can
--    never modify their medical record or claim arbitrary records.
-- =============================================================================

BEGIN;


-- ─── 1. Staff-Only: Inspect Linked Portal Account for a Patient Record ────────

CREATE OR REPLACE FUNCTION public.get_patient_account_link_info(
    p_patient_id uuid
)
RETURNS TABLE (
    patient_id uuid,
    patient_mrn text,
    is_linked boolean,
    linked_user_id uuid,
    account_full_name text,
    account_email text,
    account_is_active boolean,
    email_verified_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Patient account link access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_patient_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        pt.id,
        pt.mrn,
        (pt.user_id IS NOT NULL) AS is_linked,
        pt.user_id,
        prof.full_name,
        au.email::text,
        prof.is_active,
        au.email_confirmed_at
    FROM public.patients pt
    LEFT JOIN public.profiles prof
        ON prof.id = pt.user_id
    LEFT JOIN auth.users au
        ON au.id = pt.user_id
    WHERE pt.id = p_patient_id
    LIMIT 1;
END;
$$;


-- ─── 2. Staff-Only: Exact-Email Eligibility Lookup Before Linking ─────────────
-- Never enumerates user accounts. Looks up only an exact normalized email match
-- so authorized staff can verify identity and eligibility before confirming.

CREATE OR REPLACE FUNCTION public.lookup_eligible_patient_account(
    p_email text
)
RETURNS TABLE (
    user_id uuid,
    full_name text,
    email text,
    role public.user_role,
    is_active boolean,
    is_email_verified boolean,
    email_verified_at timestamptz,
    is_staff_account boolean,
    already_linked_patient_id uuid,
    already_linked_patient_mrn text,
    is_eligible boolean,
    ineligibility_reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_actor_role public.user_role;
    v_email text := lower(btrim(coalesce(p_email, '')));
    v_user_id uuid;
    v_user_email text;
    v_email_confirmed_at timestamptz;
    v_profile public.profiles%ROWTYPE;
    v_has_staff_profile boolean := false;
    v_linked_patient_id uuid;
    v_linked_patient_mrn text;
    v_reason text := NULL;
BEGIN
    SELECT p.role
    INTO v_actor_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_actor_role IS NULL OR v_actor_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Patient account lookup access denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_email = ''
       OR char_length(v_email) > 254
       OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
        RAISE EXCEPTION 'Enter a valid email address';
    END IF;

    SELECT
        au.id,
        lower(btrim(au.email))::text,
        au.email_confirmed_at
    INTO
        v_user_id,
        v_user_email,
        v_email_confirmed_at
    FROM auth.users au
    WHERE lower(btrim(au.email)) = v_email
    LIMIT 1;

    IF v_user_id IS NULL THEN
        RETURN;
    END IF;

    SELECT *
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_user_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.staff_profiles sp
        WHERE sp.user_id = v_user_id
    )
    INTO v_has_staff_profile;

    SELECT pt.id, pt.mrn
    INTO v_linked_patient_id, v_linked_patient_mrn
    FROM public.patients pt
    WHERE pt.user_id = v_user_id
    LIMIT 1;

    IF v_profile.role <> 'PATIENT'::public.user_role OR v_has_staff_profile THEN
        v_reason := 'Staff accounts cannot be linked to patient medical records.';
    ELSIF NOT v_profile.is_active THEN
        v_reason := 'This user account is inactive and cannot be linked.';
    ELSIF v_email_confirmed_at IS NULL THEN
        v_reason := 'This account email has not been verified yet. Ask the patient to verify their email first.';
    ELSIF v_linked_patient_id IS NOT NULL THEN
        v_reason := 'This account is already linked to patient record ' || v_linked_patient_mrn || '.';
    END IF;

    RETURN QUERY
    SELECT
        v_user_id,
        v_profile.full_name,
        v_user_email,
        v_profile.role,
        v_profile.is_active,
        (v_email_confirmed_at IS NOT NULL),
        v_email_confirmed_at,
        (v_profile.role <> 'PATIENT'::public.user_role OR v_has_staff_profile),
        v_linked_patient_id,
        v_linked_patient_mrn,
        (v_reason IS NULL),
        v_reason;
END;
$$;


-- ─── 3. Staff-Only: Link Verified PATIENT Account to Existing Patient Record ──

CREATE OR REPLACE FUNCTION public.link_patient_account(
    p_patient_id uuid,
    p_account_email text,
    p_identity_verified boolean DEFAULT false
)
RETURNS TABLE (
    patient_id uuid,
    patient_mrn text,
    linked_user_id uuid,
    linked_email text,
    linked_full_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_actor_role public.user_role;
    v_email text := lower(btrim(coalesce(p_account_email, '')));
    v_target_user_id uuid;
    v_target_email text;
    v_email_confirmed_at timestamptz;
    v_target_profile public.profiles%ROWTYPE;
    v_patient public.patients%ROWTYPE;
    v_existing_mrn text;
BEGIN
    -- 1. Verify active authorized staff (ADMIN or RECEPTIONIST)
    SELECT p.role
    INTO v_actor_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true
    FOR SHARE;

    IF v_actor_role IS NULL OR v_actor_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Patient account linking access denied'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Validate required parameters and explicit identity verification
    IF p_patient_id IS NULL THEN
        RAISE EXCEPTION 'Invalid patient record';
    END IF;

    IF p_identity_verified IS NOT TRUE THEN
        RAISE EXCEPTION 'In-person identity verification must be confirmed before linking an account';
    END IF;

    IF v_email = ''
       OR char_length(v_email) > 254
       OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
        RAISE EXCEPTION 'Enter a valid account email address';
    END IF;

    -- 3. Look up auth.users by exact email (lock order: auth.users FOR SHARE)
    SELECT
        au.id,
        lower(btrim(au.email))::text,
        au.email_confirmed_at
    INTO
        v_target_user_id,
        v_target_email,
        v_email_confirmed_at
    FROM auth.users au
    WHERE lower(btrim(au.email)) = v_email
    FOR SHARE;

    IF v_target_user_id IS NULL THEN
        RAISE EXCEPTION 'No registered portal account found for this email address'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_email_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Account email is not verified. Patient must verify their email before linking.';
    END IF;

    -- 4. Lock target profile FOR UPDATE (prevents concurrent staff onboarding
    --    or concurrent linking of the same account)
    SELECT *
    INTO v_target_profile
    FROM public.profiles p
    WHERE p.id = v_target_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_target_profile.role <> 'PATIENT'::public.user_role
       OR EXISTS (
           SELECT 1
           FROM public.staff_profiles sp
           WHERE sp.user_id = v_target_user_id
       ) THEN
        RAISE EXCEPTION 'Staff accounts cannot be linked to patient medical records'
            USING ERRCODE = '42501';
    END IF;

    IF NOT v_target_profile.is_active THEN
        RAISE EXCEPTION 'Inactive accounts cannot be linked to patient records';
    END IF;

    -- 5. Lock target patient record FOR UPDATE (lock order: profiles -> patients)
    SELECT *
    INTO v_patient
    FROM public.patients pt
    WHERE pt.id = p_patient_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient record not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Prevent unauthorized or accidental reassignment
    IF v_patient.user_id IS NOT NULL THEN
        IF v_patient.user_id = v_target_user_id THEN
            RAISE EXCEPTION 'This portal account is already linked to this patient record';
        END IF;
        RAISE EXCEPTION 'This patient record is already linked to another portal account. Account reassignment is restricted.';
    END IF;

    -- Prevent duplicate linking of the same portal user to multiple patients
    SELECT pt.mrn
    INTO v_existing_mrn
    FROM public.patients pt
    WHERE pt.user_id = v_target_user_id
    LIMIT 1;

    IF v_existing_mrn IS NOT NULL THEN
        RAISE EXCEPTION 'This portal account is already linked to patient record %', v_existing_mrn
            USING ERRCODE = '23505';
    END IF;

    -- 6. Perform link (existing audit_patients trigger also records row diff)
    UPDATE public.patients pt
    SET user_id = v_target_user_id
    WHERE pt.id = p_patient_id;

    -- 7. Record explicit domain-level audit event
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data
    )
    VALUES (
        v_actor,
        'PATIENT_ACCOUNT_LINKED',
        'patients',
        p_patient_id,
        jsonb_build_object(
            'user_id', NULL,
            'mrn', v_patient.mrn
        ),
        jsonb_build_object(
            'user_id', v_target_user_id,
            'mrn', v_patient.mrn,
            'linked_by_role', v_actor_role,
            'identity_verified', true,
            'email_verified_at', v_email_confirmed_at
        )
    );

    RETURN QUERY
    SELECT
        v_patient.id,
        v_patient.mrn,
        v_target_user_id,
        v_target_email,
        v_target_profile.full_name;
END;
$$;


-- ─── 4. Admin-Only: Unlink Patient Portal Account (Audited) ──────────────────
-- Receptionists cannot unlink or reassign patient accounts. Only an active
-- administrator may unlink a mislinked record with a mandatory audit reason.

CREATE OR REPLACE FUNCTION public.unlink_patient_account(
    p_patient_id uuid,
    p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_reason text := btrim(coalesce(p_reason, ''));
    v_patient public.patients%ROWTYPE;
BEGIN
    PERFORM 1
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.role = 'ADMIN'::public.user_role
      AND p.is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Administrator access required to unlink a patient account'
            USING ERRCODE = '42501';
    END IF;

    IF p_patient_id IS NULL THEN
        RAISE EXCEPTION 'Invalid patient record';
    END IF;

    IF char_length(v_reason) < 5 OR char_length(v_reason) > 300 THEN
        RAISE EXCEPTION 'Provide an unlink reason between 5 and 300 characters';
    END IF;

    SELECT *
    INTO v_patient
    FROM public.patients pt
    WHERE pt.id = p_patient_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient record not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_patient.user_id IS NULL THEN
        RAISE EXCEPTION 'This patient record is not currently linked to any portal account';
    END IF;

    UPDATE public.patients pt
    SET user_id = NULL
    WHERE pt.id = p_patient_id;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data
    )
    VALUES (
        v_actor,
        'PATIENT_ACCOUNT_UNLINKED',
        'patients',
        p_patient_id,
        jsonb_build_object(
            'user_id', v_patient.user_id,
            'mrn', v_patient.mrn
        ),
        jsonb_build_object(
            'user_id', NULL,
            'mrn', v_patient.mrn,
            'reason', v_reason
        )
    );

    RETURN true;
END;
$$;


-- ─── 5. Patient Portal: Own Profile & Uncapped Dashboard Summary ──────────────
-- Strictly derives patient identity from auth.uid() (patients.user_id = auth.uid()).
-- Returns 0 rows when the authenticated user has no linked patient record.
-- Enforces identical release rules to migrations 020-027.

CREATE OR REPLACE FUNCTION public.get_patient_portal_summary()
RETURNS TABLE (
    patient_id uuid,
    mrn text,
    full_name text,
    date_of_birth date,
    gender public.gender,
    blood_group text,
    phone text,
    email text,
    address text,
    emergency_contact_name text,
    emergency_contact_phone text,
    allergies text,
    created_at timestamptz,
    updated_at timestamptz,
    upcoming_appointments_count bigint,
    total_appointments_count bigint,
    active_admissions_count bigint,
    total_admissions_count bigint,
    completed_encounters_count bigint,
    prescriptions_count bigint,
    finalized_lab_reports_count bigint,
    unread_notifications_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_now timestamptz := pg_catalog.now();
    v_patient public.patients%ROWTYPE;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'PATIENT'::public.user_role,
        'ADMIN'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Patient portal access denied'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_patient
    FROM public.patients pt
    WHERE pt.user_id = v_actor
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        v_patient.id,
        v_patient.mrn,
        v_patient.full_name,
        v_patient.date_of_birth,
        v_patient.gender,
        v_patient.blood_group,
        v_patient.phone,
        v_patient.email,
        v_patient.address,
        v_patient.emergency_contact_name,
        v_patient.emergency_contact_phone,
        v_patient.allergies,
        v_patient.created_at,
        v_patient.updated_at,
        (
            SELECT count(*)
            FROM public.appointments a
            WHERE a.patient_id = v_patient.id
              AND a.status IN (
                  'SCHEDULED'::public.appointment_status,
                  'CONFIRMED'::public.appointment_status,
                  'IN_PROGRESS'::public.appointment_status
              )
              AND (
                  a.status = 'IN_PROGRESS'::public.appointment_status
                  OR a.scheduled_at >= v_now
              )
        )::bigint,
        (
            SELECT count(*)
            FROM public.appointments a
            WHERE a.patient_id = v_patient.id
        )::bigint,
        (
            SELECT count(*)
            FROM public.admissions adm
            WHERE adm.patient_id = v_patient.id
              AND adm.status = 'ADMITTED'::public.admission_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.admissions adm
            WHERE adm.patient_id = v_patient.id
        )::bigint,
        (
            SELECT count(*)
            FROM public.encounters e
            WHERE e.patient_id = v_patient.id
              AND e.status = 'COMPLETED'::public.encounter_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.prescriptions rx
            JOIN public.encounters e
                ON e.id = rx.encounter_id
                AND e.patient_id = rx.patient_id
            WHERE rx.patient_id = v_patient.id
              AND e.status = 'COMPLETED'::public.encounter_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lo.patient_id = v_patient.id
              AND lo.status = 'COMPLETED'::public.lab_order_status
              AND e.status = 'COMPLETED'::public.encounter_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.notifications n
            WHERE n.user_id = v_actor
              AND n.is_read = false
        )::bigint;
END;
$$;


-- ─── 6. Restrict Execution & Preserve Direct Write Protections ────────────────

REVOKE ALL ON FUNCTION public.get_patient_account_link_info(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_patient_account_link_info(uuid)
    TO authenticated;

REVOKE ALL ON FUNCTION public.lookup_eligible_patient_account(text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_eligible_patient_account(text)
    TO authenticated;

REVOKE ALL ON FUNCTION public.link_patient_account(uuid, text, boolean)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_patient_account(uuid, text, boolean)
    TO authenticated;

REVOKE ALL ON FUNCTION public.unlink_patient_account(uuid, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unlink_patient_account(uuid, text)
    TO authenticated;

REVOKE ALL ON FUNCTION public.get_patient_portal_summary()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_patient_portal_summary()
    TO authenticated;

-- Preserve direct write revocations on public.patients
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON public.patients
    FROM PUBLIC, anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
