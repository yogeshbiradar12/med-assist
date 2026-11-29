BEGIN;

CREATE TABLE public.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) <= 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  role public.user_role NOT NULL CHECK (role IN ('DOCTOR','NURSE','RECEPTIONIST','PHARMACIST','LAB_STAFF','BILLING_STAFF')),
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (used_at IS NULL OR revoked_at IS NULL)
);
CREATE INDEX staff_invitations_email_idx ON public.staff_invitations(email);
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_invitations FROM PUBLIC, anon, authenticated;
-- No direct client table access; even administrators use RPCs.

CREATE FUNCTION public.create_staff_invitation(p_email text, p_role public.user_role)
RETURNS TABLE(invitation_id uuid, invitation_code text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_email text := lower(btrim(p_email));
  v_code text;
  v_id uuid;
  v_expiry timestamptz := now() + interval '48 hours';
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = v_actor AND role = 'ADMIN' AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501'; END IF;
  IF v_email IS NULL OR char_length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Invalid email';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('DOCTOR','NURSE','RECEPTIONIST','PHARMACIST','LAB_STAFF','BILLING_STAFF') THEN
    RAISE EXCEPTION 'Invalid staff role';
  END IF;
  v_code := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO public.staff_invitations(email, role, token_hash, created_by, expires_at)
  VALUES(v_email, p_role, extensions.digest(v_code, 'sha256'), v_actor, v_expiry)
  RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(user_id, action, table_name, record_id, new_data)
  VALUES(v_actor, 'STAFF_INVITATION_CREATED', 'staff_invitations', v_id, jsonb_build_object('role', p_role, 'expires_at', v_expiry));
  RETURN QUERY SELECT v_id, v_code, v_expiry;
END;
$$;

CREATE FUNCTION public.redeem_staff_invitation(p_code text)
RETURNS public.user_role
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_email text;
  v_inv public.staff_invitations%ROWTYPE;
  v_employee text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  IF p_code IS NULL OR p_code !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid or unavailable invitation'; END IF;
  SELECT lower(btrim(u.email)) INTO v_email FROM auth.users u
  WHERE u.id = v_actor AND u.email_confirmed_at IS NOT NULL FOR SHARE;
  IF NOT FOUND OR v_email IS NULL THEN RAISE EXCEPTION 'Verified email required'; END IF;
  -- Serialize changes to the same account, including competing redemptions.
  PERFORM 1 FROM public.profiles WHERE id = v_actor AND role = 'PATIENT' AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account is not eligible'; END IF;
  IF EXISTS (SELECT 1 FROM public.patients WHERE user_id = v_actor)
     OR EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = v_actor) THEN
    RAISE EXCEPTION 'Account is not eligible';
  END IF;
  SELECT * INTO v_inv FROM public.staff_invitations
  WHERE token_hash = extensions.digest(p_code, 'sha256') FOR UPDATE;
  IF NOT FOUND OR v_inv.email <> v_email OR v_inv.used_at IS NOT NULL
     OR v_inv.revoked_at IS NOT NULL OR v_inv.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'Invalid or unavailable invitation';
  END IF;
  -- 28 characters, within the existing 3–30 character constraint.
  v_employee := 'MED-' || upper(encode(extensions.gen_random_bytes(12), 'hex'));
  INSERT INTO public.staff_profiles(user_id, employee_id, joining_date)
  VALUES(v_actor, v_employee, (now() AT TIME ZONE 'Asia/Kolkata')::date);
  UPDATE public.profiles SET role = v_inv.role WHERE id = v_actor;
  UPDATE public.staff_invitations SET used_at = clock_timestamp(), used_by = v_actor WHERE id = v_inv.id;
  INSERT INTO public.audit_logs(user_id, action, table_name, record_id, old_data, new_data)
  VALUES(v_actor, 'STAFF_INVITATION_REDEEMED', 'staff_invitations', v_inv.id,
    jsonb_build_object('role','PATIENT'), jsonb_build_object('role',v_inv.role,'employee_id',v_employee));
  RETURN v_inv.role;
END;
$$;

CREATE FUNCTION public.revoke_staff_invitation(p_invitation_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = v_actor AND role = 'ADMIN' AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501'; END IF;
  UPDATE public.staff_invitations SET revoked_at = clock_timestamp()
  WHERE id = p_invitation_id AND used_at IS NULL AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.audit_logs(user_id, action, table_name, record_id)
  VALUES(v_actor, 'STAFF_INVITATION_REVOKED', 'staff_invitations', p_invitation_id);
  RETURN true;
END;
$$;

CREATE FUNCTION public.list_staff_invitations()
RETURNS TABLE(id uuid, email text, role public.user_role, created_at timestamptz, expires_at timestamptz, used_at timestamptz, revoked_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role('ADMIN'::public.user_role) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT i.id, i.email, i.role, i.created_at, i.expires_at, i.used_at, i.revoked_at
  FROM public.staff_invitations i ORDER BY i.created_at DESC LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.create_staff_invitation(text, public.user_role), public.redeem_staff_invitation(text), public.revoke_staff_invitation(uuid), public.list_staff_invitations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_staff_invitation(text, public.user_role), public.redeem_staff_invitation(text), public.revoke_staff_invitation(uuid), public.list_staff_invitations() TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
