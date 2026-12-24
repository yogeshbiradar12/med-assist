-- =============================================================================
-- Migration 022: Secure Ward and Bed Management
-- MED ASSIST — Stage 4: Ward & Bed Management
-- Coordinate migration number (022) with teammates before applying in Supabase.
--
-- Security & Concurrency Guarantees:
-- 1. Normalized uniqueness indexes prevent case/whitespace duplicate ward names
--    per department and duplicate bed numbers per ward at the database level.
-- 2. Consistent lock ordering across ALL ward, bed, and future admission RPCs:
--      department advisory lock (deterministic UUID order)
--        -> public.wards (FOR UPDATE / FOR SHARE)
--        -> public.beds (FOR UPDATE)
--        -> public.admissions (FOR UPDATE / INSERT / UPDATE)
-- 3. Nurse operational bed-status updates are strictly scoped to active wards
--    in the nurse's assigned active department (staff_profiles.department_id).
-- 4. Table-level AND column-level direct writes (INSERT/UPDATE/DELETE/TRUNCATE)
--    are revoked on wards, beds, AND admissions; overly broad FOR ALL write RLS
--    policies from migration 010 are removed so admissions cannot bypass bed
--    occupancy protections.
-- 5. Hardened sync_bed_status_on_admission() enforces occupancy invariants even
--    at the trigger layer.
--
-- STAGE 5 ADMISSION / TRANSFER / DISCHARGE RPC CONTRACT (MANDATORY):
--   All Stage 5 RPCs mutating public.admissions MUST:
--   a) Execute as SECURITY DEFINER with SET search_path = '' and explicit
--      active-profile role verification (never re-grant direct table writes).
--   b) Follow the exact same lock ordering:
--        wards (FOR SHARE; ascending ward UUID order for cross-ward transfers)
--          -> beds (FOR UPDATE; ascending bed UUID order for transfers)
--          -> admissions (FOR UPDATE / INSERT / UPDATE).
--   c) Only admit/transfer into an active ward (wards.is_active = true), a bed
--      belonging to that ward (beds.ward_id = p_ward_id), with bed.status IN
--      ('AVAILABLE', 'RESERVED') (never 'MAINTENANCE' or 'OCCUPIED') and no
--      existing ADMITTED row (enforced by idx_admissions_active_bed).
--   d) Rely on trg_sync_bed_status (and matching row locks) to transition beds
--      to OCCUPIED on admission and back to AVAILABLE on discharge/transfer,
--      and record every admission lifecycle event in public.audit_logs.
-- =============================================================================

BEGIN;

-- ─── 0. Normalized Uniqueness Indexes ─────────────────────────────────────────
-- Complement existing UNIQUE (ward_id, bed_number) in 003 with normalized
-- case-insensitive trimmed uniqueness to eliminate concurrent duplicate races.

CREATE UNIQUE INDEX IF NOT EXISTS idx_wards_department_name_normalized
    ON public.wards (department_id, lower(btrim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS idx_beds_ward_bed_number_normalized
    ON public.beds (ward_id, lower(btrim(bed_number)));


-- ─── 1. Create Ward (ADMIN only) ──────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.create_ward(
    p_name text,
    p_department_id uuid,
    p_ward_type text,
    p_total_beds smallint,
    p_floor text DEFAULT NULL,
    p_is_active boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_name text := btrim(coalesce(p_name, ''));
    v_ward_type text := upper(btrim(coalesce(p_ward_type, '')));
    v_floor text := nullif(btrim(coalesce(p_floor, '')), '');
    v_is_active boolean := coalesce(p_is_active, true);
    v_ward_id uuid;
    v_new_ward public.wards%ROWTYPE;
BEGIN
    -- Verify active administrator
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
        AND p.is_active = true
        AND p.role = 'ADMIN'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- Validate inputs against public.wards constraints
    IF char_length(v_name) < 2 OR char_length(v_name) > 100 THEN
        RAISE EXCEPTION 'Ward name must be between 2 and 100 characters';
    END IF;

    IF char_length(v_ward_type) < 2 OR char_length(v_ward_type) > 50 THEN
        RAISE EXCEPTION 'Ward type must be between 2 and 50 characters';
    END IF;

    IF p_total_beds IS NULL OR p_total_beds < 1 OR p_total_beds > 500 THEN
        RAISE EXCEPTION 'Total bed capacity must be between 1 and 500';
    END IF;

    IF v_floor IS NOT NULL AND char_length(v_floor) > 50 THEN
        RAISE EXCEPTION 'Floor description cannot exceed 50 characters';
    END IF;

    IF p_department_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.departments d
        WHERE d.id = p_department_id
        AND d.is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected department is invalid or inactive';
    END IF;

    -- Lock order step 1: department advisory lock
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'ward-department:' || p_department_id::text,
            0
        )
    );

    IF EXISTS (
        SELECT 1
        FROM public.wards w
        WHERE w.department_id = p_department_id
        AND lower(btrim(w.name)) = lower(v_name)
    ) THEN
        RAISE EXCEPTION 'A ward with this name already exists in the selected department'
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.wards (
        name,
        department_id,
        ward_type,
        total_beds,
        floor,
        is_active
    )
    VALUES (
        v_name,
        p_department_id,
        v_ward_type,
        p_total_beds,
        v_floor,
        v_is_active
    )
    RETURNING * INTO v_new_ward;

    v_ward_id := v_new_ward.id;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'WARD_CREATED',
        'wards',
        v_ward_id,
        pg_catalog.to_jsonb(v_new_ward)
    );

    RETURN v_ward_id;
END;
$$;


-- ─── 2. Update Ward (ADMIN only) ──────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_ward(
    p_ward_id uuid,
    p_name text,
    p_department_id uuid,
    p_ward_type text,
    p_total_beds smallint,
    p_floor text DEFAULT NULL,
    p_is_active boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_name text := btrim(coalesce(p_name, ''));
    v_ward_type text := upper(btrim(coalesce(p_ward_type, '')));
    v_floor text := nullif(btrim(coalesce(p_floor, '')), '');
    v_is_active boolean := coalesce(p_is_active, true);
    v_current_dept_id uuid;
    v_first_dept_id uuid;
    v_second_dept_id uuid;
    v_old_ward public.wards%ROWTYPE;
    v_new_ward public.wards%ROWTYPE;
    v_existing_bed_count integer;
BEGIN
    -- Verify active administrator
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
        AND p.is_active = true
        AND p.role = 'ADMIN'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- Validate inputs before acquiring row locks
    IF char_length(v_name) < 2 OR char_length(v_name) > 100 THEN
        RAISE EXCEPTION 'Ward name must be between 2 and 100 characters';
    END IF;

    IF char_length(v_ward_type) < 2 OR char_length(v_ward_type) > 50 THEN
        RAISE EXCEPTION 'Ward type must be between 2 and 50 characters';
    END IF;

    IF p_total_beds IS NULL OR p_total_beds < 1 OR p_total_beds > 500 THEN
        RAISE EXCEPTION 'Total bed capacity must be between 1 and 500';
    END IF;

    IF v_floor IS NOT NULL AND char_length(v_floor) > 50 THEN
        RAISE EXCEPTION 'Floor description cannot exceed 50 characters';
    END IF;

    IF p_department_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.departments d
        WHERE d.id = p_department_id
        AND d.is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected department is invalid or inactive';
    END IF;

    -- Resolve current department without locking beds first
    SELECT w.department_id
    INTO v_current_dept_id
    FROM public.wards w
    WHERE w.id = p_ward_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ward not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock order step 1: department advisory lock(s) in deterministic UUID order
    IF v_current_dept_id = p_department_id THEN
        PERFORM pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(
                'ward-department:' || p_department_id::text,
                0
            )
        );
    ELSE
        IF v_current_dept_id::text < p_department_id::text THEN
            v_first_dept_id := v_current_dept_id;
            v_second_dept_id := p_department_id;
        ELSE
            v_first_dept_id := p_department_id;
            v_second_dept_id := v_current_dept_id;
        END IF;

        PERFORM pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(
                'ward-department:' || v_first_dept_id::text,
                0
            )
        );
        PERFORM pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(
                'ward-department:' || v_second_dept_id::text,
                0
            )
        );
    END IF;

    -- Lock order step 2: lock target ward row exclusively (wards before beds)
    SELECT w.*
    INTO v_old_ward
    FROM public.wards w
    WHERE w.id = p_ward_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ward not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- If another transaction concurrently changed department_id, also lock new source
    IF v_old_ward.department_id <> v_current_dept_id
       AND v_old_ward.department_id <> p_department_id THEN
        PERFORM pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(
                'ward-department:' || v_old_ward.department_id::text,
                0
            )
        );
    END IF;

    -- Preserve capacity consistency against configured beds
    SELECT count(*)
    INTO v_existing_bed_count
    FROM public.beds b
    WHERE b.ward_id = p_ward_id;

    IF p_total_beds < v_existing_bed_count THEN
        RAISE EXCEPTION
            'Total bed capacity cannot be less than the number of beds already configured in this ward';
    END IF;

    -- Prevent deactivating a ward that has occupied beds or active admissions
    IF v_is_active = false AND (
        EXISTS (
            SELECT 1
            FROM public.beds b
            WHERE b.ward_id = p_ward_id
            AND b.status = 'OCCUPIED'::public.bed_status
        )
        OR EXISTS (
            SELECT 1
            FROM public.admissions a
            WHERE a.ward_id = p_ward_id
            AND a.status = 'ADMITTED'::public.admission_status
        )
    ) THEN
        RAISE EXCEPTION
            'Cannot deactivate a ward with occupied beds or active admissions';
    END IF;

    -- Prevent duplicate normalized ward name within target department
    IF EXISTS (
        SELECT 1
        FROM public.wards w
        WHERE w.department_id = p_department_id
        AND w.id <> p_ward_id
        AND lower(btrim(w.name)) = lower(v_name)
    ) THEN
        RAISE EXCEPTION 'A ward with this name already exists in the selected department'
            USING ERRCODE = '23505';
    END IF;

    UPDATE public.wards
    SET
        name = v_name,
        department_id = p_department_id,
        ward_type = v_ward_type,
        total_beds = p_total_beds,
        floor = v_floor,
        is_active = v_is_active
    WHERE id = p_ward_id
    RETURNING * INTO v_new_ward;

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
        'WARD_UPDATED',
        'wards',
        p_ward_id,
        pg_catalog.to_jsonb(v_old_ward),
        pg_catalog.to_jsonb(v_new_ward)
    );

    RETURN p_ward_id;
END;
$$;


-- ─── 3. Create Bed (ADMIN only) ───────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.create_bed(
    p_ward_id uuid,
    p_bed_number text,
    p_bed_type text DEFAULT NULL,
    p_status public.bed_status DEFAULT 'AVAILABLE'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_bed_number text := upper(btrim(coalesce(p_bed_number, '')));
    v_bed_type text := nullif(upper(btrim(coalesce(p_bed_type, ''))), '');
    v_status public.bed_status := coalesce(p_status, 'AVAILABLE'::public.bed_status);
    v_ward public.wards%ROWTYPE;
    v_existing_bed_count integer;
    v_new_bed public.beds%ROWTYPE;
BEGIN
    -- Verify active administrator
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
        AND p.is_active = true
        AND p.role = 'ADMIN'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- Validate bed fields
    IF char_length(v_bed_number) < 1 OR char_length(v_bed_number) > 30 THEN
        RAISE EXCEPTION 'Bed number must be between 1 and 30 characters';
    END IF;

    IF v_bed_number !~ '^[A-Z0-9][A-Z0-9\-/ ]*$' THEN
        RAISE EXCEPTION 'Bed number contains invalid characters';
    END IF;

    IF v_bed_type IS NOT NULL AND char_length(v_bed_type) > 50 THEN
        RAISE EXCEPTION 'Bed type cannot exceed 50 characters';
    END IF;

    -- Prevent simulating patient admission via manual OCCUPIED status
    IF v_status = 'OCCUPIED'::public.bed_status THEN
        RAISE EXCEPTION 'Beds cannot be manually created as occupied';
    END IF;

    -- Lock order: parent ward FOR UPDATE before any bed operations
    SELECT w.*
    INTO v_ward
    FROM public.wards w
    WHERE w.id = p_ward_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ward not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_ward.is_active = false THEN
        RAISE EXCEPTION 'Cannot add beds to an inactive ward';
    END IF;

    -- Enforce declared ward bed capacity atomically under ward lock
    SELECT count(*)
    INTO v_existing_bed_count
    FROM public.beds b
    WHERE b.ward_id = p_ward_id;

    IF v_existing_bed_count >= v_ward.total_beds THEN
        RAISE EXCEPTION 'Ward bed capacity reached. Increase total beds before adding more beds';
    END IF;

    -- Prevent duplicate normalized bed identifiers within the ward
    IF EXISTS (
        SELECT 1
        FROM public.beds b
        WHERE b.ward_id = p_ward_id
        AND lower(btrim(b.bed_number)) = lower(v_bed_number)
    ) THEN
        RAISE EXCEPTION 'A bed with this number already exists in the selected ward'
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.beds (
        ward_id,
        bed_number,
        status,
        bed_type
    )
    VALUES (
        p_ward_id,
        v_bed_number,
        v_status,
        v_bed_type
    )
    RETURNING * INTO v_new_bed;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'BED_CREATED',
        'beds',
        v_new_bed.id,
        pg_catalog.to_jsonb(v_new_bed)
    );

    RETURN v_new_bed.id;
END;
$$;


-- ─── 4. Update Bed Details (ADMIN only) ───────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_bed(
    p_bed_id uuid,
    p_bed_number text,
    p_bed_type text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_bed_number text := upper(btrim(coalesce(p_bed_number, '')));
    v_bed_type text := nullif(upper(btrim(coalesce(p_bed_type, ''))), '');
    v_ward_id uuid;
    v_old_bed public.beds%ROWTYPE;
    v_new_bed public.beds%ROWTYPE;
BEGIN
    -- Verify active administrator
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
        AND p.is_active = true
        AND p.role = 'ADMIN'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF char_length(v_bed_number) < 1 OR char_length(v_bed_number) > 30 THEN
        RAISE EXCEPTION 'Bed number must be between 1 and 30 characters';
    END IF;

    IF v_bed_number !~ '^[A-Z0-9][A-Z0-9\-/ ]*$' THEN
        RAISE EXCEPTION 'Bed number contains invalid characters';
    END IF;

    IF v_bed_type IS NOT NULL AND char_length(v_bed_type) > 50 THEN
        RAISE EXCEPTION 'Bed type cannot exceed 50 characters';
    END IF;

    -- Resolve parent ward_id without acquiring a bed lock first
    SELECT b.ward_id
    INTO v_ward_id
    FROM public.beds b
    WHERE b.id = p_bed_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bed not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock order step 1: lock parent ward EXCLUSIVELY (FOR UPDATE) to serialize
    -- concurrent bed-number updates/creations in the ward and enforce ward-before-bed order
    PERFORM 1
    FROM public.wards w
    WHERE w.id = v_ward_id
    FOR UPDATE;

    -- Lock order step 2: lock target bed row (verified still in locked ward)
    SELECT b.*
    INTO v_old_bed
    FROM public.beds b
    WHERE b.id = p_bed_id
    AND b.ward_id = v_ward_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bed not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Exclusive ward lock + idx_beds_ward_bed_number_normalized prevent concurrent duplicates
    IF EXISTS (
        SELECT 1
        FROM public.beds b
        WHERE b.ward_id = v_old_bed.ward_id
        AND b.id <> p_bed_id
        AND lower(btrim(b.bed_number)) = lower(v_bed_number)
    ) THEN
        RAISE EXCEPTION 'A bed with this number already exists in the selected ward'
            USING ERRCODE = '23505';
    END IF;

    UPDATE public.beds
    SET
        bed_number = v_bed_number,
        bed_type = v_bed_type
    WHERE id = p_bed_id
    RETURNING * INTO v_new_bed;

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
        'BED_UPDATED',
        'beds',
        p_bed_id,
        pg_catalog.to_jsonb(v_old_bed),
        pg_catalog.to_jsonb(v_new_bed)
    );

    RETURN p_bed_id;
END;
$$;


-- ─── 5. Update Operational Bed Status (ADMIN or department-assigned NURSE) ────

CREATE OR REPLACE FUNCTION public.update_bed_status(
    p_bed_id uuid,
    p_status public.bed_status
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_ward_id uuid;
    v_ward public.wards%ROWTYPE;
    v_old_bed public.beds%ROWTYPE;
    v_new_bed public.beds%ROWTYPE;
BEGIN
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

    IF p_status IS NULL THEN
        RAISE EXCEPTION 'Invalid bed status';
    END IF;

    -- Never allow manual transition into OCCUPIED (reserved for admissions)
    IF p_status = 'OCCUPIED'::public.bed_status THEN
        RAISE EXCEPTION 'Beds can only become occupied through a patient admission';
    END IF;

    -- Resolve parent ward_id without acquiring a bed lock first
    SELECT b.ward_id
    INTO v_ward_id
    FROM public.beds b
    WHERE b.id = p_bed_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bed not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock order step 1: lock parent ward FOR SHARE (strict ward-before-bed order)
    SELECT w.*
    INTO v_ward
    FROM public.wards w
    WHERE w.id = v_ward_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ward not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Restrict NURSE operational mutations strictly to their assigned active department
    IF v_role = 'NURSE'::public.user_role THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.staff_profiles sp
            JOIN public.departments d
                ON d.id = sp.department_id
            WHERE sp.user_id = v_actor
            AND sp.department_id = v_ward.department_id
            AND d.is_active = true
        ) THEN
            RAISE EXCEPTION 'Permission denied'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Lock order step 2: lock target bed row FOR UPDATE
    SELECT b.*
    INTO v_old_bed
    FROM public.beds b
    WHERE b.id = p_bed_id
    AND b.ward_id = v_ward_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bed not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Never allow operational status changes on an OCCUPIED bed or a bed with an active admission
    IF v_old_bed.status = 'OCCUPIED'::public.bed_status
       OR EXISTS (
           SELECT 1
           FROM public.admissions a
           WHERE a.bed_id = p_bed_id
           AND a.status = 'ADMITTED'::public.admission_status
       ) THEN
        RAISE EXCEPTION
            'Cannot change status of an occupied bed or a bed with an active admission';
    END IF;

    IF v_ward.is_active = false
       AND p_status IN ('AVAILABLE'::public.bed_status, 'RESERVED'::public.bed_status) THEN
        RAISE EXCEPTION 'Cannot mark a bed available or reserved in an inactive ward';
    END IF;

    IF v_old_bed.status = p_status THEN
        RAISE EXCEPTION 'Bed is already in the selected status';
    END IF;

    -- Validate allowed operational transitions
    IF NOT (
        (
            v_old_bed.status = 'AVAILABLE'::public.bed_status
            AND p_status IN ('MAINTENANCE'::public.bed_status, 'RESERVED'::public.bed_status)
        )
        OR (
            v_old_bed.status = 'MAINTENANCE'::public.bed_status
            AND p_status = 'AVAILABLE'::public.bed_status
        )
        OR (
            v_old_bed.status = 'RESERVED'::public.bed_status
            AND p_status IN ('AVAILABLE'::public.bed_status, 'MAINTENANCE'::public.bed_status)
        )
    ) THEN
        RAISE EXCEPTION 'Invalid bed status transition';
    END IF;

    UPDATE public.beds
    SET status = p_status
    WHERE id = p_bed_id
    RETURNING * INTO v_new_bed;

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
        'BED_STATUS_UPDATED',
        'beds',
        p_bed_id,
        pg_catalog.to_jsonb(v_old_bed),
        pg_catalog.to_jsonb(v_new_bed)
    );

    RETURN p_bed_id;
END;
$$;


-- ─── 6. Harden Admission-to-Bed Synchronization Trigger Function ────────────────
-- Preserves existing trg_sync_bed_status trigger on public.admissions while
-- adding SET search_path = '' and enforcing occupancy/ward-match invariants so
-- admissions cannot bypass bed occupancy or maintenance protections.

CREATE OR REPLACE FUNCTION public.sync_bed_status_on_admission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_bed public.beds%ROWTYPE;
    v_ward_is_active boolean;
BEGIN
    IF TG_OP = 'INSERT' AND NEW.status = 'ADMITTED'::public.admission_status THEN
        -- Enforce ward-before-bed locking & verify bed is eligible for admission
        SELECT w.is_active
        INTO v_ward_is_active
        FROM public.wards w
        WHERE w.id = NEW.ward_id
        FOR SHARE;

        IF NOT FOUND OR v_ward_is_active = false THEN
            RAISE EXCEPTION 'Cannot admit patient to an inactive or missing ward';
        END IF;

        SELECT b.*
        INTO v_bed
        FROM public.beds b
        WHERE b.id = NEW.bed_id
        AND b.ward_id = NEW.ward_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Selected bed does not belong to the specified ward';
        END IF;

        IF v_bed.status NOT IN (
            'AVAILABLE'::public.bed_status,
            'RESERVED'::public.bed_status
        ) THEN
            RAISE EXCEPTION 'Selected bed is not available for admission';
        END IF;

        UPDATE public.beds
        SET status = 'OCCUPIED'::public.bed_status
        WHERE id = NEW.bed_id;

    ELSIF TG_OP = 'UPDATE' THEN
        -- Prevent silently mutating bed_id or ward_id on an active admission
        IF OLD.status = 'ADMITTED'::public.admission_status
           AND NEW.status = 'ADMITTED'::public.admission_status
           AND (NEW.bed_id <> OLD.bed_id OR NEW.ward_id <> OLD.ward_id) THEN
            RAISE EXCEPTION
                'Use a transfer workflow to move an admitted patient to a different bed or ward';
        END IF;

        -- Free bed when transitioning out of ADMITTED
        IF OLD.status = 'ADMITTED'::public.admission_status
           AND NEW.status IN (
               'DISCHARGED'::public.admission_status,
               'TRANSFERRED'::public.admission_status
           ) THEN
            PERFORM 1
            FROM public.wards w
            WHERE w.id = OLD.ward_id
            FOR SHARE;

            PERFORM 1
            FROM public.beds b
            WHERE b.id = OLD.bed_id
            FOR UPDATE;

            UPDATE public.beds
            SET status = 'AVAILABLE'::public.bed_status
            WHERE id = OLD.bed_id;

        -- Block re-activating a closed admission without available bed verification
        ELSIF OLD.status <> 'ADMITTED'::public.admission_status
              AND NEW.status = 'ADMITTED'::public.admission_status THEN
            RAISE EXCEPTION 'Closed admissions cannot be reverted to ADMITTED';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_bed_status_on_admission()
FROM PUBLIC, anon, authenticated;


-- ─── 7. Verify & Enforce Table-Level, Column-Level & RLS Write Protections ────
-- Revoke ALL table-level and column-level write privileges on wards, beds, AND
-- admissions so direct writes cannot bypass RPC authorization or occupancy rules.
-- Existing SELECT grants and SELECT RLS policies remain intact.

DO $$
DECLARE
    v_table text;
    v_columns text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY['wards', 'beds', 'admissions']
    LOOP
        EXECUTE pg_catalog.format(
            'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM PUBLIC, anon, authenticated',
            v_table
        );

        SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c.column_name), ', ')
        INTO v_columns
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
        AND c.table_name = v_table;

        IF v_columns IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
                v_columns,
                v_columns,
                v_table
            );
        END IF;
    END LOOP;
END;
$$;

-- Remove overly broad FOR ALL write policies from migration 010 so RLS also
-- blocks direct table mutations on wards, beds, and admissions.
-- Existing SELECT policies ("wards: staff read", "beds: staff read",
-- "admissions: clinical read", "admissions: patient own read") are preserved.

DROP POLICY IF EXISTS "wards: admin manage" ON public.wards;
DROP POLICY IF EXISTS "beds: admin manage" ON public.beds;
DROP POLICY IF EXISTS "admissions: clinical write" ON public.admissions;


-- ─── 8. Restrict & Grant RPC Execution ────────────────────────────────────────

REVOKE ALL ON FUNCTION public.create_ward(text, uuid, text, smallint, text, boolean)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_ward(uuid, text, uuid, text, smallint, text, boolean)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_bed(uuid, text, text, public.bed_status)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_bed(uuid, text, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_bed_status(uuid, public.bed_status)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_ward(text, uuid, text, smallint, text, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_ward(uuid, text, uuid, text, smallint, text, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_bed(uuid, text, text, public.bed_status)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_bed(uuid, text, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_bed_status(uuid, public.bed_status)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
