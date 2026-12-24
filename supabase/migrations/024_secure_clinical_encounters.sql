-- =============================================================================
-- Migration 024: Secure Clinical Encounters and Doctor Consultation Management
-- MED ASSIST — Stage 6: Doctor & Consultation Management
-- Coordinate migration number (024) with teammates before applying in Supabase.
--
-- Security, Atomicity & Integrity Guarantees:
-- 1. Unique partial indexes enforce:
--      - At most ONE non-cancelled encounter per OPD appointment
--      - At most ONE OPEN encounter per IPD admission (prevents accidental
--        duplicate open submissions while permitting repeated completed rounds)
-- 2. All encounter mutations execute via SECURITY DEFINER RPCs with
--    SET search_path = '', explicit active-profile role verification, and
--    server-derived patient_id/doctor_id from verified appointments/admissions.
-- 3. Consistent lock ordering:
--      public.appointments (FOR UPDATE) -> public.encounters (FOR UPDATE)
--      admission-patient advisory -> public.wards (FOR SHARE) ->
--      public.beds (FOR UPDATE) -> public.admissions (FOR UPDATE / FOR SHARE) ->
--      public.encounters (FOR UPDATE)
-- 4. Atomic OPD coordination:
--      - start_opd_consultation() transitions SCHEDULED/CONFIRMED -> IN_PROGRESS
--        (enforcing arrival time) and creates/resumes the linked encounter.
--      - complete_clinical_encounter() marks encounter COMPLETED and atomically
--        completes the linked IN_PROGRESS OPD appointment.
--      - update_appointment_status() prevents completing an OPD appointment
--        while its required clinical encounter is missing or unfinished.
-- 5. IPD lifecycle coordination:
--      - Completing an IPD encounter NEVER modifies admissions or releases beds.
--      - transfer_patient() and discharge_patient() reject transferring or
--        discharging an admission while an OPEN clinical encounter exists,
--        preserving trg_sync_bed_status and migration 022/023 lock ordering.
-- 6. Broad "encounters: clinical read" and "encounters: doctor write" policies
--    from migration 010 are replaced with strict least-privilege RLS policies;
--    patient-facing encounter reads are restricted to own COMPLETED encounters;
--    direct table/column writes on public.encounters remain revoked.
-- 7. Stable encounter IDs and patient/doctor/source FKs are preserved for
--    Stage 7 (vitals/nursing), Stage 8 (prescriptions), Stage 9 (lab), Stage 10.
-- =============================================================================

BEGIN;

-- ─── 0. Integrity Indexes on public.encounters ────────────────────────────────

-- Prevent duplicate non-cancelled clinical encounters for the same OPD appointment
CREATE UNIQUE INDEX IF NOT EXISTS idx_encounters_unique_appointment
    ON public.encounters (appointment_id)
    WHERE appointment_id IS NOT NULL
    AND status <> 'CANCELLED'::public.encounter_status;

-- Prevent accidental duplicate OPEN encounters on the same IPD admission while
-- allowing repeated legitimate ward-round consultations after prior ones complete
CREATE UNIQUE INDEX IF NOT EXISTS idx_encounters_one_open_per_admission
    ON public.encounters (admission_id)
    WHERE admission_id IS NOT NULL
    AND status = 'OPEN'::public.encounter_status;

CREATE INDEX IF NOT EXISTS idx_encounters_appointment
    ON public.encounters (appointment_id)
    WHERE appointment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_encounters_admission
    ON public.encounters (admission_id)
    WHERE admission_id IS NOT NULL;


-- ─── 1. Retrieve Assigned Patients for Doctor (Least-Privilege Read RPC) ──────
-- Doctors see ONLY patients assigned to them through valid appointments,
-- admissions, or encounters. Does NOT expose the unrestricted patient directory.

CREATE OR REPLACE FUNCTION public.get_doctor_assigned_patients()
RETURNS TABLE (
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    date_of_birth date,
    gender public.gender,
    blood_group text,
    allergies text,
    total_appointments bigint,
    latest_appointment_id uuid,
    latest_appointment_at timestamptz,
    latest_appointment_status public.appointment_status,
    active_admission_id uuid,
    active_ward_name text,
    active_bed_number text,
    total_encounters bigint,
    open_encounter_id uuid,
    latest_encounter_at timestamptz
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
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH assigned_ids AS (
        SELECT a.patient_id AS pid
        FROM public.appointments a
        WHERE (v_role = 'ADMIN'::public.user_role OR a.doctor_id = v_actor)
        AND a.status NOT IN (
            'CANCELLED'::public.appointment_status,
            'NO_SHOW'::public.appointment_status
        )
        UNION
        SELECT adm.patient_id AS pid
        FROM public.admissions adm
        WHERE v_role = 'ADMIN'::public.user_role OR adm.doctor_id = v_actor
        UNION
        SELECT e.patient_id AS pid
        FROM public.encounters e
        WHERE v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor
    )
    SELECT
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.date_of_birth,
        pt.gender,
        pt.blood_group,
        pt.allergies,
        coalesce(appt_stats.total_appts, 0)::bigint,
        latest_appt.id,
        latest_appt.scheduled_at,
        latest_appt.status,
        active_adm.id,
        active_adm.ward_name,
        active_adm.bed_number,
        coalesce(enc_stats.total_encs, 0)::bigint,
        open_enc.id,
        enc_stats.latest_enc_at
    FROM assigned_ids ai
    JOIN public.patients pt
        ON pt.id = ai.pid
    LEFT JOIN LATERAL (
        SELECT count(*) AS total_appts
        FROM public.appointments a
        WHERE a.patient_id = pt.id
        AND (v_role = 'ADMIN'::public.user_role OR a.doctor_id = v_actor)
        AND a.status NOT IN (
            'CANCELLED'::public.appointment_status,
            'NO_SHOW'::public.appointment_status
        )
    ) appt_stats ON true
    LEFT JOIN LATERAL (
        SELECT a.id, a.scheduled_at, a.status
        FROM public.appointments a
        WHERE a.patient_id = pt.id
        AND (v_role = 'ADMIN'::public.user_role OR a.doctor_id = v_actor)
        AND a.status NOT IN (
            'CANCELLED'::public.appointment_status,
            'NO_SHOW'::public.appointment_status
        )
        ORDER BY
            CASE
                WHEN a.status = 'IN_PROGRESS'::public.appointment_status THEN 0
                WHEN a.status IN (
                    'SCHEDULED'::public.appointment_status,
                    'CONFIRMED'::public.appointment_status
                ) THEN 1
                ELSE 2
            END,
            a.scheduled_at DESC
        LIMIT 1
    ) latest_appt ON true
    LEFT JOIN LATERAL (
        SELECT adm.id, w.name AS ward_name, b.bed_number
        FROM public.admissions adm
        JOIN public.wards w ON w.id = adm.ward_id
        JOIN public.beds b ON b.id = adm.bed_id
        WHERE adm.patient_id = pt.id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND (v_role = 'ADMIN'::public.user_role OR adm.doctor_id = v_actor)
        ORDER BY adm.admitted_at DESC
        LIMIT 1
    ) active_adm ON true
    LEFT JOIN LATERAL (
        SELECT
            count(*) AS total_encs,
            max(e.started_at) AS latest_enc_at
        FROM public.encounters e
        WHERE e.patient_id = pt.id
        AND (v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor)
    ) enc_stats ON true
    LEFT JOIN LATERAL (
        SELECT e.id
        FROM public.encounters e
        WHERE e.patient_id = pt.id
        AND e.status = 'OPEN'::public.encounter_status
        AND (v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor)
        ORDER BY e.started_at DESC
        LIMIT 1
    ) open_enc ON true
    ORDER BY
        CASE WHEN open_enc.id IS NOT NULL THEN 0 ELSE 1 END,
        CASE WHEN active_adm.id IS NOT NULL THEN 0 ELSE 1 END,
        coalesce(enc_stats.latest_enc_at, latest_appt.scheduled_at, pt.created_at) DESC
    LIMIT 200;
END;
$$;


-- ─── 2. Retrieve Role-Scoped Clinical Encounters (Directory RPC) ──────────────

CREATE OR REPLACE FUNCTION public.get_encounters()
RETURNS TABLE (
    encounter_id uuid,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_blood_group text,
    patient_allergies text,
    doctor_id uuid,
    doctor_name text,
    department_name text,
    appointment_id uuid,
    appointment_scheduled_at timestamptz,
    appointment_status public.appointment_status,
    admission_id uuid,
    admission_status public.admission_status,
    ward_name text,
    bed_number text,
    encounter_type public.encounter_type,
    status public.encounter_status,
    chief_complaint text,
    diagnosis text,
    treatment_plan text,
    started_at timestamptz,
    ended_at timestamptz,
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
        e.id,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.blood_group,
        pt.allergies,
        e.doctor_id,
        dr.full_name,
        coalesce(appt_dept.name, adm_dept.name, staff_dept.name, 'General'),
        e.appointment_id,
        appt.scheduled_at,
        appt.status,
        e.admission_id,
        adm.status,
        w.name,
        b.bed_number,
        e.encounter_type,
        e.status,
        e.chief_complaint,
        e.diagnosis,
        e.treatment_plan,
        e.started_at,
        e.ended_at,
        e.updated_at
    FROM public.encounters e
    JOIN public.patients pt
        ON pt.id = e.patient_id
    JOIN public.profiles dr
        ON dr.id = e.doctor_id
    LEFT JOIN public.appointments appt
        ON appt.id = e.appointment_id
    LEFT JOIN public.departments appt_dept
        ON appt_dept.id = appt.department_id
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    LEFT JOIN public.departments adm_dept
        ON adm_dept.id = w.department_id
    LEFT JOIN public.beds b
        ON b.id = adm.bed_id
    LEFT JOIN public.staff_profiles sp
        ON sp.user_id = dr.id
    LEFT JOIN public.departments staff_dept
        ON staff_dept.id = sp.department_id
    WHERE
        v_role = 'ADMIN'::public.user_role
        OR (
            v_role = 'DOCTOR'::public.user_role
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
    ORDER BY
        CASE WHEN e.status = 'OPEN'::public.encounter_status THEN 0 ELSE 1 END,
        e.started_at DESC
    LIMIT 200;
END;
$$;


-- ─── 3. Retrieve Single Clinical Encounter by ID (Uncapped Detail RPC) ────────

CREATE OR REPLACE FUNCTION public.get_encounter_by_id(
    p_encounter_id uuid
)
RETURNS TABLE (
    encounter_id uuid,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_blood_group text,
    patient_allergies text,
    doctor_id uuid,
    doctor_name text,
    department_name text,
    appointment_id uuid,
    appointment_scheduled_at timestamptz,
    appointment_status public.appointment_status,
    admission_id uuid,
    admission_status public.admission_status,
    ward_name text,
    bed_number text,
    encounter_type public.encounter_type,
    status public.encounter_status,
    chief_complaint text,
    diagnosis text,
    treatment_plan text,
    started_at timestamptz,
    ended_at timestamptz,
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
        e.id,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.blood_group,
        pt.allergies,
        e.doctor_id,
        dr.full_name,
        coalesce(appt_dept.name, adm_dept.name, staff_dept.name, 'General'),
        e.appointment_id,
        appt.scheduled_at,
        appt.status,
        e.admission_id,
        adm.status,
        w.name,
        b.bed_number,
        e.encounter_type,
        e.status,
        e.chief_complaint,
        e.diagnosis,
        e.treatment_plan,
        e.started_at,
        e.ended_at,
        e.updated_at
    FROM public.encounters e
    JOIN public.patients pt
        ON pt.id = e.patient_id
    JOIN public.profiles dr
        ON dr.id = e.doctor_id
    LEFT JOIN public.appointments appt
        ON appt.id = e.appointment_id
    LEFT JOIN public.departments appt_dept
        ON appt_dept.id = appt.department_id
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    LEFT JOIN public.departments adm_dept
        ON adm_dept.id = w.department_id
    LEFT JOIN public.beds b
        ON b.id = adm.bed_id
    LEFT JOIN public.staff_profiles sp
        ON sp.user_id = dr.id
    LEFT JOIN public.departments staff_dept
        ON staff_dept.id = sp.department_id
    WHERE e.id = p_encounter_id
    AND (
        v_role = 'ADMIN'::public.user_role
        OR (
            v_role = 'DOCTOR'::public.user_role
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


-- ─── 4. Exact Role-Scoped Doctor Consultation Dashboard Stats (Uncapped) ──────

CREATE OR REPLACE FUNCTION public.get_doctor_consultation_stats()
RETURNS TABLE (
    today_appointments bigint,
    assigned_patients bigint,
    active_admissions bigint,
    open_encounters bigint,
    completed_encounters bigint,
    total_encounters bigint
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
            FROM public.appointments a
            WHERE (v_role = 'ADMIN'::public.user_role OR a.doctor_id = v_actor)
            AND (a.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND a.status NOT IN (
                'CANCELLED'::public.appointment_status,
                'NO_SHOW'::public.appointment_status
            )
        )::bigint,
        (
            SELECT count(*)
            FROM (
                SELECT a.patient_id
                FROM public.appointments a
                WHERE (v_role = 'ADMIN'::public.user_role OR a.doctor_id = v_actor)
                AND a.status NOT IN (
                    'CANCELLED'::public.appointment_status,
                    'NO_SHOW'::public.appointment_status
                )
                UNION
                SELECT adm.patient_id
                FROM public.admissions adm
                WHERE v_role = 'ADMIN'::public.user_role OR adm.doctor_id = v_actor
                UNION
                SELECT e.patient_id
                FROM public.encounters e
                WHERE v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor
            ) assigned
        )::bigint,
        (
            SELECT count(*)
            FROM public.admissions adm
            WHERE (v_role = 'ADMIN'::public.user_role OR adm.doctor_id = v_actor)
            AND adm.status = 'ADMITTED'::public.admission_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.encounters e
            WHERE (v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor)
            AND e.status = 'OPEN'::public.encounter_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.encounters e
            WHERE (v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor)
            AND e.status = 'COMPLETED'::public.encounter_status
        )::bigint,
        (
            SELECT count(*)
            FROM public.encounters e
            WHERE v_role = 'ADMIN'::public.user_role OR e.doctor_id = v_actor
        )::bigint;
END;
$$;


-- ─── 5. Start or Resume OPD Consultation (Atomic with Appointment Status) ─────
-- Derives patient_id and doctor_id from the verified appointment row.
-- Transitions SCHEDULED/CONFIRMED -> IN_PROGRESS (enforcing arrival time) and
-- creates or safely resumes the single non-cancelled OPD encounter.

CREATE OR REPLACE FUNCTION public.start_opd_consultation(
    p_appointment_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_appointment public.appointments%ROWTYPE;
    v_existing_encounter public.encounters%ROWTYPE;
    v_new_encounter public.encounters%ROWTYPE;
BEGIN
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

    -- Lock order step 1: lock appointment row exclusively
    SELECT a.*
    INTO v_appointment
    FROM public.appointments a
    WHERE a.id = p_appointment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Appointment not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_role = 'DOCTOR'::public.user_role
       AND v_appointment.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- Lock order step 2: check if a non-cancelled encounter already exists
    SELECT e.*
    INTO v_existing_encounter
    FROM public.encounters e
    WHERE e.appointment_id = p_appointment_id
    AND e.status <> 'CANCELLED'::public.encounter_status
    FOR UPDATE
    LIMIT 1;

    IF FOUND THEN
        -- If encounter is OPEN while appointment is still SCHEDULED/CONFIRMED, sync appointment
        IF v_existing_encounter.status = 'OPEN'::public.encounter_status
           AND v_appointment.status IN (
               'SCHEDULED'::public.appointment_status,
               'CONFIRMED'::public.appointment_status
           ) THEN
            IF v_appointment.scheduled_at > pg_catalog.now() THEN
                RAISE EXCEPTION 'Appointment time has not arrived';
            END IF;

            UPDATE public.appointments
            SET
                status = 'IN_PROGRESS'::public.appointment_status,
                updated_at = pg_catalog.now()
            WHERE id = p_appointment_id;
        END IF;

        RETURN v_existing_encounter.id;
    END IF;

    -- Validate appointment is eligible to start consultation
    IF v_appointment.status NOT IN (
        'SCHEDULED'::public.appointment_status,
        'CONFIRMED'::public.appointment_status,
        'IN_PROGRESS'::public.appointment_status
    ) THEN
        RAISE EXCEPTION 'Consultation cannot be started for a completed, cancelled, or no-show appointment';
    END IF;

    -- Reuse existing appointment time-arrival constraint
    IF v_appointment.status IN (
        'SCHEDULED'::public.appointment_status,
        'CONFIRMED'::public.appointment_status
    ) THEN
        IF v_appointment.scheduled_at > pg_catalog.now() THEN
            RAISE EXCEPTION 'Appointment time has not arrived';
        END IF;

        UPDATE public.appointments
        SET
            status = 'IN_PROGRESS'::public.appointment_status,
            updated_at = pg_catalog.now()
        WHERE id = p_appointment_id;
    END IF;

    -- Create encounter with server-derived patient_id and doctor_id
    INSERT INTO public.encounters (
        patient_id,
        doctor_id,
        appointment_id,
        admission_id,
        encounter_type,
        status,
        chief_complaint
    )
    VALUES (
        v_appointment.patient_id,
        v_appointment.doctor_id,
        p_appointment_id,
        NULL,
        'OUTPATIENT'::public.encounter_type,
        'OPEN'::public.encounter_status,
        nullif(btrim(coalesce(v_appointment.reason, '')), '')
    )
    RETURNING * INTO v_new_encounter;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'ENCOUNTER_CREATED',
        'encounters',
        v_new_encounter.id,
        pg_catalog.to_jsonb(v_new_encounter)
    );

    RETURN v_new_encounter.id;
END;
$$;


-- ─── 6. Start or Resume IPD Consultation (Active Admission Only) ──────────────
-- Supports repeated legitimate inpatient consultations: resumes any existing
-- OPEN encounter to prevent accidental duplicate submissions, and creates a
-- new encounter once prior consultations are COMPLETED.

CREATE OR REPLACE FUNCTION public.start_ipd_consultation(
    p_admission_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_admission public.admissions%ROWTYPE;
    v_existing_encounter public.encounters%ROWTYPE;
    v_new_encounter public.encounters%ROWTYPE;
BEGIN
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

    -- Serialize concurrent consultation starts on the same admission
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'encounter-admission:' || coalesce(p_admission_id::text, ''),
            0
        )
    );

    -- Lock admission FOR SHARE to verify active state & ownership without blocking reads
    SELECT a.*
    INTO v_admission
    FROM public.admissions a
    WHERE a.id = p_admission_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_role = 'DOCTOR'::public.user_role
       AND v_admission.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_admission.status <> 'ADMITTED'::public.admission_status THEN
        RAISE EXCEPTION 'IPD consultations can only be started for active admissions';
    END IF;

    -- Resume existing OPEN encounter to prevent accidental duplicate open notes
    SELECT e.*
    INTO v_existing_encounter
    FROM public.encounters e
    WHERE e.admission_id = p_admission_id
    AND e.status = 'OPEN'::public.encounter_status
    FOR UPDATE
    LIMIT 1;

    IF FOUND THEN
        RETURN v_existing_encounter.id;
    END IF;

    -- Create new IPD encounter with server-derived patient_id and doctor_id
    INSERT INTO public.encounters (
        patient_id,
        doctor_id,
        appointment_id,
        admission_id,
        encounter_type,
        status,
        chief_complaint
    )
    VALUES (
        v_admission.patient_id,
        v_admission.doctor_id,
        NULL,
        p_admission_id,
        'INPATIENT'::public.encounter_type,
        'OPEN'::public.encounter_status,
        nullif(btrim(coalesce(v_admission.admission_reason, '')), '')
    )
    RETURNING * INTO v_new_encounter;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'ENCOUNTER_CREATED',
        'encounters',
        v_new_encounter.id,
        pg_catalog.to_jsonb(v_new_encounter)
    );

    RETURN v_new_encounter.id;
END;
$$;


-- ─── 7. Update Open Clinical Encounter (Save Draft) ───────────────────────────

CREATE OR REPLACE FUNCTION public.update_clinical_encounter(
    p_encounter_id uuid,
    p_chief_complaint text,
    p_diagnosis text,
    p_treatment_plan text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_chief text := nullif(btrim(coalesce(p_chief_complaint, '')), '');
    v_diagnosis text := nullif(btrim(coalesce(p_diagnosis, '')), '');
    v_plan text := nullif(btrim(coalesce(p_treatment_plan, '')), '');
    v_old_encounter public.encounters%ROWTYPE;
    v_new_encounter public.encounters%ROWTYPE;
BEGIN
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

    IF char_length(coalesce(v_chief, '')) > 2000 THEN
        RAISE EXCEPTION 'Chief complaint cannot exceed 2000 characters';
    END IF;

    IF char_length(coalesce(v_diagnosis, '')) > 2000 THEN
        RAISE EXCEPTION 'Diagnosis cannot exceed 2000 characters';
    END IF;

    IF char_length(coalesce(v_plan, '')) > 4000 THEN
        RAISE EXCEPTION 'Treatment plan cannot exceed 4000 characters';
    END IF;

    SELECT e.*
    INTO v_old_encounter
    FROM public.encounters e
    WHERE e.id = p_encounter_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_role = 'DOCTOR'::public.user_role
       AND v_old_encounter.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_old_encounter.status <> 'OPEN'::public.encounter_status THEN
        RAISE EXCEPTION 'Completed or cancelled encounters cannot be edited';
    END IF;

    UPDATE public.encounters
    SET
        chief_complaint = v_chief,
        diagnosis = v_diagnosis,
        treatment_plan = v_plan
    WHERE id = p_encounter_id
    RETURNING * INTO v_new_encounter;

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
        'ENCOUNTER_UPDATED',
        'encounters',
        p_encounter_id,
        pg_catalog.to_jsonb(v_old_encounter),
        pg_catalog.to_jsonb(v_new_encounter)
    );

    RETURN p_encounter_id;
END;
$$;


-- ─── 8. Complete Clinical Encounter (Atomic OPD Appointment Sync; IPD Safe) ───

CREATE OR REPLACE FUNCTION public.complete_clinical_encounter(
    p_encounter_id uuid,
    p_chief_complaint text,
    p_diagnosis text,
    p_treatment_plan text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_chief text := btrim(coalesce(p_chief_complaint, ''));
    v_diagnosis text := btrim(coalesce(p_diagnosis, ''));
    v_plan text := btrim(coalesce(p_treatment_plan, ''));
    v_pre_appointment_id uuid;
    v_appointment public.appointments%ROWTYPE;
    v_old_encounter public.encounters%ROWTYPE;
    v_new_encounter public.encounters%ROWTYPE;
    v_ended_at timestamptz;
BEGIN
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

    IF char_length(v_chief) < 3 OR char_length(v_chief) > 2000 THEN
        RAISE EXCEPTION 'Chief complaint must be between 3 and 2000 characters';
    END IF;

    IF char_length(v_diagnosis) < 3 OR char_length(v_diagnosis) > 2000 THEN
        RAISE EXCEPTION 'Diagnosis must be between 3 and 2000 characters';
    END IF;

    IF char_length(v_plan) < 3 OR char_length(v_plan) > 4000 THEN
        RAISE EXCEPTION 'Treatment plan must be between 3 and 4000 characters';
    END IF;

    -- Unlocked pre-lookup to enforce appointments -> encounters lock ordering
    SELECT e.appointment_id
    INTO v_pre_appointment_id
    FROM public.encounters e
    WHERE e.id = p_encounter_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock order step 1: lock linked OPD appointment first if present
    IF v_pre_appointment_id IS NOT NULL THEN
        SELECT a.*
        INTO v_appointment
        FROM public.appointments a
        WHERE a.id = v_pre_appointment_id
        FOR UPDATE;
    END IF;

    -- Lock order step 2: lock encounter row exclusively
    SELECT e.*
    INTO v_old_encounter
    FROM public.encounters e
    WHERE e.id = p_encounter_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_role = 'DOCTOR'::public.user_role
       AND v_old_encounter.doctor_id <> v_actor THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_old_encounter.status <> 'OPEN'::public.encounter_status THEN
        RAISE EXCEPTION 'Encounter has already been completed or cancelled';
    END IF;

    -- Satisfy chk_encounter_end_after_start reliably even on rapid completion
    v_ended_at := greatest(
        pg_catalog.clock_timestamp(),
        v_old_encounter.started_at + interval '1 millisecond'
    );

    UPDATE public.encounters
    SET
        chief_complaint = v_chief,
        diagnosis = v_diagnosis,
        treatment_plan = v_plan,
        status = 'COMPLETED'::public.encounter_status,
        ended_at = v_ended_at
    WHERE id = p_encounter_id
    RETURNING * INTO v_new_encounter;

    -- Synchronize linked OPD appointment status atomically (IPD admissions/beds untouched!)
    IF v_old_encounter.appointment_id IS NOT NULL
       AND v_appointment.id IS NOT NULL
       AND v_appointment.status = 'IN_PROGRESS'::public.appointment_status THEN
        UPDATE public.appointments
        SET
            status = 'COMPLETED'::public.appointment_status,
            updated_at = pg_catalog.now()
        WHERE id = v_old_encounter.appointment_id;
    END IF;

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
        'ENCOUNTER_COMPLETED',
        'encounters',
        p_encounter_id,
        pg_catalog.to_jsonb(v_old_encounter),
        pg_catalog.to_jsonb(v_new_encounter)
    );

    RETURN p_encounter_id;
END;
$$;


-- ─── 9. Coordinate update_appointment_status With Encounter Completion ────────
-- Preserves exact signature and all rules from migration 021 while preventing
-- an OPD appointment from being marked COMPLETED while its clinical encounter
-- is missing or still OPEN.

CREATE OR REPLACE FUNCTION public.update_appointment_status(
    p_appointment_id uuid,
    p_status public.appointment_status
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role text;
    v_appointment public.appointments%ROWTYPE;
BEGIN
    SELECT p.role::text
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN',
        'RECEPTIONIST',
        'DOCTOR'
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    SELECT a.*
    INTO v_appointment
    FROM public.appointments a
    WHERE a.id = p_appointment_id
    AND (
        v_role IN ('ADMIN', 'RECEPTIONIST')
        OR a.doctor_id = v_actor
    )
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Appointment not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_status IS NULL THEN
        RAISE EXCEPTION 'Invalid appointment status';
    END IF;

    IF v_role = 'RECEPTIONIST'
    AND p_status NOT IN (
        'CONFIRMED',
        'CANCELLED',
        'NO_SHOW'
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_role = 'DOCTOR'
    AND p_status NOT IN (
        'IN_PROGRESS',
        'COMPLETED'
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF NOT (
        (
            v_appointment.status = 'SCHEDULED'
            AND p_status IN (
                'CONFIRMED',
                'CANCELLED',
                'NO_SHOW',
                'IN_PROGRESS'
            )
        )
        OR (
            v_appointment.status = 'CONFIRMED'
            AND p_status IN (
                'IN_PROGRESS',
                'CANCELLED',
                'NO_SHOW'
            )
        )
        OR (
            v_appointment.status = 'IN_PROGRESS'
            AND p_status = 'COMPLETED'
        )
    ) THEN
        RAISE EXCEPTION
            'Invalid appointment status transition';
    END IF;

    IF p_status IN ('NO_SHOW', 'IN_PROGRESS')
    AND v_appointment.scheduled_at > pg_catalog.now() THEN
        RAISE EXCEPTION
            'Appointment time has not arrived';
    END IF;

    -- Prevent completing an appointment while its required clinical encounter is unfinished
    IF p_status = 'COMPLETED'::public.appointment_status THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.encounters e
            WHERE e.appointment_id = p_appointment_id
            AND e.status = 'COMPLETED'::public.encounter_status
        ) THEN
            RAISE EXCEPTION
                'Complete the clinical consultation encounter before marking this appointment completed';
        END IF;
    END IF;

    UPDATE public.appointments
    SET status = p_status,
        updated_at = pg_catalog.now()
    WHERE id = p_appointment_id;

    RETURN p_appointment_id;
END;
$$;


-- ─── 10. Coordinate transfer_patient & discharge_patient With Open Encounters ─
-- Preserves exact signatures, return types, lock ordering (admission-patient ->
-- wards -> beds -> admissions -> encounters), chk_discharge_after_admit, audit
-- logging, and trg_sync_bed_status bed synchronization from migration 023 while
-- preventing transfers or discharges from leaving unresolved OPEN encounters.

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

    -- 7. Lock order step 5: ensure no OPEN clinical encounter remains unresolved
    PERFORM 1
    FROM public.encounters e
    WHERE e.admission_id = p_admission_id
    AND e.status = 'OPEN'::public.encounter_status
    FOR UPDATE;

    IF FOUND THEN
        RAISE EXCEPTION 'Complete the open clinical encounter before transferring this patient';
    END IF;

    -- Ensure discharged_at strictly satisfies chk_discharge_after_admit
    v_transfer_ts := greatest(
        pg_catalog.clock_timestamp(),
        v_old_admission.admitted_at + interval '1 millisecond'
    );

    -- 8. Close original admission as TRANSFERRED; trg_sync_bed_status releases old bed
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

    -- 9. Create destination admission; trg_sync_bed_status marks destination bed OCCUPIED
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

    -- 10. Record audit trail for transfer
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

    -- 8. Lock order step 5: ensure no OPEN clinical encounter remains unresolved
    PERFORM 1
    FROM public.encounters e
    WHERE e.admission_id = p_admission_id
    AND e.status = 'OPEN'::public.encounter_status
    FOR UPDATE;

    IF FOUND THEN
        RAISE EXCEPTION 'Complete the open clinical encounter before discharging this patient';
    END IF;

    -- Ensure discharged_at strictly satisfies chk_discharge_after_admit
    v_discharge_ts := greatest(
        pg_catalog.clock_timestamp(),
        v_old_admission.admitted_at + interval '1 millisecond'
    );

    -- 9. Update admission to DISCHARGED; trg_sync_bed_status releases bed to AVAILABLE
    UPDATE public.admissions
    SET
        status = 'DISCHARGED'::public.admission_status,
        discharged_at = v_discharge_ts,
        discharge_summary = v_summary
    WHERE id = p_admission_id
    RETURNING * INTO v_new_admission;

    -- 10. Record audit trail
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


-- ─── 11. Harden Direct Table Privileges & Least-Privilege RLS on encounters ───

DO $$
DECLARE
    v_columns text;
BEGIN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON TABLE public.encounters
    FROM PUBLIC, anon, authenticated;

    SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
    INTO v_columns
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
    AND c.table_name = 'encounters';

    IF v_columns IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.encounters FROM PUBLIC, anon, authenticated',
            v_columns,
            v_columns
        );
    END IF;
END;
$$;

-- Replace overly broad migration 010 policies so direct SELECT cannot bypass
-- doctor-assigned, nurse-department, or patient-own scoping
DROP POLICY IF EXISTS "encounters: clinical read" ON public.encounters;
DROP POLICY IF EXISTS "encounters: doctor write" ON public.encounters;
DROP POLICY IF EXISTS "encounters: patient own read" ON public.encounters;
DROP POLICY IF EXISTS "encounters: admin read" ON public.encounters;
DROP POLICY IF EXISTS "encounters: doctor own read" ON public.encounters;
DROP POLICY IF EXISTS "encounters: nurse department active read" ON public.encounters;

CREATE POLICY "encounters: admin read"
ON public.encounters
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
);

CREATE POLICY "encounters: doctor own read"
ON public.encounters
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND doctor_id = (SELECT auth.uid())
);

CREATE POLICY "encounters: nurse department active read"
ON public.encounters
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'NURSE'::public.user_role
    AND admission_id IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.admissions adm
        JOIN public.wards w
            ON w.id = adm.ward_id
        JOIN public.staff_profiles sp
            ON sp.department_id = w.department_id
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE adm.id = public.encounters.admission_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "encounters: patient own read"
ON public.encounters
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND status = 'COMPLETED'::public.encounter_status
    AND EXISTS (
        SELECT 1
        FROM public.patients pt
        WHERE pt.id = public.encounters.patient_id
        AND pt.user_id = (SELECT auth.uid())
    )
);


-- ─── 12. Restrict & Grant RPC Execution ───────────────────────────────────────

REVOKE ALL ON FUNCTION public.get_doctor_assigned_patients()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_encounters()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_encounter_by_id(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_doctor_consultation_stats()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.start_opd_consultation(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.start_ipd_consultation(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_clinical_encounter(uuid, text, text, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.complete_clinical_encounter(uuid, text, text, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_appointment_status(uuid, public.appointment_status)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.transfer_patient(uuid, uuid, uuid, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.discharge_patient(uuid, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_doctor_assigned_patients()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_encounters()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_encounter_by_id(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_doctor_consultation_stats()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.start_opd_consultation(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.start_ipd_consultation(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_clinical_encounter(uuid, text, text, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.complete_clinical_encounter(uuid, text, text, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_appointment_status(uuid, public.appointment_status)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.transfer_patient(uuid, uuid, uuid, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.discharge_patient(uuid, text)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
