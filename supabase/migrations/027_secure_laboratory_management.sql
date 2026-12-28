-- =============================================================================
-- Migration 027: Secure Laboratory Test Ordering, Processing & Results
-- MED ASSIST — Stage 9: Laboratory Management
-- Coordinate migration number (027) with teammates (Tauz) before applying.
--
-- Security, Atomicity & Lifecycle Guarantees:
-- 1. Strict role separation:
--      - Only active DOCTOR profiles can create laboratory orders for their own
--        OPEN clinical encounters via public.create_lab_order().
--      - Only active LAB_STAFF profiles can process orders (PENDING -> IN_PROGRESS)
--        and record/finalize results via public.record_lab_result().
--      - Only active ADMIN profiles can manage the public.lab_tests catalog via
--        create_lab_test() / update_lab_test() (soft deactivation only; no DELETE).
--      - Administrators have read-only oversight on orders/results and cannot
--        impersonate doctors or lab technologists.
-- 2. Independent laboratory processing after consultation completion:
--      - Doctors may complete clinical encounters while ordered lab tests are
--        PENDING or IN_PROGRESS.
--      - Lab staff may process and finalize results independently after the
--        associated consultation completes (or an IPD patient is discharged).
-- 3. Fixes migration 006 sync_lab_order_status() trigger so inserting initial
--    pending lab_results (resulted_at IS NULL) keeps new orders PENDING instead
--    of prematurely flipping them to IN_PROGRESS, while auto-completing orders
--    once every requested test has resulted_at IS NOT NULL.
-- 4. Immutability triggers protect clinical order references and finalized
--    results (resulted_at IS NOT NULL) from silent overwrites.
-- 5. Narrow SECURITY DEFINER helper public.is_valid_lab_encounter() enables
--    LAB_STAFF and ADMIN RLS policies to verify encounter_id <-> patient_id
--    integrity WITHOUT granting lab staff read access to public.encounters.
-- 6. All direct table/column writes on public.lab_tests, public.lab_orders, and
--    public.lab_results are revoked; all mutations flow through SECURITY DEFINER
--    RPCs with SET search_path = '' and explicit audit_logs entries.
-- 7. Billing/invoice charges are NOT generated here; stable lab_order_id,
--    lab_result_id, and lab_test_id (with catalog price) are preserved for Tauz.
-- =============================================================================

BEGIN;

-- ─── 0. Integrity & Performance Indexes ───────────────────────────────────────

CREATE UNIQUE INDEX IF NOT EXISTS idx_lab_results_unique_order_test
    ON public.lab_results (lab_order_id, lab_test_id);

CREATE INDEX IF NOT EXISTS idx_lab_orders_ordered_by_at
    ON public.lab_orders (ordered_by, ordered_at DESC);

CREATE INDEX IF NOT EXISTS idx_lab_results_resulted_at
    ON public.lab_results (resulted_at DESC)
    WHERE resulted_at IS NOT NULL;


-- ─── 1. Lifecycle Sync & Immutability Triggers ────────────────────────────────

-- Fix migration 006 trigger: preserve PENDING status when initial pending test
-- lines (resulted_at IS NULL) are inserted; advance to IN_PROGRESS on draft
-- edits or partial finalization; advance to COMPLETED only when all test lines
-- have resulted_at IS NOT NULL.
CREATE OR REPLACE FUNCTION public.sync_lab_order_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_total_count integer;
    v_pending_count integer;
BEGIN
    SELECT
        count(*),
        count(*) FILTER (WHERE lr.resulted_at IS NULL)
    INTO v_total_count, v_pending_count
    FROM public.lab_results lr
    WHERE lr.lab_order_id = NEW.lab_order_id;

    IF v_total_count > 0 AND v_pending_count = 0 THEN
        UPDATE public.lab_orders
        SET
            status = 'COMPLETED'::public.lab_order_status,
            updated_at = pg_catalog.now()
        WHERE id = NEW.lab_order_id
        AND status <> 'CANCELLED'::public.lab_order_status
        AND status <> 'COMPLETED'::public.lab_order_status;
    ELSIF TG_OP = 'UPDATE'
       AND (
           NEW.resulted_at IS NOT NULL
           OR NEW.value IS DISTINCT FROM OLD.value
           OR NEW.notes IS DISTINCT FROM OLD.notes
       ) THEN
        UPDATE public.lab_orders
        SET
            status = 'IN_PROGRESS'::public.lab_order_status,
            updated_at = pg_catalog.now()
        WHERE id = NEW.lab_order_id
        AND status = 'PENDING'::public.lab_order_status;
    END IF;

    RETURN NEW;
END;
$$;

-- Explicitly re-bind trg_sync_lab_order_status to guarantee invocation of the
-- updated public.sync_lab_order_status() function.
DROP TRIGGER IF EXISTS trg_sync_lab_order_status ON public.lab_results;

CREATE TRIGGER trg_sync_lab_order_status
    AFTER INSERT OR UPDATE ON public.lab_results
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_lab_order_status();

-- Protect immutable lab_test interpretive fields once referenced by any lab_result
CREATE OR REPLACE FUNCTION public.protect_ordered_lab_test_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF (
        NEW.name IS DISTINCT FROM OLD.name
        OR NEW.code IS DISTINCT FROM OLD.code
        OR NEW.unit IS DISTINCT FROM OLD.unit
        OR NEW.normal_range IS DISTINCT FROM OLD.normal_range
    ) AND EXISTS (
        SELECT 1
        FROM public.lab_results lr
        WHERE lr.lab_test_id = OLD.id
    ) THEN
        RAISE EXCEPTION 'Cannot modify test name, code, unit, or reference range once the test has been ordered. Deactivate this test and create a new catalog entry instead.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lab_tests_protect_ordered_fields ON public.lab_tests;

CREATE TRIGGER trg_lab_tests_protect_ordered_fields
    BEFORE UPDATE ON public.lab_tests
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_ordered_lab_test_fields();

-- Protect immutable lab_order references and finalized terminal statuses
CREATE OR REPLACE FUNCTION public.protect_lab_order_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.encounter_id IS DISTINCT FROM OLD.encounter_id
       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
       OR NEW.ordered_by IS DISTINCT FROM OLD.ordered_by
       OR NEW.ordered_at IS DISTINCT FROM OLD.ordered_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Laboratory order references and creation metadata are immutable';
    END IF;

    IF OLD.status IN (
        'COMPLETED'::public.lab_order_status,
        'CANCELLED'::public.lab_order_status
    ) AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Completed or cancelled laboratory orders cannot change status';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lab_orders_protect_fields ON public.lab_orders;

CREATE TRIGGER trg_lab_orders_protect_fields
    BEFORE UPDATE ON public.lab_orders
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_lab_order_fields();

-- Protect immutable lab_result links and lock finalized results (resulted_at IS NOT NULL)
CREATE OR REPLACE FUNCTION public.protect_finalized_lab_result()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.lab_order_id IS DISTINCT FROM OLD.lab_order_id
       OR NEW.lab_test_id IS DISTINCT FROM OLD.lab_test_id
       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Laboratory result references are immutable';
    END IF;

    IF OLD.resulted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Finalized laboratory results cannot be modified';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lab_results_protect_finalized ON public.lab_results;

CREATE TRIGGER trg_lab_results_protect_finalized
    BEFORE UPDATE ON public.lab_results
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_finalized_lab_result();


-- ─── 2. Narrow Encounter-Verification Helper for Lab & Admin RLS ──────────────
-- Verifies encounter_id <-> patient_id integrity without exposing public.encounters
-- clinical content to LAB_STAFF.

CREATE OR REPLACE FUNCTION public.is_valid_lab_encounter(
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
        'LAB_STAFF'::public.user_role
    )
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = p_encounter_id
        AND e.patient_id = p_patient_id
    );
$$;


-- ─── 3. Exact Role-Scoped Laboratory Dashboard Statistics (Uncapped) ──────────

CREATE OR REPLACE FUNCTION public.get_lab_dashboard_stats()
RETURNS TABLE (
    total_orders bigint,
    pending_orders bigint,
    in_progress_orders bigint,
    completed_orders bigint,
    cancelled_orders bigint,
    orders_today bigint,
    pending_results bigint,
    finalized_results_today bigint,
    critical_results bigint,
    active_tests bigint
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
        'LAB_STAFF'::public.user_role,
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
               OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lo.status = 'PENDING'::public.lab_order_status
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lo.status = 'IN_PROGRESS'::public.lab_order_status
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lo.status = 'COMPLETED'::public.lab_order_status
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lo.status = 'CANCELLED'::public.lab_order_status
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_orders lo
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE (lo.ordered_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_results lr
            JOIN public.lab_orders lo
                ON lo.id = lr.lab_order_id
                AND lo.patient_id = lr.patient_id
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lr.resulted_at IS NULL
            AND lo.status IN (
                'PENDING'::public.lab_order_status,
                'IN_PROGRESS'::public.lab_order_status
            )
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_results lr
            JOIN public.lab_orders lo
                ON lo.id = lr.lab_order_id
                AND lo.patient_id = lr.patient_id
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lr.resulted_at IS NOT NULL
            AND (lr.resulted_at AT TIME ZONE 'Asia/Kolkata')::date = v_today_ist
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_results lr
            JOIN public.lab_orders lo
                ON lo.id = lr.lab_order_id
                AND lo.patient_id = lr.patient_id
            JOIN public.encounters e
                ON e.id = lo.encounter_id
                AND e.patient_id = lo.patient_id
            WHERE lr.resulted_at IS NOT NULL
            AND lr.status = 'CRITICAL'::public.lab_result_status
            AND (
                v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
                OR (lo.ordered_by = v_actor AND e.doctor_id = v_actor)
            )
        )::bigint,
        (
            SELECT count(*)
            FROM public.lab_tests lt
            WHERE lt.is_active = true
        )::bigint;
END;
$$;


-- ─── 4. Retrieve Role-Scoped Laboratory Orders ────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_lab_orders(
    p_encounter_id uuid DEFAULT NULL,
    p_patient_id uuid DEFAULT NULL,
    p_status public.lab_order_status DEFAULT NULL
)
RETURNS TABLE (
    lab_order_id uuid,
    encounter_id uuid,
    encounter_type public.encounter_type,
    encounter_status public.encounter_status,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_date_of_birth date,
    ordered_by uuid,
    doctor_name text,
    department_name text,
    status public.lab_order_status,
    notes text,
    ordered_at timestamptz,
    updated_at timestamptz,
    test_count bigint,
    finalized_count bigint,
    pending_count bigint,
    critical_count bigint,
    test_names text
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
        'LAB_STAFF'::public.user_role,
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
        lo.id,
        e.id,
        e.encounter_type,
        e.status,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.date_of_birth,
        lo.ordered_by,
        dr.full_name,
        coalesce(appt_dept.name, adm_dept.name, staff_dept.name, 'General'),
        lo.status,
        lo.notes,
        lo.ordered_at,
        lo.updated_at,
        coalesce(rs.total_cnt, 0)::bigint,
        coalesce(rs.finalized_cnt, 0)::bigint,
        coalesce(rs.pending_cnt, 0)::bigint,
        coalesce(rs.critical_cnt, 0)::bigint,
        coalesce(rs.names_csv, '')
    FROM public.lab_orders lo
    JOIN public.encounters e
        ON e.id = lo.encounter_id
        AND e.patient_id = lo.patient_id
    JOIN public.patients pt
        ON pt.id = lo.patient_id
    JOIN public.profiles dr
        ON dr.id = lo.ordered_by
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
    LEFT JOIN LATERAL (
        SELECT
            count(*) AS total_cnt,
            count(*) FILTER (WHERE lr.resulted_at IS NOT NULL) AS finalized_cnt,
            count(*) FILTER (WHERE lr.resulted_at IS NULL) AS pending_cnt,
            count(*) FILTER (
                WHERE lr.resulted_at IS NOT NULL
                AND lr.status = 'CRITICAL'::public.lab_result_status
            ) AS critical_cnt,
            pg_catalog.string_agg(lt.name, ', ' ORDER BY lt.name) AS names_csv
        FROM public.lab_results lr
        JOIN public.lab_tests lt
            ON lt.id = lr.lab_test_id
        WHERE lr.lab_order_id = lo.id
        AND lr.patient_id = lo.patient_id
    ) rs ON true
    WHERE (p_encounter_id IS NULL OR lo.encounter_id = p_encounter_id)
    AND (p_patient_id IS NULL OR lo.patient_id = p_patient_id)
    AND (p_status IS NULL OR lo.status = p_status)
    AND (
        v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND lo.ordered_by = v_actor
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
            AND lo.status = 'COMPLETED'::public.lab_order_status
            AND e.status = 'COMPLETED'::public.encounter_status
        )
    )
    ORDER BY
        CASE
            WHEN lo.status = 'PENDING'::public.lab_order_status THEN 0
            WHEN lo.status = 'IN_PROGRESS'::public.lab_order_status THEN 1
            ELSE 2
        END,
        lo.ordered_at DESC,
        lo.id DESC
    LIMIT 200;
END;
$$;


-- ─── 5. Retrieve Single Laboratory Order by ID (Uncapped Detail RPC) ──────────

CREATE OR REPLACE FUNCTION public.get_lab_order_by_id(
    p_lab_order_id uuid
)
RETURNS TABLE (
    lab_order_id uuid,
    encounter_id uuid,
    encounter_type public.encounter_type,
    encounter_status public.encounter_status,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    patient_gender public.gender,
    patient_date_of_birth date,
    ordered_by uuid,
    doctor_name text,
    department_name text,
    status public.lab_order_status,
    notes text,
    ordered_at timestamptz,
    updated_at timestamptz,
    test_count bigint,
    finalized_count bigint,
    pending_count bigint,
    critical_count bigint,
    test_names text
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
        'LAB_STAFF'::public.user_role,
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
        lo.id,
        e.id,
        e.encounter_type,
        e.status,
        pt.id,
        pt.full_name,
        pt.mrn,
        pt.gender,
        pt.date_of_birth,
        lo.ordered_by,
        dr.full_name,
        coalesce(appt_dept.name, adm_dept.name, staff_dept.name, 'General'),
        lo.status,
        lo.notes,
        lo.ordered_at,
        lo.updated_at,
        coalesce(rs.total_cnt, 0)::bigint,
        coalesce(rs.finalized_cnt, 0)::bigint,
        coalesce(rs.pending_cnt, 0)::bigint,
        coalesce(rs.critical_cnt, 0)::bigint,
        coalesce(rs.names_csv, '')
    FROM public.lab_orders lo
    JOIN public.encounters e
        ON e.id = lo.encounter_id
        AND e.patient_id = lo.patient_id
    JOIN public.patients pt
        ON pt.id = lo.patient_id
    JOIN public.profiles dr
        ON dr.id = lo.ordered_by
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
    LEFT JOIN LATERAL (
        SELECT
            count(*) AS total_cnt,
            count(*) FILTER (WHERE lr.resulted_at IS NOT NULL) AS finalized_cnt,
            count(*) FILTER (WHERE lr.resulted_at IS NULL) AS pending_cnt,
            count(*) FILTER (
                WHERE lr.resulted_at IS NOT NULL
                AND lr.status = 'CRITICAL'::public.lab_result_status
            ) AS critical_cnt,
            pg_catalog.string_agg(lt.name, ', ' ORDER BY lt.name) AS names_csv
        FROM public.lab_results lr
        JOIN public.lab_tests lt
            ON lt.id = lr.lab_test_id
        WHERE lr.lab_order_id = lo.id
        AND lr.patient_id = lo.patient_id
    ) rs ON true
    WHERE lo.id = p_lab_order_id
    AND (
        v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND lo.ordered_by = v_actor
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
            AND lo.status = 'COMPLETED'::public.lab_order_status
            AND e.status = 'COMPLETED'::public.encounter_status
        )
    )
    LIMIT 1;
END;
$$;


-- ─── 6. Retrieve Authorized Laboratory Results ────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_lab_results(
    p_lab_order_id uuid DEFAULT NULL,
    p_patient_id uuid DEFAULT NULL,
    p_status public.lab_result_status DEFAULT NULL,
    p_only_finalized boolean DEFAULT false
)
RETURNS TABLE (
    result_id uuid,
    lab_order_id uuid,
    order_status public.lab_order_status,
    ordered_at timestamptz,
    encounter_id uuid,
    lab_test_id uuid,
    test_name text,
    test_code text,
    test_category text,
    catalog_unit text,
    catalog_normal_range text,
    turnaround_hours smallint,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    ordered_by uuid,
    doctor_name text,
    value text,
    unit text,
    status public.lab_result_status,
    interpreted_by uuid,
    interpreted_by_name text,
    notes text,
    resulted_at timestamptz,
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
        'LAB_STAFF'::public.user_role,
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
        lr.id,
        lo.id,
        lo.status,
        lo.ordered_at,
        e.id,
        lt.id,
        lt.name,
        lt.code,
        lt.category,
        lt.unit,
        lt.normal_range,
        lt.turnaround_hours,
        pt.id,
        pt.full_name,
        pt.mrn,
        lo.ordered_by,
        dr.full_name,
        CASE
            WHEN lr.resulted_at IS NOT NULL
                 OR v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
            THEN lr.value
            ELSE NULL
        END,
        coalesce(lr.unit, lt.unit),
        CASE
            WHEN lr.resulted_at IS NOT NULL THEN lr.status
            WHEN lr.value IS NOT NULL
                 AND v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
            THEN lr.status
            ELSE NULL::public.lab_result_status
        END,
        CASE
            WHEN lr.resulted_at IS NOT NULL
                 OR v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
            THEN lr.interpreted_by
            ELSE NULL
        END,
        CASE
            WHEN lr.resulted_at IS NOT NULL
                 OR v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
            THEN tech.full_name
            ELSE NULL
        END,
        CASE
            WHEN lr.resulted_at IS NOT NULL
                 OR v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
            THEN lr.notes
            ELSE NULL
        END,
        lr.resulted_at,
        lr.updated_at
    FROM public.lab_results lr
    JOIN public.lab_orders lo
        ON lo.id = lr.lab_order_id
        AND lo.patient_id = lr.patient_id
    JOIN public.encounters e
        ON e.id = lo.encounter_id
        AND e.patient_id = lo.patient_id
    JOIN public.lab_tests lt
        ON lt.id = lr.lab_test_id
    JOIN public.patients pt
        ON pt.id = lr.patient_id
    JOIN public.profiles dr
        ON dr.id = lo.ordered_by
    LEFT JOIN public.profiles tech
        ON tech.id = lr.interpreted_by
    LEFT JOIN public.admissions adm
        ON adm.id = e.admission_id
        AND adm.patient_id = e.patient_id
    LEFT JOIN public.wards w
        ON w.id = adm.ward_id
    WHERE (p_lab_order_id IS NULL OR lr.lab_order_id = p_lab_order_id)
    AND (p_patient_id IS NULL OR lr.patient_id = p_patient_id)
    AND (p_status IS NULL OR (lr.resulted_at IS NOT NULL AND lr.status = p_status))
    AND (NOT coalesce(p_only_finalized, false) OR lr.resulted_at IS NOT NULL)
    AND (
        v_role IN ('ADMIN'::public.user_role, 'LAB_STAFF'::public.user_role)
        OR (
            v_role = 'DOCTOR'::public.user_role
            AND lo.ordered_by = v_actor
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
            AND lo.status = 'COMPLETED'::public.lab_order_status
            AND e.status = 'COMPLETED'::public.encounter_status
            AND lr.resulted_at IS NOT NULL
        )
    )
    ORDER BY
        coalesce(lr.resulted_at, lo.ordered_at) DESC,
        lt.name ASC
    LIMIT 200;
END;
$$;


-- ─── 7. Create Laboratory Order (Atomic DOCTOR-Only RPC) ──────────────────────
-- Creates a PENDING lab_order and pending lab_results rows (one per active test)
-- atomically. Does NOT create invoices or billing charges (Tauz's module).

CREATE OR REPLACE FUNCTION public.create_lab_order(
    p_encounter_id uuid,
    p_test_ids uuid[],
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
    v_test_id uuid;
    v_seen_tests uuid[] := ARRAY[]::uuid[];
    v_test_rec public.lab_tests%ROWTYPE;
    v_test_count integer;
    v_new_tests_canonical jsonb;
    v_recent_order_id uuid;
    v_recent_tests_canonical jsonb;
    v_new_order public.lab_orders%ROWTYPE;
    v_audit_tests jsonb := '[]'::jsonb;
BEGIN
    -- 1. Verify active DOCTOR role ONLY (Admins cannot impersonate doctors)
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role <> 'DOCTOR'::public.user_role THEN
        RAISE EXCEPTION 'Only authorized doctors can order laboratory tests'
            USING ERRCODE = '42501';
    END IF;

    IF p_encounter_id IS NULL THEN
        RAISE EXCEPTION 'Clinical encounter is required';
    END IF;

    IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
        RAISE EXCEPTION 'Clinical notes cannot exceed 1000 characters';
    END IF;

    v_test_count := coalesce(pg_catalog.array_length(p_test_ids, 1), 0);

    IF v_test_count < 1 THEN
        RAISE EXCEPTION 'Select at least one laboratory test';
    END IF;

    IF v_test_count > 20 THEN
        RAISE EXCEPTION 'A single laboratory order cannot exceed 20 tests';
    END IF;

    -- 2. Serialize concurrent order submissions on the same encounter
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'lab-order-encounter:' || p_encounter_id::text,
            0
        )
    );

    -- 3. Unlocked pre-lookup to maintain global lock order:
    --    wards -> admissions -> encounters -> lab_tests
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

    IF v_pre_ward_id IS NOT NULL THEN
        PERFORM 1
        FROM public.wards w
        WHERE w.id = v_pre_ward_id
        FOR SHARE;
    END IF;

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
            RAISE EXCEPTION 'Laboratory orders cannot be placed for a discharged or transferred admission';
        END IF;
    END IF;

    -- 4. Lock encounter FOR SHARE and verify doctor ownership & OPEN state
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
        RAISE EXCEPTION 'Laboratory tests can only be ordered during an open clinical encounter';
    END IF;

    IF v_encounter.admission_id IS NOT NULL
       AND v_admission.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Encounter patient does not match the linked admission';
    END IF;

    IF p_patient_id IS NOT NULL AND p_patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Patient does not match the selected clinical encounter';
    END IF;

    -- 5. Validate every requested test ID (no duplicates, exists, active)
    FOREACH v_test_id IN ARRAY p_test_ids
    LOOP
        IF v_test_id IS NULL THEN
            RAISE EXCEPTION 'Invalid laboratory test identifier';
        END IF;

        IF v_test_id = ANY(v_seen_tests) THEN
            RAISE EXCEPTION 'Duplicate laboratory test selected in the same order';
        END IF;
        v_seen_tests := pg_catalog.array_append(v_seen_tests, v_test_id);

        SELECT lt.*
        INTO v_test_rec
        FROM public.lab_tests lt
        WHERE lt.id = v_test_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Selected laboratory test was not found in the catalog'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_test_rec.is_active IS NOT TRUE THEN
            RAISE EXCEPTION 'Selected laboratory test is currently inactive and cannot be ordered';
        END IF;

        v_audit_tests := v_audit_tests || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
                'lab_test_id', v_test_rec.id,
                'code', v_test_rec.code,
                'name', v_test_rec.name,
                'unit', v_test_rec.unit
            )
        );
    END LOOP;

    -- 6. Prevent accidental rapid duplicate submission (structured JSONB match
    --    within 2 minutes regardless of whether prior order changed status)
    SELECT pg_catalog.jsonb_agg(t_id::text ORDER BY t_id::text)
    INTO v_new_tests_canonical
    FROM pg_catalog.unnest(v_seen_tests) AS t_id;

    FOR v_recent_order_id IN
        SELECT lo.id
        FROM public.lab_orders lo
        WHERE lo.encounter_id = p_encounter_id
        AND lo.ordered_by = v_actor
        AND coalesce(lo.notes, '') = coalesce(v_notes, '')
        AND lo.ordered_at >= pg_catalog.now() - interval '2 minutes'
    LOOP
        SELECT pg_catalog.jsonb_agg(lr.lab_test_id::text ORDER BY lr.lab_test_id::text)
        INTO v_recent_tests_canonical
        FROM public.lab_results lr
        WHERE lr.lab_order_id = v_recent_order_id;

        IF v_recent_tests_canonical IS NOT DISTINCT FROM v_new_tests_canonical THEN
            RAISE EXCEPTION 'Duplicate laboratory order submission detected for this encounter'
                USING ERRCODE = '23505';
        END IF;
    END LOOP;

    -- 7. Insert PENDING laboratory order (server-derived patient_id and ordered_by)
    INSERT INTO public.lab_orders (
        encounter_id,
        patient_id,
        ordered_by,
        status,
        notes
    )
    VALUES (
        v_encounter.id,
        v_encounter.patient_id,
        v_actor,
        'PENDING'::public.lab_order_status,
        v_notes
    )
    RETURNING * INTO v_new_order;

    -- 8. Insert pending lab_results rows (resulted_at = NULL keeps order PENDING)
    INSERT INTO public.lab_results (
        lab_order_id,
        lab_test_id,
        patient_id,
        unit,
        status
    )
    SELECT
        v_new_order.id,
        lt.id,
        v_encounter.patient_id,
        lt.unit,
        'NORMAL'::public.lab_result_status
    FROM public.lab_tests lt
    WHERE lt.id = ANY(v_seen_tests);

    -- 9. Audit trail
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'LAB_ORDER_CREATED',
        'lab_orders',
        v_new_order.id,
        pg_catalog.jsonb_build_object(
            'lab_order_id', v_new_order.id,
            'encounter_id', v_encounter.id,
            'patient_id', v_encounter.patient_id,
            'notes', v_notes,
            'test_count', v_test_count,
            'tests', v_audit_tests
        )
    );

    RETURN v_new_order.id;
END;
$$;


-- ─── 8. Update Laboratory Order Status (Controlled Lifecycle Transitions) ─────
-- Allowed transitions:
--   PENDING -> IN_PROGRESS  (LAB_STAFF only: sample received / processing started)
--   PENDING -> CANCELLED    (LAB_STAFF or ordering DOCTOR, only while zero results recorded)
--   IN_PROGRESS -> COMPLETED is handled atomically when all tests are finalized
--     (or explicitly permitted only if all tests already have resulted_at IS NOT NULL)

CREATE OR REPLACE FUNCTION public.update_lab_order_status(
    p_lab_order_id uuid,
    p_status public.lab_order_status
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_pre_encounter_id uuid;
    v_encounter public.encounters%ROWTYPE;
    v_order public.lab_orders%ROWTYPE;
    v_updated_order public.lab_orders%ROWTYPE;
    v_total_results integer;
    v_unfinalized_results integer;
    v_recorded_any integer;
    v_mismatched_results integer;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role NOT IN (
        'LAB_STAFF'::public.user_role,
        'DOCTOR'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_lab_order_id IS NULL OR p_status IS NULL THEN
        RAISE EXCEPTION 'Laboratory order and target status are required';
    END IF;

    -- Unlocked pre-lookup to preserve global lock order: encounters -> lab_orders -> lab_results
    SELECT lo.encounter_id
    INTO v_pre_encounter_id
    FROM public.lab_orders lo
    WHERE lo.id = p_lab_order_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Laboratory order not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock associated encounter FOR SHARE to verify patient & doctor consistency
    SELECT e.*
    INTO v_encounter
    FROM public.encounters e
    WHERE e.id = v_pre_encounter_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Associated clinical encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock order exclusively before checking result rows
    SELECT lo.*
    INTO v_order
    FROM public.lab_orders lo
    WHERE lo.id = p_lab_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Laboratory order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_order.encounter_id <> v_encounter.id
       OR v_order.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Laboratory order does not match the associated clinical encounter';
    END IF;

    -- Doctors may only cancel their own PENDING order before lab processing starts
    IF v_role = 'DOCTOR'::public.user_role THEN
        IF v_order.ordered_by <> v_actor
           OR v_encounter.doctor_id <> v_actor
           OR p_status <> 'CANCELLED'::public.lab_order_status THEN
            RAISE EXCEPTION 'Permission denied'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_order.status = 'CANCELLED'::public.lab_order_status THEN
        RAISE EXCEPTION 'Cancelled laboratory orders cannot be processed';
    END IF;

    IF v_order.status = 'COMPLETED'::public.lab_order_status THEN
        RAISE EXCEPTION 'Completed laboratory orders cannot change status';
    END IF;

    -- Verify associated result rows belong to the same patient and check counts
    SELECT
        count(*),
        count(*) FILTER (WHERE lr.resulted_at IS NULL),
        count(*) FILTER (WHERE lr.resulted_at IS NOT NULL OR lr.value IS NOT NULL),
        count(*) FILTER (WHERE lr.patient_id <> v_order.patient_id)
    INTO v_total_results, v_unfinalized_results, v_recorded_any, v_mismatched_results
    FROM public.lab_results lr
    WHERE lr.lab_order_id = p_lab_order_id;

    IF v_mismatched_results > 0 THEN
        RAISE EXCEPTION 'Laboratory result records do not match the order patient';
    END IF;

    IF p_status = 'IN_PROGRESS'::public.lab_order_status THEN
        IF v_order.status <> 'PENDING'::public.lab_order_status THEN
            RAISE EXCEPTION 'Only pending laboratory orders can be moved to in progress';
        END IF;
    ELSIF p_status = 'CANCELLED'::public.lab_order_status THEN
        IF v_order.status <> 'PENDING'::public.lab_order_status
           OR v_recorded_any > 0 THEN
            RAISE EXCEPTION 'Only pending orders without recorded results can be cancelled';
        END IF;
    ELSIF p_status = 'COMPLETED'::public.lab_order_status THEN
        IF v_total_results = 0 OR v_unfinalized_results > 0 THEN
            RAISE EXCEPTION 'All ordered tests must have finalized results before completing the order';
        END IF;
    ELSE
        RAISE EXCEPTION 'Invalid laboratory order status transition';
    END IF;

    UPDATE public.lab_orders
    SET
        status = p_status,
        updated_at = pg_catalog.now()
    WHERE id = p_lab_order_id
    RETURNING * INTO v_updated_order;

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
        'LAB_ORDER_STATUS_UPDATED',
        'lab_orders',
        p_lab_order_id,
        pg_catalog.to_jsonb(v_order),
        pg_catalog.to_jsonb(v_updated_order)
    );

    RETURN p_lab_order_id;
END;
$$;


-- ─── 9. Record & Finalize Laboratory Result (Atomic LAB_STAFF-Only RPC) ───────
-- Accepts draft save (p_finalize = false) or finalization (p_finalize = true).
-- Works independently even after the doctor's consultation is COMPLETED.
-- Rejects cancelled/completed orders and already-finalized results.

CREATE OR REPLACE FUNCTION public.record_lab_result(
    p_lab_result_id uuid,
    p_value text,
    p_status public.lab_result_status,
    p_unit text DEFAULT NULL,
    p_notes text DEFAULT NULL,
    p_finalize boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_value text := btrim(coalesce(p_value, ''));
    v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
    v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
    v_finalize boolean := coalesce(p_finalize, true);
    v_pre_order_id uuid;
    v_pre_encounter_id uuid;
    v_encounter public.encounters%ROWTYPE;
    v_order public.lab_orders%ROWTYPE;
    v_old_result public.lab_results%ROWTYPE;
    v_new_result public.lab_results%ROWTYPE;
    v_catalog_unit text;
BEGIN
    -- 1. Verify active LAB_STAFF role ONLY (Doctors & Admins cannot submit results)
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role <> 'LAB_STAFF'::public.user_role THEN
        RAISE EXCEPTION 'Only authorized laboratory staff can record test results'
            USING ERRCODE = '42501';
    END IF;

    IF p_lab_result_id IS NULL THEN
        RAISE EXCEPTION 'Laboratory test result record is required';
    END IF;

    IF char_length(v_value) < 1 OR char_length(v_value) > 500 THEN
        RAISE EXCEPTION 'Result value must be between 1 and 500 characters';
    END IF;

    IF p_status IS NULL THEN
        RAISE EXCEPTION 'Result status classification is required';
    END IF;

    IF v_unit IS NOT NULL AND char_length(v_unit) > 50 THEN
        RAISE EXCEPTION 'Measurement unit cannot exceed 50 characters';
    END IF;

    IF v_notes IS NOT NULL AND char_length(v_notes) > 2000 THEN
        RAISE EXCEPTION 'Laboratory observations cannot exceed 2000 characters';
    END IF;

    -- 2. Unlocked pre-lookup to maintain global lock order:
    --    encounters -> lab_orders -> lab_results
    SELECT lr.lab_order_id, lo.encounter_id
    INTO v_pre_order_id, v_pre_encounter_id
    FROM public.lab_results lr
    JOIN public.lab_orders lo
        ON lo.id = lr.lab_order_id
    WHERE lr.id = p_lab_result_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Laboratory result record not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 3. Lock associated encounter FOR SHARE (processing continues even if COMPLETED)
    SELECT e.*
    INTO v_encounter
    FROM public.encounters e
    WHERE e.id = v_pre_encounter_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Associated clinical encounter not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 4. Lock parent lab_order FOR UPDATE and verify encounter/patient consistency
    SELECT lo.*
    INTO v_order
    FROM public.lab_orders lo
    WHERE lo.id = v_pre_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Laboratory order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_order.encounter_id <> v_encounter.id
       OR v_order.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Laboratory order does not match the associated clinical encounter';
    END IF;

    IF v_order.status = 'CANCELLED'::public.lab_order_status THEN
        RAISE EXCEPTION 'Cannot record results for a cancelled laboratory order';
    END IF;

    IF v_order.status = 'COMPLETED'::public.lab_order_status THEN
        RAISE EXCEPTION 'Cannot modify results on a completed laboratory order';
    END IF;

    -- 5. Lock lab_result row FOR UPDATE and verify consistency & non-finalized state
    SELECT lr.*
    INTO v_old_result
    FROM public.lab_results lr
    WHERE lr.id = p_lab_result_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Laboratory result record not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_old_result.lab_order_id <> v_order.id
       OR v_old_result.patient_id <> v_order.patient_id
       OR v_old_result.patient_id <> v_encounter.patient_id THEN
        RAISE EXCEPTION 'Laboratory result does not match the parent order';
    END IF;

    IF v_old_result.resulted_at IS NOT NULL THEN
        RAISE EXCEPTION 'This test result has already been finalized and cannot be overwritten'
            USING ERRCODE = '23505';
    END IF;

    SELECT lt.unit
    INTO v_catalog_unit
    FROM public.lab_tests lt
    WHERE lt.id = v_old_result.lab_test_id;

    -- 5. Update draft or finalize result; trg_sync_lab_order_status synchronizes
    --    lab_orders.status (PENDING -> IN_PROGRESS, or -> COMPLETED when all done)
    UPDATE public.lab_results
    SET
        value = v_value,
        unit = coalesce(v_unit, v_old_result.unit, v_catalog_unit),
        status = p_status,
        interpreted_by = v_actor,
        notes = v_notes,
        resulted_at = CASE WHEN v_finalize THEN pg_catalog.now() ELSE NULL END
    WHERE id = p_lab_result_id
    RETURNING * INTO v_new_result;

    -- 6. Audit trail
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
        CASE WHEN v_finalize THEN 'LAB_RESULT_FINALIZED' ELSE 'LAB_RESULT_RECORDED' END,
        'lab_results',
        p_lab_result_id,
        pg_catalog.to_jsonb(v_old_result),
        pg_catalog.to_jsonb(v_new_result)
    );

    RETURN p_lab_result_id;
END;
$$;


-- ─── 10. Laboratory Test Catalog Management (ADMIN-Only RPCs) ─────────────────
-- Supports adding, editing, and activating/deactivating catalog tests without
-- permanent deletion so historical lab_results references remain intact.

CREATE OR REPLACE FUNCTION public.create_lab_test(
    p_name text,
    p_code text,
    p_category text,
    p_price numeric,
    p_description text DEFAULT NULL,
    p_unit text DEFAULT NULL,
    p_normal_range text DEFAULT NULL,
    p_turnaround_hours smallint DEFAULT NULL,
    p_is_active boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_name text := btrim(coalesce(p_name, ''));
    v_code text := pg_catalog.upper(btrim(coalesce(p_code, '')));
    v_category text := pg_catalog.upper(btrim(coalesce(p_category, '')));
    v_description text := nullif(btrim(coalesce(p_description, '')), '');
    v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
    v_normal_range text := nullif(btrim(coalesce(p_normal_range, '')), '');
    v_new_test public.lab_tests%ROWTYPE;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role <> 'ADMIN'::public.user_role THEN
        RAISE EXCEPTION 'Only administrators can manage the laboratory test catalog'
            USING ERRCODE = '42501';
    END IF;

    IF char_length(v_name) < 2 OR char_length(v_name) > 200 THEN
        RAISE EXCEPTION 'Test name must be between 2 and 200 characters';
    END IF;

    IF v_code !~ '^[A-Z0-9_\-]{2,30}$' THEN
        RAISE EXCEPTION 'Test code must be 2 to 30 uppercase letters, digits, hyphens, or underscores';
    END IF;

    IF char_length(v_category) < 2 OR char_length(v_category) > 60 THEN
        RAISE EXCEPTION 'Category must be between 2 and 60 characters';
    END IF;

    IF p_price IS NULL OR p_price < 0 OR p_price > 9999999.99 THEN
        RAISE EXCEPTION 'Catalog price must be a non-negative amount';
    END IF;

    IF p_turnaround_hours IS NOT NULL AND (p_turnaround_hours < 1 OR p_turnaround_hours > 720) THEN
        RAISE EXCEPTION 'Turnaround time must be between 1 and 720 hours';
    END IF;

    IF v_description IS NOT NULL AND char_length(v_description) > 1000 THEN
        RAISE EXCEPTION 'Description cannot exceed 1000 characters';
    END IF;

    IF v_unit IS NOT NULL AND char_length(v_unit) > 50 THEN
        RAISE EXCEPTION 'Unit cannot exceed 50 characters';
    END IF;

    IF v_normal_range IS NOT NULL AND char_length(v_normal_range) > 200 THEN
        RAISE EXCEPTION 'Reference range cannot exceed 200 characters';
    END IF;

    INSERT INTO public.lab_tests (
        name,
        code,
        category,
        description,
        unit,
        normal_range,
        turnaround_hours,
        price,
        is_active
    )
    VALUES (
        v_name,
        v_code,
        v_category,
        v_description,
        v_unit,
        v_normal_range,
        p_turnaround_hours,
        p_price,
        coalesce(p_is_active, true)
    )
    RETURNING * INTO v_new_test;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'LAB_TEST_CREATED',
        'lab_tests',
        v_new_test.id,
        pg_catalog.to_jsonb(v_new_test)
    );

    RETURN v_new_test.id;
END;
$$;


CREATE OR REPLACE FUNCTION public.update_lab_test(
    p_test_id uuid,
    p_name text,
    p_code text,
    p_category text,
    p_price numeric,
    p_description text DEFAULT NULL,
    p_unit text DEFAULT NULL,
    p_normal_range text DEFAULT NULL,
    p_turnaround_hours smallint DEFAULT NULL,
    p_is_active boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_name text := btrim(coalesce(p_name, ''));
    v_code text := pg_catalog.upper(btrim(coalesce(p_code, '')));
    v_category text := pg_catalog.upper(btrim(coalesce(p_category, '')));
    v_description text := nullif(btrim(coalesce(p_description, '')), '');
    v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
    v_normal_range text := nullif(btrim(coalesce(p_normal_range, '')), '');
    v_old_test public.lab_tests%ROWTYPE;
    v_new_test public.lab_tests%ROWTYPE;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL OR v_role <> 'ADMIN'::public.user_role THEN
        RAISE EXCEPTION 'Only administrators can manage the laboratory test catalog'
            USING ERRCODE = '42501';
    END IF;

    IF p_test_id IS NULL THEN
        RAISE EXCEPTION 'Laboratory test identifier is required';
    END IF;

    IF char_length(v_name) < 2 OR char_length(v_name) > 200 THEN
        RAISE EXCEPTION 'Test name must be between 2 and 200 characters';
    END IF;

    IF v_code !~ '^[A-Z0-9_\-]{2,30}$' THEN
        RAISE EXCEPTION 'Test code must be 2 to 30 uppercase letters, digits, hyphens, or underscores';
    END IF;

    IF char_length(v_category) < 2 OR char_length(v_category) > 60 THEN
        RAISE EXCEPTION 'Category must be between 2 and 60 characters';
    END IF;

    IF p_price IS NULL OR p_price < 0 OR p_price > 9999999.99 THEN
        RAISE EXCEPTION 'Catalog price must be a non-negative amount';
    END IF;

    IF p_turnaround_hours IS NOT NULL AND (p_turnaround_hours < 1 OR p_turnaround_hours > 720) THEN
        RAISE EXCEPTION 'Turnaround time must be between 1 and 720 hours';
    END IF;

    IF v_description IS NOT NULL AND char_length(v_description) > 1000 THEN
        RAISE EXCEPTION 'Description cannot exceed 1000 characters';
    END IF;

    IF v_unit IS NOT NULL AND char_length(v_unit) > 50 THEN
        RAISE EXCEPTION 'Unit cannot exceed 50 characters';
    END IF;

    IF v_normal_range IS NOT NULL AND char_length(v_normal_range) > 200 THEN
        RAISE EXCEPTION 'Reference range cannot exceed 200 characters';
    END IF;

    SELECT lt.*
    INTO v_old_test
    FROM public.lab_tests lt
    WHERE lt.id = p_test_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Laboratory test not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Protect historical report interpretation: once a test has been ordered,
    -- name, code, unit, and reference range become immutable.
    IF (
        v_name IS DISTINCT FROM v_old_test.name
        OR v_code IS DISTINCT FROM v_old_test.code
        OR v_unit IS DISTINCT FROM v_old_test.unit
        OR v_normal_range IS DISTINCT FROM v_old_test.normal_range
    ) AND EXISTS (
        SELECT 1
        FROM public.lab_results lr
        WHERE lr.lab_test_id = p_test_id
    ) THEN
        RAISE EXCEPTION 'Cannot modify test name, code, unit, or reference range once the test has been ordered. Deactivate this test and create a new catalog entry instead.';
    END IF;

    UPDATE public.lab_tests
    SET
        name = v_name,
        code = v_code,
        category = v_category,
        description = v_description,
        unit = v_unit,
        normal_range = v_normal_range,
        turnaround_hours = p_turnaround_hours,
        price = p_price,
        is_active = coalesce(p_is_active, true)
    WHERE id = p_test_id
    RETURNING * INTO v_new_test;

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
        'LAB_TEST_UPDATED',
        'lab_tests',
        p_test_id,
        pg_catalog.to_jsonb(v_old_test),
        pg_catalog.to_jsonb(v_new_test)
    );

    RETURN p_test_id;
END;
$$;


-- ─── 11. Harden Direct Table Privileges & Least-Privilege RLS ─────────────────

DO $$
DECLARE
    v_tbl text;
    v_cols text;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY['lab_tests', 'lab_orders', 'lab_results']
    LOOP
        EXECUTE pg_catalog.format(
            'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM PUBLIC, anon, authenticated',
            v_tbl
        );

        SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
        INTO v_cols
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
        AND c.table_name = v_tbl;

        IF v_cols IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
                v_cols,
                v_cols,
                v_tbl
            );
        END IF;
    END LOOP;
END;
$$;

-- Ensure SELECT remains granted on lab tables (governed strictly by RLS below)
GRANT SELECT ON TABLE public.lab_tests, public.lab_orders, public.lab_results
TO authenticated;

-- Replace migration 010 write policy on public.lab_tests (keep authenticated read)
DROP POLICY IF EXISTS "lab_tests: admin manage" ON public.lab_tests;

-- Replace overly broad migration 010 policies on public.lab_orders
DROP POLICY IF EXISTS "lab_orders: lab clinical read" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: patient own read" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: doctor write" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: lab update" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: admin read" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: lab staff read" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: doctor own read" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: nurse department active read" ON public.lab_orders;
DROP POLICY IF EXISTS "lab_orders: patient own completed read" ON public.lab_orders;

CREATE POLICY "lab_orders: admin read"
ON public.lab_orders
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
    AND public.is_valid_lab_encounter(
        public.lab_orders.encounter_id,
        public.lab_orders.patient_id
    )
);

CREATE POLICY "lab_orders: lab staff read"
ON public.lab_orders
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'LAB_STAFF'::public.user_role
    AND public.is_valid_lab_encounter(
        public.lab_orders.encounter_id,
        public.lab_orders.patient_id
    )
);

CREATE POLICY "lab_orders: doctor own read"
ON public.lab_orders
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND ordered_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        WHERE e.id = public.lab_orders.encounter_id
        AND e.patient_id = public.lab_orders.patient_id
        AND e.doctor_id = (SELECT auth.uid())
    )
);

CREATE POLICY "lab_orders: nurse department active read"
ON public.lab_orders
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
        WHERE e.id = public.lab_orders.encounter_id
        AND e.patient_id = public.lab_orders.patient_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "lab_orders: patient own completed read"
ON public.lab_orders
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND status = 'COMPLETED'::public.lab_order_status
    AND EXISTS (
        SELECT 1
        FROM public.encounters e
        JOIN public.patients pt
            ON pt.id = e.patient_id
        WHERE e.id = public.lab_orders.encounter_id
        AND e.patient_id = public.lab_orders.patient_id
        AND e.status = 'COMPLETED'::public.encounter_status
        AND pt.user_id = (SELECT auth.uid())
    )
);

-- Replace overly broad migration 010 policies on public.lab_results
DROP POLICY IF EXISTS "lab_results: lab clinical read" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: patient own read" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: lab write" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: admin read" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: lab staff read" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: doctor own read" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: nurse department active read" ON public.lab_results;
DROP POLICY IF EXISTS "lab_results: patient own finalized read" ON public.lab_results;

CREATE POLICY "lab_results: admin read"
ON public.lab_results
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'ADMIN'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.lab_orders lo
        WHERE lo.id = public.lab_results.lab_order_id
        AND lo.patient_id = public.lab_results.patient_id
        AND public.is_valid_lab_encounter(lo.encounter_id, lo.patient_id)
    )
);

CREATE POLICY "lab_results: lab staff read"
ON public.lab_results
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'LAB_STAFF'::public.user_role
    AND EXISTS (
        SELECT 1
        FROM public.lab_orders lo
        WHERE lo.id = public.lab_results.lab_order_id
        AND lo.patient_id = public.lab_results.patient_id
        AND public.is_valid_lab_encounter(lo.encounter_id, lo.patient_id)
    )
);

CREATE POLICY "lab_results: doctor own read"
ON public.lab_results
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'DOCTOR'::public.user_role
    AND resulted_at IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.lab_orders lo
        JOIN public.encounters e
            ON e.id = lo.encounter_id
            AND e.patient_id = lo.patient_id
        WHERE lo.id = public.lab_results.lab_order_id
        AND lo.patient_id = public.lab_results.patient_id
        AND lo.ordered_by = (SELECT auth.uid())
        AND e.doctor_id = (SELECT auth.uid())
    )
);

CREATE POLICY "lab_results: nurse department active read"
ON public.lab_results
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'NURSE'::public.user_role
    AND resulted_at IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.lab_orders lo
        JOIN public.encounters e
            ON e.id = lo.encounter_id
            AND e.patient_id = lo.patient_id
        JOIN public.admissions adm
            ON adm.id = e.admission_id
            AND adm.patient_id = e.patient_id
        JOIN public.wards w
            ON w.id = adm.ward_id
        JOIN public.staff_profiles sp
            ON sp.department_id = w.department_id
        JOIN public.departments d
            ON d.id = sp.department_id
        WHERE lo.id = public.lab_results.lab_order_id
        AND lo.patient_id = public.lab_results.patient_id
        AND adm.status = 'ADMITTED'::public.admission_status
        AND sp.user_id = (SELECT auth.uid())
        AND d.is_active = true
    )
);

CREATE POLICY "lab_results: patient own finalized read"
ON public.lab_results
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
    AND resulted_at IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.lab_orders lo
        JOIN public.encounters e
            ON e.id = lo.encounter_id
            AND e.patient_id = lo.patient_id
        JOIN public.patients pt
            ON pt.id = e.patient_id
        WHERE lo.id = public.lab_results.lab_order_id
        AND lo.patient_id = public.lab_results.patient_id
        AND lo.status = 'COMPLETED'::public.lab_order_status
        AND e.status = 'COMPLETED'::public.encounter_status
        AND pt.user_id = (SELECT auth.uid())
    )
);


-- ─── 12. Restrict & Grant RPC Execution ───────────────────────────────────────

REVOKE ALL ON FUNCTION public.sync_lab_order_status()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.protect_ordered_lab_test_fields()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.protect_lab_order_fields()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.protect_finalized_lab_result()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.is_valid_lab_encounter(uuid, uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_lab_dashboard_stats()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_lab_orders(uuid, uuid, public.lab_order_status)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_lab_order_by_id(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_lab_results(uuid, uuid, public.lab_result_status, boolean)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_lab_order(uuid, uuid[], text, uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_lab_order_status(uuid, public.lab_order_status)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.record_lab_result(uuid, text, public.lab_result_status, text, text, boolean)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_lab_test(text, text, text, numeric, text, text, text, smallint, boolean)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_lab_test(uuid, text, text, text, numeric, text, text, text, smallint, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_valid_lab_encounter(uuid, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_lab_dashboard_stats()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_lab_orders(uuid, uuid, public.lab_order_status)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_lab_order_by_id(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_lab_results(uuid, uuid, public.lab_result_status, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_lab_order(uuid, uuid[], text, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_lab_order_status(uuid, public.lab_order_status)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.record_lab_result(uuid, text, public.lab_result_status, text, text, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_lab_test(text, text, text, numeric, text, text, text, smallint, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_lab_test(uuid, text, text, text, numeric, text, text, text, smallint, boolean)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
