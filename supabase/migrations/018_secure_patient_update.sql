
BEGIN;

-- Secure patient update function

CREATE OR REPLACE FUNCTION public.update_patient(
    p_patient_id uuid,
    p_expected_updated_at timestamptz,
    p_full_name text,
    p_date_of_birth date,
    p_gender public.gender,
    p_phone text,
    p_blood_group text DEFAULT NULL,
    p_email text DEFAULT NULL,
    p_address text DEFAULT NULL,
    p_emergency_contact_name text DEFAULT NULL,
    p_emergency_contact_phone text DEFAULT NULL,
    p_allergies text DEFAULT NULL
)
RETURNS TABLE (
    patient_id uuid,
    patient_mrn text,
    patient_updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE
    v_actor uuid := auth.uid();
    v_current_updated_at timestamptz;
    v_patient_id uuid;
    v_mrn text;
    v_updated_at timestamptz;

BEGIN

    -- 1. Verify active authorized staff

    PERFORM 1
    FROM public.profiles
    WHERE id = v_actor
      AND is_active = true
      AND role IN ('ADMIN', 'RECEPTIONIST')
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient update access denied'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Validate record identifiers

    IF p_patient_id IS NULL
       OR p_expected_updated_at IS NULL THEN
        RAISE EXCEPTION 'Invalid patient record';
    END IF;

    -- 3. Validate patient information

    IF p_full_name IS NULL
       OR char_length(btrim(p_full_name))
          NOT BETWEEN 2 AND 100 THEN
        RAISE EXCEPTION 'Invalid patient name';
    END IF;

    IF p_date_of_birth IS NULL
       OR p_date_of_birth >
          (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
        RAISE EXCEPTION 'Invalid date of birth';
    END IF;

    IF p_gender IS NULL THEN
        RAISE EXCEPTION 'Gender is required';
    END IF;

    IF p_phone IS NULL
       OR btrim(p_phone) !~ '^\+?[0-9]{10,15}$' THEN
        RAISE EXCEPTION 'Invalid phone number';
    END IF;

    IF p_blood_group IS NOT NULL
       AND p_blood_group NOT IN (
           'A+', 'A-', 'B+', 'B-',
           'AB+', 'AB-', 'O+', 'O-'
       ) THEN
        RAISE EXCEPTION 'Invalid blood group';
    END IF;

    IF NULLIF(btrim(p_email), '') IS NOT NULL
       AND (
           char_length(btrim(p_email)) > 254
           OR btrim(p_email) !~
              '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
       ) THEN
        RAISE EXCEPTION 'Invalid email address';
    END IF;

    IF NULLIF(
           btrim(p_emergency_contact_phone), ''
       ) IS NOT NULL
       AND btrim(p_emergency_contact_phone)
           !~ '^\+?[0-9]{10,15}$' THEN
        RAISE EXCEPTION 'Invalid emergency contact phone';
    END IF;

    IF char_length(p_address) > 1000
       OR char_length(p_allergies) > 2000
       OR char_length(p_emergency_contact_name) > 100 THEN
        RAISE EXCEPTION
            'Patient information exceeds allowed length';
    END IF;

    -- 4. Lock the existing patient record

    SELECT p.updated_at
    INTO v_current_updated_at
    FROM public.patients AS p
    WHERE p.id = p_patient_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient record not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- 5. Prevent accidental concurrent overwrites

    IF v_current_updated_at
       IS DISTINCT FROM p_expected_updated_at THEN
        RAISE EXCEPTION
            'Patient record has changed. Reload before editing.'
            USING ERRCODE = '40001';
    END IF;

    -- 6. Update permitted fields only

    UPDATE public.patients AS p
    SET
        full_name = btrim(p_full_name),
        date_of_birth = p_date_of_birth,
        gender = p_gender,
        phone = btrim(p_phone),
        blood_group = p_blood_group,
        email = NULLIF(lower(btrim(p_email)), ''),
        address = NULLIF(btrim(p_address), ''),
        emergency_contact_name =
            NULLIF(btrim(p_emergency_contact_name), ''),
        emergency_contact_phone =
            NULLIF(btrim(p_emergency_contact_phone), ''),
        allergies = NULLIF(btrim(p_allergies), '')
    WHERE p.id = p_patient_id

    RETURNING
        p.id,
        p.mrn,
        p.updated_at

    INTO
        v_patient_id,
        v_mrn,
        v_updated_at;

    -- Existing triggers maintain updated_at
    -- and automatically record the audit event.

    RETURN QUERY
    SELECT
        v_patient_id,
        v_mrn,
        v_updated_at;

END;

$function$;

-- 7. Restrict function execution

REVOKE ALL ON FUNCTION public.update_patient(
    uuid,
    timestamptz,
    text,
    date,
    public.gender,
    text,
    text,
    text,
    text,
    text,
    text,
    text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_patient(
    uuid,
    timestamptz,
    text,
    date,
    public.gender,
    text,
    text,
    text,
    text,
    text,
    text,
    text
)
TO authenticated;

-- 8. Preserve direct database write restrictions

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
ON public.patients
FROM PUBLIC, anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
