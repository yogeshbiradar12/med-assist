-- =============================================================================
-- Migration 032: Secure Emergency Medicine Finder, Automatic Store Hopping & OTP Pickup
-- MED ASSIST — Phase 09B.4 (Do Not Auto-Apply to Shared Supabase)
-- Apply AFTER 031_secure_prescription_dispensing_and_alternatives.sql
--
-- Security, Concurrency & Separation Guarantees:
-- 1. Strictly separates NEARBY_STORE_PICKUP (external partner store) from
--    HOSPITAL_PROCUREMENT (hospital inventory batch receipt).
--    External pickup NEVER mutates public.inventory_batches.
-- 2. Partner store operators are scoped per store_id via partner_store_operators.
--    Store operators can NEVER read OTP hashes, secrets, or other stores' orders.
-- 3. At most ONE active PENDING_RESPONSE offer per request (DB partial unique
--    index) and each store is attempted at most once per request.
-- 4. Automatic timeout hopping via reconcile_expired_emf_offers() uses
--    FOR UPDATE SKIP LOCKED so concurrent workers/cron runs are safe & idempotent.
-- 5. Zero plaintext OTP storage or logging: emergency_pickup_otps stores ONLY
--    server-keyed HMAC-SHA256 hex digests, 15-minute expiry, 5-attempt lockout
--    (persisted on failed attempts), and single-use invalidation.
-- 6. Tracks externally fulfilled prescription item quantities in
--    prescription_external_fulfillments and upgrades dispense_prescription_fefo()
--    so hospital dispensing & billing never duplicate externally fulfilled units.
-- 7. Preserves migrations 001-031 untouched.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. Partner Medical Stores, Operators, Inventory, Offers, OTP & External Fulfillment
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.partner_medical_stores (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                 TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) BETWEEN 2 AND 200),
    address              TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(address)) BETWEEN 4 AND 300),
    phone                TEXT NOT NULL CHECK (phone ~ '^\+?[0-9\s\-]{7,20}$'),
    contact_person       TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(contact_person)) BETWEEN 2 AND 120),
    latitude             DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude            DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    is_open_now          BOOLEAN NOT NULL DEFAULT TRUE,
    operating_hours      TEXT NOT NULL DEFAULT '24x7',
    supported_categories TEXT[] NOT NULL DEFAULT ARRAY['MEDICINE']::TEXT[],
    is_demo_store        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_partner_medical_stores_updated_at ON public.partner_medical_stores;
CREATE TRIGGER trg_partner_medical_stores_updated_at
    BEFORE UPDATE ON public.partner_medical_stores
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.partner_store_operators (
    store_id    UUID NOT NULL REFERENCES public.partner_medical_stores(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    PRIMARY KEY (store_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.partner_store_inventory (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id           UUID NOT NULL REFERENCES public.partner_medical_stores(id) ON DELETE CASCADE,
    item_key           TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(item_key)) BETWEEN 2 AND 120),
    medicine_id        UUID REFERENCES public.medicines(id) ON DELETE RESTRICT,
    item_name          TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(item_name)) BETWEEN 2 AND 200),
    category           TEXT NOT NULL CHECK (category IN ('MEDICINE', 'MEDICAL_EQUIPMENT', 'MEDICAL_SUPPLIES')),
    unit               TEXT NOT NULL DEFAULT 'units',
    available_quantity INTEGER NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
    reserved_quantity  INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    unit_price         NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    UNIQUE (store_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_partner_store_inv_item ON public.partner_store_inventory (item_key, store_id);

DROP TRIGGER IF EXISTS trg_partner_store_inventory_updated_at ON public.partner_store_inventory;
CREATE TRIGGER trg_partner_store_inventory_updated_at
    BEFORE UPDATE ON public.partner_store_inventory
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Extend public.emergency_requests non-destructively for equipment + hopping + procurement separation
ALTER TABLE public.emergency_requests
    ALTER COLUMN medicine_id DROP NOT NULL;

ALTER TABLE public.emergency_requests
    ADD COLUMN IF NOT EXISTS fulfillment_mode                 TEXT NOT NULL DEFAULT 'HOSPITAL_PROCUREMENT',
    ADD COLUMN IF NOT EXISTS item_category                    TEXT NOT NULL DEFAULT 'MEDICINE',
    ADD COLUMN IF NOT EXISTS item_key                         TEXT,
    ADD COLUMN IF NOT EXISTS item_name                        TEXT,
    ADD COLUMN IF NOT EXISTS item_unit                        TEXT NOT NULL DEFAULT 'units',
    ADD COLUMN IF NOT EXISTS requires_prescription            BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS operational_status               TEXT,
    ADD COLUMN IF NOT EXISTS search_radius_km                 NUMERIC(6,2) NOT NULL DEFAULT 5.00,
    ADD COLUMN IF NOT EXISTS expanded_radius_used             BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS response_timeout_seconds         INTEGER NOT NULL DEFAULT 120,
    ADD COLUMN IF NOT EXISTS linked_prescription_id           UUID REFERENCES public.prescriptions(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS linked_prescription_item_id      UUID REFERENCES public.prescription_items(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS patient_id                       UUID REFERENCES public.patients(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS attendant_name                   TEXT,
    ADD COLUMN IF NOT EXISTS accepted_store_id                UUID REFERENCES public.partner_medical_stores(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS stock_reserved                   BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS prescription_verified_for_pickup BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS prescription_verified_at         TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS prescription_verified_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS collection_reference             TEXT,
    ADD COLUMN IF NOT EXISTS collected_at                     TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS collected_by_type                TEXT,
    ADD COLUMN IF NOT EXISTS collected_by_name                TEXT,
    ADD COLUMN IF NOT EXISTS selected_supplier_id             UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS procurement_reference            TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.emergency_requests'::regclass AND conname = 'chk_emf_fulfillment_mode') THEN
        ALTER TABLE public.emergency_requests ADD CONSTRAINT chk_emf_fulfillment_mode
            CHECK (fulfillment_mode IN ('NEARBY_STORE_PICKUP', 'HOSPITAL_PROCUREMENT'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.emergency_requests'::regclass AND conname = 'chk_emf_item_category') THEN
        ALTER TABLE public.emergency_requests ADD CONSTRAINT chk_emf_item_category
            CHECK (item_category IN ('MEDICINE', 'MEDICAL_EQUIPMENT', 'MEDICAL_SUPPLIES'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.emergency_requests'::regclass AND conname = 'chk_emf_operational_status') THEN
        ALTER TABLE public.emergency_requests ADD CONSTRAINT chk_emf_operational_status
            CHECK (operational_status IS NULL OR operational_status IN (
                'SEARCHING', 'AWAITING_STORE_RESPONSE', 'ACCEPTED', 'PACKING',
                'READY_FOR_PICKUP', 'COLLECTED', 'UNRESOLVED', 'CANCELLED'
            ));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.emergency_requests'::regclass AND conname = 'chk_emf_timeout_range') THEN
        ALTER TABLE public.emergency_requests ADD CONSTRAINT chk_emf_timeout_range
            CHECK (response_timeout_seconds BETWEEN 1 AND 3600);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.emergency_requests'::regclass AND conname = 'chk_emf_collector_type') THEN
        ALTER TABLE public.emergency_requests ADD CONSTRAINT chk_emf_collector_type
            CHECK (collected_by_type IS NULL OR collected_by_type IN ('PATIENT', 'AUTHORIZED_ATTENDANT'));
    END IF;
END;
$$;

-- Prevent duplicate active emergency requests for the same prescription item
CREATE UNIQUE INDEX IF NOT EXISTS uq_emf_active_prescription_item
    ON public.emergency_requests (linked_prescription_item_id)
    WHERE linked_prescription_item_id IS NOT NULL
      AND status IN ('PENDING'::public.emergency_request_status, 'ACCEPTED'::public.emergency_request_status, 'PARTIALLY_FULFILLED'::public.emergency_request_status)
      AND COALESCE(operational_status, 'SEARCHING') NOT IN ('COLLECTED', 'CANCELLED', 'UNRESOLVED');

-- Store hopping attempt timeline (at most 1 active offer per request; never re-offer same store)
CREATE TABLE IF NOT EXISTS public.emergency_store_offers (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id     UUID NOT NULL REFERENCES public.emergency_requests(id) ON DELETE CASCADE,
    store_id       UUID NOT NULL REFERENCES public.partner_medical_stores(id) ON DELETE RESTRICT,
    distance_km    NUMERIC(8,2) NOT NULL CHECK (distance_km >= 0),
    attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
    offered_at     TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    expires_at     TIMESTAMPTZ NOT NULL,
    responded_at   TIMESTAMPTZ,
    result         TEXT NOT NULL DEFAULT 'PENDING_RESPONSE'
                   CHECK (result IN ('PENDING_RESPONSE', 'ACCEPTED', 'REJECTED', 'INSUFFICIENT_STOCK', 'TIMED_OUT', 'CANCELLED')),
    reason         TEXT,
    UNIQUE (request_id, store_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_emf_one_active_offer_per_request
    ON public.emergency_store_offers (request_id)
    WHERE result = 'PENDING_RESPONSE';

CREATE INDEX IF NOT EXISTS idx_emf_offers_pending_expiry
    ON public.emergency_store_offers (expires_at)
    WHERE result = 'PENDING_RESPONSE';

-- Secure Pickup OTP ledger (NEVER stores plaintext OTP; HMAC-SHA256 digest only)
CREATE TABLE IF NOT EXISTS public.emergency_pickup_otps (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id           UUID NOT NULL REFERENCES public.emergency_requests(id) ON DELETE CASCADE,
    otp_hmac_sha256      TEXT NOT NULL CHECK (otp_hmac_sha256 ~ '^[0-9a-f]{64}$'),
    expires_at           TIMESTAMPTZ NOT NULL,
    attempts_used        INTEGER NOT NULL DEFAULT 0 CHECK (attempts_used >= 0),
    max_attempts         INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
    is_used              BOOLEAN NOT NULL DEFAULT FALSE,
    used_at              TIMESTAMPTZ,
    invalidated_at       TIMESTAMPTZ,
    issued_to_patient_id UUID REFERENCES public.patients(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_emf_one_active_otp_per_request
    ON public.emergency_pickup_otps (request_id)
    WHERE is_used = FALSE AND invalidated_at IS NULL;

-- Tracks externally picked-up prescription item quantities (prevents duplicate hospital dispensing/billing)
CREATE TABLE IF NOT EXISTS public.prescription_external_fulfillments (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id      UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE RESTRICT,
    prescription_item_id UUID NOT NULL REFERENCES public.prescription_items(id) ON DELETE RESTRICT,
    emergency_request_id UUID NOT NULL UNIQUE REFERENCES public.emergency_requests(id) ON DELETE RESTRICT,
    partner_store_id     UUID NOT NULL REFERENCES public.partner_medical_stores(id) ON DELETE RESTRICT,
    quantity_fulfilled   INTEGER NOT NULL CHECK (quantity_fulfilled > 0),
    collected_at         TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_ext_fulfill_rx_item ON public.prescription_external_fulfillments (prescription_item_id);

-- Enable RLS and revoke ALL direct client privileges on all new EMF tables
DO $$
DECLARE
    v_tbl TEXT;
    v_tbls TEXT[] := ARRAY[
        'partner_medical_stores',
        'partner_store_operators',
        'partner_store_inventory',
        'emergency_store_offers',
        'emergency_pickup_otps',
        'prescription_external_fulfillments'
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
-- 2. Internal Deterministic Haversine & Nearest-First Hopping Engine
-- =============================================================================

CREATE OR REPLACE FUNCTION public._haversine_km(
    p_lat1 DOUBLE PRECISION,
    p_lon1 DOUBLE PRECISION,
    p_lat2 DOUBLE PRECISION,
    p_lon2 DOUBLE PRECISION
)
RETURNS NUMERIC(8,2)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT pg_catalog.round(
        (
            6371.0 * 2.0 * pg_catalog.asin(
                pg_catalog.sqrt(
                    LEAST(1.0,
                        pg_catalog.power(pg_catalog.sin(pg_catalog.radians((p_lat2 - p_lat1) / 2.0)), 2) +
                        pg_catalog.cos(pg_catalog.radians(p_lat1)) *
                        pg_catalog.cos(pg_catalog.radians(p_lat2)) *
                        pg_catalog.power(pg_catalog.sin(pg_catalog.radians((p_lon2 - p_lon1) / 2.0)), 2)
                    )
                )
            )
        )::numeric,
        2
    );
$$;

CREATE OR REPLACE FUNCTION public._dispatch_next_emf_offer(
    p_request_id   UUID,
    p_actor_id     UUID,
    p_hospital_lat DOUBLE PRECISION DEFAULT 19.0760,
    p_hospital_lon DOUBLE PRECISION DEFAULT 72.8777
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_req          public.emergency_requests;
    v_cand         RECORD;
    v_attempt_no   INTEGER;
    v_now          TIMESTAMPTZ := pg_catalog.now();
    v_dispatched   BOOLEAN := FALSE;
BEGIN
    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'NOT_FOUND';
    END IF;

    IF v_req.fulfillment_mode <> 'NEARBY_STORE_PICKUP'
       OR COALESCE(v_req.operational_status, '') IN ('ACCEPTED', 'PACKING', 'READY_FOR_PICKUP', 'COLLECTED', 'CANCELLED')
    THEN
        RETURN COALESCE(v_req.operational_status, 'SKIPPED');
    END IF;

    SELECT COALESCE(MAX(attempt_number), 0) INTO v_attempt_no
    FROM public.emergency_store_offers eso
    WHERE eso.request_id = p_request_id;

    -- Iterate eligible stores nearest-first; auto-hop past stores with insufficient stock
    FOR v_cand IN
        SELECT
            s.id AS store_id,
            s.name AS store_name,
            public._haversine_km(p_hospital_lat, p_hospital_lon, s.latitude, s.longitude) AS dist_km,
            COALESCE(inv.available_quantity, 0) AS free_qty
        FROM public.partner_medical_stores s
        LEFT JOIN public.partner_store_inventory inv
          ON inv.store_id = s.id AND inv.item_key = v_req.item_key
        WHERE s.is_active = TRUE
          AND s.is_open_now = TRUE
          AND v_req.item_category = ANY(s.supported_categories)
          AND public._haversine_km(p_hospital_lat, p_hospital_lon, s.latitude, s.longitude) <= v_req.search_radius_km
          AND NOT EXISTS (
              SELECT 1 FROM public.emergency_store_offers prev
              WHERE prev.request_id = p_request_id AND prev.store_id = s.id
          )
        ORDER BY dist_km ASC, s.id ASC
    LOOP
        v_attempt_no := v_attempt_no + 1;

        IF v_cand.free_qty < v_req.quantity_needed THEN
            INSERT INTO public.emergency_store_offers (
                request_id, store_id, distance_km, attempt_number,
                offered_at, expires_at, responded_at, result, reason
            )
            VALUES (
                p_request_id, v_cand.store_id, v_cand.dist_km, v_attempt_no,
                v_now, v_now, v_now, 'INSUFFICIENT_STOCK',
                'Store had ' || v_cand.free_qty::text || ' free units (needed ' || v_req.quantity_needed::text || '); hopped to next nearest store.'
            );
            CONTINUE;
        END IF;

        INSERT INTO public.emergency_store_offers (
            request_id, store_id, distance_km, attempt_number,
            offered_at, expires_at, result
        )
        VALUES (
            p_request_id, v_cand.store_id, v_cand.dist_km, v_attempt_no,
            v_now, v_now + pg_catalog.make_interval(secs => v_req.response_timeout_seconds),
            'PENDING_RESPONSE'
        );

        UPDATE public.emergency_requests
        SET operational_status = 'AWAITING_STORE_RESPONSE',
            updated_at         = v_now
        WHERE id = p_request_id;

        INSERT INTO public.emergency_request_events (request_id, event_type, quantity, notes, performed_by)
        VALUES (
            p_request_id, 'CONTACTED', v_req.quantity_needed,
            'Dispatched offer #' || v_attempt_no::text || ' to ' || v_cand.store_name || ' (' || v_cand.dist_km::text || ' km)',
            COALESCE(p_actor_id, v_req.requested_by)
        );

        v_dispatched := TRUE;
        EXIT;
    END LOOP;

    IF NOT v_dispatched THEN
        UPDATE public.emergency_requests
        SET operational_status = 'UNRESOLVED',
            updated_at         = v_now
        WHERE id = p_request_id;

        INSERT INTO public.emergency_request_events (request_id, event_type, notes, performed_by)
        VALUES (
            p_request_id, 'REJECTED',
            'No eligible partner medical store with sufficient stock within ' || v_req.search_radius_km::text || ' km.',
            COALESCE(p_actor_id, v_req.requested_by)
        );

        RETURN 'UNRESOLVED';
    END IF;

    RETURN 'AWAITING_STORE_RESPONSE';
END;
$$;

-- =============================================================================
-- 3. Partner Store Directory, Operator Scoping & Inventory RPCs
-- =============================================================================

CREATE OR REPLACE FUNCTION public.upsert_partner_medical_store(
    p_name                 TEXT,
    p_address              TEXT,
    p_phone                TEXT,
    p_contact_person       TEXT,
    p_latitude             DOUBLE PRECISION,
    p_longitude            DOUBLE PRECISION,
    p_id                   UUID DEFAULT NULL,
    p_is_active            BOOLEAN DEFAULT TRUE,
    p_is_open_now          BOOLEAN DEFAULT TRUE,
    p_operating_hours      TEXT DEFAULT '24x7',
    p_supported_categories TEXT[] DEFAULT ARRAY['MEDICINE']::TEXT[],
    p_is_demo_store        BOOLEAN DEFAULT FALSE
)
RETURNS public.partner_medical_stores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor  UUID := auth.uid();
    v_role   public.user_role;
    v_result public.partner_medical_stores;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.partner_medical_stores (
            name, address, phone, contact_person, latitude, longitude,
            is_active, is_open_now, operating_hours, supported_categories, is_demo_store
        )
        VALUES (
            pg_catalog.btrim(p_name), pg_catalog.btrim(p_address), pg_catalog.btrim(p_phone),
            pg_catalog.btrim(p_contact_person), p_latitude, p_longitude,
            COALESCE(p_is_active, TRUE), COALESCE(p_is_open_now, TRUE),
            COALESCE(NULLIF(pg_catalog.btrim(p_operating_hours), ''), '24x7'),
            COALESCE(p_supported_categories, ARRAY['MEDICINE']::TEXT[]),
            COALESCE(p_is_demo_store, FALSE)
        )
        RETURNING * INTO v_result;
    ELSE
        UPDATE public.partner_medical_stores
        SET name                 = pg_catalog.btrim(p_name),
            address              = pg_catalog.btrim(p_address),
            phone                = pg_catalog.btrim(p_phone),
            contact_person       = pg_catalog.btrim(p_contact_person),
            latitude             = p_latitude,
            longitude            = p_longitude,
            is_active            = COALESCE(p_is_active, is_active),
            is_open_now          = COALESCE(p_is_open_now, is_open_now),
            operating_hours      = COALESCE(NULLIF(pg_catalog.btrim(p_operating_hours), ''), operating_hours),
            supported_categories = COALESCE(p_supported_categories, supported_categories),
            updated_at           = pg_catalog.now()
        WHERE id = p_id
        RETURNING * INTO v_result;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Partner medical store not found.' USING ERRCODE = 'P0002';
        END IF;
    END IF;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_partner_store_operator(
    p_store_id  UUID,
    p_user_id   UUID,
    p_is_active BOOLEAN DEFAULT TRUE
)
RETURNS public.partner_store_operators
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor  UUID := auth.uid();
    v_role   public.user_role;
    v_result public.partner_store_operators;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role <> 'ADMIN'::public.user_role THEN
        RAISE EXCEPTION 'Permission denied: ADMIN role required to assign partner store operators.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.partner_store_operators (store_id, user_id, is_active, assigned_by)
    VALUES (p_store_id, p_user_id, COALESCE(p_is_active, TRUE), v_actor)
    ON CONFLICT (store_id, user_id) DO UPDATE
    SET is_active   = EXCLUDED.is_active,
        assigned_by = v_actor
    RETURNING * INTO v_result;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_partner_store_inventory(
    p_store_id           UUID,
    p_item_key           TEXT,
    p_item_name          TEXT,
    p_category           TEXT,
    p_unit               TEXT,
    p_available_quantity INTEGER,
    p_unit_price         NUMERIC(12,2),
    p_medicine_id        UUID DEFAULT NULL
)
RETURNS public.partner_store_inventory
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_is_operator BOOLEAN;
    v_result      public.partner_store_inventory;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = p_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_operator;

    IF v_role IS NULL OR (v_role <> 'ADMIN'::public.user_role AND NOT v_is_operator) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or assigned store operator required.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.partner_store_inventory (
        store_id, item_key, medicine_id, item_name, category, unit, available_quantity, unit_price
    )
    VALUES (
        p_store_id, pg_catalog.btrim(p_item_key), p_medicine_id, pg_catalog.btrim(p_item_name),
        pg_catalog.upper(pg_catalog.btrim(p_category)), pg_catalog.btrim(p_unit),
        p_available_quantity, p_unit_price
    )
    ON CONFLICT (store_id, item_key) DO UPDATE
    SET item_name          = EXCLUDED.item_name,
        unit               = EXCLUDED.unit,
        available_quantity = EXCLUDED.available_quantity,
        unit_price         = EXCLUDED.unit_price,
        updated_at         = pg_catalog.now()
    RETURNING * INTO v_result;

    RETURN v_result;
END;
$$;

-- =============================================================================
-- 4. Nearby Store Pickup Request, Hopping Worker, Response, Packing & Secure OTP RPCs
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_nearby_pickup_request(
    p_item_category               TEXT,
    p_item_key                    TEXT,
    p_item_name                   TEXT,
    p_item_unit                   TEXT,
    p_quantity_needed             INTEGER,
    p_priority                    public.emergency_priority DEFAULT 'HIGH',
    p_reason                      TEXT DEFAULT 'Emergency shortage escalation',
    p_search_radius_km            NUMERIC(6,2) DEFAULT 5.00,
    p_response_timeout_seconds    INTEGER DEFAULT 120,
    p_linked_prescription_id      UUID DEFAULT NULL,
    p_linked_prescription_item_id UUID DEFAULT NULL,
    p_patient_id                  UUID DEFAULT NULL,
    p_attendant_name              TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_role       public.user_role;
    v_cat        TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_item_category, 'MEDICINE')));
    v_key        TEXT := pg_catalog.btrim(COALESCE(p_item_key, ''));
    v_med_id     UUID := NULL;
    v_req_rx     BOOLEAN := FALSE;
    v_item_name  TEXT := pg_catalog.btrim(COALESCE(p_item_name, ''));
    v_item_unit  TEXT := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_item_unit, '')), ''), 'units');
    v_patient_id UUID := p_patient_id;
    v_req_id     UUID;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    IF p_quantity_needed IS NULL OR p_quantity_needed <= 0 OR p_quantity_needed > 10000 THEN
        RAISE EXCEPTION 'Required quantity must be between 1 and 10000.' USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(pg_catalog.btrim(COALESCE(p_reason, ''))) < 10 THEN
        RAISE EXCEPTION 'Reason must be at least 10 characters.' USING ERRCODE = '22023';
    END IF;

    IF v_cat = 'MEDICINE' THEN
        v_med_id := v_key::uuid;
        SELECT m.name, m.unit, m.requires_prescription
        INTO v_item_name, v_item_unit, v_req_rx
        FROM public.medicines m
        WHERE m.id = v_med_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Medicine not found.' USING ERRCODE = 'P0002';
        END IF;
    ELSE
        v_req_rx := FALSE;
        IF pg_catalog.char_length(v_item_name) < 2 THEN
            RAISE EXCEPTION 'Equipment/supply item name is required.' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF p_linked_prescription_id IS NOT NULL THEN
        SELECT rx.patient_id INTO v_patient_id FROM public.prescriptions rx WHERE rx.id = p_linked_prescription_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Linked prescription not found.' USING ERRCODE = 'P0002';
        END IF;
    END IF;

    BEGIN
        INSERT INTO public.emergency_requests (
            requested_by, medicine_id, quantity_needed, priority, status, reason,
            fulfillment_mode, item_category, item_key, item_name, item_unit,
            requires_prescription, operational_status, search_radius_km,
            response_timeout_seconds, linked_prescription_id, linked_prescription_item_id,
            patient_id, attendant_name, collection_reference
        )
        VALUES (
            v_actor, v_med_id, p_quantity_needed, COALESCE(p_priority, 'HIGH'::public.emergency_priority),
            'PENDING'::public.emergency_request_status, pg_catalog.btrim(p_reason),
            'NEARBY_STORE_PICKUP', v_cat, v_key, v_item_name, v_item_unit,
            v_req_rx, 'SEARCHING', COALESCE(p_search_radius_km, 5.00),
            COALESCE(p_response_timeout_seconds, 120), p_linked_prescription_id,
            p_linked_prescription_item_id, v_patient_id,
            NULLIF(pg_catalog.btrim(COALESCE(p_attendant_name, '')), ''),
            'PKP-' || pg_catalog.upper(pg_catalog.substr(gen_random_uuid()::text, 1, 8))
        )
        RETURNING id INTO v_req_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'An active emergency pickup request already exists for this prescription item.'
            USING ERRCODE = '23505';
    END;

    PERFORM public._dispatch_next_emf_offer(v_req_id, v_actor);
    RETURN v_req_id;
END;
$$;

-- Safe, concurrent, idempotent automatic timeout hopping worker
CREATE OR REPLACE FUNCTION public.reconcile_expired_emf_offers(
    p_request_id UUID DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_offer   RECORD;
    v_hopped  INTEGER := 0;
    v_now     TIMESTAMPTZ := pg_catalog.now();
BEGIN
    FOR v_offer IN
        SELECT eso.id, eso.request_id, eso.store_id, er.requested_by
        FROM public.emergency_store_offers eso
        JOIN public.emergency_requests er ON er.id = eso.request_id
        WHERE eso.result = 'PENDING_RESPONSE'
          AND eso.expires_at <= v_now
          AND (p_request_id IS NULL OR eso.request_id = p_request_id)
        ORDER BY eso.expires_at ASC
        FOR UPDATE OF eso SKIP LOCKED
    LOOP
        UPDATE public.emergency_store_offers
        SET result       = 'TIMED_OUT',
            responded_at = v_now,
            reason       = 'Store did not respond before offer deadline; automatically hopped.'
        WHERE id = v_offer.id;

        PERFORM public._dispatch_next_emf_offer(v_offer.request_id, v_offer.requested_by);
        v_hopped := v_hopped + 1;
    END LOOP;

    RETURN v_hopped;
END;
$$;

-- Store-scoped operator response (ACCEPT reserves stock atomically; REJECT/INSUFFICIENT auto-hops)
CREATE OR REPLACE FUNCTION public.respond_to_emf_store_offer(
    p_request_id UUID,
    p_store_id   UUID,
    p_decision   TEXT,
    p_notes      TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_is_operator BOOLEAN;
    v_decision    TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_decision, '')));
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_req         public.emergency_requests;
    v_offer       public.emergency_store_offers;
    v_inv         public.partner_store_inventory;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = p_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_operator;

    IF v_role IS NULL OR (v_role <> 'ADMIN'::public.user_role AND NOT v_is_operator) THEN
        RAISE EXCEPTION 'Permission denied: assigned store operator for this store or ADMIN required.' USING ERRCODE = '42501';
    END IF;

    IF v_decision NOT IN ('ACCEPT', 'REJECT', 'INSUFFICIENT_STOCK') THEN
        RAISE EXCEPTION 'Invalid decision. Must be ACCEPT, REJECT, or INSUFFICIENT_STOCK.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Emergency request not found.' USING ERRCODE = 'P0002';
    END IF;

    SELECT * INTO v_offer
    FROM public.emergency_store_offers eso
    WHERE eso.request_id = p_request_id
      AND eso.store_id = p_store_id
      AND eso.result = 'PENDING_RESPONSE'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No active pending offer exists for this store and request.' USING ERRCODE = '22023';
    END IF;

    IF v_offer.expires_at <= v_now THEN
        UPDATE public.emergency_store_offers
        SET result = 'TIMED_OUT', responded_at = v_now, reason = 'Offer expired before response.'
        WHERE id = v_offer.id;
        PERFORM public._dispatch_next_emf_offer(p_request_id, v_actor);
        RAISE EXCEPTION 'Offer already timed out and was reassigned to the next nearest store.' USING ERRCODE = '22023';
    END IF;

    IF v_decision = 'ACCEPT' THEN
        -- Lock partner store inventory row FOR UPDATE to prevent concurrent double-reservation
        SELECT * INTO v_inv
        FROM public.partner_store_inventory inv
        WHERE inv.store_id = p_store_id AND inv.item_key = v_req.item_key
        FOR UPDATE;

        IF NOT FOUND OR v_inv.available_quantity < v_req.quantity_needed THEN
            UPDATE public.emergency_store_offers
            SET result = 'INSUFFICIENT_STOCK', responded_at = v_now,
                reason = 'Concurrent reservation left insufficient free stock; automatically hopped.'
            WHERE id = v_offer.id;
            PERFORM public._dispatch_next_emf_offer(p_request_id, v_actor);
            RAISE EXCEPTION 'Insufficient free stock at this store; request hopped to next nearest store.' USING ERRCODE = '22023';
        END IF;

        UPDATE public.partner_store_inventory
        SET available_quantity = available_quantity - v_req.quantity_needed,
            reserved_quantity  = reserved_quantity + v_req.quantity_needed,
            updated_at         = v_now
        WHERE id = v_inv.id;

        UPDATE public.emergency_store_offers
        SET result = 'ACCEPTED', responded_at = v_now, reason = NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '')
        WHERE id = v_offer.id;

        UPDATE public.emergency_requests
        SET status             = 'ACCEPTED'::public.emergency_request_status,
            operational_status = 'ACCEPTED',
            accepted_store_id  = p_store_id,
            stock_reserved     = TRUE,
            updated_at         = v_now
        WHERE id = p_request_id;

        INSERT INTO public.emergency_request_events (request_id, event_type, quantity, notes, performed_by)
        VALUES (p_request_id, 'QUOTED', v_req.quantity_needed, COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), ''), 'Partner store accepted and reserved stock.'), v_actor);

        RETURN 'ACCEPTED';
    ELSE
        UPDATE public.emergency_store_offers
        SET result = CASE WHEN v_decision = 'REJECT' THEN 'REJECTED' ELSE v_decision END,
            responded_at = v_now,
            reason = NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '')
        WHERE id = v_offer.id;

        RETURN public._dispatch_next_emf_offer(p_request_id, v_actor);
    END IF;
END;
$$;

-- Store packing, prescription verification, and Ready-for-Pickup (stores server-computed OTP HMAC only)
CREATE OR REPLACE FUNCTION public.update_emf_store_packing(
    p_request_id      UUID,
    p_store_id        UUID,
    p_action          TEXT,
    p_otp_hmac_sha256 TEXT DEFAULT NULL,
    p_notes           TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_is_operator BOOLEAN;
    v_action      TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_action, '')));
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_req         public.emergency_requests;
    v_patient_uid UUID;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = p_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_operator;

    IF v_role IS NULL OR (v_role <> 'ADMIN'::public.user_role AND NOT v_is_operator) THEN
        RAISE EXCEPTION 'Permission denied: assigned store operator or ADMIN required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR v_req.accepted_store_id IS DISTINCT FROM p_store_id THEN
        RAISE EXCEPTION 'Accepted emergency order not found for this store.' USING ERRCODE = 'P0002';
    END IF;

    IF v_action = 'START_PACKING' THEN
        IF v_req.operational_status <> 'ACCEPTED' THEN
            RAISE EXCEPTION 'Order must be ACCEPTED before starting packing.' USING ERRCODE = '22023';
        END IF;
        UPDATE public.emergency_requests SET operational_status = 'PACKING', updated_at = v_now WHERE id = p_request_id;
        RETURN 'PACKING';

    ELSIF v_action = 'RECORD_PRESCRIPTION_VERIFICATION' THEN
        IF v_req.operational_status NOT IN ('ACCEPTED', 'PACKING', 'READY_FOR_PICKUP') THEN
            RAISE EXCEPTION 'Cannot record prescription verification in status %.', v_req.operational_status USING ERRCODE = '22023';
        END IF;
        UPDATE public.emergency_requests
        SET prescription_verified_for_pickup = TRUE,
            prescription_verified_at         = v_now,
            prescription_verified_by         = v_actor,
            updated_at                       = v_now
        WHERE id = p_request_id;
        RETURN 'PRESCRIPTION_VERIFIED';

    ELSIF v_action = 'MARK_READY_FOR_PICKUP' THEN
        IF v_req.operational_status NOT IN ('ACCEPTED', 'PACKING') THEN
            RAISE EXCEPTION 'Order must be ACCEPTED or PACKING before marking Ready for Pickup.' USING ERRCODE = '22023';
        END IF;
        IF v_req.requires_prescription AND v_req.prescription_verified_for_pickup IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Prescription verification must be recorded before marking a prescription-only medicine Ready for Pickup.'
                USING ERRCODE = '22023';
        END IF;
        IF p_otp_hmac_sha256 IS NULL OR p_otp_hmac_sha256 !~ '^[0-9a-f]{64}$' THEN
            RAISE EXCEPTION 'Valid server-generated HMAC-SHA256 OTP digest is required.' USING ERRCODE = '22023';
        END IF;

        -- Invalidate any prior active OTP and persist new 15-minute OTP digest (NO plaintext!)
        UPDATE public.emergency_pickup_otps
        SET invalidated_at = v_now
        WHERE request_id = p_request_id AND is_used = FALSE AND invalidated_at IS NULL;

        INSERT INTO public.emergency_pickup_otps (
            request_id, otp_hmac_sha256, expires_at, attempts_used, max_attempts, issued_to_patient_id
        )
        VALUES (
            p_request_id, p_otp_hmac_sha256, v_now + INTERVAL '15 minutes', 0, 5, v_req.patient_id
        );

        UPDATE public.emergency_requests
        SET operational_status = 'READY_FOR_PICKUP',
            updated_at         = v_now
        WHERE id = p_request_id;

        IF v_req.patient_id IS NOT NULL THEN
            SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_req.patient_id;
            IF v_patient_uid IS NOT NULL THEN
                INSERT INTO public.notifications (user_id, title, body, type, reference_id, reference_type, dedupe_key)
                VALUES (
                    v_patient_uid,
                    'Emergency Medicine Ready for Pickup',
                    'Your emergency pickup order (' || COALESCE(v_req.collection_reference, '') || ') is ready at the partner medical store. Open your portal to view your 6-digit pickup OTP.',
                    'SUCCESS'::public.notification_type,
                    p_request_id,
                    'emergency_request',
                    'emf_ready:' || p_request_id::text
                )
                ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
            END IF;
        END IF;

        RETURN 'READY_FOR_PICKUP';
    ELSE
        RAISE EXCEPTION 'Unsupported packing action: %.', v_action USING ERRCODE = '22023';
    END IF;
END;
$$;

-- Authorized OTP reissue & prior invalidation (never logs plaintext OTP)
CREATE OR REPLACE FUNCTION public.reissue_emf_pickup_otp(
    p_request_id          UUID,
    p_new_otp_hmac_sha256 TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_req         public.emergency_requests;
    v_patient_uid UUID;
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_exp         TIMESTAMPTZ := v_now + INTERVAL '15 minutes';
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Emergency request not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_req.patient_id IS NOT NULL THEN
        SELECT pt.user_id INTO v_patient_uid FROM public.patients pt WHERE pt.id = v_req.patient_id;
    END IF;

    IF v_role IS NULL OR (
        v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role)
        AND v_actor IS DISTINCT FROM v_patient_uid
    ) THEN
        RAISE EXCEPTION 'Permission denied: only ADMIN, PHARMACIST, or the linked patient can reissue a pickup OTP.'
            USING ERRCODE = '42501';
    END IF;

    IF v_req.operational_status <> 'READY_FOR_PICKUP' THEN
        RAISE EXCEPTION 'OTP can only be reissued while order is READY_FOR_PICKUP.' USING ERRCODE = '22023';
    END IF;

    IF p_new_otp_hmac_sha256 IS NULL OR p_new_otp_hmac_sha256 !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Valid HMAC-SHA256 OTP digest is required.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.emergency_pickup_otps
    SET invalidated_at = v_now
    WHERE request_id = p_request_id AND is_used = FALSE AND invalidated_at IS NULL;

    INSERT INTO public.emergency_pickup_otps (
        request_id, otp_hmac_sha256, expires_at, attempts_used, max_attempts, issued_to_patient_id
    )
    VALUES (p_request_id, p_new_otp_hmac_sha256, v_exp, 0, 5, v_req.patient_id);

    RETURN v_exp;
END;
$$;

-- Atomic OTP verification & external pickup completion (NEVER touches hospital inventory!)
-- Returns JSONB { verified: boolean, reason: text, attempts_remaining: int, is_locked: bool }
-- so failed OTP attempt increments COMMIT cleanly instead of rolling back!
CREATE OR REPLACE FUNCTION public.complete_emf_otp_collection(
    p_request_id                UUID,
    p_store_id                  UUID,
    p_submitted_otp_hmac_sha256 TEXT,
    p_collector_type            TEXT,
    p_collector_name            TEXT,
    p_notes                     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_is_operator BOOLEAN;
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_req         public.emergency_requests;
    v_otp         public.emergency_pickup_otps;
    v_inv         public.partner_store_inventory;
    v_col_type    TEXT := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_collector_type, '')));
    v_col_name    TEXT := pg_catalog.btrim(COALESCE(p_collector_name, ''));
    v_new_att     INTEGER;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    SELECT EXISTS (
        SELECT 1 FROM public.partner_store_operators op
        WHERE op.store_id = p_store_id AND op.user_id = v_actor AND op.is_active = TRUE
    ) INTO v_is_operator;

    IF v_role IS NULL OR (v_role <> 'ADMIN'::public.user_role AND NOT v_is_operator) THEN
        RAISE EXCEPTION 'Permission denied: assigned store operator or ADMIN required.' USING ERRCODE = '42501';
    END IF;

    IF v_col_type NOT IN ('PATIENT', 'AUTHORIZED_ATTENDANT') THEN
        RAISE EXCEPTION 'Collector type must be PATIENT or AUTHORIZED_ATTENDANT.' USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(v_col_name) < 2 OR pg_catalog.char_length(v_col_name) > 120 THEN
        RAISE EXCEPTION 'Collector name must be between 2 and 120 characters.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR v_req.accepted_store_id IS DISTINCT FROM p_store_id THEN
        RAISE EXCEPTION 'Accepted emergency order not found for this store.' USING ERRCODE = 'P0002';
    END IF;

    IF v_req.operational_status = 'COLLECTED' THEN
        RAISE EXCEPTION 'Order has already been collected.' USING ERRCODE = '23505';
    END IF;

    IF v_req.operational_status <> 'READY_FOR_PICKUP' THEN
        RAISE EXCEPTION 'Order must be READY_FOR_PICKUP before collection.' USING ERRCODE = '22023';
    END IF;

    IF v_req.requires_prescription AND v_req.prescription_verified_for_pickup IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Prescription verification is required before external dispensing of prescription-only medicines.'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_otp
    FROM public.emergency_pickup_otps o
    WHERE o.request_id = p_request_id
      AND o.invalidated_at IS NULL
    ORDER BY o.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_NOT_FOUND', 'attempts_remaining', 0, 'is_locked', TRUE);
    END IF;

    IF v_otp.is_used THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_ALREADY_USED', 'attempts_remaining', 0, 'is_locked', TRUE);
    END IF;

    IF v_otp.attempts_used >= v_otp.max_attempts THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_LOCKED', 'attempts_remaining', 0, 'is_locked', TRUE);
    END IF;

    IF v_otp.expires_at <= v_now THEN
        RETURN pg_catalog.jsonb_build_object('verified', FALSE, 'reason', 'OTP_EXPIRED', 'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used), 'is_locked', FALSE);
    END IF;

    -- Constant-length hex digest comparison; increment & COMMIT attempt count on mismatch
    IF p_submitted_otp_hmac_sha256 IS DISTINCT FROM v_otp.otp_hmac_sha256 THEN
        v_new_att := v_otp.attempts_used + 1;
        UPDATE public.emergency_pickup_otps
        SET attempts_used = v_new_att
        WHERE id = v_otp.id;

        RETURN pg_catalog.jsonb_build_object(
            'verified', FALSE,
            'reason', CASE WHEN v_new_att >= v_otp.max_attempts THEN 'OTP_LOCKED' ELSE 'INVALID_OTP' END,
            'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_new_att),
            'is_locked', (v_new_att >= v_otp.max_attempts)
        );
    END IF;

    -- Valid OTP: mark single-use, deduct ONLY external partner-store reserved stock (NEVER hospital inventory!)
    UPDATE public.emergency_pickup_otps
    SET is_used = TRUE, used_at = v_now
    WHERE id = v_otp.id;

    SELECT * INTO v_inv
    FROM public.partner_store_inventory inv
    WHERE inv.store_id = p_store_id AND inv.item_key = v_req.item_key
    FOR UPDATE;

    IF FOUND AND v_inv.reserved_quantity >= v_req.quantity_needed THEN
        UPDATE public.partner_store_inventory
        SET reserved_quantity = reserved_quantity - v_req.quantity_needed,
            updated_at        = v_now
        WHERE id = v_inv.id;
    END IF;

    UPDATE public.emergency_requests
    SET status             = 'FULFILLED'::public.emergency_request_status,
        quantity_fulfilled = quantity_needed,
        operational_status = 'COLLECTED',
        stock_reserved     = FALSE,
        collected_at       = v_now,
        collected_by_type  = v_col_type,
        collected_by_name  = v_col_name,
        updated_at         = v_now
    WHERE id = p_request_id;

    -- Record external fulfillment against linked prescription item (prevents duplicate hospital dispensing/billing!)
    IF v_req.linked_prescription_id IS NOT NULL AND v_req.linked_prescription_item_id IS NOT NULL THEN
        INSERT INTO public.prescription_external_fulfillments (
            prescription_id, prescription_item_id, emergency_request_id,
            partner_store_id, quantity_fulfilled, collected_at
        )
        VALUES (
            v_req.linked_prescription_id, v_req.linked_prescription_item_id,
            p_request_id, p_store_id, v_req.quantity_needed, v_now
        )
        ON CONFLICT (emergency_request_id) DO NOTHING;
    END IF;

    INSERT INTO public.emergency_request_events (request_id, event_type, quantity, notes, performed_by)
    VALUES (
        p_request_id, 'RECEIVED', v_req.quantity_needed,
        'Collected externally by ' || v_col_type || ' (' || v_col_name || '). OTP verified.',
        v_actor
    );

    RETURN pg_catalog.jsonb_build_object(
        'verified', TRUE,
        'reason', 'COLLECTED',
        'collected_at', v_now,
        'attempts_remaining', GREATEST(0, v_otp.max_attempts - v_otp.attempts_used),
        'is_locked', FALSE
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.expand_emf_search_radius(
    p_request_id    UUID,
    p_new_radius_km NUMERIC(6,2) DEFAULT 10.00
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID := auth.uid();
    v_role  public.user_role;
    v_req   public.emergency_requests;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR v_req.fulfillment_mode <> 'NEARBY_STORE_PICKUP' THEN
        RAISE EXCEPTION 'Nearby pickup request not found.' USING ERRCODE = 'P0002';
    END IF;

    IF p_new_radius_km <= v_req.search_radius_km OR p_new_radius_km > 50.00 THEN
        RAISE EXCEPTION 'New search radius must exceed current radius and be at most 50 km.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.emergency_requests
    SET search_radius_km     = p_new_radius_km,
        expanded_radius_used = TRUE,
        operational_status   = 'SEARCHING',
        updated_at           = pg_catalog.now()
    WHERE id = p_request_id;

    RETURN public._dispatch_next_emf_offer(p_request_id, v_actor);
END;
$$;

-- =============================================================================
-- 5. Separate Hospital Procurement RPCs (Atomic Hospital Inventory Receipt)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_hospital_procurement_request(
    p_medicine_id                 UUID,
    p_quantity_needed             INTEGER,
    p_priority                    public.emergency_priority DEFAULT 'HIGH',
    p_reason                      TEXT DEFAULT 'Hospital emergency stock procurement',
    p_needed_by                   TIMESTAMPTZ DEFAULT NULL,
    p_linked_prescription_id      UUID DEFAULT NULL,
    p_linked_prescription_item_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor  UUID := auth.uid();
    v_role   public.user_role;
    v_med    public.medicines;
    v_req_id UUID;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_med FROM public.medicines m WHERE m.id = p_medicine_id;
    IF NOT FOUND OR v_med.is_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Active medicine not found.' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.emergency_requests (
        requested_by, medicine_id, quantity_needed, priority, status, reason, needed_by,
        fulfillment_mode, item_category, item_key, item_name, item_unit,
        requires_prescription, linked_prescription_id, linked_prescription_item_id,
        procurement_reference
    )
    VALUES (
        v_actor, p_medicine_id, p_quantity_needed, COALESCE(p_priority, 'HIGH'::public.emergency_priority),
        'PENDING'::public.emergency_request_status, pg_catalog.btrim(p_reason), p_needed_by,
        'HOSPITAL_PROCUREMENT', 'MEDICINE', p_medicine_id::text, v_med.name, v_med.unit,
        v_med.requires_prescription, p_linked_prescription_id, p_linked_prescription_item_id,
        'PROC-' || pg_catalog.upper(pg_catalog.substr(gen_random_uuid()::text, 1, 8))
    )
    RETURNING id INTO v_req_id;

    INSERT INTO public.emergency_request_events (request_id, event_type, quantity, notes, performed_by)
    VALUES (v_req_id, 'CONTACTED', p_quantity_needed, 'Hospital emergency procurement request opened.', v_actor);

    RETURN v_req_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_emf_hospital_procurement(
    p_request_id       UUID,
    p_supplier_id      UUID,
    p_batch_number     TEXT,
    p_quantity         INTEGER,
    p_unit_cost        NUMERIC(12,2),
    p_selling_price    NUMERIC(12,2),
    p_expiry_date      DATE,
    p_manufacture_date DATE DEFAULT NULL,
    p_notes            TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor       UUID := auth.uid();
    v_role        public.user_role;
    v_today_ist   DATE := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_now         TIMESTAMPTZ := pg_catalog.now();
    v_req         public.emergency_requests;
    v_remaining   INTEGER;
    v_batch_id    UUID;
    v_txn_id      UUID;
    v_new_fulfill INTEGER;
    v_new_status  public.emergency_request_status;
BEGIN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_actor AND p.is_active = TRUE;
    IF v_role IS NULL OR v_role NOT IN ('ADMIN'::public.user_role, 'PHARMACIST'::public.user_role) THEN
        RAISE EXCEPTION 'Permission denied: ADMIN or PHARMACIST role required.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_req FROM public.emergency_requests er WHERE er.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR v_req.fulfillment_mode <> 'HOSPITAL_PROCUREMENT' THEN
        RAISE EXCEPTION 'Hospital procurement request not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_req.status IN ('FULFILLED'::public.emergency_request_status, 'CANCELLED'::public.emergency_request_status) THEN
        RAISE EXCEPTION 'Procurement request is already finalized (%).', v_req.status USING ERRCODE = '23505';
    END IF;

    v_remaining := v_req.quantity_needed - v_req.quantity_fulfilled;
    IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > v_remaining THEN
        RAISE EXCEPTION 'Received quantity (%) must be between 1 and remaining needed (%).', p_quantity, v_remaining
            USING ERRCODE = '22023';
    END IF;

    IF p_expiry_date IS NULL OR p_expiry_date < v_today_ist THEN
        RAISE EXCEPTION 'Cannot procure expired stock.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.inventory_batches (
        medicine_id, batch_number, quantity, unit_cost, selling_price,
        manufacture_date, expiry_date, supplier_id, received_at
    )
    VALUES (
        v_req.medicine_id, pg_catalog.btrim(p_batch_number), p_quantity, p_unit_cost, p_selling_price,
        p_manufacture_date, p_expiry_date, p_supplier_id, v_now
    )
    RETURNING id INTO v_batch_id;

    INSERT INTO public.stock_transactions (
        medicine_id, batch_id, transaction_type, quantity,
        reference_id, reference_type, performed_by, notes
    )
    VALUES (
        v_req.medicine_id, v_batch_id, 'IN'::public.stock_transaction_type, p_quantity,
        p_request_id, 'emergency_request', v_actor,
        COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), ''), 'Emergency hospital procurement receipt')
    )
    RETURNING id INTO v_txn_id;

    v_new_fulfill := v_req.quantity_fulfilled + p_quantity;
    v_new_status := CASE
        WHEN v_new_fulfill >= v_req.quantity_needed THEN 'FULFILLED'::public.emergency_request_status
        ELSE 'PARTIALLY_FULFILLED'::public.emergency_request_status
    END;

    UPDATE public.emergency_requests
    SET quantity_fulfilled   = v_new_fulfill,
        status               = v_new_status,
        selected_supplier_id = COALESCE(p_supplier_id, selected_supplier_id),
        updated_at           = v_now
    WHERE id = p_request_id;

    INSERT INTO public.emergency_request_events (request_id, supplier_id, event_type, quantity, notes, performed_by)
    VALUES (p_request_id, p_supplier_id, 'RECEIVED', p_quantity, COALESCE(p_notes, 'Received into hospital inventory batch ' || p_batch_number), v_actor);

    RETURN pg_catalog.jsonb_build_object(
        'request_id', p_request_id,
        'batch_id', v_batch_id,
        'transaction_id', v_txn_id,
        'quantity_fulfilled', v_new_fulfill,
        'status', v_new_status
    );
END;
$$;

-- =============================================================================
-- 6. Upgrade dispense_prescription_fefo() (from Migration 031) to Respect
--    External Pickup Fulfillments — Prevents Duplicate Hospital Dispensing/Billing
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
    v_ext_fulfilled  INTEGER;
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

    SELECT * INTO v_rx FROM public.prescriptions rx WHERE rx.id = p_prescription_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Prescription not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_rx.status <> 'PENDING'::public.prescription_status THEN
        RAISE EXCEPTION 'Prescription has already been dispensed or cancelled (status: %).', v_rx.status
            USING ERRCODE = '23505';
    END IF;

    SELECT pt.id, pt.full_name, pt.mrn, pt.user_id INTO v_patient
    FROM public.patients pt WHERE pt.id = v_rx.patient_id;

    FOR v_item IN
        SELECT pi.*, m.name AS original_medicine_name
        FROM public.prescription_items pi
        JOIN public.medicines m ON m.id = pi.medicine_id
        WHERE pi.prescription_id = p_prescription_id
        ORDER BY pi.medicine_id ASC, pi.id ASC
    LOOP
        v_item_count := v_item_count + 1;

        -- Subtract externally picked-up quantity so hospital NEVER double-dispenses or double-bills
        SELECT COALESCE(SUM(ef.quantity_fulfilled), 0)::INTEGER
        INTO v_ext_fulfilled
        FROM public.prescription_external_fulfillments ef
        WHERE ef.prescription_item_id = v_item.id;

        v_remaining := GREATEST(0, v_item.quantity - v_ext_fulfilled);
        IF v_remaining = 0 THEN
            CONTINUE;
        END IF;

        v_target_med_id := v_item.medicine_id;
        v_is_sub := FALSE;
        v_approval_ref := NULL;
        v_sub_reason := NULL;

        SELECT elem INTO v_sub_entry
        FROM pg_catalog.jsonb_array_elements(COALESCE(p_substitutions, '[]'::jsonb)) elem
        WHERE (elem->>'prescription_item_id') = v_item.id::text
        LIMIT 1;

        IF v_sub_entry IS NOT NULL THEN
            IF COALESCE((v_sub_entry->>'pharmacist_verified')::boolean, FALSE) IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'Pharmacist verification is required before substituting medicine for item %.', v_item.id USING ERRCODE = '22023';
            END IF;

            v_target_med_id := NULLIF(pg_catalog.btrim(COALESCE(v_sub_entry->>'alternative_medicine_id', '')), '')::uuid;
            v_approval_ref  := NULLIF(pg_catalog.btrim(COALESCE(v_sub_entry->>'approval_reference', '')), '');
            v_sub_reason    := NULLIF(pg_catalog.btrim(COALESCE(v_sub_entry->>'substitution_reason', '')), '');

            IF NOT EXISTS (
                SELECT 1 FROM public.prescription_substitution_approvals psa
                WHERE psa.prescription_id = p_prescription_id
                  AND psa.prescription_item_id = v_item.id
                  AND psa.original_medicine_id = v_item.medicine_id
                  AND psa.approved_alternative_medicine_id = v_target_med_id
                  AND psa.approval_reference = v_approval_ref
                  AND psa.status = 'APPROVED'
            ) THEN
                RAISE EXCEPTION 'No active prescriber approval found matching approval reference "%".', COALESCE(v_approval_ref, '') USING ERRCODE = '22023';
            END IF;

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
                RAISE EXCEPTION 'Substitution rejected: alternative medicine is not deterministically formulation-equivalent.' USING ERRCODE = '22023';
            END IF;

            v_is_sub := TRUE;
        END IF;

        SELECT * INTO v_target_med FROM public.medicines m WHERE m.id = v_target_med_id FOR SHARE;
        IF NOT FOUND OR v_target_med.is_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Cannot dispense inactive or missing medicine.' USING ERRCODE = '22023';
        END IF;

        FOR v_batch IN
            SELECT * FROM public.inventory_batches ib
            WHERE ib.medicine_id = v_target_med_id AND ib.quantity > 0 AND ib.expiry_date >= v_today_ist
            ORDER BY ib.expiry_date ASC, ib.received_at ASC, ib.id ASC
            FOR UPDATE
        LOOP
            EXIT WHEN v_remaining <= 0;
            v_alloc_qty := LEAST(v_batch.quantity, v_remaining);
            v_line_total := pg_catalog.round((v_alloc_qty::numeric * v_batch.selling_price), 2);

            UPDATE public.inventory_batches SET quantity = quantity - v_alloc_qty, updated_at = v_now WHERE id = v_batch.id;

            INSERT INTO public.stock_transactions (medicine_id, batch_id, transaction_type, quantity, reference_id, reference_type, performed_by, notes)
            VALUES (v_target_med_id, v_batch.id, 'OUT'::public.stock_transaction_type, -v_alloc_qty, p_prescription_id, 'prescription', v_actor,
                    CASE WHEN v_is_sub THEN 'Dispensed approved generic alternative for Rx ' || p_prescription_id::text ELSE 'Dispensed for Rx ' || p_prescription_id::text END)
            RETURNING id INTO v_txn_id;

            INSERT INTO public.prescription_dispensing_allocations (
                prescription_id, prescription_item_id, original_medicine_id, actual_dispensed_medicine_id,
                batch_id, stock_transaction_id, quantity, unit_selling_price, line_total,
                is_substituted, approval_reference, substitution_reason, dispensed_by, dispensed_at
            )
            VALUES (
                p_prescription_id, v_item.id, v_item.medicine_id, v_target_med_id,
                v_batch.id, v_txn_id, v_alloc_qty, v_batch.selling_price, v_line_total,
                v_is_sub, v_approval_ref, v_sub_reason, v_actor, v_now
            );

            v_txn_ids := pg_catalog.array_append(v_txn_ids, v_txn_id);
            v_estimated_tot := v_estimated_tot + v_line_total;
            v_billing_lines := v_billing_lines || pg_catalog.jsonb_build_array(
                pg_catalog.jsonb_build_object(
                    'source_line_reference', 'DISPENSE:' || p_prescription_id::text || ':' || v_item.id::text || ':' || v_batch.id::text,
                    'prescription_item_id', v_item.id, 'original_medicine_id', v_item.medicine_id,
                    'actual_dispensed_medicine_id', v_target_med_id, 'actual_dispensed_medicine_name', v_target_med.name,
                    'is_substituted', v_is_sub, 'batch_id', v_batch.id, 'batch_number', v_batch.batch_number,
                    'quantity', v_alloc_qty, 'unit_selling_price', v_batch.selling_price, 'line_total', v_line_total
                )
            );
            v_remaining := v_remaining - v_alloc_qty;
        END LOOP;

        IF v_remaining > 0 THEN
            RAISE EXCEPTION 'Insufficient usable non-expired stock for % (short by % units).', v_target_med.name, v_remaining USING ERRCODE = '22023';
        END IF;
    END LOOP;

    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Cannot dispense a prescription with no items.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.prescriptions SET status = 'DISPENSED'::public.prescription_status, dispensed_at = v_now, dispensed_by = v_actor, updated_at = v_now WHERE id = p_prescription_id;

    INSERT INTO public.prescription_packing_states (prescription_id, packing_status, packed_by, packing_started_at, packing_completed_at)
    VALUES (p_prescription_id, 'DISPENSED', v_actor, v_now, v_now)
    ON CONFLICT (prescription_id) DO UPDATE
    SET packing_status = 'DISPENSED', packed_by = COALESCE(public.prescription_packing_states.packed_by, v_actor), packing_completed_at = COALESCE(public.prescription_packing_states.packing_completed_at, v_now), updated_at = v_now;

    RETURN pg_catalog.jsonb_build_object(
        'prescription_id', p_prescription_id, 'dispensed_at', v_now, 'dispensed_by', v_actor,
        'dispensed_by_name', COALESCE(v_actor_name, 'Pharmacist'), 'transaction_ids', pg_catalog.to_jsonb(v_txn_ids),
        'billing_handoff', pg_catalog.jsonb_build_object(
            'source_reference', 'DISPENSE:' || p_prescription_id::text, 'prescription_id', p_prescription_id,
            'patient_id', v_rx.patient_id, 'patient_name', COALESCE(v_patient.full_name, 'Patient'), 'patient_mrn', COALESCE(v_patient.mrn, ''),
            'dispensed_at', v_now, 'dispensed_by', v_actor, 'dispensed_by_name', COALESCE(v_actor_name, 'Pharmacist'),
            'items', v_billing_lines, 'estimated_total', v_estimated_tot
        )
    );
END;
$$;

-- =============================================================================
-- 7. Read RPCs (Pharmacist/Admin Queue & Detail, Store-Scoped Operator, Patient-Scoped)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_emf_requests(
    p_fulfillment_mode TEXT DEFAULT NULL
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

    RETURN COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'id', er.id,
                'requested_by', er.requested_by,
                'requested_by_name', COALESCE(pr.full_name, 'Pharmacist'),
                'medicine_id', er.medicine_id,
                'item_key', er.item_key,
                'item_name', COALESCE(er.item_name, m.name, 'Unknown Item'),
                'item_unit', COALESCE(er.item_unit, m.unit, 'units'),
                'item_category', er.item_category,
                'fulfillment_mode', er.fulfillment_mode,
                'quantity_needed', er.quantity_needed,
                'quantity_fulfilled', er.quantity_fulfilled,
                'priority', er.priority,
                'status', er.status,
                'operational_status', er.operational_status,
                'reason', er.reason,
                'search_radius_km', er.search_radius_km,
                'expanded_radius_used', er.expanded_radius_used,
                'response_timeout_seconds', er.response_timeout_seconds,
                'linked_prescription_id', er.linked_prescription_id,
                'linked_prescription_item_id', er.linked_prescription_item_id,
                'patient_id', er.patient_id,
                'patient_name', pt.full_name,
                'attendant_name', er.attendant_name,
                'accepted_store_id', er.accepted_store_id,
                'accepted_store_name', st.name,
                'accepted_store_address', st.address,
                'accepted_store_phone', st.phone,
                'stock_reserved', er.stock_reserved,
                'prescription_verified_for_pickup', er.prescription_verified_for_pickup,
                'prescription_verified_at', er.prescription_verified_at,
                'collection_reference', er.collection_reference,
                'collected_at', er.collected_at,
                'collected_by_type', er.collected_by_type,
                'collected_by_name', er.collected_by_name,
                'procurement_reference', er.procurement_reference,
                'created_at', er.created_at,
                'updated_at', er.updated_at,
                'offers', COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'id', o.id, 'request_id', o.request_id, 'store_id', o.store_id,
                            'store_name', os.name, 'distance_km', o.distance_km,
                            'attempt_number', o.attempt_number, 'offered_at', o.offered_at,
                            'expires_at', o.expires_at, 'responded_at', o.responded_at,
                            'result', o.result, 'reason', o.reason
                        ) ORDER BY o.attempt_number ASC
                    )
                    FROM public.emergency_store_offers o
                    JOIN public.partner_medical_stores os ON os.id = o.store_id
                    WHERE o.request_id = er.id
                ), '[]'::jsonb)
            ) ORDER BY er.created_at DESC
        )
        FROM public.emergency_requests er
        LEFT JOIN public.profiles pr ON pr.id = er.requested_by
        LEFT JOIN public.medicines m ON m.id = er.medicine_id
        LEFT JOIN public.patients pt ON pt.id = er.patient_id
        LEFT JOIN public.partner_medical_stores st ON st.id = er.accepted_store_id
        WHERE p_fulfillment_mode IS NULL OR er.fulfillment_mode = p_fulfillment_mode
    ), '[]'::jsonb);
END;
$$;

-- Patient-scoped pickup tracking (NEVER exposes other patients' records or OTP hashes)
CREATE OR REPLACE FUNCTION public.get_patient_emf_pickups()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor      UUID := auth.uid();
    v_patient_id UUID;
BEGIN
    SELECT pt.id INTO v_patient_id FROM public.patients pt WHERE pt.user_id = v_actor;
    IF v_patient_id IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    RETURN COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'emergency_request_id', er.id,
                'collection_reference', er.collection_reference,
                'item_name', er.item_name,
                'item_category', er.item_category,
                'quantity', er.quantity_needed,
                'unit', er.item_unit,
                'requires_prescription', er.requires_prescription,
                'prescription_verified', er.prescription_verified_for_pickup,
                'pickup_status', er.operational_status,
                'accepted_store_name', st.name,
                'store_address', st.address,
                'store_phone', st.phone,
                'attendant_name', er.attendant_name,
                'collected_at', er.collected_at,
                'collected_by_type', er.collected_by_type,
                'collected_by_name', er.collected_by_name,
                'otp_expires_at', otp.expires_at,
                'otp_attempts_used', COALESCE(otp.attempts_used, 0),
                'otp_max_attempts', COALESCE(otp.max_attempts, 5),
                'otp_is_used', COALESCE(otp.is_used, FALSE)
            ) ORDER BY er.created_at DESC
        )
        FROM public.emergency_requests er
        LEFT JOIN public.partner_medical_stores st ON st.id = er.accepted_store_id
        LEFT JOIN LATERAL (
            SELECT o.expires_at, o.attempts_used, o.max_attempts, o.is_used
            FROM public.emergency_pickup_otps o
            WHERE o.request_id = er.id AND o.invalidated_at IS NULL
            ORDER BY o.created_at DESC LIMIT 1
        ) otp ON TRUE
        WHERE er.patient_id = v_patient_id
          AND er.fulfillment_mode = 'NEARBY_STORE_PICKUP'
    ), '[]'::jsonb);
END;
$$;

-- =============================================================================
-- 8. Explicit Least-Privilege Function Grants
-- =============================================================================

REVOKE ALL ON FUNCTION public._haversine_km(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._dispatch_next_emf_offer(UUID, UUID, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_partner_medical_store(TEXT, TEXT, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, UUID, BOOLEAN, BOOLEAN, TEXT, TEXT[], BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_partner_store_operator(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_partner_store_inventory(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_nearby_pickup_request(TEXT, TEXT, TEXT, TEXT, INTEGER, public.emergency_priority, TEXT, NUMERIC, INTEGER, UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_expired_emf_offers(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_to_emf_store_offer(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_emf_store_packing(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reissue_emf_pickup_otp(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_emf_otp_collection(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expand_emf_search_radius(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_hospital_procurement_request(UUID, INTEGER, public.emergency_priority, TEXT, TIMESTAMPTZ, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receive_emf_hospital_procurement(UUID, UUID, TEXT, INTEGER, NUMERIC, NUMERIC, DATE, DATE, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_emf_requests(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_patient_emf_pickups() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.upsert_partner_medical_store(TEXT, TEXT, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, UUID, BOOLEAN, BOOLEAN, TEXT, TEXT[], BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_partner_store_operator(UUID, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_partner_store_inventory(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_nearby_pickup_request(TEXT, TEXT, TEXT, TEXT, INTEGER, public.emergency_priority, TEXT, NUMERIC, INTEGER, UUID, UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_expired_emf_offers(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_emf_store_offer(UUID, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_emf_store_packing(UUID, UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reissue_emf_pickup_otp(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_emf_otp_collection(UUID, UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expand_emf_search_radius(UUID, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_hospital_procurement_request(UUID, INTEGER, public.emergency_priority, TEXT, TIMESTAMPTZ, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_emf_hospital_procurement(UUID, UUID, TEXT, INTEGER, NUMERIC, NUMERIC, DATE, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_emf_requests(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_patient_emf_pickups() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
