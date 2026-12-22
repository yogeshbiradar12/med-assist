BEGIN;

-- Remove unrestricted clinical patient access.
DROP POLICY IF EXISTS "patients: clinical read"
ON public.patients;

-- Allow administrative patient access.
CREATE POLICY "patients: administrative read"
ON public.patients
FOR SELECT
TO authenticated
USING (
    (SELECT public.get_current_user_role())
    IN ('ADMIN', 'RECEPTIONIST')
);

-- Restrict patient ownership access to active patients.
DROP POLICY IF EXISTS "patients: patient own read"
ON public.patients;

CREATE POLICY "patients: patient own read"
ON public.patients
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND
    (SELECT public.get_current_user_role()) = 'PATIENT'
);

COMMIT;

NOTIFY pgrst, 'reload schema';