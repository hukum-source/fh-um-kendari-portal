CREATE TABLE IF NOT EXISTS public.service_catalog_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  service_id uuid NOT NULL REFERENCES public.service_catalog(id) ON DELETE RESTRICT,
  service_slug text NOT NULL,
  service_title text NOT NULL,
  student_id uuid NOT NULL REFERENCES auth.users(id),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
  fields_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fields_snapshot) = 'array'),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','in_review','approved','rejected')),
  admin_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_catalog_submissions_student_idx ON public.service_catalog_submissions(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS service_catalog_submissions_service_idx ON public.service_catalog_submissions(service_id, created_at DESC);
ALTER TABLE public.service_catalog_submissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.service_catalog_submissions TO authenticated;
CREATE POLICY "Students read own custom submissions" ON public.service_catalog_submissions FOR SELECT TO authenticated
USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Students submit own custom submissions" ON public.service_catalog_submissions FOR INSERT TO authenticated
WITH CHECK (student_id = (select auth.uid()) AND status = 'submitted' AND admin_note = '' AND (select public.has_role((select auth.uid()),'student')));
CREATE POLICY "Admins update custom submissions" ON public.service_catalog_submissions FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))
WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
