CREATE TABLE public.letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT lower(replace(gen_random_uuid()::text,'-','')),
  letter_number text NOT NULL CHECK (char_length(letter_number) BETWEEN 1 AND 120),
  letter_type text NOT NULL CHECK (char_length(letter_type) BETWEEN 1 AND 120),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 300),
  recipient_name text NOT NULL DEFAULT '',
  recipient_identifier text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  signer_name text NOT NULL DEFAULT '',
  signer_title text NOT NULL DEFAULT '',
  issued_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','revoked')),
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letters TO authenticated;
GRANT ALL ON public.letters TO service_role;
ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read letters" ON public.letters FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins create letters" ON public.letters FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins update letters" ON public.letters FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins delete letters" ON public.letters FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE TRIGGER letters_touch BEFORE UPDATE ON public.letters FOR EACH ROW EXECUTE FUNCTION public.touch_service_request();

CREATE OR REPLACE FUNCTION public.verify_letter(_code text)
RETURNS TABLE (letter_number text, letter_type text, subject text, recipient_name text, signer_name text, signer_title text, issued_at timestamptz, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT letter_number, letter_type, subject, recipient_name, signer_name, signer_title, issued_at, status
  FROM public.letters WHERE code = _code AND status IN ('issued','revoked') LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.verify_letter(text) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_letter(text) TO anon, authenticated, service_role;

CREATE TABLE public.page_views (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  path text NOT NULL,
  visitor_hash text NOT NULL,
  country text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX page_views_created_idx ON public.page_views (created_at DESC);
CREATE INDEX page_views_visitor_idx ON public.page_views (visitor_hash, created_at DESC);
GRANT SELECT ON public.page_views TO authenticated;
GRANT ALL ON public.page_views TO service_role;
ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read page views" ON public.page_views FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));

CREATE OR REPLACE FUNCTION public.traffic_summary()
RETURNS TABLE (online bigint, today bigint, total bigint, today_views bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    (SELECT count(DISTINCT visitor_hash) FROM public.page_views WHERE created_at > now() - interval '5 minutes'),
    (SELECT count(DISTINCT visitor_hash) FROM public.page_views WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Makassar') AT TIME ZONE 'Asia/Makassar'),
    (SELECT count(DISTINCT visitor_hash) FROM public.page_views),
    (SELECT count(*) FROM public.page_views WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Makassar') AT TIME ZONE 'Asia/Makassar')
$$;
REVOKE EXECUTE ON FUNCTION public.traffic_summary() FROM public;
GRANT EXECUTE ON FUNCTION public.traffic_summary() TO anon, authenticated, service_role;

CREATE TABLE public.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON public.audit_logs (created_at DESC);
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Super admins read audit logs" ON public.audit_logs FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'super_admin')));

CREATE OR REPLACE FUNCTION public.write_audit_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  label text;
BEGIN
  label := coalesce(rec->>'title', rec->>'label', rec->>'subject', rec->>'key', rec->>'role', '');
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, summary)
  VALUES (auth.uid(), lower(TG_OP), TG_TABLE_NAME, coalesce(rec->>'id', rec->>'key', rec->>'user_id', ''),
          left(label || CASE WHEN TG_OP <> 'DELETE' AND rec ? 'status' THEN ' [' || (rec->>'status') || ']' ELSE '' END, 300));
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.write_audit_log() FROM public, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['news_posts','cms_pages','agendas','banners','home_content_items','navigation_items','portal_settings','user_roles','letters','service_requests','lecturer_profiles','lecturer_academic_entries'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit_log()', t || '_audit', t);
  END LOOP;
END $$;