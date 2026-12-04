CREATE TABLE public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  service text NOT NULL CHECK (service IN ('judul_skripsi','cek_plagiasi','validasi_jurnal')),
  student_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 500),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  file_path text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','in_review','revision','approved','rejected')),
  admin_note text NOT NULL DEFAULT '',
  result_value text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_requests_student_idx ON public.service_requests (student_id, created_at DESC);
CREATE INDEX service_requests_service_status_idx ON public.service_requests (service, status, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_requests TO authenticated;
GRANT ALL ON public.service_requests TO service_role;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners and admins read requests" ON public.service_requests FOR SELECT TO authenticated
USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Students submit own requests" ON public.service_requests FOR INSERT TO authenticated
WITH CHECK (student_id = (select auth.uid()) AND status = 'submitted' AND admin_note = '' AND reviewed_by IS NULL AND (select public.has_role((select auth.uid()),'student')));
CREATE POLICY "Students revise or admins review" ON public.service_requests FOR UPDATE TO authenticated
USING ((student_id = (select auth.uid()) AND status = 'revision') OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))
WITH CHECK ((student_id = (select auth.uid()) AND status = 'submitted') OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins delete requests" ON public.service_requests FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));

CREATE TABLE public.service_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  actor_id uuid,
  status text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_request_events_request_idx ON public.service_request_events (request_id, created_at);
GRANT SELECT, INSERT ON public.service_request_events TO authenticated;
GRANT ALL ON public.service_request_events TO service_role;
ALTER TABLE public.service_request_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins read events" ON public.service_request_events FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id = request_id AND (r.student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))));
CREATE POLICY "Owners and admins add events" ON public.service_request_events FOR INSERT TO authenticated
WITH CHECK (actor_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id = request_id AND (r.student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))));

CREATE OR REPLACE FUNCTION public.touch_service_request() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER service_requests_touch BEFORE UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION public.touch_service_request();

CREATE POLICY "Students upload own service files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'service-files' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Owners and admins read service files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'service-files' AND ((storage.foldername(name))[1] = (select auth.uid())::text OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))));
CREATE POLICY "Owners delete own service files" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'service-files' AND (storage.foldername(name))[1] = (select auth.uid())::text);