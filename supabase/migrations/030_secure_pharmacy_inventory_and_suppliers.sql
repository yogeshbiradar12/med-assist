-- =============================================================================
-- Migration 030: Secure Pharmacy Inventory, Stock Ledger & Supplier Management
-- MED ASSIST — Phase 09B.2A.6 (Final Pre-Execution Review — Do Not Auto-Apply)
-- Apply AFTER 029_secure_patient_appointment_requests.sql
--
-- Security, Atomicity & Concurrency Guarantees:
-- 1. Immediately contains the legacy unsafe public.apply_stock_transaction()
--    function (migration 005) by revoking EXECUTE on ALL overloads from
--    PUBLIC, anon, and authenticated without destructive CASCADE drops.
-- 2. Removes the defective time-dependent CHECK constraint chk_expiry_future
--    on public.inventory_batches (which blocks legitimate expired-stock
--    write-offs after expiry) and enforces IST expiry validation inside
--    public.receive_inventory_batch() for new mutations only.
-- 3. Explicitly enforces revoked direct table- and column-level write
--    privileges (INSERT/UPDATE/DELETE/TRUNCATE) on medicines, inventory_batches,
--    stock_transactions, suppliers, supplier_medicines, and all privileges on
--    pharmacy_mutation_idempotency. All mutations run through SECURITY DEFINER
--    RPCs with SET search_path = '' and fully qualified object names.
-- 4. Every RPC derives the actor strictly from auth.uid(), verifies an active
--    profiles row (is_active = true) with role IN ('ADMIN', 'PHARMACIST'),
--    and rejects anonymous, inactive, or unauthorized callers (ERRCODE 42501).
-- 5. Enforces concurrency-safe database-level uniqueness on normalized medicine
--    identity (name, form, COALESCE(strength, '')), including inactive rows,
--    with a safe historical duplicate preflight check and post-create uniqueness
--    assertion. Protects historical medicine identity fields (name, generic_name,
--    brand, form, strength, unit) once referenced by inventory, stock
--    transactions, or prescription items.
-- 6. Implements actor-scoped, operation-typed, DateStyle/timezone-independent
--    payload-hashed, advisory-locked idempotency via
--    public.pharmacy_mutation_idempotency. Existing successful idempotency
--    records are replayed BEFORE time-dependent or mutable-state validation.
-- 7. Acquires row-level locks in deterministic order compatible with clinical
--    migration 026 and future dispensing migration 031:
--      medicines (FOR SHARE/UPDATE) -> suppliers (FOR SHARE/UPDATE)
--      -> inventory_batches (FOR UPDATE) -> supplier_medicines (FOR UPDATE)
-- 8. Enforces strict manual reference_type allowlist, transaction-direction
--    consistency, and batch-supplier ownership for supplier_return adjustments.
-- 9. Separates supplier availability confirmation from unrelated metadata edits:
--    unrelated price/lead-time edits preserve confirmed quantity/status/timestamp;
--    unconfirmed quantity changes or reactivations invalidate prior confirmation
--    and clear last_availability_confirmed_at. Writes explicit audit_logs
--    entries (no audit_trigger exists on pharmacy/supplier tables in 001-029).
-- 10. Preserves existing clinical, appointment (migration 029), laboratory,
--     patient portal, billing, and EMF contracts untouched. Prescription
--     dispensing remains deferred to Migration 031.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. Emergency Containment: Lock Down All Overloads of apply_stock_transaction
-- =============================================================================

DO $$
DECLARE
    v_sig TEXT;
BEGIN
    FOR v_sig IN
        SELECT p.oid::regprocedure::text
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n
          ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'apply_stock_transaction'
    LOOP
        EXECUTE pg_catalog.format(
            'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',
            v_sig
        );
    END LOOP;
END;
$$;

-- =============================================================================
-- 2. Re-enforce Least-Privilege Direct Write Revocations (Table & Column Level)
-- =============================================================================

DO $$
DECLARE
    v_table   TEXT;
    v_columns TEXT;
    v_tables  TEXT[] := ARRAY[
        'medicines',
        'inventory_batches',
        'stock_transactions',
        'suppliers',
        'supplier_medicines'
    ];
BEGIN
    FOREACH v_table IN ARRAY v_tables
    LOOP
        EXECUTE pg_catalog.format(
            'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM PUBLIC, anon, authenticated',
            v_table
        );

        SELECT pg_catalog.string_agg(pg_catalog.quote_ident(a.attname), ', ')
        INTO v_columns
        FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = v_table
          AND a.attnum > 0
          AND NOT a.attisdropped;

        IF v_columns IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'REVOKE INSERT (%s), UPDATE (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
                v_columns,
                v_columns,
                v_table
            );
        END IF;
    END LOOP;
END;
$$;

-- =============================================================================
-- 3. Additive Schema Refinements & Preflight Checks (Non-Destructive)
-- =============================================================================

-- 3a. Remove time-dependent expiry constraint that blocks expired write-offs
ALTER TABLE public.inventory_batches
    DROP CONSTRAINT IF EXISTS chk_expiry_future;

-- 3b. Configurable per-medicine reorder threshold (replaces preview constant 10)
ALTER TABLE public.medicines
    ADD COLUMN IF NOT EXISTS reorder_level INTEGER NOT NULL DEFAULT 10;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.medicines'::regclass
          AND conname = 'chk_medicines_reorder_level_range'
    ) THEN
        ALTER TABLE public.medicines
            ADD CONSTRAINT chk_medicines_reorder_level_range
            CHECK (reorder_level >= 0 AND reorder_level <= 100000);
    END IF;
END;
$$;

-- 3c. Historical duplicate preflight check before creating unique medicine index
--     Includes BOTH active and inactive medicines; never auto-deletes/merges.
DO $$
DECLARE
    v_conflict_summary TEXT;
    v_conflict_count   INTEGER;
BEGIN
    WITH dup_groups AS (
        SELECT
            pg_catalog.lower(pg_catalog.btrim(m.name)) AS norm_name,
            pg_catalog.lower(pg_catalog.btrim(m.form)) AS norm_form,
            pg_catalog.lower(pg_catalog.btrim(COALESCE(m.strength, ''))) AS norm_strength,
            COUNT(*) AS row_count,
            pg_catalog.string_agg(
                m.id::text || ' (' || CASE WHEN m.is_active THEN 'active' ELSE 'inactive' END || ')',
                ', ' ORDER BY m.created_at, m.id
            ) AS medicine_ids
        FROM public.medicines m
        GROUP BY 1, 2, 3
        HAVING COUNT(*) > 1
    )
    SELECT
        COUNT(*)::INTEGER,
        pg_catalog.string_agg(
            pg_catalog.format(
                '[%s | %s | %s] (%s rows: %s)',
                norm_name, norm_form, COALESCE(NULLIF(norm_strength, ''), '<none>'), row_count, medicine_ids
            ),
            '; '
        )
    INTO v_conflict_count, v_conflict_summary
    FROM dup_groups;

    IF v_conflict_count > 0 THEN
        RAISE EXCEPTION
            'Migration 030 aborted: % duplicate normalized medicine group(s) detected in public.medicines. Resolve manually before retrying. Conflicts: %',
            v_conflict_count,
            v_conflict_summary
            USING ERRCODE = '23505',
                  HINT = 'Inspect duplicate rows in public.medicines (including inactive rows) and reconcile manually without deleting referenced records.';
    END IF;
END;
$$;

-- Replace any non-unique lookup index with concurrency-safe unique index
DROP INDEX IF EXISTS public.idx_medicines_normalized_lookup;

CREATE UNIQUE INDEX IF NOT EXISTS uq_medicines_normalized_identity
    ON public.medicines (
        pg_catalog.lower(pg_catalog.btrim(name)),
        pg_catalog.lower(pg_catalog.btrim(form)),
        pg_catalog.lower(pg_catalog.btrim(COALESCE(strength, '')))
    );

-- Verify the index definition is actually UNIQUE (guards against stale non-unique object)
DO $$
DECLARE
    v_is_unique BOOLEAN;
BEGIN
    SELECT ix.indisunique
    INTO v_is_unique
    FROM pg_catalog.pg_index ix
    JOIN pg_catalog.pg_class idx ON idx.oid = ix.indexrelid
    JOIN pg_catalog.pg_namespace ns ON ns.oid = idx.relnamespace
    WHERE ns.nspname = 'public'
      AND idx.relname = 'uq_medicines_normalized_identity';

    IF v_is_unique IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Migration 030 aborted: uq_medicines_normalized_identity must be a UNIQUE index.'
            USING ERRCODE = '42809';
    END IF;
END;
$$;

-- 3d. Historical-compatible idempotency column & newest-first index on stock_transactions
ALTER TABLE public.stock_transactions
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_transactions_actor_idempotency
    ON public.stock_transactions (performed_by, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_transactions_transacted_desc
    ON public.stock_transactions (transacted_at DESC, id DESC);

-- 3e. Dedicated actor-scoped, payload-hashed, immutable idempotency ledger
CREATE TABLE IF NOT EXISTS public.pharmacy_mutation_idempotency (
    actor_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    idempotency_key  TEXT NOT NULL,
    operation_type   TEXT NOT NULL,
    request_hash     TEXT NOT NULL,
    response_payload JSONB NOT NULL,
    transaction_id   UUID REFERENCES public.stock_transactions(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    PRIMARY KEY (actor_id, idempotency_key),
    CONSTRAINT chk_pharmacy_idem_key_format
        CHECK (idempotency_key ~ '^[A-Za-z0-9._:\-]{8,128}$'),
    CONSTRAINT chk_pharmacy_idem_operation_type
        CHECK (operation_type IN ('RECEIVE_INVENTORY_BATCH', 'ADJUST_INVENTORY_BATCH')),
    CONSTRAINT chk_pharmacy_idem_request_hash_sha256
        CHECK (request_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_idem_created_at
    ON public.pharmacy_mutation_idempotency (created_at DESC);

ALTER TABLE public.pharmacy_mutation_idempotency ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.pharmacy_mutation_idempotency
    FROM PUBLIC, anon, authenticated;

-- No permissive RLS policies are created on pharmacy_mutation_idempotency:
-- direct client reads/writes remain denied; access is strictly via SECURITY DEFINER RPCs.

-- 3f. Supplier medicine soft-deactivation & manual vs confirmed availability metadata
ALTER TABLE public.supplier_medicines
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS reported_available_quantity INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'MANUAL_REPORTED',
    ADD COLUMN IF NOT EXISTS last_availability_confirmed_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.supplier_medicines'::regclass
          AND conname = 'chk_supplier_medicines_reported_qty'
    ) THEN
        ALTER TABLE public.supplier_medicines
            ADD CONSTRAINT chk_supplier_medicines_reported_qty
            CHECK (reported_available_quantity >= 0 AND reported_available_quantity <= 1000000);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.supplier_medicines'::regclass
          AND conname = 'chk_supplier_medicines_availability_status'
    ) THEN
        ALTER TABLE public.supplier_medicines
            ADD CONSTRAINT chk_supplier_medicines_availability_status
            CHECK (availability_status IN ('MANUAL_REPORTED', 'CONFIRMED'));
    END IF;
END;
$$;

-- =============================================================================
-- 4. Medicine Catalog RPCs (ADMIN, PHARMACIST)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.upsert_medicine(
    p_name                  TEXT,
    p_category              TEXT,
    p_form                  TEXT,
    p_id                    UUID DEFAULT NULL,
    p_generic_name          TEXT DEFAULT NULL,
    p_brand                 TEXT DEFAULT NULL,
    p_strength              TEXT DEFAULT NULL,
    p_unit                  TEXT DEFAULT 'units',
    p_requires_prescription BOOLEAN DEFAULT TRUE,
    p_reorder_level         INTEGER DEFAULT 10,
    p_is_active             BOOLEAN DEFAULT TRUE
)
RETURNS public.medicines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor          UUID := auth.uid();
    v_role           public.user_role;
    v_name           TEXT := pg_catalog.btrim(COALESCE(p_name, ''));
    v_generic        TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_generic_name, '')), '');
    v_brand          TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_brand, '')), '');
    v_category       TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_category, '')));
    v_form           TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_form, '')));
    v_strength       TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_strength, '')), '');
    v_unit           TEXT := pg_catalog.btrim(COALESCE(p_unit, 'units'));
    v_existing       public.medicines;
    v_result         public.medicines;
    v_has_history    BOOLEAN;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    IF pg_catalog.char_length(v_name) < 2 OR pg_catalog.char_length(v_name) > 200 THEN
        RAISE EXCEPTION 'Medicine name must be between 2 and 200 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_category) < 2 OR pg_catalog.char_length(v_category) > 80 THEN
        RAISE EXCEPTION 'Valid medicine category is required.'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_form) < 2 OR pg_catalog.char_length(v_form) > 80 THEN
        RAISE EXCEPTION 'Valid medicine dosage form is required.'
            USING ERRCODE = '22023';
    END IF;

    IF v_strength IS NOT NULL AND pg_catalog.char_length(v_strength) > 80 THEN
        RAISE EXCEPTION 'Medicine strength cannot exceed 80 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_unit) < 1 OR pg_catalog.char_length(v_unit) > 40 THEN
        RAISE EXCEPTION 'Valid dispensing unit is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_reorder_level IS NULL OR p_reorder_level < 0 OR p_reorder_level > 100000 THEN
        RAISE EXCEPTION 'Reorder level must be between 0 and 100000.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id IS NULL THEN
        BEGIN
            INSERT INTO public.medicines (
                name, generic_name, brand, category, form, strength,
                unit, requires_prescription, reorder_level, is_active
            )
            VALUES (
                v_name, v_generic, v_brand, v_category, v_form, v_strength,
                v_unit, COALESCE(p_requires_prescription, TRUE), p_reorder_level,
                COALESCE(p_is_active, TRUE)
            )
            RETURNING * INTO v_result;
        EXCEPTION
            WHEN unique_violation THEN
                RAISE EXCEPTION 'A medicine with the same name, form, and strength already exists.'
                    USING ERRCODE = '23505';
        END;

        INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
        VALUES (v_actor, 'MEDICINE_CREATED', 'medicines', v_result.id, pg_catalog.to_jsonb(v_result));
    ELSE
        SELECT *
        INTO v_existing
        FROM public.medicines m
        WHERE m.id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Medicine not found.'
                USING ERRCODE = 'P0002';
        END IF;

        -- Protect all core clinical identity fields (name, generic_name, brand, form, strength, unit)
        -- once referenced by inventory_batches, stock_transactions, or prescription_items.
        IF pg_catalog.lower(pg_catalog.btrim(v_existing.name)) IS DISTINCT FROM pg_catalog.lower(v_name)
           OR pg_catalog.lower(pg_catalog.btrim(COALESCE(v_existing.generic_name, ''))) IS DISTINCT FROM pg_catalog.lower(COALESCE(v_generic, ''))
           OR pg_catalog.lower(pg_catalog.btrim(COALESCE(v_existing.brand, ''))) IS DISTINCT FROM pg_catalog.lower(COALESCE(v_brand, ''))
           OR pg_catalog.lower(pg_catalog.btrim(v_existing.form)) IS DISTINCT FROM pg_catalog.lower(v_form)
           OR pg_catalog.lower(pg_catalog.btrim(COALESCE(v_existing.strength, ''))) IS DISTINCT FROM pg_catalog.lower(COALESCE(v_strength, ''))
           OR pg_catalog.lower(pg_catalog.btrim(v_existing.unit)) IS DISTINCT FROM pg_catalog.lower(v_unit)
        THEN
            SELECT (
                EXISTS (SELECT 1 FROM public.inventory_batches ib WHERE ib.medicine_id = p_id)
                OR EXISTS (SELECT 1 FROM public.stock_transactions st WHERE st.medicine_id = p_id)
                OR EXISTS (SELECT 1 FROM public.prescription_items pi WHERE pi.medicine_id = p_id)
            ) INTO v_has_history;

            IF v_has_history THEN
                RAISE EXCEPTION 'Cannot modify core identity fields (name, generic_name, brand, form, strength, unit) of a medicine with existing inventory, stock transactions, or prescriptions. Create a new medicine record instead.'
                    USING ERRCODE = '22023';
            END IF;
        END IF;

        BEGIN
            UPDATE public.medicines
            SET name = v_name,
                generic_name = v_generic,
                brand = v_brand,
                category = v_category,
                form = v_form,
                strength = v_strength,
                unit = v_unit,
                requires_prescription = COALESCE(p_requires_prescription, v_existing.requires_prescription),
                reorder_level = p_reorder_level,
                is_active = COALESCE(p_is_active, v_existing.is_active),
                updated_at = pg_catalog.now()
            WHERE id = p_id
            RETURNING * INTO v_result;
        EXCEPTION
            WHEN unique_violation THEN
                RAISE EXCEPTION 'A medicine with the same name, form, and strength already exists.'
                    USING ERRCODE = '23505';
        END;

        INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
        VALUES (
            v_actor, 'MEDICINE_UPDATED', 'medicines', v_result.id,
            pg_catalog.to_jsonb(v_existing), pg_catalog.to_jsonb(v_result)
        );
    END IF;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_medicine_active(
    p_medicine_id UUID,
    p_is_active   BOOLEAN
)
RETURNS public.medicines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor    UUID := auth.uid();
    v_role     public.user_role;
    v_existing public.medicines;
    v_result   public.medicines;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_medicine_id IS NULL THEN
        RAISE EXCEPTION 'Medicine ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Active status flag is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_existing
    FROM public.medicines m
    WHERE m.id = p_medicine_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Medicine not found.'
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.medicines
    SET is_active = p_is_active,
        updated_at = pg_catalog.now()
    WHERE id = p_medicine_id
    RETURNING * INTO v_result;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
    VALUES (
        v_actor, 'MEDICINE_STATUS_UPDATED', 'medicines', v_result.id,
        pg_catalog.to_jsonb(v_existing), pg_catalog.to_jsonb(v_result)
    );

    RETURN v_result;
END;
$$;

-- =============================================================================
-- 5. Atomic Inventory Batch Receipt RPC (ADMIN, PHARMACIST)
--    Frontend Contract: caller MUST supply a unique per-submission
--    p_idempotency_key (8-128 chars matching ^[A-Za-z0-9._:\-]+$).
--    Ordering: auth -> static validation & DateStyle-invariant fingerprint ->
--    advisory lock -> idempotency replay -> time/state validation -> mutation.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.receive_inventory_batch(
    p_medicine_id      UUID,
    p_batch_number     TEXT,
    p_quantity         INTEGER,
    p_unit_cost        NUMERIC(12,2),
    p_selling_price    NUMERIC(12,2),
    p_expiry_date      DATE,
    p_manufacture_date DATE DEFAULT NULL,
    p_supplier_id      UUID DEFAULT NULL,
    p_notes            TEXT DEFAULT NULL,
    p_idempotency_key  TEXT DEFAULT NULL
)
RETURNS TABLE (
    batch_id       UUID,
    transaction_id UUID,
    medicine_id    UUID,
    batch_number   TEXT,
    quantity       INTEGER,
    expiry_date    DATE
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor             UUID := auth.uid();
    v_role              public.user_role;
    v_today_ist         DATE := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_batch_number      TEXT := pg_catalog.btrim(COALESCE(p_batch_number, ''));
    v_idem_key          TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), '');
    v_notes             TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '');
    v_canonical_payload TEXT;
    v_request_hash      TEXT;
    v_idem_rec          public.pharmacy_mutation_idempotency;
    v_med_active        BOOLEAN;
    v_sup_active        BOOLEAN;
    v_ref_type          TEXT;
    v_new_batch         public.inventory_batches;
    v_new_txn_id        UUID;
    v_response_payload  JSONB;
BEGIN
    -- Step 1: Authenticate and authorize actor
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    -- Step 2: Validate idempotency key and static (time-independent) request fields
    IF v_idem_key IS NULL OR v_idem_key !~ '^[A-Za-z0-9._:\-]{8,128}$' THEN
        RAISE EXCEPTION 'A valid idempotency key (8-128 characters: letters, digits, ., _, :, -) is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_medicine_id IS NULL THEN
        RAISE EXCEPTION 'Medicine ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_batch_number) < 2 OR pg_catalog.char_length(v_batch_number) > 80 THEN
        RAISE EXCEPTION 'Batch number must be between 2 and 80 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 1000000 THEN
        RAISE EXCEPTION 'Received quantity must be a positive integer (1 to 1000000).'
            USING ERRCODE = '22023';
    END IF;

    IF p_unit_cost IS NULL
       OR p_unit_cost IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
       OR p_unit_cost < 0
       OR p_unit_cost > 999999999.99
       OR p_unit_cost <> pg_catalog.round(p_unit_cost, 2)
    THEN
        RAISE EXCEPTION 'Unit cost must be a valid non-negative amount with at most 2 decimal places (max 999999999.99).'
            USING ERRCODE = '22023';
    END IF;

    IF p_selling_price IS NULL
       OR p_selling_price IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
       OR p_selling_price < 0
       OR p_selling_price > 999999999.99
       OR p_selling_price <> pg_catalog.round(p_selling_price, 2)
    THEN
        RAISE EXCEPTION 'Selling price must be a valid non-negative amount with at most 2 decimal places (max 999999999.99).'
            USING ERRCODE = '22023';
    END IF;

    IF p_expiry_date IS NULL THEN
        RAISE EXCEPTION 'Expiry date is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_manufacture_date IS NOT NULL AND p_expiry_date <= p_manufacture_date THEN
        RAISE EXCEPTION 'Expiry date must be after manufacture date.'
            USING ERRCODE = '22023';
    END IF;

    IF v_notes IS NOT NULL AND pg_catalog.char_length(v_notes) > 500 THEN
        RAISE EXCEPTION 'Notes cannot exceed 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    -- Step 3: Compute DateStyle- and timezone-independent canonical request fingerprint
    v_canonical_payload := pg_catalog.jsonb_build_object(
        'op', 'RECEIVE_INVENTORY_BATCH',
        'medicine_id', p_medicine_id::text,
        'batch_number', v_batch_number,
        'quantity', p_quantity,
        'unit_cost', pg_catalog.to_char(p_unit_cost, 'FM9999999990.00'),
        'selling_price', pg_catalog.to_char(p_selling_price, 'FM9999999990.00'),
        'expiry_date', pg_catalog.to_char(p_expiry_date, 'YYYY-MM-DD'),
        'manufacture_date', COALESCE(pg_catalog.to_char(p_manufacture_date, 'YYYY-MM-DD'), ''),
        'supplier_id', COALESCE(p_supplier_id::text, ''),
        'notes', COALESCE(v_notes, '')
    )::text;

    v_request_hash := pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(v_canonical_payload, 'UTF8')),
        'hex'
    );

    -- Step 4: Serialize concurrent submissions sharing (actor_id, idempotency_key)
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('pharmacy_idem:' || v_actor::text || ':' || v_idem_key, 0)
    );

    -- Step 5-7: Check existing idempotency record BEFORE time-dependent / mutable-state checks
    SELECT *
    INTO v_idem_rec
    FROM public.pharmacy_mutation_idempotency pmi
    WHERE pmi.actor_id = v_actor
      AND pmi.idempotency_key = v_idem_key;

    IF FOUND THEN
        IF v_idem_rec.operation_type IS DISTINCT FROM 'RECEIVE_INVENTORY_BATCH' THEN
            RAISE EXCEPTION 'Idempotency key was already used for a different operation (%).', v_idem_rec.operation_type
                USING ERRCODE = '22023';
        END IF;

        IF v_idem_rec.request_hash IS DISTINCT FROM v_request_hash THEN
            RAISE EXCEPTION 'Idempotency key was already used with a different request payload.'
                USING ERRCODE = '22023';
        END IF;

        -- Return immutable original successful response (valid even if batch later expired or depleted)
        RETURN QUERY
        SELECT
            (v_idem_rec.response_payload->>'batch_id')::uuid,
            (v_idem_rec.response_payload->>'transaction_id')::uuid,
            (v_idem_rec.response_payload->>'medicine_id')::uuid,
            (v_idem_rec.response_payload->>'batch_number')::text,
            (v_idem_rec.response_payload->>'quantity')::integer,
            pg_catalog.to_date(v_idem_rec.response_payload->>'expiry_date', 'YYYY-MM-DD');
        RETURN;
    END IF;

    -- Step 8: Time-dependent (IST) and live database state validation for NEW mutations only
    IF p_expiry_date < v_today_ist THEN
        RAISE EXCEPTION 'Cannot receive expired stock (expiry date must be on or after today in IST).'
            USING ERRCODE = '22023';
    END IF;

    IF p_expiry_date > (v_today_ist + INTERVAL '20 years')::date THEN
        RAISE EXCEPTION 'Expiry date exceeds the maximum permitted horizon (20 years from today IST).'
            USING ERRCODE = '22023';
    END IF;

    IF p_manufacture_date IS NOT NULL AND p_manufacture_date > v_today_ist THEN
        RAISE EXCEPTION 'Manufacture date cannot be in the future (IST).'
            USING ERRCODE = '22023';
    END IF;

    -- Lock order: medicines (FOR SHARE) -> suppliers (FOR SHARE) -> inventory_batches
    SELECT m.is_active
    INTO v_med_active
    FROM public.medicines m
    WHERE m.id = p_medicine_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected medicine was not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_med_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Cannot receive stock for an inactive medicine.'
            USING ERRCODE = '22023';
    END IF;

    IF p_supplier_id IS NOT NULL THEN
        SELECT s.is_active
        INTO v_sup_active
        FROM public.suppliers s
        WHERE s.id = p_supplier_id
        FOR SHARE;

        IF NOT FOUND OR v_sup_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Selected supplier was not found or is inactive.'
                USING ERRCODE = '22023';
        END IF;

        v_ref_type := 'supplier_receipt';
    ELSE
        v_ref_type := 'opening_stock';
    END IF;

    -- Step 9: Execute new mutation and persist immutable idempotency record atomically
    BEGIN
        INSERT INTO public.inventory_batches (
            medicine_id, batch_number, quantity, unit_cost, selling_price,
            manufacture_date, expiry_date, supplier_id, received_at
        )
        VALUES (
            p_medicine_id, v_batch_number, p_quantity, p_unit_cost, p_selling_price,
            p_manufacture_date, p_expiry_date, p_supplier_id, pg_catalog.now()
        )
        RETURNING * INTO v_new_batch;
    EXCEPTION
        WHEN unique_violation THEN
            RAISE EXCEPTION 'Batch number "%" already exists for this medicine.', v_batch_number
                USING ERRCODE = '23505';
    END;

    INSERT INTO public.stock_transactions (
        medicine_id, batch_id, transaction_type, quantity,
        reference_id, reference_type, performed_by, notes, idempotency_key
    )
    VALUES (
        p_medicine_id, v_new_batch.id, 'IN'::public.stock_transaction_type, p_quantity,
        p_supplier_id, v_ref_type, v_actor,
        COALESCE(v_notes, 'Received batch ' || v_batch_number), v_idem_key
    )
    RETURNING id INTO v_new_txn_id;

    v_response_payload := pg_catalog.jsonb_build_object(
        'batch_id', v_new_batch.id,
        'transaction_id', v_new_txn_id,
        'medicine_id', v_new_batch.medicine_id,
        'batch_number', v_new_batch.batch_number,
        'quantity', v_new_batch.quantity,
        'expiry_date', pg_catalog.to_char(v_new_batch.expiry_date, 'YYYY-MM-DD')
    );

    INSERT INTO public.pharmacy_mutation_idempotency (
        actor_id, idempotency_key, operation_type, request_hash, response_payload, transaction_id
    )
    VALUES (
        v_actor, v_idem_key, 'RECEIVE_INVENTORY_BATCH', v_request_hash, v_response_payload, v_new_txn_id
    );

    RETURN QUERY
    SELECT v_new_batch.id, v_new_txn_id, v_new_batch.medicine_id,
           v_new_batch.batch_number, v_new_batch.quantity, v_new_batch.expiry_date;
END;
$$;

-- =============================================================================
-- 6. Atomic Stock Adjustment & Expired Write-Off RPC (ADMIN, PHARMACIST)
--    Frontend Contract: caller MUST supply a unique per-submission
--    p_idempotency_key (8-128 chars matching ^[A-Za-z0-9._:\-]+$).
--    Ordering: auth -> static validation & fingerprint -> advisory lock ->
--    idempotency replay -> mutable-state/lock validation -> atomic mutation.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.adjust_inventory_batch(
    p_medicine_id      UUID,
    p_batch_id         UUID,
    p_transaction_type public.stock_transaction_type,
    p_quantity         INTEGER,
    p_notes            TEXT,
    p_reference_id     UUID DEFAULT NULL,
    p_reference_type   TEXT DEFAULT NULL,
    p_idempotency_key  TEXT DEFAULT NULL
)
RETURNS TABLE (
    batch_id          UUID,
    transaction_id    UUID,
    previous_quantity INTEGER,
    new_quantity      INTEGER,
    signed_quantity   INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor             UUID := auth.uid();
    v_role              public.user_role;
    v_today_ist         DATE := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_notes             TEXT := pg_catalog.btrim(COALESCE(p_notes, ''));
    v_raw_ref_type      TEXT := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_reference_type, ''))), '');
    v_ref_type          TEXT;
    v_idem_key          TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), '');
    v_canonical_payload TEXT;
    v_request_hash      TEXT;
    v_idem_rec          public.pharmacy_mutation_idempotency;
    v_med_active        BOOLEAN;
    v_sup_exists        BOOLEAN;
    v_batch             public.inventory_batches;
    v_signed_qty        INTEGER;
    v_new_qty_big       BIGINT;
    v_new_qty           INTEGER;
    v_txn_id            UUID;
    v_is_expired        BOOLEAN;
    v_response_payload  JSONB;
BEGIN
    -- Step 1: Authenticate and authorize actor
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    -- Step 2: Validate idempotency key and static (mutable-state-independent) inputs
    IF v_idem_key IS NULL OR v_idem_key !~ '^[A-Za-z0-9._:\-]{8,128}$' THEN
        RAISE EXCEPTION 'A valid idempotency key (8-128 characters: letters, digits, ., _, :, -) is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_medicine_id IS NULL THEN
        RAISE EXCEPTION 'Medicine ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'Batch ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_transaction_type IS NULL THEN
        RAISE EXCEPTION 'Stock transaction type is required.'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_notes) < 5 OR pg_catalog.char_length(v_notes) > 500 THEN
        RAISE EXCEPTION 'Adjustment reason/notes must be between 5 and 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    -- Overflow-safe quantity bounds check (avoids abs(INT_MIN) overflow)
    IF p_quantity IS NULL OR p_quantity = 0 OR p_quantity < -1000000 OR p_quantity > 1000000 THEN
        RAISE EXCEPTION 'Adjustment quantity must be a non-zero integer between -1000000 and 1000000.'
            USING ERRCODE = '22023';
    END IF;

    -- Static sign validation per transaction_type
    IF p_transaction_type IN (
        'IN'::public.stock_transaction_type,
        'RETURN'::public.stock_transaction_type,
        'OUT'::public.stock_transaction_type,
        'EXPIRED'::public.stock_transaction_type
    ) AND p_quantity <= 0 THEN
        RAISE EXCEPTION 'Quantity must be positive for % transactions.', p_transaction_type
            USING ERRCODE = '22023';
    END IF;

    -- Compute signed quantity deterministically
    v_signed_qty := CASE
        WHEN p_transaction_type IN ('OUT'::public.stock_transaction_type, 'EXPIRED'::public.stock_transaction_type)
            THEN -p_quantity
        WHEN p_transaction_type IN ('IN'::public.stock_transaction_type, 'RETURN'::public.stock_transaction_type)
            THEN p_quantity
        WHEN p_transaction_type = 'ADJUSTMENT'::public.stock_transaction_type
            THEN p_quantity
        ELSE NULL
    END;

    IF v_signed_qty IS NULL THEN
        RAISE EXCEPTION 'Unsupported stock transaction type.'
            USING ERRCODE = '22023';
    END IF;

    -- Server-side reference_type derivation, allowlist, and transaction-direction consistency
    IF p_transaction_type = 'EXPIRED'::public.stock_transaction_type THEN
        IF v_raw_ref_type IS NULL OR v_raw_ref_type IN ('manual_adjustment', 'expired_writeoff') THEN
            v_ref_type := 'expired_writeoff';
        ELSE
            RAISE EXCEPTION 'EXPIRED write-off only permits reference_type "expired_writeoff".'
                USING ERRCODE = '22023';
        END IF;
    ELSE
        v_ref_type := COALESCE(v_raw_ref_type, 'manual_adjustment');
        IF v_ref_type NOT IN ('manual_adjustment', 'damaged_writeoff', 'stock_audit', 'supplier_return') THEN
            RAISE EXCEPTION 'Unsupported reference_type "%" for manual stock adjustment. Prescription dispensing and emergency procurement must use their dedicated workflows.', v_ref_type
                USING ERRCODE = '22023';
        END IF;

        IF v_ref_type = 'damaged_writeoff' AND v_signed_qty >= 0 THEN
            RAISE EXCEPTION 'damaged_writeoff requires a stock-reducing transaction (OUT or negative ADJUSTMENT).'
                USING ERRCODE = '22023';
        END IF;

        IF v_ref_type = 'supplier_return' AND v_signed_qty >= 0 THEN
            RAISE EXCEPTION 'supplier_return requires a stock-reducing transaction (OUT or negative ADJUSTMENT).'
                USING ERRCODE = '22023';
        END IF;

        IF v_ref_type = 'stock_audit' AND p_transaction_type <> 'ADJUSTMENT'::public.stock_transaction_type THEN
            RAISE EXCEPTION 'stock_audit reference_type is restricted to ADJUSTMENT transactions.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    -- Static reference_id presence validation (DB ownership check occurs AFTER idempotency replay)
    IF v_ref_type = 'supplier_return' THEN
        IF p_reference_id IS NULL THEN
            RAISE EXCEPTION 'supplier_return requires a valid supplier reference_id.'
                USING ERRCODE = '22023';
        END IF;
    ELSIF p_reference_id IS NOT NULL THEN
        RAISE EXCEPTION 'reference_id is not permitted for reference_type "%".', v_ref_type
            USING ERRCODE = '22023';
    END IF;

    -- Step 3: Compute stable canonical request fingerprint
    v_canonical_payload := pg_catalog.jsonb_build_object(
        'op', 'ADJUST_INVENTORY_BATCH',
        'medicine_id', p_medicine_id::text,
        'batch_id', p_batch_id::text,
        'transaction_type', p_transaction_type::text,
        'quantity', p_quantity,
        'notes', v_notes,
        'reference_id', COALESCE(p_reference_id::text, ''),
        'reference_type', v_ref_type
    )::text;

    v_request_hash := pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(v_canonical_payload, 'UTF8')),
        'hex'
    );

    -- Step 4: Serialize concurrent submissions sharing (actor_id, idempotency_key)
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('pharmacy_idem:' || v_actor::text || ':' || v_idem_key, 0)
    );

    -- Step 5-7: Check existing idempotency record BEFORE mutable DB state checks/locks
    SELECT *
    INTO v_idem_rec
    FROM public.pharmacy_mutation_idempotency pmi
    WHERE pmi.actor_id = v_actor
      AND pmi.idempotency_key = v_idem_key;

    IF FOUND THEN
        IF v_idem_rec.operation_type IS DISTINCT FROM 'ADJUST_INVENTORY_BATCH' THEN
            RAISE EXCEPTION 'Idempotency key was already used for a different operation (%).', v_idem_rec.operation_type
                USING ERRCODE = '22023';
        END IF;

        IF v_idem_rec.request_hash IS DISTINCT FROM v_request_hash THEN
            RAISE EXCEPTION 'Idempotency key was already used with a different request payload.'
                USING ERRCODE = '22023';
        END IF;

        -- Return immutable original successful response (never reconstructed from live batch stock)
        RETURN QUERY
        SELECT
            (v_idem_rec.response_payload->>'batch_id')::uuid,
            (v_idem_rec.response_payload->>'transaction_id')::uuid,
            (v_idem_rec.response_payload->>'previous_quantity')::integer,
            (v_idem_rec.response_payload->>'new_quantity')::integer,
            (v_idem_rec.response_payload->>'signed_quantity')::integer;
        RETURN;
    END IF;

    -- Step 8: Mutable-state validation & deterministic lock order:
    --   medicines (FOR SHARE) -> suppliers (FOR SHARE, if supplier_return) -> inventory_batches (FOR UPDATE)
    SELECT m.is_active
    INTO v_med_active
    FROM public.medicines m
    WHERE m.id = p_medicine_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Specified medicine was not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_ref_type = 'supplier_return' THEN
        SELECT TRUE
        INTO v_sup_exists
        FROM public.suppliers s
        WHERE s.id = p_reference_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Referenced supplier for supplier_return was not found.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    SELECT *
    INTO v_batch
    FROM public.inventory_batches ib
    WHERE ib.id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inventory batch not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_batch.medicine_id IS DISTINCT FROM p_medicine_id THEN
        RAISE EXCEPTION 'Batch does not belong to the specified medicine.'
            USING ERRCODE = '22023';
    END IF;

    -- Supplier-return ownership validation: if batch tracks a supplier, return must match that supplier
    IF v_ref_type = 'supplier_return'
       AND v_batch.supplier_id IS NOT NULL
       AND v_batch.supplier_id IS DISTINCT FROM p_reference_id
    THEN
        RAISE EXCEPTION 'supplier_return reference_id does not match the supplier that supplied this batch.'
            USING ERRCODE = '22023';
    END IF;

    v_is_expired := (v_batch.expiry_date < v_today_ist);

    -- Active-medicine and IST expiry state rules
    IF p_transaction_type IN ('IN'::public.stock_transaction_type, 'RETURN'::public.stock_transaction_type) THEN
        IF v_med_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Cannot add stock for an inactive medicine.'
                USING ERRCODE = '22023';
        END IF;
        IF v_is_expired THEN
            RAISE EXCEPTION 'Cannot add stock to an expired batch.'
                USING ERRCODE = '22023';
        END IF;

    ELSIF p_transaction_type = 'OUT'::public.stock_transaction_type THEN
        IF v_med_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Cannot issue stock for an inactive medicine. Use a negative ADJUSTMENT or EXPIRED write-off instead.'
                USING ERRCODE = '22023';
        END IF;
        IF v_is_expired THEN
            RAISE EXCEPTION 'Cannot issue expired stock. Use EXPIRED write-off instead.'
                USING ERRCODE = '22023';
        END IF;

    ELSIF p_transaction_type = 'EXPIRED'::public.stock_transaction_type THEN
        IF NOT v_is_expired THEN
            RAISE EXCEPTION 'EXPIRED write-off is restricted to batches past their expiry date (IST).'
                USING ERRCODE = '22023';
        END IF;
        -- Permitted for both active and inactive medicines (legitimate expired-stock disposal)

    ELSIF p_transaction_type = 'ADJUSTMENT'::public.stock_transaction_type THEN
        IF p_quantity > 0 THEN
            IF v_med_active IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Cannot apply a positive stock adjustment to an inactive medicine.'
                    USING ERRCODE = '22023';
            END IF;
            IF v_is_expired THEN
                RAISE EXCEPTION 'Cannot apply a positive adjustment to an expired batch.'
                    USING ERRCODE = '22023';
            END IF;
        END IF;
    END IF;

    -- Overflow-safe balance calculation
    v_new_qty_big := v_batch.quantity::BIGINT + v_signed_qty::BIGINT;
    IF v_new_qty_big < 0 THEN
        RAISE EXCEPTION 'Insufficient stock: batch % has % remaining, cannot apply %.',
            v_batch.batch_number, v_batch.quantity, v_signed_qty
            USING ERRCODE = '22023';
    END IF;

    IF v_new_qty_big > 2000000000 THEN
        RAISE EXCEPTION 'Resulting batch quantity exceeds the maximum permitted inventory bound (2000000000).'
            USING ERRCODE = '22023';
    END IF;

    v_new_qty := v_new_qty_big::INTEGER;

    -- Step 9: Atomic batch update, immutable stock ledger insert, and idempotency record
    UPDATE public.inventory_batches
    SET quantity = v_new_qty,
        updated_at = pg_catalog.now()
    WHERE id = v_batch.id;

    INSERT INTO public.stock_transactions (
        medicine_id, batch_id, transaction_type, quantity,
        reference_id, reference_type, performed_by, notes, idempotency_key
    )
    VALUES (
        p_medicine_id, v_batch.id, p_transaction_type, v_signed_qty,
        p_reference_id, v_ref_type, v_actor, v_notes, v_idem_key
    )
    RETURNING id INTO v_txn_id;

    v_response_payload := pg_catalog.jsonb_build_object(
        'batch_id', v_batch.id,
        'transaction_id', v_txn_id,
        'previous_quantity', v_batch.quantity,
        'new_quantity', v_new_qty,
        'signed_quantity', v_signed_qty
    );

    INSERT INTO public.pharmacy_mutation_idempotency (
        actor_id, idempotency_key, operation_type, request_hash, response_payload, transaction_id
    )
    VALUES (
        v_actor, v_idem_key, 'ADJUST_INVENTORY_BATCH', v_request_hash, v_response_payload, v_txn_id
    );

    RETURN QUERY
    SELECT v_batch.id, v_txn_id, v_batch.quantity, v_new_qty, v_signed_qty;
END;
$$;

-- =============================================================================
-- 7. Supplier & Supplier Medicine Availability RPCs (ADMIN, PHARMACIST)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.upsert_supplier(
    p_name           TEXT,
    p_phone          TEXT,
    p_id             UUID DEFAULT NULL,
    p_contact_person TEXT DEFAULT NULL,
    p_email          TEXT DEFAULT NULL,
    p_address        TEXT DEFAULT NULL,
    p_license_number TEXT DEFAULT NULL,
    p_is_active      BOOLEAN DEFAULT TRUE
)
RETURNS public.suppliers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor    UUID := auth.uid();
    v_role     public.user_role;
    v_name     TEXT := pg_catalog.btrim(COALESCE(p_name, ''));
    v_phone    TEXT := pg_catalog.btrim(COALESCE(p_phone, ''));
    v_contact  TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_contact_person, '')), '');
    v_email    TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_email, '')), '');
    v_address  TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_address, '')), '');
    v_license  TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_license_number, '')), '');
    v_existing public.suppliers;
    v_result   public.suppliers;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    IF pg_catalog.char_length(v_name) < 2 OR pg_catalog.char_length(v_name) > 200 THEN
        RAISE EXCEPTION 'Supplier name must be between 2 and 200 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_phone !~ '^\+?[0-9\s\-]{7,20}$' THEN
        RAISE EXCEPTION 'Enter a valid supplier phone number.'
            USING ERRCODE = '22023';
    END IF;

    IF v_email IS NOT NULL AND v_email !~ '^[^@]+@[^@]+\.[^@]+$' THEN
        RAISE EXCEPTION 'Enter a valid supplier email address.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id IS NULL THEN
        BEGIN
            INSERT INTO public.suppliers (
                name, contact_person, phone, email, address, license_number, is_active
            )
            VALUES (
                v_name, v_contact, v_phone, v_email, v_address, v_license,
                COALESCE(p_is_active, TRUE)
            )
            RETURNING * INTO v_result;
        EXCEPTION
            WHEN unique_violation THEN
                RAISE EXCEPTION 'A supplier with this license number already exists.'
                    USING ERRCODE = '23505';
        END;

        INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
        VALUES (v_actor, 'SUPPLIER_CREATED', 'suppliers', v_result.id, pg_catalog.to_jsonb(v_result));
    ELSE
        SELECT *
        INTO v_existing
        FROM public.suppliers s
        WHERE s.id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Supplier not found.'
                USING ERRCODE = 'P0002';
        END IF;

        BEGIN
            UPDATE public.suppliers
            SET name = v_name,
                contact_person = v_contact,
                phone = v_phone,
                email = v_email,
                address = v_address,
                license_number = v_license,
                is_active = COALESCE(p_is_active, v_existing.is_active),
                updated_at = pg_catalog.now()
            WHERE id = p_id
            RETURNING * INTO v_result;
        EXCEPTION
            WHEN unique_violation THEN
                RAISE EXCEPTION 'A supplier with this license number already exists.'
                    USING ERRCODE = '23505';
        END;

        INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
        VALUES (
            v_actor, 'SUPPLIER_UPDATED', 'suppliers', v_result.id,
            pg_catalog.to_jsonb(v_existing), pg_catalog.to_jsonb(v_result)
        );
    END IF;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_supplier_active(
    p_supplier_id UUID,
    p_is_active   BOOLEAN
)
RETURNS public.suppliers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor    UUID := auth.uid();
    v_role     public.user_role;
    v_existing public.suppliers;
    v_result   public.suppliers;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_supplier_id IS NULL THEN
        RAISE EXCEPTION 'Supplier ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Active status flag is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_existing
    FROM public.suppliers s
    WHERE s.id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier not found.'
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.suppliers
    SET is_active = p_is_active,
        updated_at = pg_catalog.now()
    WHERE id = p_supplier_id
    RETURNING * INTO v_result;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
    VALUES (
        v_actor, 'SUPPLIER_STATUS_UPDATED', 'suppliers', v_result.id,
        pg_catalog.to_jsonb(v_existing), pg_catalog.to_jsonb(v_result)
    );

    RETURN v_result;
END;
$$;

-- Optional parameters default to NULL on UPDATE so unrelated price/lead-time edits
-- never accidentally overwrite reported_available_quantity, is_preferred, or is_active.
CREATE OR REPLACE FUNCTION public.upsert_supplier_medicine(
    p_supplier_id                 UUID,
    p_medicine_id                 UUID,
    p_unit_price                  NUMERIC(12,2),
    p_id                          UUID DEFAULT NULL,
    p_lead_time_days              SMALLINT DEFAULT NULL,
    p_is_preferred                BOOLEAN DEFAULT NULL,
    p_reported_available_quantity INTEGER DEFAULT NULL,
    p_availability_status         TEXT DEFAULT NULL,
    p_is_active                   BOOLEAN DEFAULT NULL,
    p_confirm_availability        BOOLEAN DEFAULT FALSE
)
RETURNS public.supplier_medicines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor             UUID := auth.uid();
    v_role              public.user_role;
    v_req_status        TEXT := NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_availability_status, ''))), '');
    v_confirm           BOOLEAN := COALESCE(p_confirm_availability, FALSE);
    v_med_active        BOOLEAN;
    v_sup_active        BOOLEAN;
    v_target_active     BOOLEAN;
    v_target_qty        INTEGER;
    v_qty_changed       BOOLEAN;
    v_reactivating      BOOLEAN;
    v_final_status      TEXT;
    v_final_confirmed   TIMESTAMPTZ;
    v_existing          public.supplier_medicines;
    v_result            public.supplier_medicines;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_supplier_id IS NULL THEN
        RAISE EXCEPTION 'Supplier ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_medicine_id IS NULL THEN
        RAISE EXCEPTION 'Medicine ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_unit_price IS NULL
       OR p_unit_price IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
       OR p_unit_price < 0
       OR p_unit_price > 999999999.99
       OR p_unit_price <> pg_catalog.round(p_unit_price, 2)
    THEN
        RAISE EXCEPTION 'Supplier unit price must be a valid non-negative amount with at most 2 decimal places (max 999999999.99).'
            USING ERRCODE = '22023';
    END IF;

    IF p_lead_time_days IS NOT NULL AND (p_lead_time_days < 0 OR p_lead_time_days > 365) THEN
        RAISE EXCEPTION 'Lead time days must be between 0 and 365.'
            USING ERRCODE = '22023';
    END IF;

    IF p_reported_available_quantity IS NOT NULL
       AND (p_reported_available_quantity < 0 OR p_reported_available_quantity > 1000000)
    THEN
        RAISE EXCEPTION 'Reported available quantity must be between 0 and 1000000.'
            USING ERRCODE = '22023';
    END IF;

    IF v_req_status IS NOT NULL AND v_req_status NOT IN ('MANUAL_REPORTED', 'CONFIRMED') THEN
        RAISE EXCEPTION 'Invalid availability status.'
            USING ERRCODE = '22023';
    END IF;

    IF v_confirm AND v_req_status = 'MANUAL_REPORTED' THEN
        RAISE EXCEPTION 'Conflicting availability parameters: cannot confirm availability while setting status to MANUAL_REPORTED.'
            USING ERRCODE = '22023';
    END IF;

    -- Consistent lock order: medicines (FOR SHARE) -> suppliers (FOR SHARE) -> supplier_medicines (FOR UPDATE)
    SELECT m.is_active
    INTO v_med_active
    FROM public.medicines m
    WHERE m.id = p_medicine_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Medicine not found.'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT s.is_active
    INTO v_sup_active
    FROM public.suppliers s
    WHERE s.id = p_supplier_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_id IS NULL THEN
        v_target_active := COALESCE(p_is_active, TRUE);
        v_target_qty := COALESCE(p_reported_available_quantity, 0);

        IF v_target_active THEN
            IF v_sup_active IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Cannot create an active listing for an inactive supplier.'
                    USING ERRCODE = '22023';
            END IF;
            IF v_med_active IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Cannot create an active listing for an inactive medicine.'
                    USING ERRCODE = '22023';
            END IF;
        ELSIF v_confirm THEN
            RAISE EXCEPTION 'Cannot confirm availability for an inactive supplier medicine listing.'
                USING ERRCODE = '22023';
        END IF;

        IF v_confirm THEN
            v_final_status := 'CONFIRMED';
            v_final_confirmed := pg_catalog.now();
        ELSIF v_req_status = 'CONFIRMED' THEN
            RAISE EXCEPTION 'Explicit confirmation (p_confirm_availability = true or confirm_supplier_medicine_availability) is required to mark availability as CONFIRMED.'
                USING ERRCODE = '22023';
        ELSE
            v_final_status := 'MANUAL_REPORTED';
            v_final_confirmed := NULL;
        END IF;

        BEGIN
            INSERT INTO public.supplier_medicines (
                supplier_id, medicine_id, unit_price, lead_time_days, is_preferred,
                reported_available_quantity, availability_status,
                last_availability_confirmed_at, is_active
            )
            VALUES (
                p_supplier_id, p_medicine_id, p_unit_price, p_lead_time_days,
                COALESCE(p_is_preferred, FALSE), v_target_qty,
                v_final_status, v_final_confirmed, v_target_active
            )
            RETURNING * INTO v_result;
        EXCEPTION
            WHEN unique_violation THEN
                RAISE EXCEPTION 'A supplier medicine listing already exists for this supplier and medicine.'
                    USING ERRCODE = '23505';
        END;

        INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
        VALUES (
            v_actor, 'SUPPLIER_MEDICINE_CREATED', 'supplier_medicines',
            v_result.id, pg_catalog.to_jsonb(v_result)
        );
    ELSE
        SELECT *
        INTO v_existing
        FROM public.supplier_medicines sm
        WHERE sm.id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Supplier medicine listing not found.'
                USING ERRCODE = 'P0002';
        END IF;

        -- Prevent cross-supplier or cross-medicine modification/reassignment
        IF v_existing.supplier_id IS DISTINCT FROM p_supplier_id
           OR v_existing.medicine_id IS DISTINCT FROM p_medicine_id
        THEN
            RAISE EXCEPTION 'Supplier medicine listing does not belong to the specified supplier and medicine.'
                USING ERRCODE = '22023';
        END IF;

        v_target_active := COALESCE(p_is_active, v_existing.is_active);
        v_target_qty := COALESCE(p_reported_available_quantity, v_existing.reported_available_quantity);
        v_qty_changed := (v_target_qty IS DISTINCT FROM v_existing.reported_available_quantity);
        v_reactivating := (v_existing.is_active IS DISTINCT FROM TRUE AND v_target_active = TRUE);

        -- Active listings require active parent supplier and medicine; deactivation always allowed
        IF v_target_active THEN
            IF v_sup_active IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Cannot keep or activate a listing for an inactive supplier.'
                    USING ERRCODE = '22023';
            END IF;
            IF v_med_active IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Cannot keep or activate a listing for an inactive medicine.'
                    USING ERRCODE = '22023';
            END IF;
        ELSIF v_confirm THEN
            RAISE EXCEPTION 'Cannot confirm availability for an inactive supplier medicine listing.'
                USING ERRCODE = '22023';
        END IF;

        -- Availability confirmation integrity rules:
        -- 1. Explicit confirmation (active parents + active listing) records CONFIRMED + NOW().
        -- 2. Unconfirmed quantity change invalidates prior confirmation -> MANUAL_REPORTED + NULL timestamp.
        -- 3. Reactivating a historical listing without explicit confirmation -> MANUAL_REPORTED + NULL timestamp.
        -- 4. Explicit downgrade to MANUAL_REPORTED clears last_availability_confirmed_at.
        -- 5. Unrelated price/lead-time/preferred edits preserve existing confirmed quantity, status & timestamp.
        IF v_confirm THEN
            v_final_status := 'CONFIRMED';
            v_final_confirmed := pg_catalog.now();
        ELSIF v_req_status = 'CONFIRMED'
              AND (v_existing.availability_status IS DISTINCT FROM 'CONFIRMED' OR v_qty_changed OR v_reactivating)
        THEN
            RAISE EXCEPTION 'Explicit confirmation (p_confirm_availability = true or confirm_supplier_medicine_availability) is required to confirm availability after a status transition, quantity change, or reactivation.'
                USING ERRCODE = '22023';
        ELSIF v_qty_changed OR v_reactivating OR v_req_status = 'MANUAL_REPORTED' THEN
            v_final_status := 'MANUAL_REPORTED';
            v_final_confirmed := NULL;
        ELSE
            v_final_status := v_existing.availability_status;
            v_final_confirmed := v_existing.last_availability_confirmed_at;
        END IF;

        UPDATE public.supplier_medicines
        SET unit_price = p_unit_price,
            lead_time_days = COALESCE(p_lead_time_days, v_existing.lead_time_days),
            is_preferred = COALESCE(p_is_preferred, v_existing.is_preferred),
            reported_available_quantity = v_target_qty,
            availability_status = v_final_status,
            last_availability_confirmed_at = v_final_confirmed,
            is_active = v_target_active,
            updated_at = pg_catalog.now()
        WHERE id = p_id
        RETURNING * INTO v_result;

        INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
        VALUES (
            v_actor, 'SUPPLIER_MEDICINE_UPDATED', 'supplier_medicines', v_result.id,
            pg_catalog.to_jsonb(v_existing), pg_catalog.to_jsonb(v_result)
        );
    END IF;

    RETURN v_result;
END;
$$;

-- Dedicated explicit availability confirmation RPC (separates confirmation from price/metadata edits)
CREATE OR REPLACE FUNCTION public.confirm_supplier_medicine_availability(
    p_id                          UUID,
    p_supplier_id                 UUID,
    p_medicine_id                 UUID,
    p_reported_available_quantity INTEGER
)
RETURNS public.supplier_medicines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_role       public.user_role;
    v_med_active BOOLEAN;
    v_sup_active BOOLEAN;
    v_existing   public.supplier_medicines;
    v_result     public.supplier_medicines;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_id IS NULL OR p_supplier_id IS NULL OR p_medicine_id IS NULL THEN
        RAISE EXCEPTION 'Listing ID, supplier ID, and medicine ID are required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_reported_available_quantity IS NULL OR p_reported_available_quantity < 0 OR p_reported_available_quantity > 1000000 THEN
        RAISE EXCEPTION 'Confirmed available quantity must be between 0 and 1000000.'
            USING ERRCODE = '22023';
    END IF;

    -- Consistent lock order: medicines -> suppliers -> supplier_medicines
    SELECT m.is_active
    INTO v_med_active
    FROM public.medicines m
    WHERE m.id = p_medicine_id
    FOR SHARE;

    IF NOT FOUND OR v_med_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Cannot confirm availability for a missing or inactive medicine.'
            USING ERRCODE = '22023';
    END IF;

    SELECT s.is_active
    INTO v_sup_active
    FROM public.suppliers s
    WHERE s.id = p_supplier_id
    FOR SHARE;

    IF NOT FOUND OR v_sup_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Cannot confirm availability for a missing or inactive supplier.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_existing
    FROM public.supplier_medicines sm
    WHERE sm.id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier medicine listing not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_existing.supplier_id IS DISTINCT FROM p_supplier_id
       OR v_existing.medicine_id IS DISTINCT FROM p_medicine_id
    THEN
        RAISE EXCEPTION 'Supplier medicine listing does not belong to the specified supplier and medicine.'
            USING ERRCODE = '22023';
    END IF;

    IF v_existing.is_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Cannot confirm availability for an inactive supplier medicine listing.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.supplier_medicines
    SET reported_available_quantity = p_reported_available_quantity,
        availability_status = 'CONFIRMED',
        last_availability_confirmed_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE id = p_id
    RETURNING * INTO v_result;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
    VALUES (
        v_actor, 'SUPPLIER_MEDICINE_AVAILABILITY_CONFIRMED', 'supplier_medicines', v_result.id,
        pg_catalog.to_jsonb(v_existing), pg_catalog.to_jsonb(v_result)
    );

    RETURN v_result;
END;
$$;

-- =============================================================================
-- 8. Least-Privilege Secure Read RPCs (ADMIN, PHARMACIST)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_pharmacy_inventory_summary()
RETURNS TABLE (
    total_medicines              BIGINT,
    active_medicines             BIGINT,
    inactive_medicines           BIGINT,
    total_batches                BIGINT,
    total_usable_units           BIGINT,
    total_expired_units          BIGINT,
    low_stock_medicines_count    BIGINT,
    out_of_stock_medicines_count BIGINT,
    expiring_soon_batches_count  BIGINT,
    expired_batches_count        BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor     UUID := auth.uid();
    v_role      public.user_role;
    v_today_ist DATE := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH med_stock AS (
        SELECT
            m.id,
            m.is_active,
            m.reorder_level,
            COALESCE(SUM(CASE WHEN ib.expiry_date >= v_today_ist THEN ib.quantity ELSE 0 END), 0)::BIGINT AS usable_qty
        FROM public.medicines m
        LEFT JOIN public.inventory_batches ib
          ON ib.medicine_id = m.id
        GROUP BY m.id, m.is_active, m.reorder_level
    )
    SELECT
        (SELECT COUNT(*) FROM public.medicines)::BIGINT,
        (SELECT COUNT(*) FROM public.medicines WHERE is_active = TRUE)::BIGINT,
        (SELECT COUNT(*) FROM public.medicines WHERE is_active = FALSE)::BIGINT,
        (SELECT COUNT(*) FROM public.inventory_batches)::BIGINT,
        (SELECT COALESCE(SUM(quantity), 0) FROM public.inventory_batches WHERE expiry_date >= v_today_ist)::BIGINT,
        (SELECT COALESCE(SUM(quantity), 0) FROM public.inventory_batches WHERE expiry_date < v_today_ist)::BIGINT,
        (SELECT COUNT(*) FROM med_stock WHERE is_active = TRUE AND usable_qty > 0 AND usable_qty <= reorder_level)::BIGINT,
        (SELECT COUNT(*) FROM med_stock WHERE is_active = TRUE AND usable_qty = 0)::BIGINT,
        (SELECT COUNT(*) FROM public.inventory_batches WHERE quantity > 0 AND expiry_date >= v_today_ist AND expiry_date <= (v_today_ist + 30))::BIGINT,
        (SELECT COUNT(*) FROM public.inventory_batches WHERE quantity > 0 AND expiry_date < v_today_ist)::BIGINT;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pharmacy_stock_transactions(
    p_medicine_id      UUID DEFAULT NULL,
    p_batch_id         UUID DEFAULT NULL,
    p_transaction_type public.stock_transaction_type DEFAULT NULL,
    p_date_ist         DATE DEFAULT NULL,
    p_limit            INTEGER DEFAULT 100
)
RETURNS TABLE (
    id                UUID,
    medicine_id       UUID,
    medicine_name     TEXT,
    medicine_unit     TEXT,
    batch_id          UUID,
    batch_number      TEXT,
    transaction_type  public.stock_transaction_type,
    quantity          INTEGER,
    reference_id      UUID,
    reference_type    TEXT,
    performed_by      UUID,
    performed_by_name TEXT,
    notes             TEXT,
    transacted_at     TIMESTAMPTZ,
    created_at        TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
    v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 100), 500));
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        st.id,
        st.medicine_id,
        m.name,
        m.unit,
        st.batch_id,
        ib.batch_number,
        st.transaction_type,
        st.quantity,
        st.reference_id,
        st.reference_type,
        st.performed_by,
        COALESCE(pr.full_name, 'Pharmacy Staff'),
        st.notes,
        st.transacted_at,
        st.created_at
    FROM public.stock_transactions st
    JOIN public.medicines m
      ON m.id = st.medicine_id
    LEFT JOIN public.inventory_batches ib
      ON ib.id = st.batch_id
    LEFT JOIN public.profiles pr
      ON pr.id = st.performed_by
    WHERE (p_medicine_id IS NULL OR st.medicine_id = p_medicine_id)
      AND (p_batch_id IS NULL OR st.batch_id = p_batch_id)
      AND (p_transaction_type IS NULL OR st.transaction_type = p_transaction_type)
      AND (p_date_ist IS NULL OR (st.transacted_at AT TIME ZONE 'Asia/Kolkata')::date = p_date_ist)
    ORDER BY st.transacted_at DESC, st.id DESC
    LIMIT v_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pharmacy_suppliers(
    p_active_only BOOLEAN DEFAULT FALSE
)
RETURNS SETOF public.suppliers
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT *
    FROM public.suppliers s
    WHERE (NOT COALESCE(p_active_only, FALSE) OR s.is_active = TRUE)
    ORDER BY s.name ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pharmacy_supplier_medicines(
    p_supplier_id UUID DEFAULT NULL,
    p_medicine_id UUID DEFAULT NULL,
    p_active_only BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
    id                             UUID,
    supplier_id                    UUID,
    supplier_name                  TEXT,
    supplier_is_active             BOOLEAN,
    medicine_id                    UUID,
    medicine_name                  TEXT,
    medicine_brand                 TEXT,
    medicine_strength              TEXT,
    medicine_form                  TEXT,
    medicine_unit                  TEXT,
    medicine_is_active             BOOLEAN,
    unit_price                     NUMERIC(12,2),
    lead_time_days                 SMALLINT,
    is_preferred                   BOOLEAN,
    is_active                      BOOLEAN,
    reported_available_quantity    INTEGER,
    availability_status            TEXT,
    last_availability_confirmed_at TIMESTAMPTZ,
    created_at                     TIMESTAMPTZ,
    updated_at                     TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_actor
      AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        sm.id,
        sm.supplier_id,
        s.name,
        s.is_active,
        sm.medicine_id,
        m.name,
        m.brand,
        m.strength,
        m.form,
        m.unit,
        m.is_active,
        sm.unit_price,
        sm.lead_time_days,
        sm.is_preferred,
        sm.is_active,
        sm.reported_available_quantity,
        sm.availability_status,
        sm.last_availability_confirmed_at,
        sm.created_at,
        sm.updated_at
    FROM public.supplier_medicines sm
    JOIN public.suppliers s
      ON s.id = sm.supplier_id
    JOIN public.medicines m
      ON m.id = sm.medicine_id
    WHERE (p_supplier_id IS NULL OR sm.supplier_id = p_supplier_id)
      AND (p_medicine_id IS NULL OR sm.medicine_id = p_medicine_id)
      AND (
          NOT COALESCE(p_active_only, FALSE)
          OR (sm.is_active = TRUE AND s.is_active = TRUE AND m.is_active = TRUE)
      )
    ORDER BY m.name ASC, s.name ASC;
END;
$$;

-- =============================================================================
-- 9. Explicit Function Privilege Grants (Least Privilege)
-- =============================================================================

REVOKE ALL ON FUNCTION public.upsert_medicine(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INTEGER, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_medicine_active(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receive_inventory_batch(UUID, TEXT, INTEGER, NUMERIC, NUMERIC, DATE, DATE, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.adjust_inventory_batch(UUID, UUID, public.stock_transaction_type, INTEGER, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_supplier(TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_supplier_active(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_supplier_medicine(UUID, UUID, NUMERIC, UUID, SMALLINT, BOOLEAN, INTEGER, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_supplier_medicine_availability(UUID, UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacy_inventory_summary() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacy_stock_transactions(UUID, UUID, public.stock_transaction_type, DATE, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacy_suppliers(BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacy_supplier_medicines(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.upsert_medicine(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INTEGER, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_medicine_active(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_inventory_batch(UUID, TEXT, INTEGER, NUMERIC, NUMERIC, DATE, DATE, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_batch(UUID, UUID, public.stock_transaction_type, INTEGER, TEXT, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_supplier(TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_supplier_active(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_supplier_medicine(UUID, UUID, NUMERIC, UUID, SMALLINT, BOOLEAN, INTEGER, TEXT, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_supplier_medicine_availability(UUID, UUID, UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacy_inventory_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacy_stock_transactions(UUID, UUID, public.stock_transaction_type, DATE, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacy_suppliers(BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacy_supplier_medicines(UUID, UUID, BOOLEAN) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
