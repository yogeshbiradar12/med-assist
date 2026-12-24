BEGIN;

-- Retrieve eligible doctors for appointment booking

CREATE OR REPLACE FUNCTION public.get_booking_doctors()
RETURNS TABLE (
    doctor_id uuid,
    doctor_name text,
    department_name text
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
        AND p.role IN ('ADMIN', 'RECEPTIONIST')
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.full_name,
        d.name
    FROM public.profiles p
    JOIN public.staff_profiles sp
        ON sp.user_id = p.id
    JOIN public.departments d
        ON d.id = sp.department_id
    WHERE p.role = 'DOCTOR'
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
    ORDER BY p.full_name;
END;
$$;


-- Retrieve appointments with patient and doctor names

CREATE OR REPLACE FUNCTION public.get_appointments()
RETURNS TABLE (
    appointment_id uuid,
    patient_id uuid,
    patient_name text,
    patient_mrn text,
    doctor_id uuid,
    doctor_name text,
    department_name text,
    scheduled_at timestamptz,
    duration_minutes smallint,
    status public.appointment_status,
    reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_role text;
BEGIN
    SELECT p.role::text
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
    AND p.is_active = true;

    IF v_role IS NULL OR v_role NOT IN (
        'ADMIN',
        'RECEPTIONIST',
        'DOCTOR',
        'PATIENT'
    ) THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        a.id,
        pt.id,
        pt.full_name,
        pt.mrn,
        a.doctor_id,
        dr.full_name,
        d.name,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.reason
    FROM public.appointments a
    JOIN public.patients pt
        ON pt.id = a.patient_id
    JOIN public.profiles dr
        ON dr.id = a.doctor_id
    JOIN public.departments d
        ON d.id = a.department_id
    WHERE
        v_role IN ('ADMIN', 'RECEPTIONIST')
        OR (
            v_role = 'DOCTOR'
            AND a.doctor_id = v_actor
        )
        OR (
            v_role = 'PATIENT'
            AND pt.user_id = v_actor
        )
    ORDER BY a.scheduled_at DESC
    LIMIT 200;
END;
$$;


-- Secure appointment status management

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

    -- Prevent unauthorized clinical status changes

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

    -- Validate allowed status transitions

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
    AND v_appointment.scheduled_at > now() THEN
        RAISE EXCEPTION
            'Appointment time has not arrived';
    END IF;

    UPDATE public.appointments
    SET status = p_status,
        updated_at = now()
    WHERE id = p_appointment_id;

    RETURN p_appointment_id;
END;
$$;


-- Secure RPC permissions

REVOKE ALL ON FUNCTION public.get_booking_doctors()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_appointments()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_appointment_status(
    uuid, public.appointment_status
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_booking_doctors()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_appointments()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_appointment_status(
    uuid, public.appointment_status
)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';