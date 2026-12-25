-- =============================================================================
-- Migration 026: Secure Doctor Prescription Generation
-- MED ASSIST — Stage 8: Doctor Prescription Generation
-- Coordinate migration number (026) with teammates (Tauz) before applying.
--
-- Security, Atomicity & Pharmacy Integration Guarantees:
-- 1. Only active authenticated DOCTOR profiles can issue prescriptions via
--    public.create_prescription(). Administrator accounts have read-only
--    oversight and cannot issue clinical prescriptions.
-- 2. Prescriptions can only be issued for the doctor's own OPEN clinical
--    encounter (and, for IPD encounters, only while the linked admission is
--    currently ADMITTED). Both patient_id and doctor_id are derived server-side
--    from the verified encounter and auth.uid().
-- 3. Strict lock ordering preserves migrations 022-025 without deadlock:
--      prescription-encounter advisory lock -> public.wards (FOR SHARE) ->
--      public.admissions (FOR SHARE) -> public.encounters (FOR SHARE) ->
--      public.medicines (FOR SHARE)
-- 4. Atomic transaction creates public.prescriptions (status = 'PENDING') and
--    all public.prescription_items rows together; any invalid/inactive medicine
--    or item validation error rolls back the entire transaction.
-- 5. Accidental rapid duplicate submissions (identical structured JSONB items
--    and notes on the same encounter by the same doctor within 2 minutes,
--    regardless of whether the original prescription has already changed
--    status) and duplicate medicines within the same prescription are rejected.
-- 6. Pharmacy Integration Contract (Tauz):
--      - Initial status is always 'PENDING' (dispensed_at/dispensed_by NULL).
--      - Zero inventory deduction, stock reservation, or billing side effects.
--      - Pharmacists read issued prescriptions and prescription_items via the
--        authorized RPCs or RLS backed by public.is_valid_prescription_encounter()
--        WITHOUT granting pharmacists direct read access to public.encounters.
--      - Direct table/column INSERT, UPDATE, DELETE, and TRUNCATE privileges on
--        BOTH public.prescriptions and public.prescription_items are revoked, and
--        the migration 010 "prescriptions: pharmacist update" policy is dropped
--        so direct client updates cannot bypass Tauz's atomic dispensing RPC or
--        inventory deduction.
--      - BEFORE UPDATE trigger trg_prescriptions_protect_clinical_fields prevents
--        mutating patient_id, doctor_id, encounter_id, notes, created_at, or
--        finalized prescription statuses even from future SECURITY DEFINER RPCs,
--        while allowing Tauz's atomic dispensing RPC to transition PENDING ->
--        DISPENSED/CANCELLED with dispensed_at and dispensed_by.
--      - Active doctors retain verified read-only SELECT access to active rows
--        in public.medicines (granted in migration 014 + 010 RLS).
-- 7. Every read RPC and RLS policy verifies record.patient_id = encounter.patient_id
--    (and admission.patient_id = encounter.patient_id for IPD joins).
-- 8. Existing audit_prescriptions trigger (migration 009) logs the prescription
--    row automatically; create_prescription records a companion
--    PRESCRIPTION_ITEMS_ISSUED snapshot in public.audit_logs without duplicates.
-- =============================================================================

BEGIN;

-- ─── 0. Supporting Indexes ────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_prescriptions_doctor_created
    ON public.prescriptions (doctor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prescriptions_encounter_created
    ON public.prescriptions (encounter_id, created_at DESC);


-- ─── 1. Exact Role-Scoped Doctor Prescription Statistics (Uncapped) ───────────

CREATE OR REPLACE FUNCTION public.get_doctor_prescription_stats()
RETURNS TABLE (
    total_prescriptions bigint,
    pending_prescriptions bigint,
    dispensed_prescriptions bigint,
    cancelled_prescriptions bigint,
    prescriptions_today bigint,
    open_encounters_available bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_today_ist date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        (
            SELECT count(*)
            FROM public.prescriptions rx
            JOIN public.encounters e
                ON e.id = rx.encounter_id
                AND e.patient_id = rx.patient_id
            WHERE v_role = 'ADMIN'::public.user_role
               OR (rx.doctor_id = v_actor AND e.doctor_id = v_actor)
        )::bigint,
        (
            SELECT count(*)
            FROM public.prescriptions rx
            JOIN public.encounters e
                ON e.id = rx.encounter_id
                AND e.patient_id = rx.patient_id
            WHERE rx.status = 'PENDING'::public.prescription_status
            AND (
                v_role = 'ADMIN'::public.user_role
                OR (rx.doctor_id = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.prescriptions rx
            JOIN public.encounters e
                ON e.id = rx.encounter_id
                AND e.patient_id = rx.patient_id
            WHERE rx.status = 'DISPENSED'::public.prescription_status
            AND (
                v_role = 'ADMIN'::public.user_role
                OR (rx.doctor_id = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.prescriptions rx
            JOIN public.encounters e
                ON e.id = rx.encounter_id
                AND e.patient_id = rx.patient_id
            WHERE rx.status = 'CANCELLED'::public.prescription_status
            AND (
                v_role = 'ADMIN'::public.user_role
                OR (rx.doctor_id = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.prescriptions rx
            JOIN public.encounters e
                ON e.id = rx.encounter_id
                AND e.patient_id = rx.patient_id
            WHERE (rx.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND (
                v_role = 'ADMIN'::public.user_role
                OR (rx.doctor_id = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.encounters e
            LEFT JOIN public.admissions adm
                ON adm.id = e.admission_id
                AND adm.patient_id = e.patient_id
            WHERE v_role = 'DOCTOR'::public.user_role
            AND e.doctor_id = v_actor
            AND e.status = 'OPEN'::public.encounter_status
            AND (
                e.admission_id IS NULL
                OR adm.status = 'ADMITTED'::public.admission_status
            )
        )::bigint;
END;
$$;


-- ─── 2. Retrieve Role-Scoped Prescriptions Directory ──────────────────────────

CREATE OR REPLACE FUNCTION public.get_prescriptions(
    p_encounter_id uuid DEFAULT NULL,
    p_patient_id uuid DEFAULT NULL,
    p_status public.prescription_status DEFAULT NULL
)
RETURNS TABLE (
    prescription_id uuid,
    encounter_id uuid,
    encounter_type public.encounter_type,
    encounter_status public.encounter_status,
    encounter_started_at timestamptz,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_date_of_birth date,
    patient_allergies text,
    doctor_id uuid,
    doctor_name text,
    department_name text,
    doctor_specialization text,
    doctor_license_number text,
    status public.prescription_status,
    notes text,
    dispensed_at timestamptz,
    dispensed_by_name text,
    item_count bigint,
    total_quantity bigint,
    created_at timestamptz,
    updated_at timestamptz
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
        'DOCTOR'::public.user_role,
        'PHARMACIST'::public.user_role,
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
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        rx.id,
        e.id,
        e.encounter_type,
        e.status,
        e.started_at,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.date_of_birth,
        pt.allergies,
        rx.doctor_id,
        dr.full_name,
        coalesce(appt_dept.name, adm_dept.name, staff_dept.name, 'General'),
        sp.specialization,
        sp.license_number,
        rx.status,
        rx.notes,
        rx.dispensed_at,
        disp_user.full_name,
        coalesce(item_stats.cnt, 0)::bigint,
        coalesce(item_stats.qty_sum, 0)::bigint,
        rx.created_at,
        rx.updated_at
    FROM public.prescriptions rx
    JOIN public.encounters e
        ON e.id = rx.encounter_id
        AND e.patient_id = rx.patient_id
    JOIN public.patients pt
        ON pt.id = rx.patient_id
    JOIN public.profiles dr
        ON dr.id = rx.doctor_id
    LEFT JOIN public.staff_profiles sp
        ON sp.user_id = dr.id
    LEFT JOIN public.departments staff_dept
        ON staff_dept.id = sp.department_id
    LEFT JOIN public.appointments appt
        ON appt.id = e.appointment_id
        AND appt.patient_id = e.patient_id
    LEFT JOIN public.departments appt_dept
        ON appt_dept.id = appt.department_id
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
        AND adm.patient_id = e.patient_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    LEFT JOIN public.departments adm_dept
        ON adm_dept.id = w.department_id
    LEFT JOIN public.profiles disp_user
        ON disp_user.id = rx.dispensed_by
    LEFT JOIN LATERAL (
        SELECT
            count(*) AS cnt,
            coalesce(sum(pi.quantity), 0) AS qty_sum
        FROM public.prescription_items pi
        WHERE pi.prescription_id = rx.id
    ) item_stats ON true
    WHERE (p_encounter_id IS NULL OR rx.encounter_id = p_encounter_id)
    AND (p_patient_id IS NULL OR rx.patient_id = p_patient_id)
    AND (p_status IS NULL OR rx.status = p_status)
    AND (
        v_role IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role)
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND rx.doctor_id = v_actor
            AND e.doctor_id = v_actor
        )
        OR (
            v_role = 'NURSE'::public.user_role
            AND adm.id IS NOT NULL
            AND adm.status = 'ADMITTED'::public.admission_status
            AND w.department_id = v_nurse_department_id
        )
        OR (
            v_role = 'PATIENT'::public.user_role
            AND pt.user_id = v_actor
            AND e.status = 'COMPLETED'::public.encounter_status
        )
    )
    ORDER BY rx.created_at DESC, rx.id DESC
    LIMIT 200;
END;
$$;


-- ─── 3. Retrieve Single Prescription by ID (Uncapped Detail RPC) ──────────────

CREATE OR REPLACE FUNCTION public.get_prescription_by_id(
    p_prescription_id uuid
)
RETURNS TABLE (
    prescription_id uuid,
    encounter_id uuid,
    encounter_type public.encounter_type,
    encounter_status public.encounter_status,
    encounter_started_at timestamptz,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_date_of_birth date,
    patient_allergies text,
    doctor_id uuid,
    doctor_name text,
    department_name text,
    doctor_specialization text,
    doctor_license_number text,
    status public.prescription_status,
    notes text,
    dispensed_at timestamptz,
    dispensed_by_name text,
    item_count bigint,
    total_quantity bigint,
    created_at timestamptz,
    updated_at timestamptz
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
        'DOCTOR'::public.user_role,
        'PHARMACIST'::public.user_role,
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
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        rx.id,
        e.id,
        e.encounter_type,
        e.status,
        e.started_at,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.date_of_birth,
        pt.allergies,
        rx.doctor_id,
        dr.full_name,
        coalesce(appt_dept.name, adm_dept.name, staff_dept.name, 'General'),
        sp.specialization,
        sp.license_number,
        rx.status,
        rx.notes,
        rx.dispensed_at,
        disp_user.full_name,
        coalesce(item_stats.cnt, 0)::bigint,
        coalesce(item_stats.qty_sum, 0)::bigint,
        rx.created_at,
        rx.updated_at
    FROM public.prescriptions rx
    JOIN public.encounters e
        ON e.id = rx.encounter_id
        AND e.patient_id = rx.patient_id
    JOIN public.patients pt
        ON pt.id = rx.patient_id
    JOIN public.profiles dr
        ON dr.id = rx.doctor_id
    LEFT JOIN public.staff_profiles sp
        ON sp.user_id = dr.id
    LEFT JOIN public.departments staff_dept
        ON staff_dept.id = sp.department_id
    LEFT JOIN public.appointments appt
        ON appt.id = e.appointment_id
        AND appt.patient_id = e.patient_id
    LEFT JOIN public.departments appt_dept
        ON appt_dept.id = appt.department_id
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
        AND adm.patient_id = e.patient_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    LEFT JOIN public.departments adm_dept
        ON adm_dept.id = w.department_id
    LEFT JOIN public.profiles disp_user
        ON disp_user.id = rx.dispensed_by
    LEFT JOIN LATERAL (
        SELECT
            count(*) AS cnt,
            coalesce(sum(pi.quantity), 0) AS qty_sum
        FROM public.prescription_items pi
        WHERE pi.prescription_id = rx.id
    ) item_stats ON true
    WHERE rx.id = p_prescription_id
    AND (
        v_role IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role)
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND rx.doctor_id = v_actor
            AND e.doctor_id = v_actor
        )
        OR (
            v_role = 'NURSE'::public.user_role
            AND adm.id IS NOT NULL
            AND adm.status = 'ADMITTED'::public.admission_status
            AND w.department_id = v_nurse_department_id
        )
        OR (
            v_role = 'PATIENT'::public.user_role
            AND pt.user_id = v_actor
            AND e.status = 'COMPLETED'::public.encounter_status
        )
    )
    LIMIT 1;
END;
$$;


-- ─── 4. Retrieve Authorized Prescription Items ────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_prescription_items(
    p_prescription_id uuid
)
RETURNS TABLE (
    item_id uuid,
    prescription_id uuid,
    medicine_id uuid,
    medicine_name text,
    generic_name text,
    brand text,
    category text,
    form text,
    strength text,
    unit text,
    requires_prescription boolean,
    dosage text,
    frequency text,
    duration_days smallint,
    quantity smallint,
    instructions text,
    created_at timestamptz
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
        'DOCTOR'::public.user_role,
        'PHARMACIST'::public.user_role,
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
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        pi.id,
        pi.prescription_id,
        m.id,
        m.name,
        m.generic_name,
        m.brand,
        m.category,
        m.form,
        m.strength,
        m.unit,
        m.requires_prescription,
        pi.dosage,
        pi.frequency,
        pi.duration_days,
        pi.quantity,
        pi.instructions,
        pi.created_at
    FROM public.prescription_items pi
    JOIN public.prescriptions rx
        ON rx.id = pi.prescription_id
    JOIN public.encounters e
        ON e.id = rx.encounter_id
        AND e.patient_id = rx.patient_id
    JOIN public.patients pt
        ON pt.id = rx.patient_id
    JOIN public.medicines m
        ON m.id = pi.medicine_id
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
        AND adm.patient_id = e.patient_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    WHERE pi.prescription_id = p_prescription_id
    AND (
        v_role IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role)
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND rx.doctor_id = v_actor
            AND e.doctor_id = v_actor
        )
        OR (
            v_role = 'NURSE'::public.user_role
            AND adm.id IS NOT NULL
            AND adm.status = 'ADMITTED'::public.admission_status
            AND w.department_id = v_nurse_department_id
        )
        OR (
            v_role = 'PATIENT'::public.user_role
            AND pt.user_id = v_actor
            AND e.status = 'COMPLETED'::public.encounter_status
        )
    )
    ORDER BY pi.created_at ASC, pi.id ASC;
END;
$$;


-- ─── 5. Create Prescription With Items (Atomic DOCTOR-Only RPC) ───────────────
-- Creates a PENDING prescription and all associated prescription_items in a
-- single transaction. Never deducts stock or creates billing records.

CREATE OR REPLACE FUNCTION public.create_prescription(
    p_encounter_id uuid,
    p_items jsonb,
    p_notes text DEFAULT NULL,
    p_patient_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
    v_pre_admission_id uuid;
    v_pre_ward_id uuid;
    v_admission public.admissions%ROWTYPE;
    v_encounter public.encounters%ROWTYPE;
    v_item_count integer;
    v_elem jsonb;
    v_medicine_id uuid;
    v_medicine_active boolean;
    v_seen_medicines uuid[] := ARRAY[]::uuid[];
    v_dosage text;
    v_frequency text;
    v_duration_text text;
    v_quantity_text text;
    v_duration_days integer;
    v_quantity integer;
    v_instructions text;
    v_new_items_canonical jsonb;
    v_recent_rx_id uuid;
    v_recent_items_canonical jsonb;
    v_new_rx public.prescriptions%ROWTYPE;
    v_audit_items jsonb := '[]'::jsonb;
BEGIN
    -- 1. Verify active authenticated DOCTOR role ONLY
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role <> 'DOCTOR'::public.user_role THEN
        RAISE EXCEPTION 'Only authorized doctors can issue prescriptions'
            USING ERRCODE = '42501';
    END IF;

    IF p_encounter_id IS NULL THEN
        RAISE EXCEPTION 'Clinical encounter is required';
    END IF;

    IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
        RAISE EXCEPTION 'Prescription notes cannot exceed 1000 characters';
    END IF;

    IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'At least one prescription item is required';
    END IF;

    v_item_count := pg_catalog.jsonb_array_length(p_items);

    IF v_item_count < 1 THEN
        RAISE EXCEPTION 'At least one prescription item is required';
    END IF;

    IF v_item_count > 25 THEN
        RAISE EXCEPTION 'A single prescription cannot exceed 25 medicine items';
    END IF;

    -- 2. Serialize concurrent submissions for the same encounter
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'prescription-encounter:' || p_encounter_id::text,
            0
        )
    );

    -- 3. Unlocked pre-lookup to preserve strict lock order:
    --    wards -> admissions -> encounters -> medicines
    SELECT e.admission_id, adm.ward_id
    INTO v_pre_admission_id, v_pre_ward_id
    FROM public.encounters e
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
    WHERE e.id = p_encounter_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Clinical encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 4. Lock order step 1: lock ward FOR SHARE if IPD
    IF v_pre_ward_id IS NOT NULL THEN
        PERFORM 1
        FROM public.wards w
        WHERE w.id = v_pre_ward_id
        FOR SHARE;
    END IF;

    -- 5. Lock order step 2: lock admission FOR SHARE if IPD and verify ADMITTED
    IF v_pre_admission_id IS NOT NULL THEN
        SELECT adm.*
        INTO v_admission
        FROM public.admissions adm
        WHERE adm.id = v_pre_admission_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Admission not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_admission.ward_id IS DISTINCT FROM v_pre_ward_id THEN
            RAISE EXCEPTION 'Admission changed concurrently. Please refresh and retry.';
        END IF;

        IF v_admission.status <> 'ADMITTED'::public.admission_status THEN
            RAISE EXCEPTION 'Prescriptions cannot be issued for a discharged or transferred admission';
        END IF;
    END IF;

    -- 6. Lock order step 3: lock encounter FOR SHARE and verify ownership & OPEN state
    SELECT e.*
    INTO v_encounter
    FROM public.encounters e
    WHERE e.id = p_encounter_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Clinical encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_encounter.admission_id IS DISTINCT FROM v_pre_admission_id THEN
        RAISE EXCEPTION 'Encounter changed concurrently. Please refresh and retry.';
    END IF;

    IF v_encounter.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_encounter.status <> 'OPEN'::public.encounter_status THEN
        RAISE EXCEPTION 'Prescriptions can only be issued during an open clinical encounter';
    END IF;

    IF v_encounter.admission_id IS NOT NULL
       AND v_admission.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Encounter patient does not match the linked admission';
    END IF;

    IF p_patient_id IS NOT NULL AND p_patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Patient does not match the selected clinical encounter';
    END IF;

    -- 7. Validate every prescription item before inserting anything
    FOR v_elem IN
        SELECT value
        FROM pg_catalog.jsonb_array_elements(p_items)
    LOOP
        IF pg_catalog.jsonb_typeof(v_elem) <> 'object' THEN
            RAISE EXCEPTION 'Each prescription item must be a valid object';
        END IF;

        BEGIN
            v_medicine_id := nullif(btrim(coalesce(v_elem->>'medicine_id', '')), '')::uuid;
        EXCEPTION WHEN invalid_text_representation THEN
            RAISE EXCEPTION 'Invalid medicine identifier in prescription item';
        END;

        IF v_medicine_id IS NULL THEN
            RAISE EXCEPTION 'Each prescription item must specify a medicine';
        END IF;

        IF v_medicine_id = ANY(v_seen_medicines) THEN
            RAISE EXCEPTION 'Duplicate medicine selected in the same prescription';
        END IF;
        v_seen_medicines := pg_catalog.array_append(v_seen_medicines, v_medicine_id);

        SELECT m.is_active
        INTO v_medicine_active
        FROM public.medicines m
        WHERE m.id = v_medicine_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Selected medicine was not found in the pharmacy catalog'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_medicine_active IS NOT TRUE THEN
            RAISE EXCEPTION 'Selected medicine is currently inactive and cannot be prescribed';
        END IF;

        v_dosage := btrim(coalesce(v_elem->>'dosage', ''));
        IF char_length(v_dosage) < 1 OR char_length(v_dosage) > 100 THEN
            RAISE EXCEPTION 'Dosage must be between 1 and 100 characters';
        END IF;

        v_frequency := btrim(coalesce(v_elem->>'frequency', ''));
        IF char_length(v_frequency) < 1 OR char_length(v_frequency) > 100 THEN
            RAISE EXCEPTION 'Frequency must be between 1 and 100 characters';
        END IF;

        v_duration_text := btrim(coalesce(v_elem->>'duration_days', ''));
        IF v_duration_text !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'Duration must be a whole number between 1 and 365 days';
        END IF;
        v_duration_days := v_duration_text::integer;
        IF v_duration_days < 1 OR v_duration_days > 365 THEN
            RAISE EXCEPTION 'Duration must be between 1 and 365 days';
        END IF;

        v_quantity_text := btrim(coalesce(v_elem->>'quantity', ''));
        IF v_quantity_text !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'Quantity must be a positive whole number';
        END IF;
        v_quantity := v_quantity_text::integer;
        IF v_quantity < 1 OR v_quantity > 10000 THEN
            RAISE EXCEPTION 'Quantity must be between 1 and 10000';
        END IF;

        v_instructions := btrim(coalesce(v_elem->>'instructions', ''));
        IF char_length(v_instructions) < 2 OR char_length(v_instructions) > 500 THEN
            RAISE EXCEPTION 'Administration instructions must be between 2 and 500 characters';
        END IF;

        v_audit_items := v_audit_items || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
                'medicine_id', v_medicine_id,
                'dosage', v_dosage,
                'frequency', v_frequency,
                'duration_days', v_duration_days,
                'quantity', v_quantity,
                'instructions', v_instructions
            )
        );
    END LOOP;

    -- 8. Prevent accidental rapid duplicate submission (same doctor, encounter,
    --    notes, and identical structured JSONB item set within 2 minutes,
    --    regardless of whether the prior prescription has already changed status)
    SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
            'medicine_id', (item->>'medicine_id'),
            'dosage', pg_catalog.lower(item->>'dosage'),
            'frequency', pg_catalog.lower(item->>'frequency'),
            'duration_days', (item->>'duration_days')::integer,
            'quantity', (item->>'quantity')::integer,
            'instructions', pg_catalog.lower(item->>'instructions')
        )
        ORDER BY (item->>'medicine_id')
    )
    INTO v_new_items_canonical
    FROM pg_catalog.jsonb_array_elements(v_audit_items) AS item;

    FOR v_recent_rx_id IN
        SELECT rx.id
        FROM public.prescriptions rx
        WHERE rx.encounter_id = p_encounter_id
        AND rx.doctor_id = v_actor
        AND coalesce(rx.notes, '') = coalesce(v_notes, '')
        AND rx.created_at >= pg_catalog.now() - interval '2 minutes'
    LOOP
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'medicine_id', pi.medicine_id::text,
                'dosage', pg_catalog.lower(pi.dosage),
                'frequency', pg_catalog.lower(pi.frequency),
                'duration_days', pi.duration_days::integer,
                'quantity', pi.quantity::integer,
                'instructions', pg_catalog.lower(coalesce(pi.instructions, ''))
            )
            ORDER BY pi.medicine_id::text
        )
        INTO v_recent_items_canonical
        FROM public.prescription_items pi
        WHERE pi.prescription_id = v_recent_rx_id;

        IF v_recent_items_canonical IS NOT DISTINCT FROM v_new_items_canonical THEN
            RAISE EXCEPTION 'Duplicate prescription submission detected for this encounter'
                USING ERRCODE = '23505';
        END IF;
    END LOOP;

    -- 9. Insert prescription header (initial status PENDING for pharmacy queue)
    --    audit_prescriptions trigger automatically logs this INSERT.
    INSERT INTO public.prescriptions (
        encounter_id,
        patient_id,
        doctor_id,
        status,
        notes
    )
    VALUES (
        v_encounter.id,
        v_encounter.patient_id,
        v_actor,
        'PENDING'::public.prescription_status,
        v_notes
    )
    RETURNING * INTO v_new_rx;

    -- 10. Insert all validated prescription items atomically
    INSERT INTO public.prescription_items (
        prescription_id,
        medicine_id,
        dosage,
        frequency,
        duration_days,
        quantity,
        instructions
    )
    SELECT
        v_new_rx.id,
        (item->>'medicine_id')::uuid,
        item->>'dosage',
        item->>'frequency',
        (item->>'duration_days')::smallint,
        (item->>'quantity')::smallint,
        item->>'instructions'
    FROM pg_catalog.jsonb_array_elements(v_audit_items) AS item;

    -- 11. Record companion audit snapshot for prescribed items
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'PRESCRIPTION_ITEMS_ISSUED',
        'prescription_items',
        v_new_rx.id,
        pg_catalog.jsonb_build_object(
            'prescription_id', v_new_rx.id,
            'encounter_id', v_encounter.id,
            'patient_id', v_encounter.patient_id,
            'item_count', v_item_count,
            'items', v_audit_items
        )
    );

    RETURN v_new_rx.id;
END;
$$;


-- ─── 6. Clinical Immutability Guard & Narrow Pharmacist Encounter Helper ──────

-- Protects issued clinical prescription fields from modification even by future
-- SECURITY DEFINER RPCs while permitting Tauz's atomic dispensing RPC to
-- transition PENDING -> DISPENSED/CANCELLED with dispensed_at and dispensed_by.
CREATE OR REPLACE FUNCTION public.protect_prescription_clinical_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.encounter_id IS DISTINCT FROM OLD.encounter_id
       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
       OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
       OR NEW.notes IS DISTINCT FROM OLD.notes
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Issued prescription clinical content and references are immutable';
    END IF;

    IF OLD.status <> 'PENDING'::public.prescription_status THEN
        IF NEW.status IS DISTINCT FROM OLD.status
           OR NEW.dispensed_at IS DISTINCT FROM OLD.dispensed_at
           OR NEW.dispensed_by IS DISTINCT FROM OLD.dispensed_by THEN
            RAISE EXCEPTION 'Finalized prescription dispensing status cannot be modified';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prescriptions_protect_clinical_fields ON public.prescriptions;

CREATE TRIGGER trg_prescriptions_protect_clinical_fields
    BEFORE UPDATE ON public.prescriptions
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_prescription_clinical_fields();

-- Narrowly scoped authorization helper so ADMIN and PHARMACIST RLS policies on
-- public.prescriptions and public.prescription_items can verify encounter_id <->
-- patient_id integrity WITHOUT granting pharmacists read access to clinical
-- notes or rows in public.encounters (resolves conflict with migration 024).
CREATE OR REPLACE FUNCTION public.is_valid_prescription_encounter(
    p_encounter_id uuid,
    p_patient_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT (SELECT public.get_current_user_role()) IN (
        'ADMIN'::public.user_role,
        'PHARMACIST'::public.user_role
    )
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = p_encounter_id
        AND e.patient_id = p_patient_id
    );
$$;


-- ─── 7. Harden Direct Table Privileges & Least-Privilege RLS ──────────────────
-- Revoke ALL direct write privileges (INSERT, UPDATE, DELETE, TRUNCATE) on both
-- public.prescriptions and public.prescription_items so:
--   - Prescription issuance executes exclusively via public.create_prescription()
--   - Pharmacy dispensing executes exclusively via Tauz's atomic SECURITY DEFINER
--     dispensing RPC (preventing direct status updates from bypassing inventory
--     deduction and dispensing validation)
--   - Issued prescription_items remain immutable
-- Grant SELECT on public.prescription_items to authenticated (migration 014
-- revoked it and omitted it from its SELECT grant list) strictly governed by
-- least-privilege RLS policies below.

DO $$
DECLARE
    v_rx_cols text;
    v_item_cols text;
BEGIN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON TABLE public.prescriptions
    FROM PUBLIC, anon, authenticated;

    REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON TABLE public.prescription_items
    FROM PUBLIC, anon, authenticated;

    SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
    INTO v_rx_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
    AND c.table_name = 'prescriptions';

    IF v_rx_cols IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.prescriptions FROM PUBLIC, anon, authenticated',
            v_rx_cols,
            v_rx_cols
        );
    END IF;

    SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
    INTO v_item_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
    AND c.table_name = 'prescription_items';

    IF v_item_cols IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.prescription_items FROM PUBLIC, anon, authenticated',
            v_item_cols,
            v_item_cols
        );
    END IF;
END;
$$;

GRANT SELECT ON TABLE public.prescription_items TO authenticated;

-- Replace migration 010 policies on public.prescriptions, including dropping
-- "prescriptions: pharmacist update" so direct client updates cannot bypass
-- atomic dispensing RPC validation or inventory deduction.
DROP POLICY IF EXISTS "prescriptions: clinical read" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: patient own read" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: doctor write" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: pharmacist update" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: admin read" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: pharmacist read" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: doctor own read" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: nurse department active read" ON public.prescriptions;
DROP POLICY IF EXISTS "prescriptions: patient own completed read" ON public.prescriptions;

CREATE POLICY "prescriptions: admin read"
ON public.prescriptions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
    AND public.is_valid_prescription_encounter(
        public.prescriptions.encounter_id,
        public.prescriptions.patient_id
    )
);

CREATE POLICY "prescriptions: pharmacist read"
ON public.prescriptions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PHARMACIST'::public.user_role
    AND public.is_valid_prescription_encounter(
        public.prescriptions.encounter_id,
        public.prescriptions.patient_id
    )
);

CREATE POLICY "prescriptions: doctor own read"
ON public.prescriptions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND doctor_id = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = public.prescriptions.encounter_id
        AND e.patient_id = public.prescriptions.patient_id
        AND e.doctor_id = (SELECT auth.uid())
    )
);

CREATE POLICY "prescriptions: nurse department active read"
ON public.prescriptions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'NURSE'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        JOIN public.admissions adm
            ON adm.id = e.admission_id
            AND adm.patient_id = e.patient_id
        JOIN public.wards w
            ON w.id = adm.ward_id
        JOIN public.staff_profiles sp
            ON sp.department_id = w.department_id
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE e.id = public.prescriptions.encounter_id
        AND e.patient_id = public.prescriptions.patient_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "prescriptions: patient own completed read"
ON public.prescriptions
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        JOIN public.patients pt
            ON pt.id = e.patient_id
        WHERE e.id = public.prescriptions.encounter_id
        AND e.patient_id = public.prescriptions.patient_id
        AND e.status = 'COMPLETED'::public.encounter_status
        AND pt.user_id = (SELECT auth.uid())
    )
);

-- Replace overly broad migration 010 policies on public.prescription_items
DROP POLICY IF EXISTS "prescription_items: clinical read" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: patient own read" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: doctor write" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: admin read" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: pharmacist read" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: doctor own read" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: nurse department active read" ON public.prescription_items;
DROP POLICY IF EXISTS "prescription_items: patient own completed read" ON public.prescription_items;

CREATE POLICY "prescription_items: admin read"
ON public.prescription_items
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.prescriptions rx
        WHERE rx.id = public.prescription_items.prescription_id
        AND public.is_valid_prescription_encounter(
            rx.encounter_id,
            rx.patient_id
        )
    )
);

CREATE POLICY "prescription_items: pharmacist read"
ON public.prescription_items
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PHARMACIST'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.prescriptions rx
        WHERE rx.id = public.prescription_items.prescription_id
        AND public.is_valid_prescription_encounter(
            rx.encounter_id,
            rx.patient_id
        )
    )
);

CREATE POLICY "prescription_items: doctor own read"
ON public.prescription_items
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.prescriptions rx
        JOIN public.encounters e
            ON e.id = rx.encounter_id
            AND e.patient_id = rx.patient_id
        WHERE rx.id = public.prescription_items.prescription_id
        AND rx.doctor_id = (SELECT auth.uid())
        AND e.doctor_id = (SELECT auth.uid())
    )
);

CREATE POLICY "prescription_items: nurse department active read"
ON public.prescription_items
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'NURSE'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.prescriptions rx
        JOIN public.encounters e
            ON e.id = rx.encounter_id
            AND e.patient_id = rx.patient_id
        JOIN public.admissions adm
            ON adm.id = e.admission_id
            AND adm.patient_id = e.patient_id
        JOIN public.wards w
            ON w.id = adm.ward_id
        JOIN public.staff_profiles sp
            ON sp.department_id = w.department_id
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE rx.id = public.prescription_items.prescription_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "prescription_items: patient own completed read"
ON public.prescription_items
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.prescriptions rx
        JOIN public.encounters e
            ON e.id = rx.encounter_id
            AND e.patient_id = rx.patient_id
        JOIN public.patients pt
            ON pt.id = e.patient_id
        WHERE rx.id = public.prescription_items.prescription_id
        AND e.status = 'COMPLETED'::public.encounter_status
        AND pt.user_id = (SELECT auth.uid())
    )
);


-- ─── 8. Restrict & Grant RPC Execution ────────────────────────────────────────

REVOKE ALL ON FUNCTION public.protect_prescription_clinical_fields()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.is_valid_prescription_encounter(uuid, uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_doctor_prescription_stats()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_prescriptions(uuid, uuid, public.prescription_status)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_prescription_by_id(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_prescription_items(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_prescription(uuid, jsonb, text, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_valid_prescription_encounter(uuid, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_doctor_prescription_stats()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_prescriptions(uuid, uuid, public.prescription_status)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_prescription_by_id(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_prescription_items(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_prescription(uuid, jsonb, text, uuid)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
