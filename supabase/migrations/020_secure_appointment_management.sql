BEGIN;

-- Secure appointment booking

CREATE OR REPLACE FUNCTION public.book_appointment(
    p_patient_id uuid,
    p_doctor_id uuid,
    p_scheduled_at timestamptz,
    p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_department_id uuid;
    v_appointment_id uuid;
    v_local_time timestamp;
    v_schedule public.doctor_schedules%ROWTYPE;
BEGIN

    -- Verify user authorization

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_actor
        AND is_active = true
        AND role IN ('ADMIN', 'RECEPTIONIST')
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    -- Validate appointment time

    IF p_scheduled_at IS NULL
       OR p_scheduled_at <= now() THEN
        RAISE EXCEPTION
            'Appointment must be scheduled in the future';
    END IF;

    IF char_length(coalesce(p_reason, '')) > 500 THEN
        RAISE EXCEPTION 'Appointment reason is too long';
    END IF;

    -- Verify patient

    IF NOT EXISTS (
        SELECT 1
        FROM public.patients
        WHERE id = p_patient_id
    ) THEN
        RAISE EXCEPTION 'Patient not found';
    END IF;

    -- Verify doctor and department

    SELECT sp.department_id
    INTO v_department_id
    FROM public.profiles p
    JOIN public.staff_profiles sp
        ON sp.user_id = p.id
    JOIN public.departments d
        ON d.id = sp.department_id
    WHERE p.id = p_doctor_id
    AND p.role = 'DOCTOR'
    AND p.is_active = true
    AND d.is_active = true;

    IF v_department_id IS NULL THEN
        RAISE EXCEPTION
            'Doctor is unavailable or has no department';
    END IF;

    -- Convert appointment time to IST

    v_local_time :=
        p_scheduled_at AT TIME ZONE 'Asia/Kolkata';

    -- Verify doctor working schedule

    SELECT ds.*
    INTO v_schedule
    FROM public.doctor_schedules ds
    WHERE ds.doctor_id = p_doctor_id
    AND ds.department_id = v_department_id
    AND ds.is_active = true
    AND ds.day_of_week =
        EXTRACT(DOW FROM v_local_time)
    AND v_local_time::time >= ds.start_time
    AND (
        v_local_time
        + interval '30 minutes'
    )::date = v_local_time::date
    AND (
        v_local_time
        + interval '30 minutes'
    )::time <= ds.end_time
    AND ds.slot_duration_minutes = 30
    AND mod(
        extract(epoch FROM (
            v_local_time::time - ds.start_time
        )),
        1800
    ) = 0
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Selected time is outside doctor availability';
    END IF;

    -- Serialize bookings for the same doctor and patient

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'appointment-doctor:' || p_doctor_id::text,
            0
        )
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'appointment-patient:' || p_patient_id::text,
            0
        )
    );

    -- Prevent overlapping appointments

    IF EXISTS (
        SELECT 1
        FROM public.appointments a
        WHERE (
            a.doctor_id = p_doctor_id
            OR a.patient_id = p_patient_id
        )
        AND a.status NOT IN (
            'CANCELLED',
            'NO_SHOW'
        )
        AND a.scheduled_at <
            p_scheduled_at + interval '30 minutes'
        AND a.scheduled_at
            + make_interval(mins => a.duration_minutes)
            > p_scheduled_at
    ) THEN
        RAISE EXCEPTION
            'Doctor or patient already has an appointment at this time'
            USING ERRCODE = '23505';
    END IF;

    -- Verify schedule capacity

    IF (
        SELECT count(*)
        FROM public.appointments a
        WHERE a.doctor_id = p_doctor_id
        AND a.status NOT IN ('CANCELLED', 'NO_SHOW')
        AND (
            a.scheduled_at AT TIME ZONE 'Asia/Kolkata'
        )::date = v_local_time::date
        AND (
            a.scheduled_at AT TIME ZONE 'Asia/Kolkata'
        )::time >= v_schedule.start_time
        AND (
            a.scheduled_at AT TIME ZONE 'Asia/Kolkata'
        )::time < v_schedule.end_time
    ) >= v_schedule.max_appointments THEN
        RAISE EXCEPTION
            'Doctor appointment capacity reached';
    END IF;

    -- Create appointment

    INSERT INTO public.appointments (
        patient_id,
        doctor_id,
        department_id,
        scheduled_at,
        duration_minutes,
        status,
        reason,
        created_by
    )
    VALUES (
        p_patient_id,
        p_doctor_id,
        v_department_id,
        p_scheduled_at,
        30,
        'SCHEDULED',
        nullif(btrim(p_reason), ''),
        v_actor
    )
    RETURNING id INTO v_appointment_id;

    RETURN v_appointment_id;

END;
$$;

-- Restrict direct database writes

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
ON public.appointments
FROM PUBLIC, anon, authenticated;

-- Restrict RPC execution

REVOKE ALL ON FUNCTION public.book_appointment(
    uuid, uuid, timestamptz, text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.book_appointment(
    uuid, uuid, timestamptz, text
)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';