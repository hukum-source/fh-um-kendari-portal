CREATE TABLE public.letter_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  file_path text NOT NULL,
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_templates TO authenticated;
GRANT ALL ON public.letter_templates TO service_role;
ALTER TABLE public.letter_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage letter templates select" ON public.letter_templates FOR SELECT TO authenticated USING (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));
CREATE POLICY "Staff manage letter templates insert" ON public.letter_templates FOR INSERT TO authenticated WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));
CREATE POLICY "Staff manage letter templates update" ON public.letter_templates FOR UPDATE TO authenticated USING (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));
CREATE POLICY "Staff manage letter templates delete" ON public.letter_templates FOR DELETE TO authenticated USING (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));

ALTER TABLE public.letters ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS template_data jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS letters_template_idx ON public.letters (template_id);

CREATE POLICY "Staff read letter template files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'letter-templates' AND (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))));
CREATE POLICY "Staff upload letter template files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'letter-templates' AND (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))));
CREATE POLICY "Staff delete letter template files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'letter-templates' AND (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))));