-- Migration 012: Authenticated profile access
GRANT SELECT ON TABLE public.profiles TO authenticated;