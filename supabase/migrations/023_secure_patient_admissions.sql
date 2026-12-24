-- =============================================================================
-- Migration 023: Secure Patient Admission, Transfer and Discharge
-- MED ASSIST — Stage 5: Patient Admission & Discharge
-- Coordinate migration number (023) with teammates before applying in Supabase.
--
-- Compliance with Migration 022 Stage 5 Contract:
-- 1. All mutations execute via SECURITY DEFINER RPCs with SET search_path = ''
--    and explicit active-profile role verification; direct table/column writes
--    on public.admissions remain revoked.
-- 2. Strict lock acquisition order across all operations:
--      admission-patient advisory lock
--        -> public.wards (FOR SHARE; ascending UUID order for transfers)
--        -> public.beds (FOR UPDATE; ascending UUID order for transfers)
--        -> public.admissions (FOR UPDATE / UPDATE / INSERT)
-- 3. Only AVAILABLE beds in active wards are accepted for admission or transfer
--    (unverified RESERVED, MAINTENANCE, and OCCUPIED beds are rejected).
-- 4. Duplicate active admissions for the same patient are blocked by both
--    idx_admissions_active_patient and per-patient advisory locks.
-- 5. Bed status transitions (OCCUPIED on admission, AVAILABLE on discharge or
--    transfer) are handled exclusively by existing trg_sync_bed_status without
--    duplicate manual bed status updates.
-- 6. All admission lifecycle mutations are recorded in public.audit_logs.
-- =============================================================================

BEGIN;

-- ─── 0. Prevent Duplicate Active Admissions per Patient ───────────────────────
-- Complements existing idx_admissions_active_bed (unique active bed) from 003.

CREATE UNIQUE INDEX IF NOT EXISTS idx_admissions_active_patient
    ON public.admissions (patient_id)
    WHERE status = 'ADMITTED'::public.admission_status;


-- ─── 1. Retrieve Eligible Attending Doctors for Admissions ────────────────────

CREATE OR REPLACE FUNCTION public.get_admission_doctors()
RETURNS TABLE (
    doctor_id uuid,
    doctor_name text,
    department_id uuid,
    department_name text,
    specialization text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN (
            'ADMIN'::public.user_role,
            'RECEPTIONIST'::public.user_role
        )
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.full_name,
        d.id,
        d.name,
        sp.specialization
    FROM public.profiles p
    JOIN public.staff_profiles sp
        ON sp.user_id = p.id
    JOIN public.departments d
        ON d.id = sp.department_id
    WHERE p.role = 'DOCTOR'::public.user_role
    AND p.is_active = true
    AND d.is_active = true
    ORDER BY p.full_name;
END;
$$;


-- ─── 2. Retrieve Role-Scoped Admissions (Least-Privilege Read RPC) ────────────
-- Preserves least-privilege patient privacy:
--   ADMIN / RECEPTIONIST : all admissions
--   DOCTOR               : admissions where doctor_id = auth.uid()
--   NURSE                : active (ADMITTED) admissions in wards belonging to
--                          the nurse's assigned active department only
--   PATIENT              : own admissions linked via patients.user_id = auth.uid()

CREATE OR REPLACE FUNCTION public.get_admissions()
RETURNS TABLE (
    admission_id uuid,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_blood_group text,
    doctor_id uuid,
    doctor_name text,
    ward_id uuid,
    ward_name text,
    ward_type text,
    ward_floor text,
    department_id uuid,
    department_name text,
    bed_id uuid,
    bed_number text,
    bed_type text,
    admitted_at timestamptz,
    discharged_at timestamptz,
    status public.admission_status,
    admission_reason text,
    discharge_summary text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_nurse_department_id uuid;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role,
        'DOCTOR'::public.user_role,
        'NURSE'::public.user_role,
        'PATIENT'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_role = 'NURSE'::public.user_role THEN
        SELECT sp.department_id
        INTO v_nurse_department_id
        FROM public.staff_profiles sp
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE sp.user_id = v_actor
        AND d.is_active = true;

        -- Unassigned nurses see no patient admission records
        IF v_nurse_department_id IS NULL THEN
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        a.id,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.blood_group,
        a.doctor_id,
        dr.full_name,
        w.id,
        w.name,
        w.ward_type,
        w.floor,
        d.id,
        d.name,
        b.id,
        b.bed_number,
        b.bed_type,
        a.admitted_at,
        a.discharged_at,
        a.status,
        a.admission_reason,
        CASE
            WHEN v_role IN (
                'ADMIN'::public.user_role,
                'DOCTOR'::public.user_role,
                'PATIENT'::public.user_role
            ) THEN a.discharge_summary
            ELSE NULL
        END
    FROM public.admissions a
    JOIN public.patients pt
        ON pt.id = a.patient_id
    JOIN public.profiles dr
        ON dr.id = a.doctor_id
    JOIN public.wards w
        ON w.id = a.ward_id
    JOIN public.departments d
        ON d.id = w.department_id
    JOIN public.beds b
        ON b.id = a.bed_id
    WHERE
        v_role IN (
            'ADMIN'::public.user_role,
            'RECEPTIONIST'::public.user_role
        )
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND a.doctor_id = v_actor
        )
        OR (
            v_role = 'NURSE'::public.user_role
            AND a.status = 'ADMITTED'::public.admission_status
            AND w.department_id = v_nurse_department_id
        )
        OR (
            v_role = 'PATIENT'::public.user_role
            AND pt.user_id = v_actor
        )
    ORDER BY
        CASE WHEN a.status = 'ADMITTED'::public.admission_status THEN 0 ELSE 1 END,
        a.admitted_at DESC
    LIMIT 200;
END;
$$;


-- ─── 2b. Role-Scoped Exact Admission Counts (Uncapped by 200-Row List Limit) ──

CREATE OR REPLACE FUNCTION public.get_admission_stats()
RETURNS TABLE (
    active_count bigint,
    discharged_count bigint,
    transferred_count bigint,
    total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_nurse_department_id uuid;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role,
        'DOCTOR'::public.user_role,
        'NURSE'::public.user_role,
        'PATIENT'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_role = 'NURSE'::public.user_role THEN
        SELECT sp.department_id
        INTO v_nurse_department_id
        FROM public.staff_profiles sp
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE sp.user_id = v_actor
        AND d.is_active = true;

        IF v_nurse_department_id IS NULL THEN
            RETURN QUERY
            SELECT 0::bigint, 0::bigint, 0::bigint, 0::bigint;
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        count(*) FILTER (
            WHERE a.status = 'ADMITTED'::public.admission_status
        )::bigint,
        count(*) FILTER (
            WHERE a.status = 'DISCHARGED'::public.admission_status
        )::bigint,
        count(*) FILTER (
            WHERE a.status = 'TRANSFERRED'::public.admission_status
        )::bigint,
        count(*)::bigint
    FROM public.admissions a
    JOIN public.patients pt
        ON pt.id = a.patient_id
    JOIN public.wards w
        ON w.id = a.ward_id
    WHERE
        v_role IN (
            'ADMIN'::public.user_role,
            'RECEPTIONIST'::public.user_role
        )
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND a.doctor_id = v_actor
        )
        OR (
            v_role = 'NURSE'::public.user_role
            AND a.status = 'ADMITTED'::public.admission_status
            AND w.department_id = v_nurse_department_id
        )
        OR (
            v_role = 'PATIENT'::public.user_role
            AND pt.user_id = v_actor
        );
END;
$$;


-- ─── 3. Admit Registered Patient (ADMIN and RECEPTIONIST only) ────────────────

CREATE OR REPLACE FUNCTION public.admit_patient(
    p_patient_id uuid,
    p_doctor_id uuid,
    p_ward_id uuid,
    p_bed_id uuid,
    p_admission_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_reason text := btrim(coalesce(p_admission_reason, ''));
    v_ward public.wards%ROWTYPE;
    v_bed public.beds%ROWTYPE;
    v_new_admission public.admissions%ROWTYPE;
BEGIN
    -- 1. Verify active ADMIN or RECEPTIONIST authorization
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
        AND p.is_active = true
        AND p.role IN (
            'ADMIN'::public.user_role,
            'RECEPTIONIST'::public.user_role
        )
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Validate admission reason
    IF char_length(v_reason) < 3 OR char_length(v_reason) > 1000 THEN
        RAISE EXCEPTION 'Admission reason must be between 3 and 1000 characters';
    END IF;

    -- 3. Verify registered patient exists
    IF p_patient_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.patients pt
        WHERE pt.id = p_patient_id
    ) THEN
        RAISE EXCEPTION 'Patient not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 4. Verify active eligible doctor with active department assignment
    IF p_doctor_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles dr
        JOIN public.staff_profiles sp
            ON sp.user_id = dr.id
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE dr.id = p_doctor_id
        AND dr.role = 'DOCTOR'::public.user_role
        AND dr.is_active = true
        AND d.is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected doctor is unavailable or has no active department';
    END IF;

    -- 5. Lock order step 1: serialize concurrent admissions for the same patient
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'admission-patient:' || p_patient_id::text,
            0
        )
    );

    -- 6. Lock order step 2: lock ward FOR SHARE (wards before beds)
    SELECT w.*
    INTO v_ward
    FROM public.wards w
    WHERE w.id = p_ward_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ward not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_ward.is_active = false THEN
        RAISE EXCEPTION 'Cannot admit patient to an inactive ward';
    END IF;

    -- 7. Lock order step 3: lock target bed FOR UPDATE (beds before admissions)
    SELECT b.*
    INTO v_bed
    FROM public.beds b
    WHERE b.id = p_bed_id
    AND b.ward_id = p_ward_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected bed does not belong to the specified ward'
            USING ERRCODE = 'P0002';
    END IF;

    -- Accept AVAILABLE beds only (RESERVED cannot be verified per-patient in current schema)
    IF v_bed.status <> 'AVAILABLE'::public.bed_status THEN
        RAISE EXCEPTION 'Selected bed is not available for admission';
    END IF;

    -- 8. Prevent duplicate active admission for the same patient
    IF EXISTS (
        SELECT 1
        FROM public.admissions a
        WHERE a.patient_id = p_patient_id
        AND a.status = 'ADMITTED'::public.admission_status
    ) THEN
        RAISE EXCEPTION 'Patient already has an active admission'
            USING ERRCODE = '23505';
    END IF;

    -- 9. Prevent two patients occupying the same bed
    IF EXISTS (
        SELECT 1
        FROM public.admissions a
        WHERE a.bed_id = p_bed_id
        AND a.status = 'ADMITTED'::public.admission_status
    ) THEN
        RAISE EXCEPTION 'Selected bed already has an active admission'
            USING ERRCODE = '23505';
    END IF;

    -- 10. Insert admission; trg_sync_bed_status automatically marks the bed OCCUPIED
    INSERT INTO public.admissions (
        patient_id,
        bed_id,
        ward_id,
        doctor_id,
        status,
        admission_reason,
        created_by
    )
    VALUES (
        p_patient_id,
        p_bed_id,
        p_ward_id,
        p_doctor_id,
        'ADMITTED'::public.admission_status,
        v_reason,
        v_actor
    )
    RETURNING * INTO v_new_admission;

    -- 11. Record audit trail
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'PATIENT_ADMITTED',
        'admissions',
        v_new_admission.id,
        pg_catalog.to_jsonb(v_new_admission)
    );

    RETURN v_new_admission.id;
END;
$$;


-- ─── 4. Transfer Admitted Patient (ADMIN, RECEPTIONIST, or assigned DOCTOR) ───

CREATE OR REPLACE FUNCTION public.transfer_patient(
    p_admission_id uuid,
    p_target_ward_id uuid,
    p_target_bed_id uuid,
    p_transfer_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_reason text := nullif(btrim(coalesce(p_transfer_reason, '')), '');
    v_pre_patient_id uuid;
    v_pre_ward_id uuid;
    v_pre_bed_id uuid;
    v_first_ward_id uuid;
    v_second_ward_id uuid;
    v_first_bed_id uuid;
    v_second_bed_id uuid;
    v_dst_ward public.wards%ROWTYPE;
    v_dst_bed public.beds%ROWTYPE;
    v_old_admission public.admissions%ROWTYPE;
    v_closed_admission public.admissions%ROWTYPE;
    v_new_admission public.admissions%ROWTYPE;
    v_transfer_ts timestamptz;
BEGIN
    -- 1. Verify active role
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role,
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_reason IS NOT NULL AND char_length(v_reason) > 1000 THEN
        RAISE EXCEPTION 'Transfer reason cannot exceed 1000 characters';
    END IF;

    IF p_target_ward_id IS NULL OR p_target_bed_id IS NULL THEN
        RAISE EXCEPTION 'Destination ward and bed are required';
    END IF;

    -- 2. Unlocked pre-lookup to determine lock targets in deterministic order
    SELECT a.patient_id, a.ward_id, a.bed_id
    INTO v_pre_patient_id, v_pre_ward_id, v_pre_bed_id
    FROM public.admissions a
    WHERE a.id = p_admission_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_target_bed_id = v_pre_bed_id THEN
        RAISE EXCEPTION 'Patient is already allocated to the selected bed';
    END IF;

    -- 3. Lock order step 1: serialize patient admission/transfer lifecycle
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'admission-patient:' || v_pre_patient_id::text,
            0
        )
    );

    -- 4. Lock order step 2: lock wards FOR SHARE in ascending UUID order
    IF v_pre_ward_id = p_target_ward_id THEN
        SELECT w.*
        INTO v_dst_ward
        FROM public.wards w
        WHERE w.id = p_target_ward_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Destination ward not found'
                USING ERRCODE = 'P0002';
        END IF;
    ELSE
        IF v_pre_ward_id::text < p_target_ward_id::text THEN
            v_first_ward_id := v_pre_ward_id;
            v_second_ward_id := p_target_ward_id;
        ELSE
            v_first_ward_id := p_target_ward_id;
            v_second_ward_id := v_pre_ward_id;
        END IF;

        PERFORM 1
        FROM public.wards w
        WHERE w.id = v_first_ward_id
        FOR SHARE;

        PERFORM 1
        FROM public.wards w
        WHERE w.id = v_second_ward_id
        FOR SHARE;

        SELECT w.*
        INTO v_dst_ward
        FROM public.wards w
        WHERE w.id = p_target_ward_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Destination ward not found'
                USING ERRCODE = 'P0002';
        END IF;
    END IF;

    IF v_dst_ward.is_active = false THEN
        RAISE EXCEPTION 'Cannot transfer patient to an inactive ward';
    END IF;

    -- 5. Lock order step 3: lock beds FOR UPDATE in ascending UUID order
    IF v_pre_bed_id::text < p_target_bed_id::text THEN
        v_first_bed_id := v_pre_bed_id;
        v_second_bed_id := p_target_bed_id;
    ELSE
        v_first_bed_id := p_target_bed_id;
        v_second_bed_id := v_pre_bed_id;
    END IF;

    PERFORM 1
    FROM public.beds b
    WHERE b.id = v_first_bed_id
    FOR UPDATE;

    PERFORM 1
    FROM public.beds b
    WHERE b.id = v_second_bed_id
    FOR UPDATE;

    SELECT b.*
    INTO v_dst_bed
    FROM public.beds b
    WHERE b.id = p_target_bed_id
    AND b.ward_id = p_target_ward_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Destination bed does not belong to the selected ward'
            USING ERRCODE = 'P0002';
    END IF;

    -- Accept AVAILABLE beds only
    IF v_dst_bed.status <> 'AVAILABLE'::public.bed_status THEN
        RAISE EXCEPTION 'Destination bed is not available for transfer';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.admissions a
        WHERE a.bed_id = p_target_bed_id
        AND a.status = 'ADMITTED'::public.admission_status
    ) THEN
        RAISE EXCEPTION 'Destination bed already has an active admission'
            USING ERRCODE = '23505';
    END IF;

    -- 6. Lock order step 4: lock source admission FOR UPDATE and re-verify state
    SELECT a.*
    INTO v_old_admission
    FROM public.admissions a
    WHERE a.id = p_admission_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_role = 'DOCTOR'::public.user_role
       AND v_old_admission.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_old_admission.status <> 'ADMITTED'::public.admission_status THEN
        RAISE EXCEPTION 'Only active admissions can be transferred';
    END IF;

    IF v_old_admission.ward_id <> v_pre_ward_id
       OR v_old_admission.bed_id <> v_pre_bed_id THEN
        RAISE EXCEPTION 'Admission changed concurrently. Please refresh and retry.';
    END IF;

    -- Ensure discharged_at strictly satisfies chk_discharge_after_admit
    v_transfer_ts := greatest(
        pg_catalog.clock_timestamp(),
        v_old_admission.admitted_at + interval '1 millisecond'
    );

    -- 7. Close original admission as TRANSFERRED; trg_sync_bed_status releases old bed
    UPDATE public.admissions
    SET
        status = 'TRANSFERRED'::public.admission_status,
        discharged_at = v_transfer_ts,
        discharge_summary = coalesce(
            v_reason,
            'Transferred to ' || v_dst_ward.name || ' (Bed ' || v_dst_bed.bed_number || ')'
        )
    WHERE id = p_admission_id
    RETURNING * INTO v_closed_admission;

    -- 8. Create destination admission; trg_sync_bed_status marks destination bed OCCUPIED
    INSERT INTO public.admissions (
        patient_id,
        bed_id,
        ward_id,
        doctor_id,
        admitted_at,
        status,
        admission_reason,
        created_by
    )
    VALUES (
        v_old_admission.patient_id,
        p_target_bed_id,
        p_target_ward_id,
        v_old_admission.doctor_id,
        v_transfer_ts,
        'ADMITTED'::public.admission_status,
        coalesce(v_reason, v_old_admission.admission_reason),
        v_actor
    )
    RETURNING * INTO v_new_admission;

    -- 9. Record audit trail for transfer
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
        'PATIENT_TRANSFERRED',
        'admissions',
        v_new_admission.id,
        pg_catalog.to_jsonb(v_closed_admission),
        pg_catalog.to_jsonb(v_new_admission)
    );

    RETURN v_new_admission.id;
END;
$$;


-- ─── 5. Discharge Admitted Patient (ADMIN or assigned DOCTOR only) ────────────
-- Receptionists and nurses cannot independently issue clinical discharge.

CREATE OR REPLACE FUNCTION public.discharge_patient(
    p_admission_id uuid,
    p_discharge_summary text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_summary text := btrim(coalesce(p_discharge_summary, ''));
    v_pre_patient_id uuid;
    v_pre_ward_id uuid;
    v_pre_bed_id uuid;
    v_old_admission public.admissions%ROWTYPE;
    v_new_admission public.admissions%ROWTYPE;
    v_discharge_ts timestamptz;
BEGIN
    -- 1. Verify active ADMIN or DOCTOR role
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Validate clinical discharge summary
    IF char_length(v_summary) < 5 OR char_length(v_summary) > 2000 THEN
        RAISE EXCEPTION 'Discharge summary must be between 5 and 2000 characters';
    END IF;

    -- 3. Unlocked pre-lookup to enforce strict lock ordering
    SELECT a.patient_id, a.ward_id, a.bed_id
    INTO v_pre_patient_id, v_pre_ward_id, v_pre_bed_id
    FROM public.admissions a
    WHERE a.id = p_admission_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 4. Lock order step 1: patient advisory lock
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'admission-patient:' || v_pre_patient_id::text,
            0
        )
    );

    -- 5. Lock order step 2: lock ward FOR SHARE
    PERFORM 1
    FROM public.wards w
    WHERE w.id = v_pre_ward_id
    FOR SHARE;

    -- 6. Lock order step 3: lock bed FOR UPDATE
    PERFORM 1
    FROM public.beds b
    WHERE b.id = v_pre_bed_id
    FOR UPDATE;

    -- 7. Lock order step 4: lock admission FOR UPDATE and validate authorization & status
    SELECT a.*
    INTO v_old_admission
    FROM public.admissions a
    WHERE a.id = p_admission_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Assigned doctor check (doctors can only discharge their own admitted patients)
    IF v_role = 'DOCTOR'::public.user_role
       AND v_old_admission.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- Reject repeated discharge or already-transferred admission
    IF v_old_admission.status <> 'ADMITTED'::public.admission_status THEN
        RAISE EXCEPTION 'Admission has already been discharged or transferred';
    END IF;

    -- Ensure discharged_at strictly satisfies chk_discharge_after_admit
    v_discharge_ts := greatest(
        pg_catalog.clock_timestamp(),
        v_old_admission.admitted_at + interval '1 millisecond'
    );

    -- 8. Update admission to DISCHARGED; trg_sync_bed_status releases bed to AVAILABLE
    UPDATE public.admissions
    SET
        status = 'DISCHARGED'::public.admission_status,
        discharged_at = v_discharge_ts,
        discharge_summary = v_summary
    WHERE id = p_admission_id
    RETURNING * INTO v_new_admission;

    -- 9. Record audit trail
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
        'PATIENT_DISCHARGED',
        'admissions',
        p_admission_id,
        pg_catalog.to_jsonb(v_old_admission),
        pg_catalog.to_jsonb(v_new_admission)
    );

    RETURN p_admission_id;
END;
$$;


-- ─── 6. Harden Direct Table Read Access & RLS on public.admissions ────────────
-- Replace the overly broad "admissions: clinical read" policy from migration 010
-- so direct table reads cannot bypass role-scoped get_admissions() isolation.
-- Revoke table-wide SELECT and grant column-level SELECT excluding clinical
-- discharge_summary so receptionists (and nurses) cannot read clinical
-- discharge summaries via direct PostgREST queries. Clinical discharge_summary
-- is served exclusively via get_admissions() to ADMIN, assigned DOCTOR, and
-- the owning linked PATIENT.

REVOKE SELECT ON TABLE public.admissions
FROM PUBLIC, anon, authenticated;

GRANT SELECT (
    id,
    patient_id,
    bed_id,
    ward_id,
    doctor_id,
    admitted_at,
    discharged_at,
    status,
    admission_reason,
    created_by,
    created_at,
    updated_at
) ON TABLE public.admissions
TO authenticated;

DROP POLICY IF EXISTS "admissions: clinical read" ON public.admissions;
DROP POLICY IF EXISTS "admissions: patient own read" ON public.admissions;
DROP POLICY IF EXISTS "admissions: admin read" ON public.admissions;
DROP POLICY IF EXISTS "admissions: receptionist read" ON public.admissions;
DROP POLICY IF EXISTS "admissions: doctor own read" ON public.admissions;
DROP POLICY IF EXISTS "admissions: nurse department active read" ON public.admissions;

CREATE POLICY "admissions: admin read"
ON public.admissions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
);

CREATE POLICY "admissions: receptionist read"
ON public.admissions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'RECEPTIONIST'::public.user_role
);

CREATE POLICY "admissions: doctor own read"
ON public.admissions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND doctor_id = (SELECT auth.uid())
);

CREATE POLICY "admissions: nurse department active read"
ON public.admissions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'NURSE'::public.user_role
    AND status = 'ADMITTED'::public.admission_status
    AND EXISTS (
        SELECT 1
        FROM public.wards w
        JOIN public.staff_profiles sp
            ON sp.department_id = w.department_id
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE w.id = public.admissions.ward_id
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "admissions: patient own read"
ON public.admissions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.patients pt
        WHERE pt.id = public.admissions.patient_id
        AND pt.user_id = (SELECT auth.uid())
    )
);


-- ─── 7. Restrict & Grant RPC Execution ────────────────────────────────────────

REVOKE ALL ON FUNCTION public.get_admission_doctors()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_admissions()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_admission_stats()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admit_patient(uuid, uuid, uuid, uuid, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.transfer_patient(uuid, uuid, uuid, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.discharge_patient(uuid, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_admission_doctors()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_admissions()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_admission_stats()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.admit_patient(uuid, uuid, uuid, uuid, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.transfer_patient(uuid, uuid, uuid, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.discharge_patient(uuid, text)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
