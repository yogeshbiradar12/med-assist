BEGIN;

-- ==========================================
-- MED ASSIST
-- Migration 016: Secure Patient Management
-- ==========================================

-- 1. Harden audit trigger

CREATE OR REPLACE FUNCTION public.audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_record_id uuid;
    v_old_data jsonb;
    v_new_data jsonb;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_record_id := NEW.id;
        v_old_data := NULL;
        v_new_data := pg_catalog.to_jsonb(NEW);

    ELSIF TG_OP = 'UPDATE' THEN
        v_record_id := NEW.id;
        v_old_data := pg_catalog.to_jsonb(OLD);
        v_new_data := pg_catalog.to_jsonb(NEW);

    ELSIF TG_OP = 'DELETE' THEN
        v_record_id := OLD.id;
        v_old_data := pg_catalog.to_jsonb(OLD);
        v_new_data := NULL;

    ELSE
        RAISE EXCEPTION 'Unsupported audit operation';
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
        auth.uid(),
        TG_OP,
        TG_TABLE_NAME,
        v_record_id,
        v_old_data,
        v_new_data
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_trigger()
FROM PUBLIC, anon, authenticated;


-- 2. Harden automatic MRN generation

CREATE OR REPLACE FUNCTION public.generate_mrn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_sequence text;
BEGIN
    IF NEW.mrn IS NULL OR NEW.mrn = '' THEN

        v_sequence :=
            pg_catalog.nextval(
                'public.mrn_seq'::regclass
            )::text;

        NEW.mrn :=
            'MED-' ||
            pg_catalog.to_char(
                pg_catalog.now()
                AT TIME ZONE 'Asia/Kolkata',
                'YYYY'
            ) ||
            pg_catalog.lpad(
                v_sequence,
                GREATEST(
                    6,
                    pg_catalog.length(v_sequence)
                ),
                '0'
            );
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.generate_mrn()
FROM PUBLIC, anon, authenticated;


-- 3. Prevent direct patient writes

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
ON public.patients
FROM PUBLIC, anon, authenticated;


-- 4. Remove overly broad write policies

DROP POLICY IF EXISTS "patients: clinical write"
ON public.patients;

DROP POLICY IF EXISTS "patients: clinical update"
ON public.patients;


-- 5. Secure patient registration RPC

CREATE OR REPLACE FUNCTION public.register_patient(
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
    patient_mrn text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_patient_id uuid;
    v_mrn text;
BEGIN

    -- Verify active authorized staff

    PERFORM 1
    FROM public.profiles
    WHERE id = v_actor
      AND is_active = true
      AND role IN ('ADMIN', 'RECEPTIONIST')
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient registration access denied'
        USING ERRCODE = '42501';
    END IF;


    -- Validate patient name

    IF p_full_name IS NULL
       OR char_length(btrim(p_full_name)) NOT BETWEEN 2 AND 100
    THEN
        RAISE EXCEPTION 'Invalid patient name';
    END IF;


    -- Validate date of birth

    IF p_date_of_birth IS NULL
       OR p_date_of_birth >
          (now() AT TIME ZONE 'Asia/Kolkata')::date
    THEN
        RAISE EXCEPTION 'Invalid date of birth';
    END IF;


    -- Validate gender

    IF p_gender IS NULL THEN
        RAISE EXCEPTION 'Gender is required';
    END IF;


    -- Validate phone number

    IF p_phone IS NULL
       OR btrim(p_phone) !~ '^\+?[0-9]{10,15}$'
    THEN
        RAISE EXCEPTION 'Invalid phone number';
    END IF;


    -- Validate blood group

    IF p_blood_group IS NOT NULL
       AND p_blood_group NOT IN (
           'A+', 'A-', 'B+', 'B-',
           'AB+', 'AB-', 'O+', 'O-'
       )
    THEN
        RAISE EXCEPTION 'Invalid blood group';
    END IF;


    -- Validate optional email

    IF NULLIF(btrim(p_email), '') IS NOT NULL
       AND (
           char_length(btrim(p_email)) > 254
           OR btrim(p_email)
              !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
       )
    THEN
        RAISE EXCEPTION 'Invalid email address';
    END IF;


    -- Validate emergency contact phone

    IF NULLIF(btrim(p_emergency_contact_phone), '') IS NOT NULL
       AND btrim(p_emergency_contact_phone)
           !~ '^\+?[0-9]{10,15}$'
    THEN
        RAISE EXCEPTION 'Invalid emergency contact phone';
    END IF;


    -- Limit optional text fields

    IF char_length(p_address) > 1000
       OR char_length(p_allergies) > 2000
       OR char_length(p_emergency_contact_name) > 100
    THEN
        RAISE EXCEPTION 'Patient information exceeds allowed length';
    END IF;


    -- Create patient record.
    -- MRN is automatically generated by the trigger.
    -- Account linking is handled separately.

    INSERT INTO public.patients AS p (
        full_name,
        date_of_birth,
        gender,
        phone,
        blood_group,
        email,
        address,
        emergency_contact_name,
        emergency_contact_phone,
        allergies
    )
    VALUES (
        btrim(p_full_name),
        p_date_of_birth,
        p_gender,
        btrim(p_phone),
        p_blood_group,
        NULLIF(lower(btrim(p_email)), ''),
        NULLIF(btrim(p_address), ''),
        NULLIF(btrim(p_emergency_contact_name), ''),
        NULLIF(btrim(p_emergency_contact_phone), ''),
        NULLIF(btrim(p_allergies), '')
    )
    RETURNING p.id, p.mrn
    INTO v_patient_id, v_mrn;

    RETURN QUERY
    SELECT v_patient_id, v_mrn;

END;
$function$;


-- 6. Restrict RPC execution

REVOKE ALL ON FUNCTION public.register_patient(
    text, date, public.gender, text,
    text, text, text, text, text, text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.register_patient(
    text, date, public.gender, text,
    text, text, text, text, text, text
)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';