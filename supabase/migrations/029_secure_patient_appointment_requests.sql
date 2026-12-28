-- =============================================================================
-- Migration 029: Patient Self-Service Appointment Requests & Verification
-- MED ASSIST — Patient Self-Service Appointment Booking
-- Coordinate migration number (029) with teammates before applying.
--
-- Security, Atomicity & Workflow Guarantees:
-- 1. Introduces a dedicated public.appointment_requests table with separate
--    request statuses (PENDING, APPROVED, REJECTED) so unverified patient
--    requests NEVER appear in public.appointments or doctors' queues.
-- 2. Only active, email-verified, linked PATIENT accounts can submit requests
--    via public.submit_appointment_request(). patient_id and department_id are
--    always derived server-side; patients cannot select another patient.
-- 3. Privacy-preserving patient booking helpers:
--      - public.get_patient_booking_doctors(): active doctors + departments
--        with active 30-minute schedules (zero internal staff PII).
--      - public.get_doctor_booked_slots(): busy slot timestamps only
--        (zero cross-patient IDs, names, MRNs, or reasons).
-- 4. Pending requests are NOT guaranteed reservations. Upon receptionist/admin
--    approval, public.approve_appointment_request() acquires locks in the exact
--    canonical order of migrations 015 and 028 (auth.users FOR SHARE ->
--    public.profiles FOR SHARE ordered by id -> public.patients FOR SHARE ->
--    public.appointment_requests FOR UPDATE), revalidates the original
--    requesting patient's active status/email verification/linkage, verifies
--    the doctor's current active department matches the requested department,
--    prevents duplicate approval, atomically invokes public.book_appointment()
--    + public.update_appointment_status(..., 'CONFIRMED'), links
--    appointment_id, records reviewer/timestamp, writes audit_logs, and only
--    notifies the verified original requesting account.
-- 5. Rejection via public.reject_appointment_request() requires a mandatory
--    reason (5-500 chars), records reviewer/timestamp, writes audit_logs, and
--    notifies the original requesting account ONLY when that account is still
--    actively linked to the patient record (never notifies an unrelated user
--    after reassignment).
-- 6. Direct table writes on public.appointment_requests are revoked; narrow
--    SELECT RLS policies restrict patients to their own linked requests and
--    receptionists/admins to verification oversight.
-- =============================================================================

BEGIN;

-- ─── 1. Dedicated Request Status Enum ─────────────────────────────────────────

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'appointment_request_status'
    ) THEN
        CREATE TYPE public.appointment_request_status AS ENUM (
            'PENDING',
            'APPROVED',
            'REJECTED'
        );
    END IF;
END;
$$;


-- ─── 2. Dedicated appointment_requests Table ──────────────────────────────────

CREATE TABLE IF NOT EXISTS public.appointment_requests (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id         UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
    requested_by       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    doctor_id          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    department_id      UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
    requested_at       TIMESTAMPTZ NOT NULL,
    duration_minutes   SMALLINT NOT NULL DEFAULT 30 CHECK (duration_minutes = 30),
    reason             TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
    status             public.appointment_request_status NOT NULL DEFAULT 'PENDING',
    appointment_id     UUID UNIQUE REFERENCES public.appointments(id) ON DELETE SET NULL,
    reviewed_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at        TIMESTAMPTZ,
    rejection_reason   TEXT CHECK (
                           rejection_reason IS NULL
                           OR char_length(rejection_reason) BETWEEN 5 AND 500
                       ),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_appointment_request_lifecycle CHECK (
        (
            status = 'PENDING'::public.appointment_request_status
            AND appointment_id IS NULL
            AND reviewed_by IS NULL
            AND reviewed_at IS NULL
            AND rejection_reason IS NULL
        )
        OR (
            status = 'APPROVED'::public.appointment_request_status
            AND appointment_id IS NOT NULL
            AND reviewed_by IS NOT NULL
            AND reviewed_at IS NOT NULL
            AND rejection_reason IS NULL
        )
        OR (
            status = 'REJECTED'::public.appointment_request_status
            AND appointment_id IS NULL
            AND reviewed_by IS NOT NULL
            AND reviewed_at IS NOT NULL
            AND rejection_reason IS NOT NULL
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_appointment_requests_status_created
    ON public.appointment_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_appointment_requests_patient_created
    ON public.appointment_requests (patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_appointment_requests_doctor_pending
    ON public.appointment_requests (doctor_id, requested_at)
    WHERE status = 'PENDING'::public.appointment_request_status;

-- Prevent duplicate PENDING requests by the same patient for the exact same slot
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointment_requests_unique_patient_pending_slot
    ON public.appointment_requests (patient_id, requested_at)
    WHERE status = 'PENDING'::public.appointment_request_status;

DROP TRIGGER IF EXISTS trg_appointment_requests_updated_at
    ON public.appointment_requests;

CREATE TRIGGER trg_appointment_requests_updated_at
    BEFORE UPDATE ON public.appointment_requests
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ─── 3. RLS & Direct Privilege Restrictions ───────────────────────────────────

ALTER TABLE public.appointment_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.appointment_requests
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.appointment_requests
    TO authenticated;

DROP POLICY IF EXISTS "appointment_requests: patient own read"
    ON public.appointment_requests;

CREATE POLICY "appointment_requests: patient own read"
    ON public.appointment_requests
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.get_current_user_role()) = 'PATIENT'::public.user_role
        AND requested_by = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.patients pt
            WHERE pt.id = patient_id
              AND pt.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS "appointment_requests: receptionist admin read"
    ON public.appointment_requests;

CREATE POLICY "appointment_requests: receptionist admin read"
    ON public.appointment_requests
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.get_current_user_role()) IN (
            'ADMIN'::public.user_role,
            'RECEPTIONIST'::public.user_role
        )
    );


-- ─── 4. Privacy-Preserving Patient Booking Directory RPC ──────────────────────
-- Returns active doctors with active departments and 30-minute schedules.
-- Exposes zero staff contact info, license numbers, or internal identifiers.

CREATE OR REPLACE FUNCTION public.get_patient_booking_doctors()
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
        'PATIENT'::public.user_role,
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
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
      AND EXISTS (
          SELECT 1
          FROM public.doctor_schedules ds
          WHERE ds.doctor_id = p.id
            AND ds.department_id = d.id
            AND ds.is_active = true
            AND ds.slot_duration_minutes = 30
      )
    ORDER BY d.name, p.full_name;
END;
$$;


-- ─── 5. Privacy-Preserving Booked Slot Availability RPC ───────────────────────
-- Returns ONLY busy slot timestamps for future non-cancelled appointments so
-- patients see accurate availability without accessing any other patient's data.

CREATE OR REPLACE FUNCTION public.get_doctor_booked_slots(
    p_from_date date DEFAULT NULL
)
RETURNS TABLE (
    doctor_id uuid,
    scheduled_at timestamptz,
    duration_minutes smallint,
    is_own_appointment boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_own_patient_id uuid;
    v_start_ist timestamptz;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'PATIENT'::public.user_role,
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    SELECT pt.id
    INTO v_own_patient_id
    FROM public.patients pt
    WHERE pt.user_id = v_actor
    LIMIT 1;

    v_start_ist := (
        coalesce(
            p_from_date,
            (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
        )::timestamp AT TIME ZONE 'Asia/Kolkata'
    );

    RETURN QUERY
    SELECT
        a.doctor_id,
        a.scheduled_at,
        a.duration_minutes,
        (v_own_patient_id IS NOT NULL AND a.patient_id = v_own_patient_id)
    FROM public.appointments a
    WHERE a.scheduled_at >= v_start_ist
      AND a.status NOT IN (
          'CANCELLED'::public.appointment_status,
          'NO_SHOW'::public.appointment_status
      )
    ORDER BY a.scheduled_at ASC;
END;
$$;


-- ─── 6. Submit Patient Appointment Request (Verified Linked PATIENT Only) ─────

CREATE OR REPLACE FUNCTION public.submit_appointment_request(
    p_doctor_id uuid,
    p_scheduled_at timestamptz,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_email_confirmed_at timestamptz;
    v_patient public.patients%ROWTYPE;
    v_department_id uuid;
    v_reason text := btrim(coalesce(p_reason, ''));
    v_local_time timestamp;
    v_schedule public.doctor_schedules%ROWTYPE;
    v_request_id uuid;
BEGIN
    -- 1. Verify confirmed email first (canonical lock order matching 015 & 028:
    --    auth.users FOR SHARE -> public.profiles FOR SHARE -> public.patients FOR SHARE)
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Only active patient accounts can submit appointment requests'
            USING ERRCODE = '42501';
    END IF;

    SELECT au.email_confirmed_at
    INTO v_email_confirmed_at
    FROM auth.users au
    WHERE au.id = v_actor
    FOR SHARE;

    IF v_email_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Please verify your email address before requesting an appointment'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Verify authenticated active PATIENT profile (and no staff profile)
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true
    FOR SHARE;

    IF v_role IS NULL
       OR v_role <> 'PATIENT'::public.user_role
       OR EXISTS (
           SELECT 1
           FROM public.staff_profiles sp
           WHERE sp.user_id = v_actor
       ) THEN
        RAISE EXCEPTION 'Only active patient accounts can submit appointment requests'
            USING ERRCODE = '42501';
    END IF;

    -- 3. Derive linked patient medical record strictly from auth.uid()
    SELECT pt.*
    INTO v_patient
    FROM public.patients pt
    WHERE pt.user_id = v_actor
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Your account must be linked to a verified hospital patient record before requesting an appointment'
            USING ERRCODE = '42501';
    END IF;

    -- 4. Validate requested timestamp and reason
    IF p_doctor_id IS NULL THEN
        RAISE EXCEPTION 'Please select an eligible doctor';
    END IF;

    IF p_scheduled_at IS NULL OR p_scheduled_at <= pg_catalog.now() THEN
        RAISE EXCEPTION 'Appointment must be requested for a future date and time';
    END IF;

    IF char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'Please provide a brief reason for your consultation';
    END IF;

    IF char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'Consultation reason cannot exceed 500 characters';
    END IF;

    -- 5. Verify active doctor and active department
    SELECT sp.department_id
    INTO v_department_id
    FROM public.profiles p
    JOIN public.staff_profiles sp
        ON sp.user_id = p.id
    JOIN public.departments d
        ON d.id = sp.department_id
    WHERE p.id = p_doctor_id
      AND p.role = 'DOCTOR'::public.user_role
      AND p.is_active = true
      AND d.is_active = true;

    IF v_department_id IS NULL THEN
        RAISE EXCEPTION 'Doctor is unavailable or has no active department';
    END IF;

    -- 6. Validate 30-minute doctor schedule in Asia/Kolkata (matching migration 020)
    v_local_time := p_scheduled_at AT TIME ZONE 'Asia/Kolkata';

    SELECT ds.*
    INTO v_schedule
    FROM public.doctor_schedules ds
    WHERE ds.doctor_id = p_doctor_id
      AND ds.department_id = v_department_id
      AND ds.is_active = true
      AND ds.day_of_week = EXTRACT(DOW FROM v_local_time)
      AND v_local_time::time >= ds.start_time
      AND (v_local_time + interval '30 minutes')::date = v_local_time::date
      AND (v_local_time + interval '30 minutes')::time <= ds.end_time
      AND ds.slot_duration_minutes = 30
      AND mod(
          extract(epoch FROM (v_local_time::time - ds.start_time)),
          1800
      ) = 0
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected time is outside doctor availability';
    END IF;

    -- 7. Serialize submissions per patient to prevent duplicate/rapid spam
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'appointment-request-patient:' || v_patient.id::text,
            0
        )
    );

    -- Limit concurrent pending requests per patient
    IF (
        SELECT count(*)
        FROM public.appointment_requests ar
        WHERE ar.patient_id = v_patient.id
          AND ar.status = 'PENDING'::public.appointment_request_status
    ) >= 5 THEN
        RAISE EXCEPTION 'You already have 5 pending appointment requests awaiting verification. Please wait for reception review before submitting more.';
    END IF;

    -- Reject overlapping PENDING request for the same patient
    IF EXISTS (
        SELECT 1
        FROM public.appointment_requests ar
        WHERE ar.patient_id = v_patient.id
          AND ar.status = 'PENDING'::public.appointment_request_status
          AND ar.requested_at < p_scheduled_at + interval '30 minutes'
          AND ar.requested_at + make_interval(mins => ar.duration_minutes) > p_scheduled_at
    ) THEN
        RAISE EXCEPTION 'You already have a pending appointment request for this time slot'
            USING ERRCODE = '23505';
    END IF;

    -- Check current appointment availability (doctor or patient overlap)
    IF EXISTS (
        SELECT 1
        FROM public.appointments a
        WHERE (a.doctor_id = p_doctor_id OR a.patient_id = v_patient.id)
          AND a.status NOT IN (
              'CANCELLED'::public.appointment_status,
              'NO_SHOW'::public.appointment_status
          )
          AND a.scheduled_at < p_scheduled_at + interval '30 minutes'
          AND a.scheduled_at + make_interval(mins => a.duration_minutes) > p_scheduled_at
    ) THEN
        RAISE EXCEPTION 'Selected slot is already booked. Please choose another available time.'
            USING ERRCODE = '23505';
    END IF;

    -- Check current doctor session capacity
    IF (
        SELECT count(*)
        FROM public.appointments a
        WHERE a.doctor_id = p_doctor_id
          AND a.status NOT IN (
              'CANCELLED'::public.appointment_status,
              'NO_SHOW'::public.appointment_status
          )
          AND (a.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date = v_local_time::date
          AND (a.scheduled_at AT TIME ZONE 'Asia/Kolkata')::time >= v_schedule.start_time
          AND (a.scheduled_at AT TIME ZONE 'Asia/Kolkata')::time < v_schedule.end_time
    ) >= v_schedule.max_appointments THEN
        RAISE EXCEPTION 'Doctor appointment capacity reached for this session';
    END IF;

    -- 8. Create PENDING request (does NOT insert into public.appointments)
    INSERT INTO public.appointment_requests (
        patient_id,
        requested_by,
        doctor_id,
        department_id,
        requested_at,
        duration_minutes,
        reason,
        status
    )
    VALUES (
        v_patient.id,
        v_actor,
        p_doctor_id,
        v_department_id,
        p_scheduled_at,
        30,
        v_reason,
        'PENDING'::public.appointment_request_status
    )
    RETURNING id INTO v_request_id;

    -- 9. Audit submission
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        record_id,
        new_data
    )
    VALUES (
        v_actor,
        'APPOINTMENT_REQUEST_SUBMITTED',
        'appointment_requests',
        v_request_id,
        jsonb_build_object(
            'patient_id', v_patient.id,
            'patient_mrn', v_patient.mrn,
            'doctor_id', p_doctor_id,
            'department_id', v_department_id,
            'requested_at', p_scheduled_at
        )
    );

    RETURN v_request_id;
END;
$$;


-- ─── 7. Atomic Receptionist/Admin Approval RPC ────────────────────────────────
-- Reuses public.book_appointment() + public.update_appointment_status() inside
-- one atomic transaction so availability, schedule, capacity, advisory locks,
-- and status transitions are enforced identically to direct bookings.

CREATE OR REPLACE FUNCTION public.approve_appointment_request(
    p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_pre_requested_by uuid;
    v_pre_patient_id uuid;
    v_requester_email_confirmed_at timestamptz;
    v_requester_profile public.profiles%ROWTYPE;
    v_patient public.patients%ROWTYPE;
    v_req public.appointment_requests%ROWTYPE;
    v_current_doctor_dept_id uuid;
    v_appointment_id uuid;
    v_doctor_name text;
    v_formatted_ist text;
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Only receptionists and administrators can approve appointment requests'
            USING ERRCODE = '42501';
    END IF;

    IF p_request_id IS NULL THEN
        RAISE EXCEPTION 'Invalid appointment request';
    END IF;

    -- 1. Unlocked pre-lookup so locks are acquired in canonical acyclic order
    --    matching migrations 015 and 028:
    --    auth.users (FOR SHARE) -> public.profiles (FOR SHARE, ordered by id) ->
    --    public.patients (FOR SHARE) -> public.appointment_requests (FOR UPDATE)
    SELECT ar.requested_by, ar.patient_id
    INTO v_pre_requested_by, v_pre_patient_id
    FROM public.appointment_requests ar
    WHERE ar.id = p_request_id;

    -- 2. Lock original requester's auth.users row FOR SHARE first (if found)
    IF v_pre_requested_by IS NOT NULL THEN
        SELECT au.email_confirmed_at
        INTO v_requester_email_confirmed_at
        FROM auth.users au
        WHERE au.id = v_pre_requested_by
        FOR SHARE;
    END IF;

    -- 3. Lock actor and requester profiles FOR SHARE in deterministic id order
    PERFORM 1
    FROM public.profiles p
    WHERE p.id IN (v_actor, v_pre_requested_by)
    ORDER BY p.id ASC
    FOR SHARE;

    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Only receptionists and administrators can approve appointment requests'
            USING ERRCODE = '42501';
    END IF;

    IF v_pre_requested_by IS NULL OR v_pre_patient_id IS NULL THEN
        RAISE EXCEPTION 'Appointment request not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 4. Lock patient record FOR SHARE before locking appointment_requests
    SELECT pt.*
    INTO v_patient
    FROM public.patients pt
    WHERE pt.id = v_pre_patient_id
    FOR SHARE;

    -- 5. Lock request row FOR UPDATE to prevent duplicate or concurrent approval
    SELECT ar.*
    INTO v_req
    FROM public.appointment_requests ar
    WHERE ar.id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Appointment request not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_req.status <> 'PENDING'::public.appointment_request_status THEN
        RAISE EXCEPTION 'This appointment request has already been %', lower(v_req.status::text);
    END IF;

    IF v_req.requested_by <> v_pre_requested_by OR v_req.patient_id <> v_pre_patient_id THEN
        RAISE EXCEPTION 'Appointment request record changed during verification. Please retry.';
    END IF;

    -- 6. Revalidate original requesting patient's account linkage, active status,
    --    email verification, and PATIENT-only eligibility
    SELECT p.*
    INTO v_requester_profile
    FROM public.profiles p
    WHERE p.id = v_req.requested_by;

    IF NOT FOUND
       OR v_requester_email_confirmed_at IS NULL
       OR v_requester_profile.is_active IS NOT TRUE
       OR v_requester_profile.role <> 'PATIENT'::public.user_role
       OR EXISTS (
           SELECT 1
           FROM public.staff_profiles sp
           WHERE sp.user_id = v_req.requested_by
       )
       OR v_patient.id IS NULL
       OR v_patient.user_id IS DISTINCT FROM v_req.requested_by THEN
        RAISE EXCEPTION 'The requesting patient account is no longer active, verified, or linked to this medical record. Reject this request instead.';
    END IF;

    -- 7. Verify the doctor is still active and assigned to the exact requested department
    SELECT sp.department_id, dr.full_name
    INTO v_current_doctor_dept_id, v_doctor_name
    FROM public.profiles dr
    JOIN public.staff_profiles sp
        ON sp.user_id = dr.id
    JOIN public.departments d
        ON d.id = sp.department_id
    WHERE dr.id = v_req.doctor_id
      AND dr.role = 'DOCTOR'::public.user_role
      AND dr.is_active = true
      AND d.is_active = true;

    IF v_current_doctor_dept_id IS NULL THEN
        RAISE EXCEPTION 'Doctor is unavailable or has no active department';
    END IF;

    IF v_current_doctor_dept_id <> v_req.department_id THEN
        RAISE EXCEPTION 'The requested doctor is no longer assigned to the requested department. Reject this request so the patient can choose an appropriate slot.';
    END IF;

    -- 8. Atomically book appointment via existing verified RPC (rechecks future
    --    time, active doctor/dept, 30-min IST schedule, advisory locks, overlap,
    --    and session capacity) and transition SCHEDULED -> CONFIRMED.
    v_appointment_id := public.book_appointment(
        v_req.patient_id,
        v_req.doctor_id,
        v_req.requested_at,
        v_req.reason
    );

    -- Belt-and-suspenders check that booked appointment matches requested department
    IF NOT EXISTS (
        SELECT 1
        FROM public.appointments a
        WHERE a.id = v_appointment_id
          AND a.department_id = v_req.department_id
    ) THEN
        RAISE EXCEPTION 'The requested doctor is no longer assigned to the requested department. Reject this request so the patient can choose an appropriate slot.';
    END IF;

    PERFORM public.update_appointment_status(
        v_appointment_id,
        'CONFIRMED'::public.appointment_status
    );

    -- 9. Link approved request to the confirmed appointment
    UPDATE public.appointment_requests ar
    SET status = 'APPROVED'::public.appointment_request_status,
        appointment_id = v_appointment_id,
        reviewed_by = v_actor,
        reviewed_at = pg_catalog.now()
    WHERE ar.id = p_request_id;

    -- 10. Audit verification event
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
        'APPOINTMENT_REQUEST_APPROVED',
        'appointment_requests',
        p_request_id,
        jsonb_build_object('status', 'PENDING'),
        jsonb_build_object(
            'status', 'APPROVED',
            'appointment_id', v_appointment_id,
            'patient_id', v_req.patient_id,
            'requested_by', v_req.requested_by,
            'doctor_id', v_req.doctor_id,
            'department_id', v_req.department_id,
            'requested_at', v_req.requested_at,
            'reviewed_by_role', v_role
        )
    );

    -- 11. Notify ONLY the verified original requesting user (already verified
    --     v_patient.user_id = v_req.requested_by above)
    v_formatted_ist := pg_catalog.to_char(
        v_req.requested_at AT TIME ZONE 'Asia/Kolkata',
        'DD Mon YYYY, HH12:MI AM'
    );

    INSERT INTO public.notifications (
        user_id,
        title,
        body,
        type,
        reference_id,
        reference_type
    )
    VALUES (
        v_req.requested_by,
        'Appointment Confirmed',
        'Your appointment with Dr. ' || coalesce(v_doctor_name, 'your doctor')
            || ' on ' || v_formatted_ist || ' IST has been approved and confirmed by reception.',
        'SUCCESS'::public.notification_type,
        v_appointment_id,
        'appointment'
    );

    RETURN v_appointment_id;
END;
$$;


-- ─── 8. Receptionist/Admin Rejection RPC ──────────────────────────────────────

CREATE OR REPLACE FUNCTION public.reject_appointment_request(
    p_request_id uuid,
    p_rejection_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role public.user_role;
    v_reason text := btrim(coalesce(p_rejection_reason, ''));
    v_pre_requested_by uuid;
    v_pre_patient_id uuid;
    v_patient_user_id uuid;
    v_requester_active_patient boolean := false;
    v_req public.appointment_requests%ROWTYPE;
    v_doctor_name text;
    v_formatted_ist text;
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Only receptionists and administrators can reject appointment requests'
            USING ERRCODE = '42501';
    END IF;

    IF p_request_id IS NULL THEN
        RAISE EXCEPTION 'Invalid appointment request';
    END IF;

    IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'Provide a rejection reason between 5 and 500 characters';
    END IF;

    -- Unlocked pre-lookup to acquire locks in canonical order:
    -- public.profiles (FOR SHARE, ordered by id) -> public.patients (FOR SHARE) ->
    -- public.appointment_requests (FOR UPDATE)
    SELECT ar.requested_by, ar.patient_id
    INTO v_pre_requested_by, v_pre_patient_id
    FROM public.appointment_requests ar
    WHERE ar.id = p_request_id;

    PERFORM 1
    FROM public.profiles p
    WHERE p.id IN (v_actor, v_pre_requested_by)
    ORDER BY p.id ASC
    FOR SHARE;

    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Only receptionists and administrators can reject appointment requests'
            USING ERRCODE = '42501';
    END IF;

    IF v_pre_patient_id IS NOT NULL THEN
        SELECT pt.user_id
        INTO v_patient_user_id
        FROM public.patients pt
        WHERE pt.id = v_pre_patient_id
        FOR SHARE;
    END IF;

    SELECT ar.*
    INTO v_req
    FROM public.appointment_requests ar
    WHERE ar.id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Appointment request not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_req.status <> 'PENDING'::public.appointment_request_status THEN
        RAISE EXCEPTION 'This appointment request has already been %', lower(v_req.status::text);
    END IF;

    UPDATE public.appointment_requests ar
    SET status = 'REJECTED'::public.appointment_request_status,
        reviewed_by = v_actor,
        reviewed_at = pg_catalog.now(),
        rejection_reason = v_reason
    WHERE ar.id = p_request_id;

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
        'APPOINTMENT_REQUEST_REJECTED',
        'appointment_requests',
        p_request_id,
        jsonb_build_object('status', 'PENDING'),
        jsonb_build_object(
            'status', 'REJECTED',
            'patient_id', v_req.patient_id,
            'requested_by', v_req.requested_by,
            'doctor_id', v_req.doctor_id,
            'department_id', v_req.department_id,
            'requested_at', v_req.requested_at,
            'rejection_reason', v_reason,
            'reviewed_by_role', v_role
        )
    );

    -- Send notification ONLY if the original requesting user is still the active
    -- PATIENT linked to this patient record (never notify an unrelated account
    -- after patient unlinking or reassignment).
    IF v_patient_user_id IS NOT NULL
       AND v_patient_user_id = v_req.requested_by THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = v_req.requested_by
              AND p.is_active = true
              AND p.role = 'PATIENT'::public.user_role
        )
        INTO v_requester_active_patient;
    END IF;

    IF v_requester_active_patient THEN
        SELECT dr.full_name
        INTO v_doctor_name
        FROM public.profiles dr
        WHERE dr.id = v_req.doctor_id;

        v_formatted_ist := pg_catalog.to_char(
            v_req.requested_at AT TIME ZONE 'Asia/Kolkata',
            'DD Mon YYYY, HH12:MI AM'
        );

        INSERT INTO public.notifications (
            user_id,
            title,
            body,
            type,
            reference_id,
            reference_type
        )
        VALUES (
            v_req.requested_by,
            'Appointment Request Declined',
            'Your request with Dr. ' || coalesce(v_doctor_name, 'your doctor')
                || ' for ' || v_formatted_ist || ' IST was declined. Reason: '
                || v_reason || ' You may request another available slot.',
            'WARNING'::public.notification_type,
            p_request_id,
            'appointment_request'
        );
    END IF;

    RETURN p_request_id;
END;
$$;


-- ─── 9. Role-Scoped Appointment Requests Directory RPC ────────────────────────

CREATE OR REPLACE FUNCTION public.get_appointment_requests(
    p_status public.appointment_request_status DEFAULT NULL
)
RETURNS TABLE (
    request_id uuid,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    doctor_id uuid,
    doctor_name text,
    department_id uuid,
    department_name text,
    requested_at timestamptz,
    duration_minutes smallint,
    reason text,
    status public.appointment_request_status,
    appointment_id uuid,
    appointment_status public.appointment_status,
    reviewed_by uuid,
    reviewed_by_name text,
    reviewed_at timestamptz,
    rejection_reason text,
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
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN'::public.user_role,
        'RECEPTIONIST'::public.user_role,
        'PATIENT'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        ar.id,
        pt.id,
        pt.full_name,
        pt.mrn,
        ar.doctor_id,
        dr.full_name,
        d.id,
        d.name,
        ar.requested_at,
        ar.duration_minutes,
        ar.reason,
        ar.status,
        ar.appointment_id,
        appt.status,
        ar.reviewed_by,
        rev.full_name,
        ar.reviewed_at,
        ar.rejection_reason,
        ar.created_at
    FROM public.appointment_requests ar
    JOIN public.patients pt
        ON pt.id = ar.patient_id
    JOIN public.profiles dr
        ON dr.id = ar.doctor_id
    JOIN public.departments d
        ON d.id = ar.department_id
    LEFT JOIN public.appointments appt
        ON appt.id = ar.appointment_id
    LEFT JOIN public.profiles rev
        ON rev.id = ar.reviewed_by
    WHERE (p_status IS NULL OR ar.status = p_status)
      AND (
          v_role IN ('ADMIN'::public.user_role, 'RECEPTIONIST'::public.user_role)
          OR (
              v_role = 'PATIENT'::public.user_role
              AND pt.user_id = v_actor
              AND ar.requested_by = v_actor
          )
      )
    ORDER BY
        CASE WHEN ar.status = 'PENDING'::public.appointment_request_status THEN 0 ELSE 1 END,
        CASE WHEN ar.status = 'PENDING'::public.appointment_request_status THEN ar.requested_at END ASC,
        ar.created_at DESC
    LIMIT 200;
END;
$$;


-- ─── 10. Exact Uncapped Pending Requests Counter RPC ──────────────────────────

CREATE OR REPLACE FUNCTION public.get_pending_appointment_requests_count()
RETURNS bigint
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
        'RECEPTIONIST'::public.user_role,
        'PATIENT'::public.user_role
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_role IN ('ADMIN'::public.user_role, 'RECEPTIONIST'::public.user_role) THEN
        RETURN (
            SELECT count(*)::bigint
            FROM public.appointment_requests ar
            WHERE ar.status = 'PENDING'::public.appointment_request_status
        );
    END IF;

    RETURN (
        SELECT count(*)::bigint
        FROM public.appointment_requests ar
        JOIN public.patients pt
            ON pt.id = ar.patient_id
        WHERE ar.status = 'PENDING'::public.appointment_request_status
          AND pt.user_id = v_actor
          AND ar.requested_by = v_actor
    );
END;
$$;


-- ─── 11. Restrict Function Execution Privileges ───────────────────────────────

REVOKE ALL ON FUNCTION public.get_patient_booking_doctors()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_patient_booking_doctors()
    TO authenticated;

REVOKE ALL ON FUNCTION public.get_doctor_booked_slots(date)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_doctor_booked_slots(date)
    TO authenticated;

REVOKE ALL ON FUNCTION public.submit_appointment_request(uuid, timestamptz, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_appointment_request(uuid, timestamptz, text)
    TO authenticated;

REVOKE ALL ON FUNCTION public.approve_appointment_request(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_appointment_request(uuid)
    TO authenticated;

REVOKE ALL ON FUNCTION public.reject_appointment_request(uuid, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_appointment_request(uuid, text)
    TO authenticated;

REVOKE ALL ON FUNCTION public.get_appointment_requests(public.appointment_request_status)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_appointment_requests(public.appointment_request_status)
    TO authenticated;

REVOKE ALL ON FUNCTION public.get_pending_appointment_requests_count()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_appointment_requests_count()
    TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
