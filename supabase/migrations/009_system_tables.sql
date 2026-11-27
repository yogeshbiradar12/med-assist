-- =============================================================================
-- Migration 009: System Tables
-- notifications, audit_logs
-- Run AFTER 008_billing_tables.sql
-- =============================================================================

-- ─── notifications ────────────────────────────────────────────────────────────
CREATE TABLE public.notifications (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title          TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  body           TEXT NOT NULL,
  type           public.notification_type NOT NULL DEFAULT 'INFO',
  is_read        BOOLEAN NOT NULL DEFAULT FALSE,
  reference_id   UUID,
  reference_type TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_user ON public.notifications(user_id);
CREATE INDEX idx_notifications_unread ON public.notifications(user_id, is_read) WHERE is_read = FALSE;

-- ─── audit_logs ───────────────────────────────────────────────────────────────
CREATE TABLE public.audit_logs (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,  -- INSERT, UPDATE, DELETE, LOGIN, LOGOUT, etc.
  table_name TEXT,
  record_id  UUID,
  old_data   JSONB,
  new_data   JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_user ON public.audit_logs(user_id);
CREATE INDEX idx_audit_logs_table ON public.audit_logs(table_name);
CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at);

-- Generic audit trigger function
CREATE OR REPLACE FUNCTION public.audit_trigger()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  VALUES (
    auth.uid(),
    TG_OP,
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Apply audit triggers to sensitive tables
CREATE TRIGGER audit_profiles      AFTER INSERT OR UPDATE OR DELETE ON public.profiles      FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_patients      AFTER INSERT OR UPDATE OR DELETE ON public.patients      FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_prescriptions AFTER INSERT OR UPDATE OR DELETE ON public.prescriptions FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_invoices      AFTER INSERT OR UPDATE OR DELETE ON public.invoices      FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_payments      AFTER INSERT OR UPDATE OR DELETE ON public.payments      FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER audit_emergency_requests AFTER INSERT OR UPDATE OR DELETE ON public.emergency_requests FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
