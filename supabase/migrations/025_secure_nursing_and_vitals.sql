-- =============================================================================
-- Migration 025: Secure Nursing Observations and Patient Vital Signs Management
-- MED ASSIST — Stage 7: Nursing and Vitals Management
-- Coordinate migration number (025) with teammates before applying in Supabase.
--
-- Security, Concurrency & Integrity Guarantees:
-- 1. All writes to public.vitals and public.nursing_notes execute exclusively
--    via SECURITY DEFINER RPCs with SET search_path = '', explicit active-profile
--    role verification, and server-derived actor (recorded_by / nurse_id) and
--    patient_id from the verified clinical encounter.
-- 2. Strict lock ordering preserves migrations 022, 023, and 024 without deadlock:
--      public.wards (FOR SHARE) -> public.admissions (FOR SHARE) ->
--      public.encounters (FOR SHARE)
--    Holding FOR SHARE on the active admission prevents concurrent discharge or
--    transfer from bypassing active-admission checks.
-- 3. Nurses are strictly scoped to currently ADMITTED patients in wards belonging
--    to their active assigned department (staff_profiles.department_id) and can
--    only attach new vitals or nursing notes to an OPEN encounter on an active
--    admission. Nurses cannot auto-create doctor encounters.
-- 4. Vitals validate data format and physical plausibility matching migration 004
--    CHECK constraints without rejecting genuine abnormal clinical readings.
-- 5. Broad migration 010 RLS policies on public.vitals and public.nursing_notes
--    are replaced with least-privilege role-scoped SELECT policies; every read
--    RPC and RLS policy verifies record.patient_id = encounter.patient_id (and
--    encounter.patient_id = admission.patient_id for IPD joins); direct
--    table/column writes (INSERT, UPDATE, DELETE, TRUNCATE) are revoked.
-- 6. Explicit audit trail entries (VITALS_RECORDED, NURSING_NOTE_CREATED) are
--    written to public.audit_logs (no audit_trigger exists on these tables).
-- =============================================================================

BEGIN;

-- ─── 0. Supporting Indexes for Encounter-Scoped Latest Lookups ────────────────

CREATE INDEX IF NOT EXISTS idx_vitals_encounter_recorded_at
    ON public.vitals (encounter_id, recorded_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_nursing_notes_encounter_noted_at
    ON public.nursing_notes (encounter_id, noted_at DESC, created_at DESC);


-- ─── 1. Exact Role-Scoped Nursing Dashboard Statistics (Uncapped) ─────────────

CREATE OR REPLACE FUNCTION public.get_nursing_dashboard_stats()
RETURNS TABLE (
    assigned_department_id uuid,
    assigned_department_name text,
    active_inpatients bigint,
    open_ipd_encounters bigint,
    vitals_today bigint,
    notes_today bigint,
    patients_with_vitals_today bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_dept_id uuid;
    v_dept_name text;
    v_today_ist date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'NURSE'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_role = 'NURSE'::public.user_role THEN
        SELECT sp.department_id, d.name
        INTO v_dept_id, v_dept_name
        FROM public.staff_profiles sp
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE sp.user_id = v_actor
        AND d.is_active = true;

        IF v_dept_id IS NULL THEN
            RETURN QUERY
            SELECT
                NULL::uuid,
                NULL::text,
                0::bigint,
                0::bigint,
                0::bigint,
                0::bigint,
                0::bigint;
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        v_dept_id,
        v_dept_name,
        (
            SELECT count(*)
            FROM public.admissions adm
            JOIN public.wards w
                ON w.id = adm.ward_id
            WHERE adm.status = 'ADMITTED'::public.admission_status
            AND (
                v_role = 'ADMIN'::public.user_role
                OR w.department_id = v_dept_id
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.encounters e
            JOIN public.admissions adm
                ON adm.id = e.admission_id
                AND adm.patient_id = e.patient_id
            JOIN public.wards w
                ON w.id = adm.ward_id
            WHERE e.status = 'OPEN'::public.encounter_status
            AND adm.status = 'ADMITTED'::public.admission_status
            AND (
                v_role = 'ADMIN'::public.user_role
                OR w.department_id = v_dept_id
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.vitals v
            JOIN public.encounters e
                ON e.id = v.encounter_id
                AND e.patient_id = v.patient_id
            JOIN public.admissions adm
                ON adm.id = e.admission_id
                AND adm.patient_id = e.patient_id
            JOIN public.wards w
                ON w.id = adm.ward_id
            WHERE adm.status = 'ADMITTED'::public.admission_status
            AND (v.recorded_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND (
                v_role = 'ADMIN'::public.user_role
                OR w.department_id = v_dept_id
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.nursing_notes nn
            JOIN public.encounters e
                ON e.id = nn.encounter_id
                AND e.patient_id = nn.patient_id
            JOIN public.admissions adm
                ON adm.id = e.admission_id
                AND adm.patient_id = e.patient_id
            JOIN public.wards w
                ON w.id = adm.ward_id
            WHERE adm.status = 'ADMITTED'::public.admission_status
            AND (nn.noted_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND (
                v_role = 'ADMIN'::public.user_role
                OR w.department_id = v_dept_id
            )
        )::bigint,
        (
            SELECT count(DISTINCT v.patient_id)
            FROM public.vitals v
            JOIN public.encounters e
                ON e.id = v.encounter_id
                AND e.patient_id = v.patient_id
            JOIN public.admissions adm
                ON adm.id = e.admission_id
                AND adm.patient_id = e.patient_id
            JOIN public.wards w
                ON w.id = adm.ward_id
            WHERE adm.status = 'ADMITTED'::public.admission_status
            AND (v.recorded_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND (
                v_role = 'ADMIN'::public.user_role
                OR w.department_id = v_dept_id
            )
        )::bigint;
END;
$$;


-- ─── 2. Assigned Active Inpatients With Encounter, Latest Vitals & Notes ──────
-- Strictly scoped to ADMITTED patients in the nurse's assigned active department
-- (or all active admissions for ADMIN). Does NOT expose unrestricted patients.

CREATE OR REPLACE FUNCTION public.get_nurse_assigned_patients()
RETURNS TABLE (
    admission_id uuid,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_blood_group text,
    patient_allergies text,
    doctor_id uuid,
    doctor_name text,
    ward_id uuid,
    ward_name text,
    ward_floor text,
    department_id uuid,
    department_name text,
    bed_id uuid,
    bed_number text,
    admitted_at timestamptz,
    admission_reason text,
    admission_status public.admission_status,
    open_encounter_id uuid,
    open_encounter_started_at timestamptz,
    latest_encounter_id uuid,
    latest_encounter_status public.encounter_status,
    latest_vital_id uuid,
    latest_vital_recorded_at timestamptz,
    latest_temperature_celsius numeric(5,2),
    latest_bp_systolic smallint,
    latest_bp_diastolic smallint,
    latest_heart_rate_bpm smallint,
    latest_respiratory_rate smallint,
    latest_oxygen_saturation numeric(5,2),
    latest_weight_kg numeric(6,2),
    latest_height_cm numeric(6,2),
    total_vitals_count bigint,
    total_notes_count bigint,
    latest_note_text text,
    latest_note_at timestamptz,
    latest_note_author text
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
        'NURSE'::public.user_role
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
        adm.id,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.blood_group,
        pt.allergies,
        adm.doctor_id,
        dr.full_name,
        w.id,
        w.name,
        w.floor,
        d.id,
        d.name,
        b.id,
        b.bed_number,
        adm.admitted_at,
        adm.admission_reason,
        adm.status,
        open_enc.id,
        open_enc.started_at,
        latest_enc.id,
        latest_enc.status,
        latest_v.id,
        latest_v.recorded_at,
        latest_v.temperature_celsius,
        latest_v.blood_pressure_systolic,
        latest_v.blood_pressure_diastolic,
        latest_v.heart_rate_bpm,
        latest_v.respiratory_rate,
        latest_v.oxygen_saturation,
        latest_v.weight_kg,
        latest_v.height_cm,
        coalesce(vital_stats.cnt, 0)::bigint,
        coalesce(note_stats.cnt, 0)::bigint,
        latest_n.note,
        latest_n.noted_at,
        latest_n.author_name
    FROM public.admissions adm
    JOIN public.patients pt
        ON pt.id = adm.patient_id
    JOIN public.profiles dr
        ON dr.id = adm.doctor_id
    JOIN public.wards w
        ON w.id = adm.ward_id
    JOIN public.departments d
        ON d.id = w.department_id
    JOIN public.beds b
        ON b.id = adm.bed_id
    LEFT JOIN LATERAL (
        SELECT e.id, e.started_at
        FROM public.encounters e
        WHERE e.admission_id = adm.id
        AND e.patient_id = adm.patient_id
        AND e.status = 'OPEN'::public.encounter_status
        ORDER BY e.started_at DESC
        LIMIT 1
    ) open_enc ON true
    LEFT JOIN LATERAL (
        SELECT e.id, e.status
        FROM public.encounters e
        WHERE e.admission_id = adm.id
        AND e.patient_id = adm.patient_id
        ORDER BY e.started_at DESC
        LIMIT 1
    ) latest_enc ON true
    LEFT JOIN LATERAL (
        SELECT
            v.id,
            v.recorded_at,
            v.temperature_celsius,
            v.blood_pressure_systolic,
            v.blood_pressure_diastolic,
            v.heart_rate_bpm,
            v.respiratory_rate,
            v.oxygen_saturation,
            v.weight_kg,
            v.height_cm
        FROM public.vitals v
        JOIN public.encounters e
            ON e.id = v.encounter_id
            AND e.patient_id = v.patient_id
        WHERE e.admission_id = adm.id
        AND e.patient_id = adm.patient_id
        ORDER BY v.recorded_at DESC, v.created_at DESC
        LIMIT 1
    ) latest_v ON true
    LEFT JOIN LATERAL (
        SELECT count(*) AS cnt
        FROM public.vitals v
        JOIN public.encounters e
            ON e.id = v.encounter_id
            AND e.patient_id = v.patient_id
        WHERE e.admission_id = adm.id
        AND e.patient_id = adm.patient_id
    ) vital_stats ON true
    LEFT JOIN LATERAL (
        SELECT count(*) AS cnt
        FROM public.nursing_notes nn
        JOIN public.encounters e
            ON e.id = nn.encounter_id
            AND e.patient_id = nn.patient_id
        WHERE e.admission_id = adm.id
        AND e.patient_id = adm.patient_id
    ) note_stats ON true
    LEFT JOIN LATERAL (
        SELECT
            nn.note,
            nn.noted_at,
            np.full_name AS author_name
        FROM public.nursing_notes nn
        JOIN public.encounters e
            ON e.id = nn.encounter_id
            AND e.patient_id = nn.patient_id
        JOIN public.profiles np
            ON np.id = nn.nurse_id
        WHERE e.admission_id = adm.id
        AND e.patient_id = adm.patient_id
        ORDER BY nn.noted_at DESC, nn.created_at DESC
        LIMIT 1
    ) latest_n ON true
    WHERE adm.status = 'ADMITTED'::public.admission_status
    AND (
        v_role = 'ADMIN'::public.user_role
        OR w.department_id = v_nurse_department_id
    )
    ORDER BY
        CASE WHEN open_enc.id IS NOT NULL THEN 0 ELSE 1 END,
        w.name ASC,
        b.bed_number ASC
    LIMIT 200;
END;
$$;


-- ─── 3. Retrieve Authorized Vital Signs History ───────────────────────────────

CREATE OR REPLACE FUNCTION public.get_patient_vitals(
    p_encounter_id uuid DEFAULT NULL,
    p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
    vital_id uuid,
    encounter_id uuid,
    encounter_type public.encounter_type,
    encounter_status public.encounter_status,
    admission_id uuid,
    ward_name text,
    bed_number text,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    recorded_by uuid,
    recorded_by_name text,
    recorded_by_role public.user_role,
    temperature_celsius numeric(5,2),
    blood_pressure_systolic smallint,
    blood_pressure_diastolic smallint,
    heart_rate_bpm smallint,
    respiratory_rate smallint,
    oxygen_saturation numeric(5,2),
    weight_kg numeric(6,2),
    height_cm numeric(6,2),
    notes text,
    recorded_at timestamptz,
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
        v.id,
        e.id,
        e.encounter_type,
        e.status,
        e.admission_id,
        w.name,
        b.bed_number,
        pt.id,
        pt.full_name,
        pt.mrn,
        v.recorded_by,
        rec.full_name,
        rec.role,
        v.temperature_celsius,
        v.blood_pressure_systolic,
        v.blood_pressure_diastolic,
        v.heart_rate_bpm,
        v.respiratory_rate,
        v.oxygen_saturation,
        v.weight_kg,
        v.height_cm,
        v.notes,
        v.recorded_at,
        v.created_at
    FROM public.vitals v
    JOIN public.encounters e
        ON e.id = v.encounter_id
        AND e.patient_id = v.patient_id
    JOIN public.patients pt
        ON pt.id = v.patient_id
    JOIN public.profiles rec
        ON rec.id = v.recorded_by
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
        AND adm.patient_id = e.patient_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    LEFT JOIN public.beds b
        ON b.id = adm.bed_id
    WHERE (p_encounter_id IS NULL OR v.encounter_id = p_encounter_id)
    AND (p_patient_id IS NULL OR v.patient_id = p_patient_id)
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
    ORDER BY v.recorded_at DESC, v.created_at DESC
    LIMIT 200;
END;
$$;


-- ─── 4. Retrieve Authorized Nursing Notes ─────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_nursing_notes(
    p_encounter_id uuid DEFAULT NULL,
    p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
    note_id uuid,
    encounter_id uuid,
    encounter_type public.encounter_type,
    encounter_status public.encounter_status,
    admission_id uuid,
    ward_name text,
    bed_number text,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    nurse_id uuid,
    nurse_name text,
    nurse_role public.user_role,
    note text,
    noted_at timestamptz,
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
        'NURSE'::public.user_role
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
        nn.id,
        e.id,
        e.encounter_type,
        e.status,
        e.admission_id,
        w.name,
        b.bed_number,
        pt.id,
        pt.full_name,
        pt.mrn,
        nn.nurse_id,
        np.full_name,
        np.role,
        nn.note,
        nn.noted_at,
        nn.created_at
    FROM public.nursing_notes nn
    JOIN public.encounters e
        ON e.id = nn.encounter_id
        AND e.patient_id = nn.patient_id
    JOIN public.patients pt
        ON pt.id = nn.patient_id
    JOIN public.profiles np
        ON np.id = nn.nurse_id
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
        AND adm.patient_id = e.patient_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    LEFT JOIN public.beds b
        ON b.id = adm.bed_id
    WHERE (p_encounter_id IS NULL OR nn.encounter_id = p_encounter_id)
    AND (p_patient_id IS NULL OR nn.patient_id = p_patient_id)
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
    )
    ORDER BY nn.noted_at DESC, nn.created_at DESC
    LIMIT 200;
END;
$$;


-- ─── 5. Record Patient Vital Signs (Authorized, Concurrency-Safe Write RPC) ───

CREATE OR REPLACE FUNCTION public.record_patient_vitals(
    p_encounter_id uuid,
    p_patient_id uuid DEFAULT NULL,
    p_temperature_celsius numeric DEFAULT NULL,
    p_blood_pressure_systolic smallint DEFAULT NULL,
    p_blood_pressure_diastolic smallint DEFAULT NULL,
    p_heart_rate_bpm smallint DEFAULT NULL,
    p_respiratory_rate smallint DEFAULT NULL,
    p_oxygen_saturation numeric DEFAULT NULL,
    p_weight_kg numeric DEFAULT NULL,
    p_height_cm numeric DEFAULT NULL,
    p_notes text DEFAULT NULL,
    p_recorded_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_nurse_department_id uuid;
    v_pre_admission_id uuid;
    v_pre_ward_id uuid;
    v_admission public.admissions%ROWTYPE;
    v_ward_department_id uuid;
    v_encounter public.encounters%ROWTYPE;
    v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
    v_recorded_at timestamptz;
    v_new_vital public.vitals%ROWTYPE;
BEGIN
    -- 1. Verify active authorized clinical role
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'NURSE'::public.user_role,
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_encounter_id IS NULL THEN
        RAISE EXCEPTION 'Clinical encounter is required';
    END IF;

    -- 2. Validate that at least one measurement is provided and physically plausible
    IF p_temperature_celsius IS NULL
       AND p_blood_pressure_systolic IS NULL
       AND p_blood_pressure_diastolic IS NULL
       AND p_heart_rate_bpm IS NULL
       AND p_respiratory_rate IS NULL
       AND p_oxygen_saturation IS NULL
       AND p_weight_kg IS NULL
       AND p_height_cm IS NULL THEN
        RAISE EXCEPTION 'Provide at least one vital sign measurement';
    END IF;

    IF p_temperature_celsius IS NOT NULL
       AND (p_temperature_celsius < 25 OR p_temperature_celsius > 45) THEN
        RAISE EXCEPTION 'Temperature must be between 25 and 45 degrees Celsius';
    END IF;

    IF (p_blood_pressure_systolic IS NULL) <> (p_blood_pressure_diastolic IS NULL) THEN
        RAISE EXCEPTION 'Provide both systolic and diastolic blood pressure values';
    END IF;

    IF p_blood_pressure_systolic IS NOT NULL
       AND (p_blood_pressure_systolic < 50 OR p_blood_pressure_systolic > 300) THEN
        RAISE EXCEPTION 'Systolic blood pressure must be between 50 and 300 mmHg';
    END IF;

    IF p_blood_pressure_diastolic IS NOT NULL
       AND (p_blood_pressure_diastolic < 20 OR p_blood_pressure_diastolic > 200) THEN
        RAISE EXCEPTION 'Diastolic blood pressure must be between 20 and 200 mmHg';
    END IF;

    IF p_blood_pressure_systolic IS NOT NULL
       AND p_blood_pressure_diastolic IS NOT NULL
       AND p_blood_pressure_systolic <= p_blood_pressure_diastolic THEN
        RAISE EXCEPTION 'Systolic blood pressure must be greater than diastolic blood pressure';
    END IF;

    IF p_heart_rate_bpm IS NOT NULL
       AND (p_heart_rate_bpm < 20 OR p_heart_rate_bpm > 300) THEN
        RAISE EXCEPTION 'Heart rate must be between 20 and 300 bpm';
    END IF;

    IF p_respiratory_rate IS NOT NULL
       AND (p_respiratory_rate < 4 OR p_respiratory_rate > 60) THEN
        RAISE EXCEPTION 'Respiratory rate must be between 4 and 60 breaths per minute';
    END IF;

    IF p_oxygen_saturation IS NOT NULL
       AND (p_oxygen_saturation < 50 OR p_oxygen_saturation > 100) THEN
        RAISE EXCEPTION 'Oxygen saturation must be between 50 and 100 percent';
    END IF;

    IF p_weight_kg IS NOT NULL
       AND (p_weight_kg < 0.5 OR p_weight_kg > 500) THEN
        RAISE EXCEPTION 'Weight must be between 0.5 and 500 kg';
    END IF;

    IF p_height_cm IS NOT NULL
       AND (p_height_cm < 20 OR p_height_cm > 300) THEN
        RAISE EXCEPTION 'Height must be between 20 and 300 cm';
    END IF;

    IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
        RAISE EXCEPTION 'Vitals notes cannot exceed 1000 characters';
    END IF;

    -- 3. Verify nurse's active assigned department before locking records
    IF v_role = 'NURSE'::public.user_role THEN
        SELECT sp.department_id
        INTO v_nurse_department_id
        FROM public.staff_profiles sp
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE sp.user_id = v_actor
        AND d.is_active = true
        FOR SHARE;

        IF v_nurse_department_id IS NULL THEN
            RAISE EXCEPTION 'No active department assigned to your staff profile'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- 4. Unlocked pre-lookup to preserve strict lock order: wards -> admissions -> encounters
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

    -- 5. Lock order step 1: lock ward FOR SHARE before admission (matches 022/023)
    IF v_pre_ward_id IS NOT NULL THEN
        SELECT w.department_id
        INTO v_ward_department_id
        FROM public.wards w
        WHERE w.id = v_pre_ward_id
        FOR SHARE;
    END IF;

    -- 6. Lock order step 2: lock linked admission FOR SHARE to block concurrent
    --    discharge/transfer from bypassing active-admission validation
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
            RAISE EXCEPTION 'Vitals cannot be recorded for a discharged or transferred admission';
        END IF;
    END IF;

    -- 7. Lock order step 3: lock clinical encounter FOR SHARE and re-verify state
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

    IF v_encounter.status <> 'OPEN'::public.encounter_status THEN
        RAISE EXCEPTION 'Vitals can only be recorded on an open clinical encounter';
    END IF;

    IF v_encounter.admission_id IS NOT NULL
       AND v_admission.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Encounter patient does not match the linked admission';
    END IF;

    IF p_patient_id IS NOT NULL AND p_patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Patient does not match the selected clinical encounter';
    END IF;

    -- 8. Enforce role-specific authorization
    IF v_role = 'NURSE'::public.user_role THEN
        IF v_encounter.admission_id IS NULL
           OR v_ward_department_id IS DISTINCT FROM v_nurse_department_id THEN
            RAISE EXCEPTION 'Permission denied'
                USING ERRCODE = '42501';
        END IF;
    ELSIF v_role = 'DOCTOR'::public.user_role THEN
        IF v_encounter.doctor_id <> v_actor THEN
            RAISE EXCEPTION 'Permission denied'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- 9. Validate recording timestamp
    v_recorded_at := coalesce(p_recorded_at, pg_catalog.now());

    IF v_recorded_at > pg_catalog.now() + interval '5 minutes' THEN
        RAISE EXCEPTION 'Recorded date and time cannot be in the future';
    END IF;

    IF v_recorded_at < v_encounter.started_at - interval '5 minutes' THEN
        RAISE EXCEPTION 'Recorded date and time cannot be earlier than the encounter start time';
    END IF;

    -- 10. Insert vital signs using server-derived patient_id and recorded_by
    INSERT INTO public.vitals (
        encounter_id,
        patient_id,
        recorded_by,
        temperature_celsius,
        blood_pressure_systolic,
        blood_pressure_diastolic,
        heart_rate_bpm,
        respiratory_rate,
        oxygen_saturation,
        weight_kg,
        height_cm,
        notes,
        recorded_at
    )
    VALUES (
        v_encounter.id,
        v_encounter.patient_id,
        v_actor,
        p_temperature_celsius,
        p_blood_pressure_systolic,
        p_blood_pressure_diastolic,
        p_heart_rate_bpm,
        p_respiratory_rate,
        p_oxygen_saturation,
        p_weight_kg,
        p_height_cm,
        v_notes,
        v_recorded_at
    )
    RETURNING * INTO v_new_vital;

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
        'VITALS_RECORDED',
        'vitals',
        v_new_vital.id,
        pg_catalog.to_jsonb(v_new_vital)
    );

    RETURN v_new_vital.id;
END;
$$;


-- ─── 6. Record Nursing Note (Authorized, Concurrency-Safe Write RPC) ──────────

CREATE OR REPLACE FUNCTION public.record_nursing_note(
    p_encounter_id uuid,
    p_note text,
    p_patient_id uuid DEFAULT NULL,
    p_noted_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_nurse_department_id uuid;
    v_pre_admission_id uuid;
    v_pre_ward_id uuid;
    v_admission public.admissions%ROWTYPE;
    v_ward_department_id uuid;
    v_encounter public.encounters%ROWTYPE;
    v_note text := btrim(coalesce(p_note, ''));
    v_noted_at timestamptz;
    v_new_note public.nursing_notes%ROWTYPE;
BEGIN
    -- 1. Verify active NURSE or ADMIN role
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'NURSE'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_encounter_id IS NULL THEN
        RAISE EXCEPTION 'Clinical encounter is required';
    END IF;

    IF char_length(v_note) < 3 OR char_length(v_note) > 2000 THEN
        RAISE EXCEPTION 'Nursing note must be between 3 and 2000 characters';
    END IF;

    -- 2. Verify nurse's active assigned department
    IF v_role = 'NURSE'::public.user_role THEN
        SELECT sp.department_id
        INTO v_nurse_department_id
        FROM public.staff_profiles sp
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE sp.user_id = v_actor
        AND d.is_active = true
        FOR SHARE;

        IF v_nurse_department_id IS NULL THEN
            RAISE EXCEPTION 'No active department assigned to your staff profile'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- 3. Unlocked pre-lookup to enforce strict lock order: wards -> admissions -> encounters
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

    -- 4. Lock order step 1: lock ward FOR SHARE before admission (matches 022/023)
    IF v_pre_ward_id IS NOT NULL THEN
        SELECT w.department_id
        INTO v_ward_department_id
        FROM public.wards w
        WHERE w.id = v_pre_ward_id
        FOR SHARE;
    END IF;

    -- 5. Lock order step 2: lock linked admission FOR SHARE to prevent concurrent
    --    discharge or transfer from bypassing active-admission checks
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
            RAISE EXCEPTION 'Nursing notes cannot be added to a discharged or transferred admission';
        END IF;
    END IF;

    -- 6. Lock order step 3: lock clinical encounter FOR SHARE and verify state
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

    IF v_encounter.status <> 'OPEN'::public.encounter_status THEN
        RAISE EXCEPTION 'Nursing notes can only be added to an open clinical encounter';
    END IF;

    IF v_encounter.admission_id IS NOT NULL
       AND v_admission.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Encounter patient does not match the linked admission';
    END IF;

    IF p_patient_id IS NOT NULL AND p_patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Patient does not match the selected clinical encounter';
    END IF;

    -- 7. Enforce nursing department scope
    IF v_role = 'NURSE'::public.user_role THEN
        IF v_encounter.admission_id IS NULL
           OR v_ward_department_id IS DISTINCT FROM v_nurse_department_id THEN
            RAISE EXCEPTION 'Permission denied'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- 8. Validate note timestamp
    v_noted_at := coalesce(p_noted_at, pg_catalog.now());

    IF v_noted_at > pg_catalog.now() + interval '5 minutes' THEN
        RAISE EXCEPTION 'Note date and time cannot be in the future';
    END IF;

    IF v_noted_at < v_encounter.started_at - interval '5 minutes' THEN
        RAISE EXCEPTION 'Note date and time cannot be earlier than the encounter start time';
    END IF;

    -- 9. Insert nursing note using server-derived patient_id and nurse_id
    INSERT INTO public.nursing_notes (
        encounter_id,
        patient_id,
        nurse_id,
        note,
        noted_at
    )
    VALUES (
        v_encounter.id,
        v_encounter.patient_id,
        v_actor,
        v_note,
        v_noted_at
    )
    RETURNING * INTO v_new_note;

    -- 10. Record audit trail
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'NURSING_NOTE_CREATED',
        'nursing_notes',
        v_new_note.id,
        pg_catalog.to_jsonb(v_new_note)
    );

    RETURN v_new_note.id;
END;
$$;


-- ─── 7. Harden Direct Table Privileges & Least-Privilege RLS ──────────────────

DO $$
DECLARE
    v_vital_cols text;
    v_note_cols text;
BEGIN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON TABLE public.vitals
    FROM PUBLIC, anon, authenticated;

    REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON TABLE public.nursing_notes
    FROM PUBLIC, anon, authenticated;

    SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
    INTO v_vital_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
    AND c.table_name = 'vitals';

    IF v_vital_cols IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.vitals FROM PUBLIC, anon, authenticated',
            v_vital_cols,
            v_vital_cols
        );
    END IF;

    SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
    INTO v_note_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
    AND c.table_name = 'nursing_notes';

    IF v_note_cols IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.nursing_notes FROM PUBLIC, anon, authenticated',
            v_note_cols,
            v_note_cols
        );
    END IF;
END;
$$;

-- Replace overly broad migration 010 policies on public.vitals
DROP POLICY IF EXISTS "vitals: clinical read" ON public.vitals;
DROP POLICY IF EXISTS "vitals: patient own read" ON public.vitals;
DROP POLICY IF EXISTS "vitals: clinical write" ON public.vitals;
DROP POLICY IF EXISTS "vitals: admin read" ON public.vitals;
DROP POLICY IF EXISTS "vitals: doctor own encounter read" ON public.vitals;
DROP POLICY IF EXISTS "vitals: nurse department active read" ON public.vitals;
DROP POLICY IF EXISTS "vitals: patient own completed read" ON public.vitals;

CREATE POLICY "vitals: admin read"
ON public.vitals
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = public.vitals.encounter_id
        AND e.patient_id = public.vitals.patient_id
    )
);

CREATE POLICY "vitals: doctor own encounter read"
ON public.vitals
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = public.vitals.encounter_id
        AND e.patient_id = public.vitals.patient_id
        AND e.doctor_id = (SELECT auth.uid())
    )
);

CREATE POLICY "vitals: nurse department active read"
ON public.vitals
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
        WHERE e.id = public.vitals.encounter_id
        AND e.patient_id = public.vitals.patient_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "vitals: patient own completed read"
ON public.vitals
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        JOIN public.patients pt
            ON pt.id = e.patient_id
        WHERE e.id = public.vitals.encounter_id
        AND e.patient_id = public.vitals.patient_id
        AND e.status = 'COMPLETED'::public.encounter_status
        AND pt.user_id = (SELECT auth.uid())
    )
);

-- Replace overly broad migration 010 policies on public.nursing_notes
DROP POLICY IF EXISTS "nursing_notes: nursing read" ON public.nursing_notes;
DROP POLICY IF EXISTS "nursing_notes: nursing write" ON public.nursing_notes;
DROP POLICY IF EXISTS "nursing_notes: admin read" ON public.nursing_notes;
DROP POLICY IF EXISTS "nursing_notes: doctor own encounter read" ON public.nursing_notes;
DROP POLICY IF EXISTS "nursing_notes: nurse department active read" ON public.nursing_notes;

CREATE POLICY "nursing_notes: admin read"
ON public.nursing_notes
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = public.nursing_notes.encounter_id
        AND e.patient_id = public.nursing_notes.patient_id
    )
);

CREATE POLICY "nursing_notes: doctor own encounter read"
ON public.nursing_notes
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = public.nursing_notes.encounter_id
        AND e.patient_id = public.nursing_notes.patient_id
        AND e.doctor_id = (SELECT auth.uid())
    )
);

CREATE POLICY "nursing_notes: nurse department active read"
ON public.nursing_notes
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
        WHERE e.id = public.nursing_notes.encounter_id
        AND e.patient_id = public.nursing_notes.patient_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);


-- ─── 8. Restrict & Grant RPC Execution ────────────────────────────────────────

REVOKE ALL ON FUNCTION public.get_nursing_dashboard_stats()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_nurse_assigned_patients()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_patient_vitals(uuid, uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_nursing_notes(uuid, uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.record_patient_vitals(
    uuid, uuid, numeric, smallint, smallint, smallint, smallint, numeric, numeric, numeric, text, timestamptz
)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.record_nursing_note(uuid, text, uuid, timestamptz)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_nursing_dashboard_stats()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_nurse_assigned_patients()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_patient_vitals(uuid, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_nursing_notes(uuid, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.record_patient_vitals(
    uuid, uuid, numeric, smallint, smallint, smallint, smallint, numeric, numeric, numeric, text, timestamptz
)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.record_nursing_note(uuid, text, uuid, timestamptz)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
