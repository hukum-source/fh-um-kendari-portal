CREATE TABLE public.student_letters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 letter_number text NOT NULL UNIQUE,
 template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL,
 template_name text NOT NULL,
 answers jsonb NOT NULL DEFAULT '{}'::jsonb,
 file_path text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.student_letters TO authenticated;
GRANT ALL ON public.student_letters TO service_role;
ALTER TABLE public.student_letters ENABLE ROW LEVEL SECURITY;
CREATE INDEX student_letters_owner_created_idx ON public.student_letters(user_id, created_at DESC);
CREATE INDEX student_letters_template_idx ON public.student_letters(template_id);
CREATE POLICY "Owners and admins read automatic student letters" ON public.student_letters FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Owners and admins read automatic letter files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'student-letter-results' AND EXISTS (SELECT 1 FROM public.student_letters l WHERE l.file_path = name AND (l.user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')))));
