BEGIN;

CREATE OR REPLACE FUNCTION public.health_check()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT true;
$$;

REVOKE ALL ON FUNCTION public.health_check() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.health_check()
TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';s