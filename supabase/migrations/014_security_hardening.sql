
-- =============================================================================
-- MED ASSIST
-- Migration 014: Security Hardening and Phase 2 Fixes
-- Apply AFTER 013_health_check.sql
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. Secure automatic profile creation
-- Never trust role values supplied through signup metadata.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_full_name TEXT;
    v_phone TEXT;
BEGIN
    v_full_name := COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(split_part(NEW.email, '@', 1), ''),
        'Patient'
    );

    IF char_length(v_full_name) < 2 THEN
        v_full_name := 'Patient';
    END IF;

    v_full_name := LEFT(v_full_name, 100);

    v_phone := NULLIF(
        TRIM(NEW.raw_user_meta_data->>'phone'), ''
    );

    IF v_phone IS NOT NULL
       AND v_phone !~ '^\+?[0-9\s\-]{7,20}$'
    THEN
        v_phone := NULL;
    END IF;

    INSERT INTO public.profiles (
        id,
        full_name,
        role,
        phone
    )
    VALUES (
        NEW.id,
        v_full_name,
        'PATIENT'::public.user_role,
        v_phone
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user()
FROM PUBLIC, anon, authenticated;

-- Ensure the signup trigger exists.

DROP TRIGGER IF EXISTS on_auth_user_created
ON auth.users;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();


-- =============================================================================
-- 2. Secure current-user role lookup
-- Inactive accounts receive no authorized role.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.role
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
      AND p.is_active = TRUE;
$$;

REVOKE ALL ON FUNCTION public.get_current_user_role()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_current_user_role()
TO authenticated;


-- =============================================================================
-- 3. Secure role verification
-- =============================================================================

CREATE OR REPLACE FUNCTION public.has_role(
    required_role public.user_role
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = auth.uid()
          AND p.role = required_role
          AND p.is_active = TRUE
    );
$$;

REVOKE ALL ON FUNCTION public.has_role(public.user_role)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.has_role(public.user_role)
TO authenticated;


-- =============================================================================
-- 4. Secure staff verification
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = auth.uid()
          AND p.role <> 'PATIENT'::public.user_role
          AND p.is_active = TRUE
    );
$$;

REVOKE ALL ON FUNCTION public.is_staff()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_staff()
TO authenticated;


-- =============================================================================
-- 5. Remove unsafe and overly broad profile policies
-- =============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles: own read"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: staff read"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: own update"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: own update safe fields"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: admin manage"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: admin insert"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: admin update"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: admin delete"
ON public.profiles;

DROP POLICY IF EXISTS "profiles: admin read"
ON public.profiles;


-- =============================================================================
-- 6. Recreate safe profile policies
-- No direct recursive queries against profiles.
-- =============================================================================

CREATE POLICY "profiles: own read"
ON public.profiles
FOR SELECT
TO authenticated
USING (
    id = (SELECT auth.uid())
);

CREATE POLICY "profiles: admin read"
ON public.profiles
FOR SELECT
TO authenticated
USING (
    (SELECT public.has_role('ADMIN'::public.user_role))
);

CREATE POLICY "profiles: own update safe fields"
ON public.profiles
FOR UPDATE
TO authenticated
USING (
    id = (SELECT auth.uid())
    AND is_active = TRUE
)
WITH CHECK (
    id = (SELECT auth.uid())
    AND is_active = TRUE
);


-- =============================================================================
-- 7. Restrict profile privileges
-- Remove broad table and existing column permissions first.
-- =============================================================================

REVOKE ALL PRIVILEGES ON TABLE public.profiles
FROM PUBLIC, anon, authenticated;

REVOKE ALL PRIVILEGES (
    id,
    full_name,
    avatar_url,
    phone,
    role,
    is_active,
    created_at,
    updated_at
)
ON TABLE public.profiles
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.profiles
TO authenticated;

GRANT UPDATE (
    full_name,
    avatar_url,
    phone
)
ON TABLE public.profiles
TO authenticated;

-- Role assignment and account activation remain trusted
-- administrative database operations.
-- Authenticated clients cannot directly modify these fields.


-- =============================================================================
-- 8. Protect all existing application tables
-- Phase 2 requires read access, not operational write access.
-- Existing RLS policies continue controlling visible rows.
-- =============================================================================

DO $$
DECLARE
    v_table TEXT;
    v_columns TEXT;
    v_tables TEXT[] := ARRAY[
        'staff_profiles',
        'patients',
        'departments',
        'doctor_schedules',
        'appointments',
        'wards',
        'beds',
        'admissions',
        'encounters',
        'vitals',
        'nursing_notes',
        'prescriptions',
        'prescription_items',
        'medicines',
        'inventory_batches',
        'stock_transactions',
        'lab_tests',
        'lab_orders',
        'lab_results',
        'suppliers',
        'supplier_medicines',
        'emergency_requests',
        'emergency_request_events',
        'invoices',
        'invoice_items',
        'payments',
        'notifications',
        'audit_logs'
    ];
BEGIN
    FOREACH v_table IN ARRAY v_tables
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
            v_table
        );

        EXECUTE format(
            'REVOKE ALL PRIVILEGES ON TABLE public.%I
             FROM PUBLIC, anon, authenticated',
            v_table
        );

        SELECT string_agg(
            quote_ident(column_name),
            ', '
        )
        INTO v_columns
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table;

        IF v_columns IS NOT NULL THEN
            EXECUTE format(
                'REVOKE ALL PRIVILEGES (%s)
                 ON TABLE public.%I
                 FROM PUBLIC, anon, authenticated',
                v_columns,
                v_table
            );
        END IF;
    END LOOP;
END;
$$;


-- =============================================================================
-- 9. Grant read access required by Phase 2 dashboards
-- RLS remains responsible for role and row-level restrictions.
-- =============================================================================

GRANT SELECT ON TABLE
    public.staff_profiles,
    public.patients,
    public.departments,
    public.doctor_schedules,
    public.appointments,
    public.wards,
    public.beds,
    public.admissions,
    public.encounters,
    public.prescriptions,
    public.medicines,
    public.inventory_batches,
    public.lab_tests,
    public.lab_orders,
    public.lab_results,
    public.emergency_requests,
    public.invoices,
    public.notifications
TO authenticated;


-- =============================================================================
-- 10. Restrict access to authenticated, active accounts
-- Restrictive policies are combined with existing permissive RLS policies.
-- =============================================================================

DO $$
DECLARE
    v_table TEXT;
    v_tables TEXT[] := ARRAY[
        'staff_profiles',
        'patients',
        'departments',
        'doctor_schedules',
        'appointments',
        'wards',
        'beds',
        'admissions',
        'encounters',
        'vitals',
        'nursing_notes',
        'prescriptions',
        'prescription_items',
        'medicines',
        'inventory_batches',
        'stock_transactions',
        'lab_tests',
        'lab_orders',
        'lab_results',
        'suppliers',
        'supplier_medicines',
        'emergency_requests',
        'emergency_request_events',
        'invoices',
        'invoice_items',
        'payments',
        'notifications',
        'audit_logs'
    ];
BEGIN
    FOREACH v_table IN ARRAY v_tables
    LOOP
        EXECUTE format(
            'DROP POLICY IF EXISTS "active account required"
             ON public.%I',
            v_table
        );

        EXECUTE format(
            'CREATE POLICY "active account required"
             ON public.%I
             AS RESTRICTIVE
             FOR ALL
             TO authenticated
             USING (
                 (SELECT public.get_current_user_role())
                 IS NOT NULL
             )
             WITH CHECK (
                 (SELECT public.get_current_user_role())
                 IS NOT NULL
             )',
            v_table
        );
    END LOOP;
END;
$$;


-- =============================================================================
-- 11. Preserve existing Realtime configuration
-- Safe when the tables are already in the publication.
-- =============================================================================

DO $$
DECLARE
    v_table TEXT;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'beds',
        'notifications',
        'emergency_requests'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = v_table
        ) THEN
            EXECUTE format(
                'ALTER PUBLICATION supabase_realtime
                 ADD TABLE public.%I',
                v_table
            );
        END IF;
    END LOOP;
END;
$$;


-- =============================================================================
-- Migration complete
-- =============================================================================

COMMIT;

NOTIFY pgrst, 'reload schema';
