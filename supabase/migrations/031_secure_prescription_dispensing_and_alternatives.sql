-- =============================================================================
-- Migration 031: Secure Prescription Dispensing, Packing & Smart Alternatives
-- MED ASSIST — Phase 09B.3 (Do Not Auto-Apply to Shared Supabase)
-- Apply AFTER 030_secure_pharmacy_inventory_and_suppliers.sql
--
-- Security, Atomicity & Clinical Integration Guarantees:
-- 1. Preserves Yogesh's Migration 026 clinical immutability trigger
--    (trg_prescriptions_protect_clinical_fields) and read RPCs
--    (get_prescriptions, get_prescription_by_id, get_prescription_items).
--    Original prescription_items are NEVER mutated.
-- 2. Keeps operational packing workflow (NEW_PRESCRIPTION -> PACKING ->
--    READY_FOR_COLLECTION -> DISPENSED) strictly separate from persistent
--    public.prescription_status. Packing NEVER deducts inventory or creates
--    invoices.
-- 3. Deterministic Smart Medicine Alternative Finder matches strictly on
--    verified formulation metadata (complete active_ingredients composition,
--    strength, dosage_form, administration_route, release_mechanism,
--    dispensing_unit) + active medicine + sufficient non-expired usable stock.
--    Never infers equivalence from brand names.
-- 4. Substitutions require pharmacist verification, non-empty reason, AND an
--    active prescriber/admin approval record in prescription_substitution_approvals.
-- 5. Atomic dispense_prescription_fefo() locks prescriptions (FOR UPDATE) ->
--    medicines (FOR SHARE) -> eligible non-expired inventory_batches (FEFO,
--    FOR UPDATE), preventing duplicate/concurrent dispensing and negative stock.
-- 6. Persists immutable FEFO allocations & server-derived selling prices in
--    prescription_dispensing_allocations for deterministic billing handoff.
-- 7. Supports deduplicated pharmacist inbox and patient readiness/dispensed
--    notifications in public.notifications via (user_id, dedupe_key).
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. Additive Schema Tables & Indexes (RLS Enabled, Direct Writes Revoked)
-- =============================================================================

-- 1a. Verified deterministic formulation metadata for Smart Alternative Finder
CREATE TABLE IF NOT EXISTS public.medicine_formulations (
    medicine_id          UUID PRIMARY KEY REFERENCES public.medicines(id) ON DELETE CASCADE,
    active_ingredients   JSONB NOT NULL,
    strength             TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(strength)) BETWEEN 1 AND 80),
    dosage_form          TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(dosage_form)) BETWEEN 2 AND 80),
    administration_route TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(administration_route)) BETWEEN 2 AND 80),
    release_mechanism    TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(release_mechanism)) BETWEEN 2 AND 80),
    dispensing_unit      TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(dispensing_unit)) BETWEEN 1 AND 40),
    is_verified          BOOLEAN NOT NULL DEFAULT FALSE,
    verified_by          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verified_at          TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT chk_med_form_ingredients_array
        CHECK (pg_catalog.jsonb_typeof(active_ingredients) = 'array' AND pg_catalog.jsonb_array_length(active_ingredients) > 0),
    CONSTRAINT chk_med_form_verified_actor
        CHECK (is_verified = FALSE OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);

DROP TRIGGER IF EXISTS trg_medicine_formulations_updated_at ON public.medicine_formulations;
CREATE TRIGGER trg_medicine_formulations_updated_at
    BEFORE UPDATE ON public.medicine_formulations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 1b. Persistent prescription packing workflow (separate from prescription_status)
CREATE TABLE IF NOT EXISTS public.prescription_packing_states (
    prescription_id      UUID PRIMARY KEY REFERENCES public.prescriptions(id) ON DELETE RESTRICT,
    packing_status       TEXT NOT NULL DEFAULT 'NEW_PRESCRIPTION'
                         CHECK (packing_status IN ('NEW_PRESCRIPTION', 'PACKING', 'READY_FOR_COLLECTION', 'DISPENSED')),
    packed_by            UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    packing_started_at   TIMESTAMPTZ,
    packing_completed_at TIMESTAMPTZ,
    attendant_name       TEXT CHECK (attendant_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(attendant_name)) BETWEEN 2 AND 120),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_prescription_packing_states_updated_at ON public.prescription_packing_states;
CREATE TRIGGER trg_prescription_packing_states_updated_at
    BEFORE UPDATE ON public.prescription_packing_states
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 1c. Auditable prescriber approval records for generic substitution
CREATE TABLE IF NOT EXISTS public.prescription_substitution_approvals (
    id                               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    approval_reference               TEXT NOT NULL UNIQUE CHECK (pg_catalog.char_length(pg_catalog.btrim(approval_reference)) BETWEEN 4 AND 80),
    prescription_id                  UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE RESTRICT,
    prescription_item_id             UUID NOT NULL REFERENCES public.prescription_items(id) ON DELETE RESTRICT,
    original_medicine_id             UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
    approved_alternative_medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
    approved_by                      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    status                           TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('APPROVED', 'REVOKED')),
    notes                            TEXT,
    approved_at                      TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT chk_sub_approval_diff_medicine
        CHECK (original_medicine_id <> approved_alternative_medicine_id),
    UNIQUE (prescription_item_id, approved_alternative_medicine_id)
);

CREATE INDEX IF NOT EXISTS idx_sub_approvals_rx ON public.prescription_substitution_approvals (prescription_id);

-- 1d. Persistent FEFO dispensing allocations & billing handoff source lines
CREATE TABLE IF NOT EXISTS public.prescription_dispensing_allocations (
    id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id              UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE RESTRICT,
    prescription_item_id         UUID NOT NULL REFERENCES public.prescription_items(id) ON DELETE RESTRICT,
    original_medicine_id         UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
    actual_dispensed_medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
    batch_id                     UUID NOT NULL REFERENCES public.inventory_batches(id) ON DELETE RESTRICT,
    stock_transaction_id         UUID NOT NULL REFERENCES public.stock_transactions(id) ON DELETE RESTRICT,
    quantity                     INTEGER NOT NULL CHECK (quantity > 0),
    unit_selling_price           NUMERIC(12,2) NOT NULL CHECK (unit_selling_price >= 0),
    line_total                   NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
    is_substituted               BOOLEAN NOT NULL DEFAULT FALSE,
    approval_reference           TEXT,
    substitution_reason          TEXT,
    dispensed_by                 UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    dispensed_at                 TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_dispensing_alloc_rx ON public.prescription_dispensing_allocations (prescription_id);
CREATE INDEX IF NOT EXISTS idx_dispensing_alloc_item ON public.prescription_dispensing_allocations (prescription_item_id);

-- 1e. Notification deduplication support on existing public.notifications
ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_user_dedupe_key
    ON public.notifications (user_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL;

-- 1f. Enable RLS and revoke direct privileges on all new tables
DO $$
DECLARE
    v_tbl TEXT;
    v_tbls TEXT[] := ARRAY[
        'medicine_formulations',
        'prescription_packing_states',
        'prescription_substitution_approvals',
        'prescription_dispensing_allocations'
    ];
BEGIN
    FOREACH v_tbl IN ARRAY v_tbls
    LOOP
        EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
        EXECUTE pg_catalog.format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', v_tbl);
    END LOOP;
END;
$$;

-- =============================================================================
-- 2. Internal Deterministic Formulation Normalization Helper
-- =============================================================================

CREATE OR REPLACE FUNCTION public._normalize_active_ingredients(p_ingredients JSONB)
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
            'ingredient', pg_catalog.lower(pg_catalog.btrim(COALESCE(elem->>'ingredient', ''))),
            'strength', pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(COALESCE(elem->>'strength', '')), '\s+', '', 'g'))
        )
        ORDER BY
            pg_catalog.lower(pg_catalog.btrim(COALESCE(elem->>'ingredient', ''))),
            pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(COALESCE(elem->>'strength', '')), '\s+', '', 'g'))
    )
    FROM pg_catalog.jsonb_array_elements(p_ingredients) AS elem;
$$;

-- =============================================================================
-- 3. Formulation & Prescriber Approval RPCs
-- =============================================================================

CREATE OR REPLACE FUNCTION public.upsert_medicine_formulation(
    p_medicine_id          UUID,
    p_active_ingredients   JSONB,
    p_strength             TEXT,
    p_dosage_form          TEXT,
    p_administration_route TEXT,
    p_release_mechanism    TEXT,
    p_dispensing_unit      TEXT,
    p_is_verified          BOOLEAN DEFAULT FALSE
)
RETURNS public.medicine_formulations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor    UUID := auth.uid();
    v_role     public.user_role;
    v_norm_ing JSONB;
    v_result   public.medicine_formulations;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_medicine_id IS NULL THEN
        RAISE EXCEPTION 'Medicine ID is required.' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.medicines m WHERE m.id = p_medicine_id) THEN
        RAISE EXCEPTION 'Medicine not found.' USING ERRCODE = 'P0002';
    END IF;

    IF p_active_ingredients IS NULL
       OR pg_catalog.jsonb_typeof(p_active_ingredients) <> 'array'
       OR pg_catalog.jsonb_array_length(p_active_ingredients) = 0
    THEN
        RAISE EXCEPTION 'At least one active ingredient specification is required.' USING ERRCODE = '22023';
    END IF;

    v_norm_ing := public._normalize_active_ingredients(p_active_ingredients);

    IF EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_array_elements(v_norm_ing) e
        WHERE COALESCE(e->>'ingredient', '') = '' OR COALESCE(e->>'strength', '') = ''
    ) THEN
        RAISE EXCEPTION 'Each active ingredient must include non-empty ingredient name and strength.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.medicine_formulations (
        medicine_id, active_ingredients, strength, dosage_form,
        administration_route, release_mechanism, dispensing_unit,
        is_verified, verified_by, verified_at
    )
    VALUES (
        p_medicine_id,
        v_norm_ing,
        pg_catalog.btrim(p_strength),
        pg_catalog.upper(pg_catalog.btrim(p_dosage_form)),
        pg_catalog.upper(pg_catalog.btrim(p_administration_route)),
        pg_catalog.upper(pg_catalog.btrim(p_release_mechanism)),
        pg_catalog.lower(pg_catalog.btrim(p_dispensing_unit)),
        COALESCE(p_is_verified, FALSE),
        CASE WHEN COALESCE(p_is_verified, FALSE) THEN v_actor ELSE NULL END,
        CASE WHEN COALESCE(p_is_verified, FALSE) THEN pg_catalog.now() ELSE NULL END
    )
    ON CONFLICT (medicine_id) DO UPDATE
    SET active_ingredients   = EXCLUDED.active_ingredients,
        strength             = EXCLUDED.strength,
        dosage_form          = EXCLUDED.dosage_form,
        administration_route = EXCLUDED.administration_route,
        release_mechanism    = EXCLUDED.release_mechanism,
        dispensing_unit      = EXCLUDED.dispensing_unit,
        is_verified          = EXCLUDED.is_verified,
        verified_by          = EXCLUDED.verified_by,
        verified_at          = EXCLUDED.verified_at,
        updated_at           = pg_catalog.now()
    RETURNING * INTO v_result;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_substitution_approval(
    p_prescription_id                  UUID,
    p_prescription_item_id             UUID,
    p_approved_alternative_medicine_id UUID,
    p_approval_reference               TEXT,
    p_notes                            TEXT DEFAULT NULL
)
RETURNS public.prescription_substitution_approvals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_rx          public.prescriptions;
    v_item        public.prescription_items;
    v_orig_form   public.medicine_formulations;
    v_alt_form    public.medicine_formulations;
    v_alt_active  BOOLEAN;
    v_ref         TEXT := pg_catalog.btrim(COALESCE(p_approval_reference, ''));
    v_result      public.prescription_substitution_approvals;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'DOCTOR'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: DOCTOR or ADMIN role required to approve generic substitutions.' USING ERRCODE = '42501';
    END IF;

    IF pg_catalog.char_length(v_ref) < 4 OR pg_catalog.char_length(v_ref) > 80 THEN
        RAISE EXCEPTION 'Approval reference must be between 4 and 80 characters.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'PENDING'::public.prescription_status THEN
        RAISE EXCEPTION 'Cannot approve substitution for a finalized prescription.' USING ERRCODE = '22023';
    END IF;

    IF v_role = 'DOCTOR'::public.user_role AND v_rx.doctor_id IS DISTINCT FROM v_actor THEN
        RAISE EXCEPTION 'Only the prescribing doctor or an administrator can approve substitution for this prescription.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_item FROM public.prescription_items pi WHERE pi.id = p_prescription_item_id AND pi.prescription_id = p_prescription_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription item not found on the specified prescription.' USING ERRCODE = 'P0002';
    END IF;

    IF v_item.medicine_id = p_approved_alternative_medicine_id THEN
        RAISE EXCEPTION 'Alternative medicine must differ from the original prescribed medicine.' USING ERRCODE = '22023';
    END IF;

    SELECT m.is_active INTO v_alt_active FROM public.medicines m WHERE m.id = p_approved_alternative_medicine_id;
    IF v_alt_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Approved alternative medicine must exist and be active.' USING ERRCODE = '22023';
    END IF;

    -- Verify deterministic formulation equivalence before persisting approval
    SELECT * INTO v_orig_form FROM public.medicine_formulations mf WHERE mf.medicine_id = v_item.medicine_id AND mf.is_verified = TRUE;
    SELECT * INTO v_alt_form FROM public.medicine_formulations mf WHERE mf.medicine_id = p_approved_alternative_medicine_id AND mf.is_verified = TRUE;

    IF v_orig_form.medicine_id IS NULL OR v_alt_form.medicine_id IS NULL
       OR v_orig_form.active_ingredients IS DISTINCT FROM v_alt_form.active_ingredients
       OR pg_catalog.lower(pg_catalog.regexp_replace(v_orig_form.strength, '\s+', '', 'g')) IS DISTINCT FROM pg_catalog.lower(pg_catalog.regexp_replace(v_alt_form.strength, '\s+', '', 'g'))
       OR v_orig_form.dosage_form IS DISTINCT FROM v_alt_form.dosage_form
       OR v_orig_form.administration_route IS DISTINCT FROM v_alt_form.administration_route
       OR v_orig_form.release_mechanism IS DISTINCT FROM v_alt_form.release_mechanism
       OR v_orig_form.dispensing_unit IS DISTINCT FROM v_alt_form.dispensing_unit
    THEN
        RAISE EXCEPTION 'Alternative medicine does not match the verified formulation (composition, strength, form, route, release mechanism, and unit) of the prescribed medicine.'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.prescription_substitution_approvals (
        approval_reference, prescription_id, prescription_item_id,
        original_medicine_id, approved_alternative_medicine_id,
        approved_by, status, notes
    )
    VALUES (
        v_ref, p_prescription_id, p_prescription_item_id,
        v_item.medicine_id, p_approved_alternative_medicine_id,
        v_actor, 'APPROVED', NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '')
    )
    ON CONFLICT (prescription_item_id, approved_alternative_medicine_id) DO UPDATE
    SET approval_reference = EXCLUDED.approval_reference,
        approved_by        = EXCLUDED.approved_by,
        status             = 'APPROVED',
        notes              = EXCLUDED.notes,
        approved_at        = pg_catalog.now()
    RETURNING * INTO v_result;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
    VALUES (v_actor, 'SUBSTITUTION_APPROVED', 'prescription_substitution_approvals', v_result.id, pg_catalog.to_jsonb(v_result));

    RETURN v_result;
END;
$$;

-- =============================================================================
-- 4. Deterministic Smart Medicine Alternative Finder RPC
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_eligible_medicine_alternatives(
    p_medicine_id       UUID,
    p_required_quantity INTEGER
)
RETURNS TABLE (
    alternative_medicine_id   UUID,
    alternative_medicine_name TEXT,
    alternative_brand         TEXT,
    alternative_generic_name  TEXT,
    alternative_unit          TEXT,
    active_ingredients        JSONB,
    strength                  TEXT,
    dosage_form               TEXT,
    administration_route      TEXT,
    release_mechanism         TEXT,
    dispensing_unit           TEXT,
    available_usable_quantity BIGINT,
    unit_selling_price        NUMERIC(12,2)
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
    v_req_qty   INTEGER := GREATEST(1, COALESCE(p_required_quantity, 1));
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role, 'DOCTOR'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH orig AS (
        SELECT *
        FROM public.medicine_formulations mf
        WHERE mf.medicine_id = p_medicine_id
          AND mf.is_verified = TRUE
    ),
    usable_stock AS (
        SELECT
            ib.medicine_id,
            COALESCE(SUM(ib.quantity), 0)::BIGINT AS usable_qty,
            (ARRAY_AGG(ib.selling_price ORDER BY ib.expiry_date ASC, ib.received_at ASC, ib.id ASC))[1] AS fefo_price
        FROM public.inventory_batches ib
        WHERE ib.quantity > 0
          AND ib.expiry_date >= v_today_ist
        GROUP BY ib.medicine_id
    )
    SELECT
        m.id,
        m.name,
        m.brand,
        m.generic_name,
        m.unit,
        cand.active_ingredients,
        cand.strength,
        cand.dosage_form,
        cand.administration_route,
        cand.release_mechanism,
        cand.dispensing_unit,
        us.usable_qty,
        us.fefo_price
    FROM orig o
    JOIN public.medicine_formulations cand
      ON cand.medicine_id <> o.medicine_id
     AND cand.is_verified = TRUE
     AND cand.active_ingredients = o.active_ingredients
     AND pg_catalog.lower(pg_catalog.regexp_replace(cand.strength, '\s+', '', 'g')) = pg_catalog.lower(pg_catalog.regexp_replace(o.strength, '\s+', '', 'g'))
     AND cand.dosage_form = o.dosage_form
     AND cand.administration_route = o.administration_route
     AND cand.release_mechanism = o.release_mechanism
     AND cand.dispensing_unit = o.dispensing_unit
    JOIN public.medicines m
      ON m.id = cand.medicine_id
     AND m.is_active = TRUE
    JOIN usable_stock us
      ON us.medicine_id = m.id
     AND us.usable_qty >= v_req_qty
    ORDER BY us.usable_qty DESC, m.name ASC;
END;
$$;

-- =============================================================================
-- 5. Persistent Packing Workflow RPCs (ZERO Stock Deduction / ZERO Invoice)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.start_prescription_packing(
    p_prescription_id UUID
)
RETURNS public.prescription_packing_states
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor    UUID := auth.uid();
    v_role     public.user_role;
    v_rx       public.prescriptions;
    v_existing public.prescription_packing_states;
    v_result   public.prescription_packing_states;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_prescription_id IS NULL THEN
        RAISE EXCEPTION 'Prescription ID is required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'PENDING'::public.prescription_status THEN
        RAISE EXCEPTION 'Only PENDING prescriptions can enter packing.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_existing FROM public.prescription_packing_states ps WHERE ps.prescription_id = p_prescription_id FOR UPDATE;

    IF FOUND THEN
        IF v_existing.packing_status = 'PACKING' AND v_existing.packed_by = v_actor THEN
            RETURN v_existing;
        ELSIF v_existing.packing_status = 'PACKING' AND v_existing.packed_by IS DISTINCT FROM v_actor THEN
            RAISE EXCEPTION 'Prescription is already being packed by another pharmacist.' USING ERRCODE = '23505';
        ELSIF v_existing.packing_status IN ('READY_FOR_COLLECTION', 'DISPENSED') THEN
            RAISE EXCEPTION 'Invalid packing transition from % to PACKING.', v_existing.packing_status USING ERRCODE = '22023';
        END IF;

        UPDATE public.prescription_packing_states
        SET packing_status     = 'PACKING',
            packed_by          = v_actor,
            packing_started_at = pg_catalog.now(),
            updated_at         = pg_catalog.now()
        WHERE prescription_id = p_prescription_id
        RETURNING * INTO v_result;
    ELSE
        INSERT INTO public.prescription_packing_states (
            prescription_id, packing_status, packed_by, packing_started_at
        )
        VALUES (p_prescription_id, 'PACKING', v_actor, pg_catalog.now())
        RETURNING * INTO v_result;
    END IF;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
    VALUES (v_actor, 'PRESCRIPTION_PACKING_STARTED', 'prescription_packing_states', p_prescription_id, pg_catalog.to_jsonb(v_result));

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_prescription_packing(
    p_prescription_id UUID
)
RETURNS public.prescription_packing_states
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor        UUID := auth.uid();
    v_role         public.user_role;
    v_rx           public.prescriptions;
    v_existing     public.prescription_packing_states;
    v_result       public.prescription_packing_states;
    v_patient_uid  UUID;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_prescription_id IS NULL THEN
        RAISE EXCEPTION 'Prescription ID is required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'PENDING'::public.prescription_status THEN
        RAISE EXCEPTION 'Only PENDING prescriptions can be marked Ready for Collection.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_existing FROM public.prescription_packing_states ps WHERE ps.prescription_id = p_prescription_id FOR UPDATE;
    IF NOT FOUND OR v_existing.packing_status <> 'PACKING' THEN
        RAISE EXCEPTION 'Prescription must be in PACKING status before marking Ready for Collection.' USING ERRCODE = '22023';
    END IF;

    IF v_role = 'PHARMACIST'::public.user_role AND v_existing.packed_by IS DISTINCT FROM v_actor THEN
        RAISE EXCEPTION 'Only the assigned packing pharmacist or an administrator can complete packing.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.prescription_packing_states
    SET packing_status       = 'READY_FOR_COLLECTION',
        packing_completed_at = pg_catalog.now(),
        updated_at           = pg_catalog.now()
    WHERE prescription_id = p_prescription_id
    RETURNING * INTO v_result;

    -- Deduplicated patient notification if patient has a linked portal account
    SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_rx.patient_id;
    IF v_patient_uid IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient_uid,
            'Medicines Ready for Collection',
            'Your prescribed medicines are packed and ready for collection at the hospital pharmacy counter.',
            'SUCCESS'::public.notification_type,
            p_prescription_id,
            'prescription',
            'rx_ready:' || p_prescription_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
    VALUES (v_actor, 'PRESCRIPTION_PACKING_COMPLETED', 'prescription_packing_states', p_prescription_id, pg_catalog.to_jsonb(v_result));

    RETURN v_result;
END;
$$;

-- =============================================================================
-- 6. Atomic FEFO Prescription Dispensing RPC (All-or-Nothing)
--    Lock order: prescriptions (FOR UPDATE) -> medicines (FOR SHARE) ->
--                inventory_batches (FEFO, FOR UPDATE)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.dispense_prescription_fefo(
    p_prescription_id UUID,
    p_substitutions   JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor          UUID := auth.uid();
    v_actor_name     TEXT;
    v_role           public.user_role;
    v_today_ist      DATE := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_now            TIMESTAMPTZ := pg_catalog.now();
    v_rx             public.prescriptions;
    v_patient        RECORD;
    v_item           RECORD;
    v_sub_entry      JSONB;
    v_target_med_id  UUID;
    v_target_med     public.medicines;
    v_is_sub         BOOLEAN;
    v_approval_ref   TEXT;
    v_sub_reason     TEXT;
    v_orig_form      public.medicine_formulations;
    v_alt_form       public.medicine_formulations;
    v_remaining      INTEGER;
    v_batch          public.inventory_batches;
    v_alloc_qty      INTEGER;
    v_txn_id         UUID;
    v_line_total     NUMERIC(12,2);
    v_txn_ids        UUID[] := ARRAY[]::UUID[];
    v_billing_lines  JSONB := '[]'::jsonb;
    v_estimated_tot  NUMERIC(12,2) := 0;
    v_item_count     INTEGER := 0;
BEGIN
    SELECT p.role, p.full_name INTO v_role, v_actor_name
    FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;

    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_prescription_id IS NULL THEN
        RAISE EXCEPTION 'Prescription ID is required.' USING ERRCODE = '22023';
    END IF;

    IF p_substitutions IS NOT NULL AND pg_catalog.jsonb_typeof(p_substitutions) <> 'array' THEN
        RAISE EXCEPTION 'Substitutions payload must be a JSON array.' USING ERRCODE = '22023';
    END IF;

    -- Step 1: Lock prescription row FOR UPDATE (serializes concurrent dispensing)
    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'PENDING'::public.prescription_status THEN
        RAISE EXCEPTION 'Prescription has already been dispensed or cancelled (status: %).', v_rx.status
            USING ERRCODE = '23505';
    END IF;

    SELECT pt.id, pt.full_name, pt.mrn, pt.user_id
    INTO v_patient
    FROM public.patients pt
    WHERE pt.id = v_rx.patient_id;

    -- Step 2: Process every prescribed item atomically (all-or-nothing FEFO)
    FOR v_item IN
        SELECT pi.*, m.name AS original_medicine_name
        FROM public.prescription_items pi
        JOIN public.medicines m ON m.id = pi.medicine_id
        WHERE pi.prescription_id = p_prescription_id
        ORDER BY pi.medicine_id ASC, pi.id ASC
    LOOP
        v_item_count := v_item_count + 1;
        v_target_med_id := v_item.medicine_id;
        v_is_sub := FALSE;
        v_approval_ref := NULL;
        v_sub_reason := NULL;

        -- Check if caller requested a substitution for this prescription item
        SELECT elem INTO v_sub_entry
        FROM pg_catalog.jsonb_array_elements(COALESCE(p_substitutions, '[]'::jsonb)) elem
        WHERE (elem->>'prescription_item_id') = v_item.id::text
        LIMIT 1;

        IF v_sub_entry IS NOT NULL THEN
            IF COALESCE((v_sub_entry->>'pharmacist_verified')::boolean, FALSE) IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Pharmacist verification is required before substituting medicine for item %.', v_item.id
                    USING ERRCODE = '22023';
            END IF;

            v_target_med_id := NULLIF(pg_catalog.btrim(COALESCE(v_sub_entry->>'alternative_medicine_id', '')), '')::uuid;
            v_approval_ref  := NULLIF(pg_catalog.btrim(COALESCE(v_sub_entry->>'approval_reference', '')), '');
            v_sub_reason    := NULLIF(pg_catalog.btrim(COALESCE(v_sub_entry->>'substitution_reason', '')), '');

            IF v_target_med_id IS NULL OR v_target_med_id = v_item.medicine_id THEN
                RAISE EXCEPTION 'A valid distinct alternative medicine ID is required for substitution.' USING ERRCODE = '22023';
            END IF;

            IF v_approval_ref IS NULL THEN
                RAISE EXCEPTION 'Prescriber approval reference is required before substituting a medicine.' USING ERRCODE = '22023';
            END IF;

            IF v_sub_reason IS NULL OR pg_catalog.char_length(v_sub_reason) < 5 THEN
                RAISE EXCEPTION 'Substitution reason (at least 5 characters) is required.' USING ERRCODE = '22023';
            END IF;

            -- Verify auditable prescriber/admin approval record exists and is APPROVED
            IF NOT EXISTS (
                SELECT 1
                FROM public.prescription_substitution_approvals psa
                WHERE psa.prescription_id = p_prescription_id
                  AND psa.prescription_item_id = v_item.id
                  AND psa.original_medicine_id = v_item.medicine_id
                  AND psa.approved_alternative_medicine_id = v_target_med_id
                  AND psa.approval_reference = v_approval_ref
                  AND psa.status = 'APPROVED'
            ) THEN
                RAISE EXCEPTION 'No active prescriber approval found matching approval reference "%" for this substitution.', v_approval_ref
                    USING ERRCODE = '22023';
            END IF;

            -- Re-verify deterministic formulation equivalence at dispense time
            SELECT * INTO v_orig_form FROM public.medicine_formulations mf WHERE mf.medicine_id = v_item.medicine_id AND mf.is_verified = TRUE;
            SELECT * INTO v_alt_form FROM public.medicine_formulations mf WHERE mf.medicine_id = v_target_med_id AND mf.is_verified = TRUE;

            IF v_orig_form.medicine_id IS NULL OR v_alt_form.medicine_id IS NULL
               OR v_orig_form.active_ingredients IS DISTINCT FROM v_alt_form.active_ingredients
               OR pg_catalog.lower(pg_catalog.regexp_replace(v_orig_form.strength, '\s+', '', 'g')) IS DISTINCT FROM pg_catalog.lower(pg_catalog.regexp_replace(v_alt_form.strength, '\s+', '', 'g'))
               OR v_orig_form.dosage_form IS DISTINCT FROM v_alt_form.dosage_form
               OR v_orig_form.administration_route IS DISTINCT FROM v_alt_form.administration_route
               OR v_orig_form.release_mechanism IS DISTINCT FROM v_alt_form.release_mechanism
               OR v_orig_form.dispensing_unit IS DISTINCT FROM v_alt_form.dispensing_unit
            THEN
                RAISE EXCEPTION 'Substitution rejected: alternative medicine is not deterministically formulation-equivalent.'
                    USING ERRCODE = '22023';
            END IF;

            v_is_sub := TRUE;
        END IF;

        -- Lock target medicine FOR SHARE and verify active
        SELECT * INTO v_target_med FROM public.medicines m WHERE m.id = v_target_med_id FOR SHARE;
        IF NOT FOUND OR v_target_med.is_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Cannot dispense inactive or missing medicine (%).', COALESCE(v_target_med.name, v_target_med_id::text)
                USING ERRCODE = '22023';
        END IF;

        -- Allocate across eligible non-expired batches in strict FEFO order
        v_remaining := v_item.quantity;

        FOR v_batch IN
            SELECT *
            FROM public.inventory_batches ib
            WHERE ib.medicine_id = v_target_med_id
              AND ib.quantity > 0
              AND ib.expiry_date >= v_today_ist
            ORDER BY ib.expiry_date ASC, ib.received_at ASC, ib.id ASC
            FOR UPDATE
        LOOP
            EXIT WHEN v_remaining <= 0;

            v_alloc_qty := LEAST(v_batch.quantity, v_remaining);
            v_line_total := pg_catalog.round((v_alloc_qty::numeric * v_batch.selling_price), 2);

            UPDATE public.inventory_batches
            SET quantity = quantity - v_alloc_qty,
                updated_at = v_now
            WHERE id = v_batch.id;

            INSERT INTO public.stock_transactions (
                medicine_id, batch_id, transaction_type, quantity,
                reference_id, reference_type, performed_by, notes
            )
            VALUES (
                v_target_med_id, v_batch.id, 'OUT'::public.stock_transaction_type, -v_alloc_qty,
                p_prescription_id, 'prescription', v_actor,
                CASE WHEN v_is_sub
                     THEN 'Dispensed approved generic alternative for Rx ' || p_prescription_id::text || ' (Ref: ' || v_approval_ref || ')'
                     ELSE 'Dispensed for Rx ' || p_prescription_id::text
                END
            )
            RETURNING id INTO v_txn_id;

            INSERT INTO public.prescription_dispensing_allocations (
                prescription_id, prescription_item_id, original_medicine_id,
                actual_dispensed_medicine_id, batch_id, stock_transaction_id,
                quantity, unit_selling_price, line_total,
                is_substituted, approval_reference, substitution_reason,
                dispensed_by, dispensed_at
            )
            VALUES (
                p_prescription_id, v_item.id, v_item.medicine_id,
                v_target_med_id, v_batch.id, v_txn_id,
                v_alloc_qty, v_batch.selling_price, v_line_total,
                v_is_sub, v_approval_ref, v_sub_reason,
                v_actor, v_now
            );

            v_txn_ids := pg_catalog.array_append(v_txn_ids, v_txn_id);
            v_estimated_tot := v_estimated_tot + v_line_total;
            v_billing_lines := v_billing_lines || pg_catalog.jsonb_build_array(
                pg_catalog.jsonb_build_object(
                    'source_line_reference', 'DISPENSE:' || p_prescription_id::text || ':' || v_item.id::text || ':' || v_batch.id::text,
                    'prescription_item_id', v_item.id,
                    'original_medicine_id', v_item.medicine_id,
                    'actual_dispensed_medicine_id', v_target_med_id,
                    'actual_dispensed_medicine_name', v_target_med.name,
                    'is_substituted', v_is_sub,
                    'batch_id', v_batch.id,
                    'batch_number', v_batch.batch_number,
                    'quantity', v_alloc_qty,
                    'unit_selling_price', v_batch.selling_price,
                    'line_total', v_line_total
                )
            );

            v_remaining := v_remaining - v_alloc_qty;
        END LOOP;

        -- All-or-nothing guarantee: rollback entire transaction if any item has insufficient usable stock
        IF v_remaining > 0 THEN
            RAISE EXCEPTION 'Insufficient usable non-expired stock for % (short by % units).', v_target_med.name, v_remaining
                USING ERRCODE = '22023';
        END IF;
    END LOOP;

    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Cannot dispense a prescription with no items.' USING ERRCODE = '22023';
    END IF;

    -- Step 3: Transition prescription PENDING -> DISPENSED (compatible with trg_prescriptions_protect_clinical_fields)
    UPDATE public.prescriptions
    SET status       = 'DISPENSED'::public.prescription_status,
        dispensed_at = v_now,
        dispensed_by = v_actor,
        updated_at   = v_now
    WHERE id = p_prescription_id;

    -- Step 4: Mark operational packing state as DISPENSED
    INSERT INTO public.prescription_packing_states (
        prescription_id, packing_status, packed_by, packing_started_at, packing_completed_at
    )
    VALUES (p_prescription_id, 'DISPENSED', v_actor, v_now, v_now)
    ON CONFLICT (prescription_id) DO UPDATE
    SET packing_status       = 'DISPENSED',
        packed_by            = COALESCE(public.prescription_packing_states.packed_by, v_actor),
        packing_completed_at = COALESCE(public.prescription_packing_states.packing_completed_at, v_now),
        updated_at           = v_now;

    -- Step 5: Deduplicated patient notification
    IF v_patient.user_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
        VALUES (
            v_patient.user_id,
            'Prescription Dispensed',
            'Your prescription has been dispensed by the hospital pharmacy.',
            'SUCCESS'::public.notification_type,
            p_prescription_id,
            'prescription',
            'rx_dispensed:' || p_prescription_id::text
        )
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'prescription_id', p_prescription_id,
        'dispensed_at', v_now,
        'dispensed_by', v_actor,
        'dispensed_by_name', COALESCE(v_actor_name, 'Pharmacist'),
        'transaction_ids', pg_catalog.to_jsonb(v_txn_ids),
        'billing_handoff', pg_catalog.jsonb_build_object(
            'source_reference', 'DISPENSE:' || p_prescription_id::text,
            'prescription_id', p_prescription_id,
            'patient_id', v_rx.patient_id,
            'patient_name', COALESCE(v_patient.full_name, 'Patient'),
            'patient_mrn', COALESCE(v_patient.mrn, ''),
            'dispensed_at', v_now,
            'dispensed_by', v_actor,
            'dispensed_by_name', COALESCE(v_actor_name, 'Pharmacist'),
            'items', v_billing_lines,
            'estimated_total', v_estimated_tot
        )
    );
END;
$$;

-- =============================================================================
-- 7. Secure Read & Notification RPCs for Dispensing UI Hydration
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_pharmacy_dispensing_metadata(
    p_prescription_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'packing_states', COALESCE((
            SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                    'prescription_id', ps.prescription_id,
                    'packing_status', ps.packing_status,
                    'packed_by_id', ps.packed_by,
                    'packed_by_name', pr.full_name,
                    'packing_started_at', ps.packing_started_at,
                    'packing_completed_at', ps.packing_completed_at,
                    'attendant_name', ps.attendant_name
                )
            )
            FROM public.prescription_packing_states ps
            LEFT JOIN public.profiles pr ON pr.id = ps.packed_by
            WHERE p_prescription_id IS NULL OR ps.prescription_id = p_prescription_id
        ), '[]'::jsonb),
        'approvals', COALESCE((
            SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                    'approval_reference', psa.approval_reference,
                    'prescriber_name', COALESCE(pr.full_name, 'Prescribing Doctor'),
                    'approved_for_prescription_id', psa.prescription_id,
                    'approved_for_item_id', psa.prescription_item_id,
                    'original_medicine_id', psa.original_medicine_id,
                    'approved_alternative_medicine_id', psa.approved_alternative_medicine_id,
                    'status', psa.status,
                    'authorized_at', psa.approved_at,
                    'notes', COALESCE(psa.notes, '')
                )
            )
            FROM public.prescription_substitution_approvals psa
            LEFT JOIN public.profiles pr ON pr.id = psa.approved_by
            WHERE psa.status = 'APPROVED'
              AND (p_prescription_id IS NULL OR psa.prescription_id = p_prescription_id)
        ), '[]'::jsonb),
        'allocations', COALESCE((
            SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                    'id', pda.id,
                    'prescription_id', pda.prescription_id,
                    'prescription_item_id', pda.prescription_item_id,
                    'original_medicine_id', pda.original_medicine_id,
                    'original_medicine_name', om.name,
                    'actual_dispensed_medicine_id', pda.actual_dispensed_medicine_id,
                    'actual_dispensed_medicine_name', am.name,
                    'batch_id', pda.batch_id,
                    'batch_number', ib.batch_number,
                    'quantity', pda.quantity,
                    'unit_selling_price', pda.unit_selling_price,
                    'line_total', pda.line_total,
                    'is_substituted', pda.is_substituted,
                    'approval_reference', pda.approval_reference,
                    'substitution_reason', pda.substitution_reason,
                    'dispensed_by', pda.dispensed_by,
                    'dispensed_by_name', COALESCE(pr.full_name, 'Pharmacist'),
                    'dispensed_at', pda.dispensed_at
                )
                ORDER BY pda.dispensed_at ASC, pda.id ASC
            )
            FROM public.prescription_dispensing_allocations pda
            JOIN public.medicines om ON om.id = pda.original_medicine_id
            JOIN public.medicines am ON am.id = pda.actual_dispensed_medicine_id
            JOIN public.inventory_batches ib ON ib.id = pda.batch_id
            LEFT JOIN public.profiles pr ON pr.id = pda.dispensed_by
            WHERE p_prescription_id IS NULL OR pda.prescription_id = p_prescription_id
        ), '[]'::jsonb),
        'formulations', COALESCE((
            SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(mf))
            FROM public.medicine_formulations mf
            WHERE mf.is_verified = TRUE
        ), '[]'::jsonb)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pharmacist_prescription_notifications(
    p_limit INTEGER DEFAULT 30
)
RETURNS TABLE (
    id              UUID,
    prescription_id UUID,
    dedupe_key      TEXT,
    title           TEXT,
    body            TEXT,
    type            public.notification_type,
    is_read         BOOLEAN,
    created_at      TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
    v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 30), 100));
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT n.id, n.reference_id, COALESCE(n.dedupe_key, 'rx:' || n.id::text),
           n.title, n.body, n.type, n.is_read, n.created_at
    FROM public.notifications n
    WHERE n.user_id = v_actor
      AND n.reference_type = 'prescription'
      AND n.reference_id IS NOT NULL
    ORDER BY n.created_at DESC, n.id DESC
    LIMIT v_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_pharmacist_prescription_notification(
    p_prescription_id UUID
)
RETURNS TABLE (
    id              UUID,
    prescription_id UUID,
    dedupe_key      TEXT,
    title           TEXT,
    body            TEXT,
    type            public.notification_type,
    is_read         BOOLEAN,
    created_at      TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
    v_actor      UUID := auth.uid();
    v_role       public.user_role;
    v_dedupe     TEXT;
    v_patient    TEXT;
    v_item_cnt   INTEGER;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    SELECT pt.full_name, (SELECT COUNT(*)::int FROM public.prescription_items pi WHERE pi.prescription_id = rx.id)
    INTO v_patient, v_item_cnt
    FROM public.prescriptions rx
    JOIN public.patients pt ON pt.id = rx.patient_id
    WHERE rx.id = p_prescription_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    v_dedupe := 'rx_inbox:' || p_prescription_id::text;

    INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
    VALUES (
        v_actor,
        'Incoming Prescription',
        COALESCE(v_patient, 'Patient') || ' — ' || COALESCE(v_item_cnt, 0)::text || ' medicine item(s) awaiting review.',
        'INFO'::public.notification_type,
        p_prescription_id,
        'prescription',
        v_dedupe
    )
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;

    RETURN QUERY
    SELECT n.id, n.reference_id, n.dedupe_key, n.title, n.body, n.type, n.is_read, n.created_at
    FROM public.notifications n
    WHERE n.user_id = v_actor AND n.dedupe_key = v_dedupe;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_pharmacist_notification_read(
    p_notification_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_notification_id IS NULL THEN
        UPDATE public.notifications
        SET is_read = TRUE
        WHERE user_id = v_actor
          AND reference_type = 'prescription'
          AND is_read = FALSE;
    ELSE
        UPDATE public.notifications
        SET is_read = TRUE
        WHERE id = p_notification_id
          AND user_id = v_actor
          AND reference_type = 'prescription';
    END IF;
END;
$$;

-- =============================================================================
-- 8. Explicit Function Privilege Grants (Least Privilege)
-- =============================================================================

REVOKE ALL ON FUNCTION public._normalize_active_ingredients(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_medicine_formulation(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_substitution_approval(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_eligible_medicine_alternatives(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_prescription_packing(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_prescription_packing(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispense_prescription_fefo(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacy_dispensing_metadata(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pharmacist_prescription_notifications(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_pharmacist_prescription_notification(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_pharmacist_notification_read(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.upsert_medicine_formulation(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_substitution_approval(UUID, UUID, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_eligible_medicine_alternatives(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_prescription_packing(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_prescription_packing(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dispense_prescription_fefo(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacy_dispensing_metadata(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pharmacist_prescription_notifications(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_pharmacist_prescription_notification(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_pharmacist_notification_read(UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
