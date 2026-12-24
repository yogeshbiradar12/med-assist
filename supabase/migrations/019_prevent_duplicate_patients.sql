BEGIN;

-- ==========================================
-- MED ASSIST
-- Migration 019: Duplicate Patient Prevention
-- ==========================================

-- 1. Check for existing duplicate identities

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.patients
        GROUP BY
            lower(
                btrim(
                    regexp_replace(
                        full_name,
                        '[[:space:]]+',
                        ' ',
                        'g'
                    )
                )
            ),
            date_of_birth,
            regexp_replace(
                phone,
                '[^0-9]',
                '',
                'g'
            )
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Existing duplicate patient records must be reviewed before applying this migration.';
    END IF;
END;
$$;

-- 2. Enforce unique normalized patient identity

CREATE UNIQUE INDEX patients_unique_identity_idx
ON public.patients (
    (
        lower(
            btrim(
                regexp_replace(
                    full_name,
                    '[[:space:]]+',
                    ' ',
                    'g'
                )
            )
        )
    ),
    date_of_birth,
    (
        regexp_replace(
            phone,
            '[^0-9]',
            '',
            'g'
        )
    )
);

-- 3. Document the duplicate prevention rule

COMMENT ON INDEX public.patients_unique_identity_idx
IS 'Prevents duplicate patient identities using normalized full name, date of birth and phone number.';

COMMIT;